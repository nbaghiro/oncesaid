import { Asset } from "expo-asset";
import { File } from "expo-file-system";

import { SAMPLE_FILES } from "../fixtures/sample-files.ts";
import sample from "../fixtures/sample-journal.json";
import { newId } from "./ids.ts";
import { ingest } from "./ingest.ts";
import { insertEntry } from "./journal.ts";
import { entryDirectory } from "./journal-files.ts";

/**
 * Development builds only, imported dynamically behind `__DEV__` so production bundles leave the
 * fixtures out. Copies each fixture's audio and peaks into a new entry and runs ingest, which tries
 * real transcription first and falls back to the stored transcript (`transcriber: "fixture"`).
 */

const DAY = 86_400_000;

async function copyAsset(module: number, to: File): Promise<void> {
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    const from = asset.localUri ?? asset.uri;
    if (to.exists) to.delete();
    new File(from).copySync(to);
}

function recordedAt(daysAgo: number, time: string): number {
    const [hours, minutes] = time.split(":").map(Number);
    const day = new Date(Date.now() - daysAgo * DAY);
    day.setHours(hours ?? 12, minutes ?? 0, 0, 0);
    return day.getTime();
}

export type SampleReport = { entryIds: string[] };

export async function loadSampleJournal(onEntry?: (name: string) => void): Promise<SampleReport> {
    const entryIds: string[] = [];
    for (const item of sample.entries) {
        const fixture = SAMPLE_FILES[item.name];
        if (fixture === undefined) continue;
        const createdAt = recordedAt(item.daysAgo, item.time);
        const id = newId(createdAt);
        const folder = entryDirectory(id);
        folder.create({ intermediates: true, idempotent: true });
        await copyAsset(fixture.audio, new File(folder, "audio.m4a"));
        const peaks = new File(folder, "peaks.bin");
        await copyAsset(fixture.peaks, peaks);
        await insertEntry({
            id,
            createdAt,
            locale: fixture.transcript.locale,
            status: "transcribing",
            duration: (new File(folder, "peaks.bin").info().size ?? 0) / 50,
        });
        entryIds.push(id);
        onEntry?.(item.name);
        await ingest(id, { fallback: { ...fixture.transcript, model: "fixture" } });
    }
    return { entryIds };
}
