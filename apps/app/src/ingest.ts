import { moments } from "@oncesaid/core/moments";
import { toBytes } from "@oncesaid/core/vectors";
import { joinWords, type Word } from "@oncesaid/core/words";

import { Embedder } from "../modules/embed/embed.ts";
import { Recorder, recordErrorMessage } from "../modules/record/record.ts";
import { Transcriber, type Transcript } from "../modules/transcribe/transcribe.ts";
import { embedderFor, invalidateAskIndex } from "./ask-index.ts";
import { database, writeTransaction } from "./database.ts";
import { newId } from "./ids.ts";
import { getEntry, journalChanged, updateEntry, type Entry } from "./journal.ts";
import { absolute, journalFile, manifestSeconds } from "./journal-files.ts";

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

/** Transcription errors that trying again can't fix. Anything else is tried on the next launch. */
const LASTING = new Set(["ERR_UNSUPPORTED", "ERR_UNAVAILABLE", "ERR_NO_FILE", "ERR_UNREADABLE"]);

const TRY_AGAIN = "Oncesaid will try again the next time it opens.";

/** What went wrong with a file transcription, in words for the screen, and whether to retry. */
function transcribeProblem(error: unknown, entry: Entry): { detail: string; retry: boolean } {
    const code = errorCode(error);
    if (code !== undefined && LASTING.has(code)) {
        return { detail: recordErrorMessage(error), retry: false };
    }
    if (code === "ERR_NOT_INSTALLED") {
        Transcriber.installLocale(entry.locale).catch(() => undefined);
        return {
            detail: "The speech model for this language isn't on the phone yet. Once it has downloaded, Oncesaid will write out the words the next time it opens.",
            retry: true,
        };
    }
    if (code === "ERR_NO_SPACE") {
        return {
            detail: `The phone ran out of space while writing out the words. ${TRY_AGAIN}`,
            retry: true,
        };
    }
    return { detail: `The words aren't written out yet. ${TRY_AGAIN}`, retry: true };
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
        return {
            transcript: null,
            detail: "This recording's audio file isn't on the phone.",
            retry: false,
        };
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
        return { transcript: null, ...transcribeProblem(error, entry) };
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
    return liveEntry(entry.id);
}

/** The entry, or null once it has been deleted, so an ingest stops at the next step. */
async function liveEntry(id: string): Promise<Entry | null> {
    const entry = await getEntry(id);
    return entry === null || entry.deletedAt !== null ? null : entry;
}

async function index(entry: Entry): Promise<void> {
    const found = moments(entry.words);
    const now = Date.now();
    await writeTransaction(async (txn) => {
        const live = await txn.getFirstAsync(
            "SELECT 1 FROM entries WHERE id = ? AND deleted_at IS NULL",
            entry.id,
        );
        if (live === null) return;
        await txn.runAsync(
            "DELETE FROM embeddings WHERE moment_id IN (SELECT id FROM moments WHERE entry_id = ?)",
            entry.id,
        );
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
            await writeTransaction(async (txn) => {
                for (const [offset, item] of batch.entries()) {
                    const vector = result.vectors.subarray(
                        offset * result.dimension,
                        (offset + 1) * result.dimension,
                    );
                    // The moment may have gone while the batch was embedding.
                    await txn.runAsync(
                        `INSERT INTO embeddings (moment_id, model, dimension, vector)
                         SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM moments WHERE id = ?)
                         ON CONFLICT (moment_id) DO UPDATE SET model = excluded.model,
                         dimension = excluded.dimension, vector = excluded.vector`,
                        item.id,
                        result.model,
                        result.dimension,
                        toBytes(vector),
                        item.id,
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
    let entry = await liveEntry(entryId);
    if (entry === null) return;
    try {
        if (entry.status === "recording") {
            if (Recorder.getStatus().entryId === entryId) return;
            const exists = journalFile(entry.audioPath).exists;
            if (!exists) {
                await updateEntry(entryId, {
                    status: "failed",
                    statusDetail: "This recording couldn't be saved.",
                });
                return;
            }
            // The app can stop after the audio is joined but before the length is written.
            const duration = entry.duration > 0 ? entry.duration : await manifestSeconds(entryId);
            await updateEntry(entryId, { status: "transcribing", duration });
            entry = { ...entry, status: "transcribing", duration };
        }
        if (entry.status === "transcribing") {
            entry = await transcribe(entry, options);
            if (entry === null) return;
        }
        if (entry.status === "indexing") {
            await index(entry);
            if ((await liveEntry(entryId)) === null) return;
            await embedMissing(entry.id);
            await updateEntry(entryId, { status: "ready" });
        }
    } catch {
        await updateEntry(entryId, {
            status: "failed",
            statusDetail: "Oncesaid couldn't finish saving the words for this one.",
        });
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
        if ((await liveEntry(entryId)) === null) return;
        await updateEntry(entryId, { status: "transcribing", statusDetail: null });
        await ingestNow(entryId, {});
    });
}

/** Fills in embeddings the journal is missing, after earlier ingests ran without the model. */
export function reindex(): Promise<number> {
    return enqueue(() => embedMissing());
}
