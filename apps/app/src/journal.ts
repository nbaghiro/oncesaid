import { firstLine } from "@oncesaid/core/transcript";
import type { Word } from "@oncesaid/core/words";
import { countByDay } from "@oncesaid/core/year";
import { useEffect, useState, useSyncExternalStore } from "react";

import { checkpoint, database, writeTransaction } from "./database.ts";
import { newId } from "./ids.ts";
import { audioPath, deleteEntryFiles, peaksPath } from "./journal-files.ts";

/** Reads and writes for entries and kept moments, and hooks that refresh when the journal changes. */

export type EntryStatus = "recording" | "transcribing" | "indexing" | "ready" | "failed";

export type Entry = {
    id: string;
    createdAt: number;
    updatedAt: number;
    deletedAt: number | null;
    duration: number;
    status: EntryStatus;
    statusDetail: string | null;
    title: string | null;
    locale: string;
    transcriber: string | null;
    words: Word[];
    transcript: string;
    audioPath: string;
    peaksPath: string;
};

/** An entry without its words, for lists. `line` is the title or the transcript's first line. */
export type EntrySummary = Omit<Entry, "words" | "transcript"> & { line: string };

export type KeptMoment = {
    id: string;
    createdAt: number;
    updatedAt: number;
    deletedAt: number | null;
    entryId: string;
    firstWord: number;
    lastWord: number;
    start: number;
    end: number;
    text: string;
};

type EntryRow = {
    id: string;
    created_at: number;
    updated_at: number;
    deleted_at: number | null;
    duration: number;
    status: EntryStatus;
    status_detail: string | null;
    title: string | null;
    locale: string;
    transcriber: string | null;
    audio_path: string;
    peaks_path: string;
};

type KeptRow = {
    id: string;
    created_at: number;
    updated_at: number;
    deleted_at: number | null;
    entry_id: string;
    first_word: number;
    last_word: number;
    start: number;
    end: number;
    text: string;
};

const ENTRY_COLUMNS =
    "id, created_at, updated_at, deleted_at, duration, status, status_detail, title, locale, " +
    "transcriber, audio_path, peaks_path";

function fromRow(row: EntryRow): Omit<Entry, "words" | "transcript"> {
    return {
        id: row.id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        duration: row.duration,
        status: row.status,
        statusDetail: row.status_detail,
        title: row.title,
        locale: row.locale,
        transcriber: row.transcriber,
        audioPath: row.audio_path,
        peaksPath: row.peaks_path,
    };
}

function keptFromRow(row: KeptRow): KeptMoment {
    return {
        id: row.id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        entryId: row.entry_id,
        firstWord: row.first_word,
        lastWord: row.last_word,
        start: row.start,
        end: row.end,
        text: row.text,
    };
}

export function parseWords(json: string): Word[] {
    try {
        const parsed: unknown = JSON.parse(json);
        return Array.isArray(parsed) ? (parsed as Word[]) : [];
    } catch {
        return [];
    }
}

/** The title, or the first line of what was said. Empty when no words were picked up. */
export function lineOf(title: string | null, opening: string): string {
    if (title) return title;
    const words = opening
        .split(/\s+/)
        .filter((text) => text.length > 0)
        .map((text) => ({ text, start: 0, end: 0 }));
    return firstLine(words);
}

let version = 0;
const listeners = new Set<() => void>();

/** Tells every journal hook to read again. Called after any write. */
export function journalChanged(): void {
    version += 1;
    for (const listener of listeners) listener();
}

