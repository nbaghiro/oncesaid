import { moments } from "@oncesaid/core/moments";
import { toBytes } from "@oncesaid/core/vectors";
import { joinWords, type Word } from "@oncesaid/core/words";

import { Embedder } from "../modules/embed/embed.ts";
import { recordErrorMessage } from "../modules/record/record.ts";
import { Transcriber, type Transcript } from "../modules/transcribe/transcribe.ts";
import { embedderFor, invalidateAskIndex } from "./ask-index.ts";
import { database } from "./database.ts";
import { newId } from "./ids.ts";
import { getEntry, journalChanged, updateEntry, type Entry } from "./journal.ts";
import { absolute, journalFile } from "./journal-files.ts";

/**
 * Turns a finished recording into searchable moments: words, then moments and their search rows,
 * then embeddings. Each step writes the entry's status, so a crash resumes where it stopped, and
 * `ingest` is safe to call again for any entry.
 */

export type IngestOptions = {
    /** The live transcript from recording, used when it has words. */
    live?: Transcript | null;
    /** Used when the file can't be transcribed. The sample journal passes its stored words. */
    fallback?: Transcript;
};

const EMBED_BATCH = 32;

function errorCode(error: unknown): string | undefined {
    if (typeof error === "object" && error !== null && "code" in error) {
        const code = (error as { code: unknown }).code;
        return typeof code === "string" ? code : undefined;
    }
    return undefined;
}

async function wordsFor(
    entry: Entry,
    options: IngestOptions,
): Promise<{ transcript: Transcript | null; detail: string | null; retry: boolean }> {
    if (options.live && options.live.words.length > 0) {
        return { transcript: options.live, detail: null, retry: false };
    }
    const file = absolute(entry.audioPath);
    if (!journalFile(entry.audioPath).exists) {
        return { transcript: null, detail: "The audio file is missing.", retry: false };
    }
    try {
        const transcript = await Transcriber.transcribeFile({ file, locale: entry.locale });
        if (transcript.words.length > 0 || !options.fallback) {
            return { transcript, detail: null, retry: false };
        }
    } catch (error) {
        if (options.fallback) {
            return {
                transcript: options.fallback,
                detail: recordErrorMessage(error),
                retry: false,
            };
        }
        // A missing language model arrives later, so the entry waits and is tried on next launch.
        const retry = errorCode(error) === "ERR_NOT_INSTALLED";
        return { transcript: null, detail: recordErrorMessage(error), retry };
    }
    return { transcript: options.fallback ?? null, detail: null, retry: false };
}

async function transcribe(entry: Entry, options: IngestOptions): Promise<Entry | null> {
    const { transcript, detail, retry } = await wordsFor(entry, options);
    if (retry) {
        await updateEntry(entry.id, { statusDetail: detail });
        return null;
    }
    // Transcribing again never throws away words the entry already has.
    const keep = (transcript === null || transcript.words.length === 0) && entry.words.length > 0;
    const words: Word[] = keep ? entry.words : (transcript?.words ?? []);
    await updateEntry(entry.id, {
        words,
        transcript: joinWords(words),
        locale: keep ? entry.locale : (transcript?.locale ?? entry.locale),
        transcriber: keep ? entry.transcriber : (transcript?.model ?? null),
        status: words.length > 0 ? "indexing" : "ready",
        statusDetail: detail,
    });
    return getEntry(entry.id);
}

