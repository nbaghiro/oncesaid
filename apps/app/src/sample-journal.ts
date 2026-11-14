import { Asset } from "expo-asset";
import { File } from "expo-file-system";

import type { Transcript } from "../modules/transcribe/transcribe.ts";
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

type Fixture = {
    audio: number;
    peaks: number;
    transcript: Omit<Transcript, "model"> & { model: string };
};

const FILES: Record<string, Fixture> = {
    garden: {
        audio: require("../fixtures/audio/garden.m4a"),
        peaks: require("../fixtures/peaks/garden.bin"),
        transcript: require("../fixtures/transcripts/garden.json"),
    },
    lake: {
        audio: require("../fixtures/audio/lake.m4a"),
        peaks: require("../fixtures/peaks/lake.bin"),
        transcript: require("../fixtures/transcripts/lake.json"),
    },
    pancakes: {
        audio: require("../fixtures/audio/pancakes.m4a"),
        peaks: require("../fixtures/peaks/pancakes.bin"),
        transcript: require("../fixtures/transcripts/pancakes.json"),
    },
    studio: {
        audio: require("../fixtures/audio/studio.m4a"),
        peaks: require("../fixtures/peaks/studio.bin"),
        transcript: require("../fixtures/transcripts/studio.json"),
    },
    running: {
        audio: require("../fixtures/audio/running.m4a"),
        peaks: require("../fixtures/peaks/running.bin"),
        transcript: require("../fixtures/transcripts/running.json"),
    },
    sister: {
        audio: require("../fixtures/audio/sister.m4a"),
        peaks: require("../fixtures/peaks/sister.bin"),
        transcript: require("../fixtures/transcripts/sister.json"),
    },
    sleep: {
        audio: require("../fixtures/audio/sleep.m4a"),
        peaks: require("../fixtures/peaks/sleep.bin"),
        transcript: require("../fixtures/transcripts/sleep.json"),
    },
    beans: {
        audio: require("../fixtures/audio/beans.m4a"),
        peaks: require("../fixtures/peaks/beans.bin"),
        transcript: require("../fixtures/transcripts/beans.json"),
    },
    tomatoes: {
        audio: require("../fixtures/audio/tomatoes.m4a"),
        peaks: require("../fixtures/peaks/tomatoes.bin"),
        transcript: require("../fixtures/transcripts/tomatoes.json"),
    },
    lisbon: {
        audio: require("../fixtures/audio/lisbon.m4a"),
        peaks: require("../fixtures/peaks/lisbon.bin"),
        transcript: require("../fixtures/transcripts/lisbon.json"),
    },
    market: {
        audio: require("../fixtures/audio/market.m4a"),
        peaks: require("../fixtures/peaks/market.bin"),
        transcript: require("../fixtures/transcripts/market.json"),
    },
    trail: {
        audio: require("../fixtures/audio/trail.m4a"),
        peaks: require("../fixtures/peaks/trail.bin"),
        transcript: require("../fixtures/transcripts/trail.json"),
    },
    trains: {
        audio: require("../fixtures/audio/trains.m4a"),
        peaks: require("../fixtures/peaks/trains.bin"),
        transcript: require("../fixtures/transcripts/trains.json"),
    },
    pitch: {
        audio: require("../fixtures/audio/pitch.m4a"),
        peaks: require("../fixtures/peaks/pitch.bin"),
        transcript: require("../fixtures/transcripts/pitch.json"),
    },
    blackberries: {
        audio: require("../fixtures/audio/blackberries.m4a"),
        peaks: require("../fixtures/peaks/blackberries.bin"),
        transcript: require("../fixtures/transcripts/blackberries.json"),
    },
};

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
        const fixture = FILES[item.name];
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
