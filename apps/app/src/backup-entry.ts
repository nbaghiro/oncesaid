import { fromBase64, toBase64 } from "@oncesaid/core/base64";
import type { BackupRecord } from "@oncesaid/core/backup-record";
import { File } from "expo-file-system";

import { enqueue, ingest } from "./ingest.ts";
import { keptOf, restoreEntry, type Entry } from "./journal.ts";
import { entryDirectory, journalFile } from "./journal-files.ts";

/** Between an entry on the phone and its backup record: building one, and writing one back. */

export async function recordOf(entry: Entry): Promise<BackupRecord> {
    const peaks = journalFile(entry.peaksPath);
    const kept = await keptOf(entry.id);
    return {
        id: entry.id,
        createdAt: entry.createdAt,
        duration: entry.duration,
        locale: entry.locale,
        title: entry.title,
        transcriber: entry.transcriber,
        words: entry.words,
        transcript: entry.transcript,
        peaks: peaks.exists ? toBase64(await peaks.bytes()) : "",
        kept: kept.map((moment) => ({
            id: moment.id,
            createdAt: moment.createdAt,
            firstWord: moment.firstWord,
            lastWord: moment.lastWord,
            start: moment.start,
            end: moment.end,
            text: moment.text,
        })),
    };
}

/** The entry's audio, or null when the recording left none. */
export async function audioOf(entry: Entry): Promise<Uint8Array | null> {
    const audio = journalFile(entry.audioPath);
    return audio.exists ? audio.bytes() : null;
}

/** Writes an opened record and its audio into the journal, then rebuilds its search moments. */
export async function writeRestored(record: BackupRecord, audio: Uint8Array | null): Promise<void> {
    const folder = entryDirectory(record.id);
    folder.create({ intermediates: true, idempotent: true });
    if (audio !== null) await new File(folder, "audio.m4a").write(audio);
    if (record.peaks !== "") await new File(folder, "peaks.bin").write(fromBase64(record.peaks));
    await enqueue(() => restoreEntry(record));
    ingest(record.id).catch(() => undefined);
}
