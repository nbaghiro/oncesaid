import { clipRange } from "@oncesaid/core/playback";
import type { Word } from "@oncesaid/core/words";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { Clipper, type ClipFrame } from "../modules/clip/clip.ts";
import { absolute, clipsDirectory, pathOf } from "./journal-files.ts";

/** One moment as a file to send: a captioned video, or the audio alone. */

export type ClipPlan = {
    /** The words in the clip, already cut to at most 30 seconds. */
    words: Word[];
    start: number;
    end: number;
    /** One caption card per step: `current` is the word lit at `start` seconds into the clip. */
    steps: { current: number; start: number }[];
};

/** Words closer together than this share one card, which keeps the frame count down. */
const STEP_GAP = 0.18;

export function clipPlan(words: readonly Word[], first: number, last: number): ClipPlan | null {
    if (first < 0 || last < first || first >= words.length) return null;
    const range = clipRange(words, first, Math.min(last, words.length - 1));
    const inClip = words.slice(first, last + 1).filter((word) => word.end <= range.end + 1e-6);
    if (inClip.length === 0) return null;
    const steps: ClipPlan["steps"] = [{ current: -1, start: 0 }];
    inClip.forEach((word, index) => {
        const at = Math.max(0, word.start - range.start);
        const previous = steps[steps.length - 1];
        if (previous && at - previous.start < STEP_GAP) {
            previous.current = index;
        } else {
            steps.push({ current: index, start: at });
        }
    });
    return { words: inClip, start: range.start, end: range.end, steps };
}

function stamp(): string {
    return `${Date.now().toString(36)}`;
}

/**
 * Renders each step's card through `capture` (which returns a PNG's `file://` URI), then writes
 * the video. The cards are deleted once the video exists or the export fails.
 */
export async function makeVideo(input: {
    audioPath: string;
    plan: ClipPlan;
    capture: (step: number) => Promise<string>;
    onProgress: (fraction: number) => void;
}): Promise<string> {
    const { plan } = input;
    const cards: string[] = [];
    try {
        const frames: ClipFrame[] = [];
        for (let index = 0; index < plan.steps.length; index++) {
            const step = plan.steps[index];
            if (step === undefined) continue;
            const uri = await input.capture(index);
            cards.push(uri);
            frames.push({ image: pathOf(uri), start: step.start });
            input.onProgress((0.6 * (index + 1)) / plan.steps.length);
        }
        const output = `${pathOf(clipsDirectory().uri)}/moment-${stamp()}.mp4`;
        const subscription = Clipper.addListener("progress", (event) => {
            if (event.output === output) input.onProgress(0.6 + 0.4 * event.fraction);
        });
        try {
            const clip = await Clipper.exportVideo({
                audioFile: absolute(input.audioPath),
                start: plan.start,
                end: plan.end,
                frames,
                output,
            });
            return clip.file;
        } finally {
            subscription.remove();
        }
    } finally {
        for (const uri of cards) deleteQuietly(uri);
    }
}

export async function makeAudio(audioPath: string, plan: ClipPlan): Promise<string> {
    const clip = await Clipper.trimAudio({
        audioFile: absolute(audioPath),
        start: plan.start,
        end: plan.end,
        output: `${pathOf(clipsDirectory().uri)}/moment-${stamp()}.m4a`,
    });
    return clip.file;
}

/** Opens the share sheet for a clip, then deletes the clip whatever the person chose. */
export async function sendClip(path: string, kind: "video" | "audio"): Promise<void> {
    const file = new File(`file://${path}`);
    try {
        await Sharing.shareAsync(file.uri, {
            mimeType: kind === "video" ? "video/mp4" : "audio/mp4",
            UTI: kind === "video" ? "public.mpeg-4" : "public.mpeg-4-audio",
            dialogTitle: "Send clip",
        });
    } finally {
        deleteQuietly(file.uri);
    }
}

function deleteQuietly(uri: string): void {
    try {
        const file = new File(uri);
        if (file.exists) file.delete();
    } catch {
        // A leftover file in Caches is cleared by the system; it isn't worth an error.
    }
}

/** Error text from the clip module, or a general sentence when there's nothing readable. */
export function clipErrorMessage(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    // Only the clip module's own sentences are written to be shown; anything else is generic.
    const caused = text.includes("Caused by:") ? text.split("Caused by:").pop()?.trim() : "";
    return caused && caused.length > 0 ? caused : "The clip couldn't be made. Please try again.";
}
