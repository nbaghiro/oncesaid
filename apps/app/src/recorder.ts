import { ENTRY_MAX_SECONDS, ENTRY_NOTICE_SECONDS } from "@oncesaid/core/limits";
import { appendFinal, liveText } from "@oncesaid/core/transcript";
import type { Word } from "@oncesaid/core/words";
import { useSyncExternalStore } from "react";

import {
    Recorder,
    recordErrorMessage,
    type InterruptionReason,
    type Recording,
} from "../modules/record/record.ts";
import { Transcriber, type Transcript } from "../modules/transcribe/transcribe.ts";
import { currentAccess } from "./access.ts";
import { newId } from "./ids.ts";
import { ingest } from "./ingest.ts";
import { discardEntry, insertEntry, updateEntry } from "./journal.ts";
import { absolute, entryFolder } from "./journal-files.ts";
import { journalLocale } from "./settings.ts";

/**
 * Drives one recording at a time: checks, the entry row, live transcription and the recorder,
 * then hands the finished recording to ingest. State lives outside React so a recording carries
 * on while the person moves between tabs.
 */

export type RecorderPhase = "idle" | "starting" | "recording" | "paused" | "saving";

export type RecorderState = {
    phase: RecorderPhase;
    entryId: string | null;
    elapsed: number;
    /** The newest peaks, 0 to 1, 50 a second, for the pen line as it draws. */
    peaks: number[];
    /** Smoothed loudness for the record button. */
    level: number;
    said: string;
    forming: string;
    /** True from 25 minutes until the entry ends. */
    nearLimit: boolean;
    /** The last entry ended because it reached 30 minutes. */
    reachedLimit: boolean;
    interruption: { reason: InterruptionReason; canResume: boolean } | null;
    /** A sentence to show when something went wrong. */
    error: string | null;
    /** The last finished entry, so Record can say it was saved. */
    savedEntryId: string | null;
};

export type StartResult = "started" | "paywall" | "microphone" | "busy" | "failed";

const PEAKS_KEPT = 400;

const IDLE: RecorderState = {
    phase: "idle",
    entryId: null,
    elapsed: 0,
    peaks: [],
    level: 0,
    said: "",
    forming: "",
    nearLimit: false,
    reachedLimit: false,
    interruption: null,
    error: null,
    savedEntryId: null,
};

let state: RecorderState = IDLE;
let finals: Word[] = [];
let volatile = "";
let live = false;
const listeners = new Set<() => void>();

function set(patch: Partial<RecorderState>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
}

function refreshText(): void {
    const text = liveText(finals, volatile);
    set({ said: text.said, forming: text.forming });
}

let subscribed = false;

function listen(): void {
    if (subscribed) return;
    subscribed = true;
    Recorder.addListener("level", (event) => {
        const peaks = [...state.peaks, ...event.peaks];
        set({ peaks: peaks.slice(-PEAKS_KEPT), level: event.level });
    });
    Recorder.addListener("elapsed", (event) => set({ elapsed: event.seconds }));
    Recorder.addListener("state", (event) => {
        if (event.state === "recording") set({ phase: "recording", interruption: null });
        if (event.state === "paused") set({ phase: "paused" });
        if (event.state === "stopping") set({ phase: "saving" });
    });
    Recorder.addListener("interrupted", (event) =>
        set({
            phase: "paused",
            interruption: { reason: event.reason, canResume: event.canResume },
        }),
    );
    Recorder.addListener("limit", (event) => {
        if (event.kind === "notice") set({ nearLimit: true });
        if (event.kind === "reached") set({ reachedLimit: true, phase: "saving" });
    });
    Recorder.addListener("stopped", (recording) => {
        finish(recording).catch(() => set({ ...IDLE, error: "This entry couldn't be saved." }));
    });
    Recorder.addListener("stopFailed", (event) => {
        if (state.entryId !== event.entryId) return;
        failStop(event.message).catch(() => undefined);
    });
    Transcriber.addListener("volatile", (event) => {
        volatile = event.text;
        refreshText();
    });
    Transcriber.addListener("final", (event) => {
        finals = appendFinal(finals, event.words);
        refreshText();
    });
}

/**
 * Runs once for each stopped recording, however it stopped. The duration is written before the
 * live transcript is awaited, so a kill while that finishes still leaves the right length.
 */