async function index(entry: Entry): Promise<void> {
    const found = moments(entry.words);
    const db = await database();
    const now = Date.now();
    await db.withExclusiveTransactionAsync(async (txn) => {
        await txn.runAsync("DELETE FROM moments WHERE entry_id = ?", entry.id);
        for (const [position, moment] of found.entries()) {
            await txn.runAsync(
                `INSERT INTO moments (id, entry_id, position, first_word, last_word, start, end, text, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                newId(),
                entry.id,
                position,
                moment.firstWord,
                moment.lastWord,
                moment.start,
                moment.end,
                moment.text,
                now,
            );
        }
    });
    invalidateAskIndex();
}

/**
 * Embeds moments that have no vector, or one from a different model, for one entry or for the
 * whole journal. Does nothing when the language's model isn't available (as on the simulator).
 */
export async function embedMissing(entryId?: string): Promise<number> {
    const db = await database();
    const rows = await db.getAllAsync<{
        id: string;
        text: string;
        locale: string;
        model: string | null;
    }>(
        `SELECT m.id, m.text, e.locale, x.model FROM moments m
         JOIN entries e ON e.id = m.entry_id
         LEFT JOIN embeddings x ON x.moment_id = m.id
         WHERE e.deleted_at IS NULL ${entryId ? "AND m.entry_id = ?" : ""}
         ORDER BY e.created_at, m.position`,
        ...(entryId ? [entryId] : []),
    );
    const byLocale = new Map<string, { id: string; text: string }[]>();
    for (const row of rows) {
        const info = await embedderFor(row.locale);
        if (!info.available || row.model === info.model) continue;
        const list = byLocale.get(row.locale) ?? [];
        list.push({ id: row.id, text: row.text });
        byLocale.set(row.locale, list);
    }
    let written = 0;
    for (const [locale, pending] of byLocale) {
        for (let start = 0; start < pending.length; start += EMBED_BATCH) {
            const batch = pending.slice(start, start + EMBED_BATCH);
            const result = await Embedder.embed(
                batch.map((item) => item.text),
                locale,
            );
            await db.withExclusiveTransactionAsync(async (txn) => {
                for (const [offset, item] of batch.entries()) {
                    const vector = result.vectors.subarray(
                        offset * result.dimension,
                        (offset + 1) * result.dimension,
                    );
                    await txn.runAsync(
                        `INSERT INTO embeddings (moment_id, model, dimension, vector) VALUES (?, ?, ?, ?)
                         ON CONFLICT (moment_id) DO UPDATE SET model = excluded.model,
                         dimension = excluded.dimension, vector = excluded.vector`,
                        item.id,
                        result.model,
                        result.dimension,
                        toBytes(vector),
                    );
                }
            });
            written += batch.length;
        }
    }
    if (written > 0) invalidateAskIndex();
    return written;
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs jobs one at a time, so two ingests never write the same entry together. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
}

async function ingestNow(entryId: string, options: IngestOptions): Promise<void> {
    let entry = await getEntry(entryId);
    if (entry === null || entry.deletedAt !== null) return;
    try {
        if (entry.status === "recording") {
            const exists = journalFile(entry.audioPath).exists;
            if (!exists) {
                await updateEntry(entryId, {
                    status: "failed",
                    statusDetail: "The recording couldn't be finished.",
                });
                return;
            }
            await updateEntry(entryId, { status: "transcribing" });
            entry = { ...entry, status: "transcribing" };
        }
        if (entry.status === "transcribing") {
            entry = await transcribe(entry, options);
            if (entry === null) return;
        }
        if (entry.status === "indexing") {
            await index(entry);
            await embedMissing(entry.id);
            await updateEntry(entryId, { status: "ready" });
        }
    } catch (error) {
        await updateEntry(entryId, { status: "failed", statusDetail: recordErrorMessage(error) });
    } finally {
        journalChanged();
    }
}

export function ingest(entryId: string, options: IngestOptions = {}): Promise<void> {
    return enqueue(() => ingestNow(entryId, options));
}

/**
 * Transcribes an entry again from its audio, for example after a better model arrives. Kept
 * moments keep their own times and text, so they still play.
 */
export function retranscribe(entryId: string): Promise<void> {
    return enqueue(async () => {
        const entry = await getEntry(entryId);
        if (entry === null || entry.deletedAt !== null) return;
        await updateEntry(entryId, { status: "transcribing", statusDetail: null });
        await ingestNow(entryId, {});
    });
}

/** Fills in embeddings the journal is missing, after earlier ingests ran without the model. */
export function reindex(): Promise<number> {
    return enqueue(() => embedMissing());
}
