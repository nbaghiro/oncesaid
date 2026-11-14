import { NativeModule, requireNativeModule } from "expo";

/**
 * One microphone stream feeding the entry's audio (written in crash-safe segments), the loudness
 * peaks for the pen line and, through a native tap, the live transcriber. iOS only.
 * The contract is in `.docs/plan-v1.md`.
 */

export type Permission = "granted" | "denied" | "undetermined";

export type RecordState = "idle" | "recording" | "paused" | "stopping";

export type StartOptions = {
    entryId: string;
    /** Absolute path of the entry's folder, which the recorder creates if it is missing. */
    directory: string;
    /** Wall-clock start in milliseconds since 1970, written to the folder's manifest. */
    startedAt: number;
    /** Recording stops itself at this many seconds of audio. */
    maxSeconds: number;
    /** A `limit` event with `kind: "notice"` fires once at this many seconds. */
    noticeSeconds: number;
};

export type Recording = {
    entryId: string;
    /** Absolute path of the joined `audio.m4a`. */
    audioFile: string;
    /** Absolute path of `peaks.bin`: one byte (0 to 255) for each 20 ms of audio. */
    peaksFile: string;
    /** Seconds of audio, excluding paused time. */
    duration: number;
    startedAt: number;
    endedBy: "user" | "limit" | "recovered";
};

export type Unfinished = {
    entryId: string;
    directory: string;
    startedAt: number;
    /** Seconds of audio in the segments that were closed before the app stopped. */
    duration: number;
    segments: number;
};

export type RecordStatus = {
    state: RecordState;
    elapsed: number;
    entryId?: string;
};

/**
 * `call` when CallKit shows a call in progress. iOS doesn't say when Siri took the microphone, so
 * Siri arrives as `otherAudio`. `storage` means a segment couldn't be written (the phone is full);
 * it comes with `canResume: false`, and the screen should offer Finish only.
 */
export type InterruptionReason = "call" | "siri" | "otherAudio" | "mediaReset" | "storage";

export type RecordEvents = {
    /** About 10 times a second: the newest peaks (0 to 1, 50 a second) since the last event. */
    level: (event: { peaks: number[]; level: number }) => void;
    /** About 4 times a second: seconds of audio so far. */
    elapsed: (event: { seconds: number }) => void;
    state: (event: { state: RecordState }) => void;
    /** The system took the microphone. Recording is paused and the entry is kept. */
    interrupted: (event: {
        reason: InterruptionReason;
        seconds: number;
        canResume: boolean;
    }) => void;
    segmentWritten: (event: { index: number; file: string; seconds: number }) => void;
    /** `notice` at `noticeSeconds`; `reached` when the cap stopped the recording. */
    limit: (event: { kind: "notice" | "reached"; seconds: number }) => void;
    /** The input changed, for example AirPods taken out. Recording carries on. */
    route: (event: { input: string }) => void;
    /** After every stop, including the one the cap makes. */
    stopped: (event: Recording) => void;
    /**
     * Joining failed after a stop, including one the cap made. The segments are kept, and
     * `findUnfinished` reports the entry on the next launch. `message` can be shown as it is.
     */
    stopFailed: (event: { entryId: string; message: string }) => void;
};

declare class RecordNative extends NativeModule<RecordEvents> {
    getPermission(): Promise<Permission>;
    requestPermission(): Promise<Permission>;
    start(options: StartOptions): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    /**
     * Joins the segments into `audio.m4a`. Called while the cap is already stopping, it waits for
     * and returns that recording. If joining fails, it rejects and keeps the segments, and
     * `findUnfinished` reports the entry on the next launch.
     */
    stop(): Promise<Recording>;
    /** Stops without keeping anything and deletes the entry's folder. */
    discard(): Promise<void>;
    getStatus(): RecordStatus;
    /**
     * Entry folders under `root` whose recording never finished, oldest first. The entry being
     * recorded right now is left out.
     */
    findUnfinished(root: string): Promise<Unfinished[]>;
    /**
     * Joins an unfinished entry's segments into `audio.m4a` and sizes its peaks to match. Safe to
     * call again on a folder that already finished. When nothing in the folder can be read it
     * rejects with code `ERR_EMPTY` and marks the manifest `failed`, so the folder isn't
     * reported again. Any other rejection is worth trying on the next launch.
     */
    finishUnfinished(directory: string): Promise<Recording>;
}

export const Recorder = requireNativeModule<RecordNative>("OncesaidRecord");

/**
 * Expo wraps a rejected native call as "Calling the 'start' function has failed → Caused by: …".
 * This returns only the recorder's own sentence, which is written to be shown on screen.
 */
export function recordErrorMessage(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    return text.split("Caused by: ").pop()?.trim() ?? text;
}
