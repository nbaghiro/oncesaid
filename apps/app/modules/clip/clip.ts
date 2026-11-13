import { NativeModule, requireNativeModule } from "expo";

/**
 * Turns one moment into a file to share: a portrait video of rendered caption cards over the
 * trimmed audio, or the trimmed audio alone. iOS only. The contract is in `.docs/plan-v1.md`.
 */

/** A card image rendered by the app, shown from `start` until the next frame (or the end). */
export type ClipFrame = {
    /** Absolute path of a PNG, 1080 by 1920 pixels. */
    image: string;
    /** Seconds from the start of the clip. The first frame starts at 0. */
    start: number;
};

export type VideoOptions = {
    audioFile: string;
    /** Seconds in the source audio, clamped to its length. At most 30 seconds apart. */
    start: number;
    end: number;
    frames: ClipFrame[];
    /**
     * Absolute path of the `.mp4` to write. An existing file is replaced and missing folders are
     * made. A failed export leaves no file behind.
     */
    output: string;
};

export type AudioOptions = {
    audioFile: string;
    start: number;
    end: number;
    /** Absolute path of the `.m4a` to write. */
    output: string;
};

export type ClipFile = {
    /** Absolute path of the written file. */
    file: string;
    /** Seconds, read back from the written file. */
    duration: number;
};

export type ClipEvents = {
    progress: (event: { output: string; fraction: number }) => void;
};

declare class ClipNative extends NativeModule<ClipEvents> {
    exportVideo(options: VideoOptions): Promise<ClipFile>;
    trimAudio(options: AudioOptions): Promise<ClipFile>;
    /**
     * Development builds only (rejects in release): writes `tones.m4a` (a new pitch each second)
     * and numbered 1080 by 1920 cards into `directory`, for `clip-harness.ts`.
     */
    makeTestMedia(
        directory: string,
        seconds: number,
        cards: number,
    ): Promise<{ audioFile: string; frames: string[] }>;
}

export const Clipper = requireNativeModule<ClipNative>("OncesaidClip");