async function finish(recording: Recording): Promise<void> {
    await updateEntry(recording.entryId, {
        duration: recording.duration,
        status: "transcribing",
    });
    let transcript: Transcript | null = null;
    if (live) {
        live = false;
        transcript = await Transcriber.finishLive().catch(() => null);
    }
    set({
        ...IDLE,
        reachedLimit: recording.endedBy === "limit",
        savedEntryId: recording.entryId,
    });
    finals = [];
    volatile = "";
    await ingest(recording.entryId, { live: transcript });
}

/** Starts the language model download if the phone supports the language but lacks it. */
async function prepareLocale(locale: string): Promise<boolean> {
    try {
        const status = await Transcriber.localeStatus(locale);
        if (!status.supported) return false;
        if (!status.installed) {
            Transcriber.installLocale(status.resolved ?? locale).catch(() => undefined);
            return false;
        }
        return true;
    } catch {
        return false;
    }
}

/** The entry couldn't be joined. Its segments are kept for the next launch to finish. */
async function failStop(message: string): Promise<void> {
    if (state.phase === "idle") return;
    set({ ...IDLE, error: message });
    if (live) {
        live = false;
        await Transcriber.cancelLive().catch(() => undefined);
    }
}

export async function startRecording(): Promise<StartResult> {
    listen();
    if (state.phase !== "idle") return "busy";
    if (!currentAccess().canRecord) return "paywall";
    set({ ...IDLE, phase: "starting" });
    try {
        return await begin();
    } catch {
        const inserted = state.entryId;
        if (live) await Transcriber.cancelLive().catch(() => undefined);
        live = false;
        set({ ...IDLE, error: "Recording couldn't start just now. Please try again." });
        if (inserted) await discardEntry(inserted).catch(() => undefined);
        return "failed";
    }
}

async function begin(): Promise<StartResult> {
    let permission = await Recorder.getPermission();
    if (permission === "undetermined") permission = await Recorder.requestPermission();
    if (permission !== "granted") {
        set({
            ...IDLE,
            error: "Oncesaid needs the microphone to record. You can allow it in the Settings app.",
        });
        return "microphone";
    }

    const locale = journalLocale();
    const canTranscribe = await prepareLocale(locale);
    const entryId = newId();
    const startedAt = Date.now();
    await insertEntry({ id: entryId, createdAt: startedAt, locale, status: "recording" });
    set({ entryId });
    finals = [];
    volatile = "";
    live = false;
    if (canTranscribe) {
        try {
            await Transcriber.startLive({ entryId, locale });
            live = true;
        } catch {
            live = false;
        }
    }
    try {
        await Recorder.start({
            entryId,
            directory: absolute(entryFolder(entryId)),
            startedAt,
            maxSeconds: ENTRY_MAX_SECONDS,
            noticeSeconds: ENTRY_NOTICE_SECONDS,
        });
    } catch (error) {
        if (live) await Transcriber.cancelLive().catch(() => undefined);
        live = false;
        set({ ...IDLE, error: recordErrorMessage(error) });
        await discardEntry(entryId).catch(() => undefined);
        return "failed";
    }
    set({ phase: "recording", entryId });
    return "started";
}

/** Tap to finish. The `stopped` event does the rest. */
export async function stopRecording(): Promise<void> {
    if (state.phase !== "recording" && state.phase !== "paused") return;
    set({ phase: "saving" });
    try {
        await Recorder.stop();
    } catch (error) {
        // The native message already says the entry is kept and finished on the next launch.
        await failStop(recordErrorMessage(error));
    }
}

/** Continue after an interruption. */
export async function resumeRecording(): Promise<void> {
    if (state.phase !== "paused") return;
    try {
        await Recorder.resume();
        set({ phase: "recording", interruption: null, error: null });
    } catch (error) {
        set({ error: recordErrorMessage(error) });
    }
}

/** The entry being recorded right now, which recovery must leave alone. */
export function activeEntryId(): string | null {
    return state.phase === "idle" ? null : state.entryId;
}

export function dismissRecorderMessage(): void {
    set({ error: null, reachedLimit: false, savedEntryId: null });
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function recorderState(): RecorderState {
    return state;
}

export function useRecorder(): RecorderState {
    return useSyncExternalStore(subscribe, () => state);
}
