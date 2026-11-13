import { Paths } from "expo-file-system";

import { Clipper } from "./clip";

/**
 * Development builds only. Exercises both exports on the simulator and reports what came out,
 * for the dev tools and the merge step. Without `audioFile` it makes its own tone track and
 * numbered cards; with one (an entry's `audio.m4a`) it clips that instead.
 */

export type ClipHarnessReport = {
    video: { file: string; duration: number; ms: number; progressEvents: number };
    audio: { file: string; duration: number; ms: number };
    /** Each failure case and the message it rejected with, or "resolved" if it didn't reject. */
    errors: Record<string, string>;
    ok: boolean;
};

function plainPath(uri: string): string {
    return decodeURI(uri.replace(/^file:\/\//, "")).replace(/\/$/, "");
}

async function rejection(run: () => Promise<unknown>): Promise<string> {
    try {
        await run();
        return "resolved";
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

export async function runClipHarness(audioFile?: string): Promise<ClipHarnessReport> {
    const folder = `${plainPath(Paths.cache.uri)}/clips/harness`;
    const media = await Clipper.makeTestMedia(folder, 12, 4);
    const source = audioFile ?? media.audioFile;
    const frames = media.frames.map((image, index) => ({ image, start: index * 1.5 }));

    let progressEvents = 0;
    const videoOutput = `${folder}/clip.mp4`;
    const subscription = Clipper.addListener("progress", (event) => {
        if (event.output === videoOutput) {
            progressEvents += 1;
        }
    });

    try {
        let started = Date.now();
        const video = await Clipper.exportVideo({
            audioFile: source,
            start: 2,
            end: 8,
            frames,
            output: videoOutput,
        });
        const videoMs = Date.now() - started;

        started = Date.now();
        const audio = await Clipper.trimAudio({
            audioFile: source,
            start: 3,
            end: 9.5,
            output: `${folder}/clip.m4a`,
        });
        const audioMs = Date.now() - started;

        const errors = {
            missingAudio: await rejection(() =>
                Clipper.trimAudio({
                    audioFile: `${folder}/missing.m4a`,
                    start: 0,
                    end: 5,
                    output: `${folder}/x.m4a`,
                }),
            ),
            pastTheEnd: await rejection(() =>
                Clipper.trimAudio({
                    audioFile: source,
                    start: 600,
                    end: 605,
                    output: `${folder}/x.m4a`,
                }),
            ),
            missingCard: await rejection(() =>
                Clipper.exportVideo({
                    audioFile: source,
                    start: 0,
                    end: 4,
                    frames: [{ image: `${folder}/missing.png`, start: 0 }],
                    output: `${folder}/x.mp4`,
                }),
            ),
            noCards: await rejection(() =>
                Clipper.exportVideo({
                    audioFile: source,
                    start: 0,
                    end: 4,
                    frames: [],
                    output: `${folder}/x.mp4`,
                }),
            ),
        };

        const ok =
            Math.abs(video.duration - 6) < 0.1 &&
            Math.abs(audio.duration - 6.5) < 0.1 &&
            Object.values(errors).every((message) => message !== "resolved");

        return {
            video: { ...video, ms: videoMs, progressEvents },
            audio: { ...audio, ms: audioMs },
            errors,
            ok,
        };
    } finally {
        subscription.remove();
    }
}
