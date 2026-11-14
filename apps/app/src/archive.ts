import { audioName, exportManifest } from "@oncesaid/core/archive";
import { dayKey } from "@oncesaid/core/year";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";

import { listAllEntries, listAllKept } from "./journal.ts";
import { exportsDirectory, journalFile } from "./journal-files.ts";

/**
 * Export everything: a zip of every entry's audio, `journal.json` with the transcripts and word
 * times, and a short readme. Audio is read and written in chunks, so memory stays flat however
 * large the journal is. Audio is stored as it is (AAC is already compressed).
 */

const CHUNK = 256 * 1024;

const README = `Your Oncesaid journal

This archive holds everything you recorded in Oncesaid.

audio/
  One file for each entry, named by the date and time it was recorded and its id. The files
  are AAC audio (.m4a) and play in most music and video apps.

journal.json
  Every entry with its date, length, language and transcript. "words" lists each word with
  the second it starts and ends in the entry's audio. "kept" lists the moments you kept.

Deleted entries aren't included, and neither are entries still being recorded or saved, or
entries whose audio couldn't be saved.
`;

export type ExportProgress = { written: number; total: number };

export async function writeExport(onProgress?: (progress: ExportProgress) => void): Promise<File> {
    const now = Date.now();
    // The manifest lists exactly the entries whose audio goes into the zip.
    const audio = (await listAllEntries())
        .filter((entry) => entry.deletedAt === null && entry.status !== "recording")
        .map((entry) => ({ entry, file: journalFile(entry.audioPath) }))
        .filter((item) => item.file.exists);
    const entries = audio.map((item) => item.entry);
    const kept = await listAllKept();
    const manifest = exportManifest({
        exportedAt: now,
        app: Constants.expoConfig?.version ?? "0.0.0",
        entries,
        kept,
    });
    const journal = strToU8(JSON.stringify(manifest, null, 2));
    const total = audio.reduce((sum, item) => sum + (item.file.size ?? 0), 0) + journal.length;

    const output = new File(exportsDirectory(), `oncesaid-export-${dayKey(now)}.zip`);
    if (output.exists) output.delete();
    output.create();
    const handle = output.open();
    let written = 0;
    let failure: Error | null = null;
    let done!: () => void;
    const finished = new Promise<void>((resolve) => {
        done = resolve;
    });

    const zip = new Zip((error, chunk, final) => {
        if (error) {
            failure = error;
            done();
            return;
        }
        handle.writeBytesSync(chunk);
        if (final) done();
    });

    try {
        const readme = new ZipDeflate("README.txt", { level: 6 });
        zip.add(readme);
        readme.push(strToU8(README), true);

        const json = new ZipDeflate("journal.json", { level: 6 });
        zip.add(json);
        json.push(journal, true);
        written += journal.length;
        onProgress?.({ written, total });

        for (const { entry, file } of audio) {
            const stored = new ZipPassThrough(`audio/${audioName(entry)}`);
            stored.mtime = entry.createdAt;
            zip.add(stored);
            const reader = file.open();
            try {
                const size = file.size ?? 0;
                let read = 0;
                do {
                    const bytes = await reader.readBytes(Math.min(CHUNK, Math.max(size - read, 0)));
                    read += bytes.length;
                    written += bytes.length;
                    stored.push(bytes, read >= size || bytes.length === 0);
                    onProgress?.({ written, total });
                    if (bytes.length === 0) break;
                } while (read < size);
            } finally {
                reader.close();
            }
            if (failure) throw failure;
        }
        zip.end();
        await finished;
        if (failure) throw failure;
    } catch (error) {
        handle.close();
        if (output.exists) output.delete();
        throw error;
    }
    handle.close();
    return output;
}

/** Deletes old export zips, which only exist while the share sheet is open. */
export function clearExports(): void {
    for (const item of exportsDirectory().list()) item.delete();
}
