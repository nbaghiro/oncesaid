import type { RecorderState } from "./recorder.ts";

/**
 * Fixed Record states for development builds, so every state can be looked at on the simulator,
 * which can't transcribe or be interrupted: `oncesaid:///?preview=recording` and so on.
 */

const SAID =
    "Long day at the studio. I think I finally know what I want to say to Sam about spring,";
const FORMING = "which is that I'm not coming back after the show, and that it isn't about the";

/** The design's seeded amplitudes, 50 a second. */
function samplePeaks(count: number): number[] {
    let seed = 3;
    const out: number[] = [];
    for (let index = 0; index < count; index++) {
        seed = (seed * 9301 + 49297) % 233280;
        const envelope = 0.35 + 0.65 * Math.abs(Math.sin(index / 42 + 3));
        out.push(Math.max(0.08, (seed / 233280) * envelope));
    }
    return out;
}

const BASE: RecorderState = {
    phase: "recording",
    entryId: "preview",
    elapsed: 134,
    peaks: samplePeaks(400),
    level: 0.5,
    said: SAID,
    forming: FORMING,
    nearLimit: false,
    reachedLimit: false,
    interruption: null,
    error: null,
    savedEntryId: null,
};

const IDLE: RecorderState = {
    ...BASE,
    phase: "idle",
    entryId: null,
    elapsed: 0,
    peaks: [],
    said: "",
    forming: "",
};

const PREVIEWS: Record<string, { state: RecorderState; locked: boolean }> = {
    idle: { state: IDLE, locked: false },
    recording: { state: BASE, locked: false },
    notice: { state: { ...BASE, elapsed: 1512, nearLimit: true }, locked: false },
    call: {
        state: { ...BASE, phase: "paused", interruption: { reason: "call", canResume: true } },
        locked: false,
    },
    storage: {
        state: { ...BASE, phase: "paused", interruption: { reason: "storage", canResume: false } },
        locked: false,
    },
    saving: { state: { ...BASE, phase: "saving" }, locked: false },
    saved: { state: { ...IDLE, savedEntryId: "preview" }, locked: false },
    limit: {
        state: { ...IDLE, elapsed: 0, reachedLimit: true, savedEntryId: "preview" },
        locked: false,
    },
    microphone: {
        state: {
            ...IDLE,
            error: "Oncesaid needs the microphone to record. You can allow it in the Settings app.",
        },
        locked: false,
    },
    expired: { state: IDLE, locked: true },
};

export function recordPreview(name: string): { state: RecorderState; locked: boolean } | null {
    return PREVIEWS[name] ?? null;
}