/** Calls `listener` after every write to the journal. */
export function onJournalChange(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function useJournalVersion(): number {
    return useSyncExternalStore(onJournalChange, () => version);
}

export async function insertEntry(entry: {
    id: string;
    createdAt: number;
    locale: string;
    status: EntryStatus;
    duration?: number;
}): Promise<void> {
    const db = await database();
    await db.runAsync(
        `INSERT INTO entries (id, created_at, updated_at, duration, status, locale, audio_path, peaks_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        entry.id,
        entry.createdAt,
        Date.now(),
        entry.duration ?? 0,
        entry.status,
        entry.locale,
        audioPath(entry.id),
        peaksPath(entry.id),
    );
    journalChanged();
}

export type EntryPatch = Partial<{
    duration: number;
    status: EntryStatus;
    statusDetail: string | null;
    title: string | null;
    locale: string;
    transcriber: string | null;
    words: Word[];
    transcript: string;
}>;

const PATCH_COLUMNS: Record<keyof EntryPatch, string> = {
    duration: "duration",
    status: "status",
    statusDetail: "status_detail",
    title: "title",
    locale: "locale",
    transcriber: "transcriber",
    words: "words",
    transcript: "transcript",
};

/** Writes to a live entry. A deleted entry is left as its tombstone, so late writes can't refill it. */
export async function updateEntry(id: string, patch: EntryPatch): Promise<void> {
    const keys = (Object.keys(patch) as (keyof EntryPatch)[]).filter(
        (key) => patch[key] !== undefined,
    );
    if (keys.length === 0) return;
    const values = keys.map((key) => {
        const value = patch[key];
        return key === "words" ? JSON.stringify(value) : (value as string | number | null);
    });
    const db = await database();
    await db.runAsync(
        `UPDATE entries SET ${keys.map((key) => `${PATCH_COLUMNS[key]} = ?`).join(", ")},
         updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        ...values,
        Date.now(),
        id,
    );
    journalChanged();
}

export async function getEntry(id: string): Promise<Entry | null> {
    const db = await database();
    const row = await db.getFirstAsync<EntryRow & { words: string; transcript: string }>(
        `SELECT ${ENTRY_COLUMNS}, words, transcript FROM entries WHERE id = ?`,
        id,
    );
    if (row === null) return null;
    return { ...fromRow(row), words: parseWords(row.words), transcript: row.transcript };
}

/** Live entries, newest first. */
export async function listEntries(): Promise<EntrySummary[]> {
    const db = await database();
    const rows = await db.getAllAsync<EntryRow & { opening: string }>(
        `SELECT ${ENTRY_COLUMNS}, substr(transcript, 1, 400) AS opening FROM entries
         WHERE deleted_at IS NULL ORDER BY created_at DESC`,
    );
    return rows.map((row) => ({ ...fromRow(row), line: lineOf(row.title, row.opening) }));
}

/** Every entry, deleted ones too, for the dev tools and export. */
export async function listAllEntries(): Promise<Entry[]> {
    const db = await database();
    const rows = await db.getAllAsync<EntryRow & { words: string; transcript: string }>(
        `SELECT ${ENTRY_COLUMNS}, words, transcript FROM entries ORDER BY created_at`,
    );
    return rows.map((row) => ({
        ...fromRow(row),
        words: parseWords(row.words),
        transcript: row.transcript,
    }));
}

/** Entries the ingest pipeline hasn't finished, oldest first. */
export async function unfinishedEntries(): Promise<EntrySummary[]> {
    const db = await database();
    const rows = await db.getAllAsync<EntryRow>(
        `SELECT ${ENTRY_COLUMNS} FROM entries
         WHERE deleted_at IS NULL AND status IN ('recording', 'transcribing', 'indexing')
         ORDER BY created_at`,
    );
    return rows.map((row) => ({ ...fromRow(row), line: "" }));
}

/**
 * Deletes an entry: its audio, words and derived search rows go, and the row stays as a
 * tombstone with `deleted_at` so a later sync knows it was deleted. Kept moments of it are
 * tombstoned the same way, without their quoted text.
 */
export async function deleteEntry(id: string): Promise<void> {
    const now = Date.now();
    await writeTransaction(async (txn) => {
        await txn.runAsync(
            "DELETE FROM embeddings WHERE moment_id IN (SELECT id FROM moments WHERE entry_id = ?)",
            id,
        );
        await txn.runAsync("DELETE FROM moments WHERE entry_id = ?", id);
        await txn.runAsync(
            `UPDATE entries SET deleted_at = ?, updated_at = ?, words = '[]', transcript = ''
             WHERE id = ?`,
            now,
            now,
            id,
        );
        await txn.runAsync(
            `UPDATE kept_moments SET deleted_at = coalesce(deleted_at, ?), updated_at = ?, text = ''
             WHERE entry_id = ?`,
            now,
            now,
            id,
        );
    });
    deleteEntryFiles(id);
    journalChanged();
    await checkpoint().catch(() => undefined);
}

/** Removes an entry that never recorded anything, row and folder, leaving no tombstone. */
export async function discardEntry(id: string): Promise<void> {
    const db = await database();
    await db.runAsync("DELETE FROM entries WHERE id = ?", id);
    deleteEntryFiles(id);
    journalChanged();
}

/** Every entry, kept moment, search row and file. Settings are cleared by the caller. */
export async function clearJournal(): Promise<void> {
    await writeTransaction(async (txn) => {
        await txn.execAsync(
            "DELETE FROM kept_moments; DELETE FROM embeddings; DELETE FROM moments; DELETE FROM entries; " +
                "DELETE FROM backup_outbox; DELETE FROM backup_copies;",
        );
    });
    journalChanged();
    await checkpoint().catch(() => undefined);
}

/** The count of live entries and when the first was made, for the Days kicker. */
export async function entryStats(): Promise<{ count: number; firstAt: number | null }> {
    const db = await database();
    const row = await db.getFirstAsync<{ count: number; first_at: number | null }>(
        "SELECT count(*) AS count, min(created_at) AS first_at FROM entries WHERE deleted_at IS NULL",
    );
    return { count: row?.count ?? 0, firstAt: row?.first_at ?? null };
}

/** How many live entries each local day ("2026-11-13") has. */
export async function entryCounts(timeZone?: string): Promise<Map<string, number>> {
    const db = await database();
    const rows = await db.getAllAsync<{ created_at: number }>(
        "SELECT created_at FROM entries WHERE deleted_at IS NULL",
    );
    return countByDay(
        rows.map((row) => row.created_at),
        timeZone,
    );
}

export async function keepMoment(moment: {
    entryId: string;
    firstWord: number;
    lastWord: number;
    start: number;
    end: number;
    text: string;
}): Promise<KeptMoment> {
    const existing = await findKept(moment.entryId, moment.firstWord, moment.lastWord);
    if (existing) return existing;
    const now = Date.now();
    const kept: KeptMoment = {
        id: newId(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        ...moment,
    };
    const db = await database();
    await db.runAsync(
        `INSERT INTO kept_moments (id, created_at, updated_at, entry_id, first_word, last_word, start, end, text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        kept.id,
        now,
        now,
        kept.entryId,
        kept.firstWord,
        kept.lastWord,
        kept.start,
        kept.end,
        kept.text,
    );
    journalChanged();
    return kept;
}

/** Tombstones a kept moment and drops its quoted text. */
export async function unkeepMoment(id: string): Promise<void> {
    const db = await database();
    const now = Date.now();
    await db.runAsync(
        "UPDATE kept_moments SET deleted_at = ?, updated_at = ?, text = '' WHERE id = ?",
        now,
        now,
        id,
    );
    journalChanged();
}

export async function findKept(
    entryId: string,
    firstWord: number,
    lastWord: number,
): Promise<KeptMoment | null> {
    const db = await database();
    const row = await db.getFirstAsync<KeptRow>(
        `SELECT * FROM kept_moments WHERE entry_id = ? AND first_word = ? AND last_word = ?
         AND deleted_at IS NULL`,
        entryId,
        firstWord,
        lastWord,
    );
    return row ? keptFromRow(row) : null;
}

/** Kept moments of live entries, newest first. */
export async function listKept(): Promise<KeptMoment[]> {
    const db = await database();
    const rows = await db.getAllAsync<KeptRow>(
        `SELECT k.* FROM kept_moments k JOIN entries e ON e.id = k.entry_id
         WHERE k.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY k.created_at DESC`,
    );
    return rows.map(keptFromRow);
}

/** An entry's live kept moments, for its backup record. */
export async function keptOf(entryId: string): Promise<KeptMoment[]> {
    const db = await database();
    const rows = await db.getAllAsync<KeptRow>(
        "SELECT * FROM kept_moments WHERE entry_id = ? AND deleted_at IS NULL",
        entryId,
    );
    return rows.map(keptFromRow);
}

/**
 * Writes an entry brought back from the backup, with its kept moments, in one transaction. Its
 * files are already in place. It arrives ready to index, so ingest only rebuilds its moments.
 */
export async function restoreEntry(entry: {
    id: string;
    createdAt: number;
    duration: number;
    locale: string;
    title: string | null;
    transcriber: string | null;
    words: Word[];
    transcript: string;
    kept: readonly Omit<KeptMoment, "updatedAt" | "deletedAt" | "entryId">[];
}): Promise<void> {
    const now = Date.now();
    await writeTransaction(async (txn) => {
        await txn.runAsync(
            `INSERT INTO entries (id, created_at, updated_at, duration, status, title, locale,
             transcriber, words, transcript, audio_path, peaks_path)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            entry.id,
            entry.createdAt,
            now,
            entry.duration,
            entry.words.length > 0 ? "indexing" : "ready",
            entry.title,
            entry.locale,
            entry.transcriber,
            JSON.stringify(entry.words),
            entry.transcript,
            audioPath(entry.id),
            peaksPath(entry.id),
        );
        for (const kept of entry.kept) {
            await txn.runAsync(
                `INSERT INTO kept_moments (id, created_at, updated_at, entry_id, first_word, last_word, start, end, text)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                kept.id,
                kept.createdAt,
                now,
                entry.id,
                kept.firstWord,
                kept.lastWord,
                kept.start,
                kept.end,
                kept.text,
            );
        }
    });
    journalChanged();
}

/** Every kept moment, deleted ones too, for export. */
export async function listAllKept(): Promise<KeptMoment[]> {
    const db = await database();
    const rows = await db.getAllAsync<KeptRow>("SELECT * FROM kept_moments ORDER BY created_at");
    return rows.map(keptFromRow);
}

function useQuery<T>(load: () => Promise<T>, key: string): T | undefined {
    const changes = useJournalVersion();
    const [value, setValue] = useState<{ key: string; value: T } | undefined>(undefined);
    useEffect(() => {
        let live = true;
        load()
            .then((next) => {
                if (live) setValue({ key, value: next });
            })
            .catch(() => {
                if (live) setValue(undefined);
            });
        return () => {
            live = false;
        };
        // load is recreated each render; key and changes say when to read again.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, changes]);
    return value?.key === key ? value.value : undefined;
}

/** Live entries, newest first. Undefined while loading. */
export function useEntries(): EntrySummary[] | undefined {
    return useQuery(listEntries, "entries");
}

/** One entry with its words. Null when it doesn't exist; undefined while loading. */
export function useEntry(id: string): Entry | null | undefined {
    return useQuery(() => getEntry(id), `entry:${id}`);
}

export function useKept(): KeptMoment[] | undefined {
    return useQuery(listKept, "kept");
}

/** The kept moment for this range of an entry, or null. */
export function useKeptMoment(
    entryId: string,
    firstWord: number,
    lastWord: number,
): KeptMoment | null | undefined {
    return useQuery(
        () => findKept(entryId, firstWord, lastWord),
        `kept:${entryId}:${firstWord}:${lastWord}`,
    );
}

export function useEntryCounts(): Map<string, number> | undefined {
    return useQuery(() => entryCounts(), "days");
}

export function useEntryStats(): { count: number; firstAt: number | null } | undefined {
    return useQuery(entryStats, "stats");
}
