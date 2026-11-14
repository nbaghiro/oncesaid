import {
    createAudioPlayer,
    setAudioModeAsync,
    type AudioPlayer,
    type AudioStatus,
} from "expo-audio";
import { useSyncExternalStore } from "react";

import { journalFile } from "./journal-files.ts";
import { recorderState } from "./recorder.ts";

/**
 * Plays entries, one at a time across the app, so a moment started on Ask carries on when its
 * Moment screen opens. State lives outside React; screens read it with `usePlayback()`.
 */

export type Playback = {
    entryId: string | null;
    /** Who started this run (a result's moment id, "moment" or "full"), so a card knows it's on. */
    key: string | null;
    playing: boolean;
    /** Seconds into the entry. */
    time: number;
    duration: number;
    /** Where this run pauses by itself, or null to play to the end. */
    until: number | null;
};

export type PlaySource = { entryId: string; audioPath: string };

const IDLE: Playback = {
    entryId: null,
    key: null,
    playing: false,
    time: 0,
    duration: 0,
    until: null,
};

let state: Playback = IDLE;
let player: AudioPlayer | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<Playback>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function onStatus(status: AudioStatus): void {
    if (!player) return;
    const duration = status.duration > 0 ? status.duration : state.duration;
    if (status.didJustFinish) {
        set({ playing: false, time: duration, duration, until: null });
        return;
    }
    if (state.until !== null && status.playing && status.currentTime >= state.until) {
        player.pause();
        set({ playing: false, time: state.until, duration });
        return;
    }
    set({ playing: status.playing, time: status.currentTime, duration });
}

function ensurePlayer(): AudioPlayer {
    if (player === null) {
        player = createAudioPlayer(null, { updateInterval: 100 });
        player.addListener("playbackStatusUpdate", onStatus);
    }
    return player;
}

function whenLoaded(audio: AudioPlayer): Promise<void> {
    if (audio.isLoaded) return Promise.resolve();
    return new Promise((resolve) => {
        const timer = setTimeout(done, 3000);
        const subscription = audio.addListener("playbackStatusUpdate", (status) => {
            if (status.isLoaded) done();
        });
        function done() {
            clearTimeout(timer);
            subscription.remove();
            resolve();
        }
    });
}

async function load(source: PlaySource, duration?: number): Promise<AudioPlayer> {
    const audio = ensurePlayer();
    if (state.entryId !== source.entryId) {
        audio.pause();
        audio.replace({ uri: journalFile(source.audioPath).uri });
        set({ ...IDLE, entryId: source.entryId, duration: duration ?? 0 });
    }
    await whenLoaded(audio);
    return audio;
}

/**
 * Plays `from` seconds into an entry, pausing at `until` when given. Returns false without playing
 * while a recording is going, since the recorder holds the audio session.
 */
export async function play(
    source: PlaySource & { from: number; until?: number | null; key: string; duration?: number },
): Promise<boolean> {
    if (recorderState().phase !== "idle") return false;
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    const audio = await load(source, source.duration);
    await audio.seekTo(source.from);
    set({ key: source.key, time: source.from, until: source.until ?? null, playing: true });
    audio.play();
    return true;
}

/** Carries on from where the entry paused, keeping the stop point if it's still ahead. */
export async function resume(): Promise<boolean> {
    if (player === null || state.entryId === null) return false;
    if (recorderState().phase !== "idle") return false;
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    const until = state.until !== null && state.time < state.until - 0.05 ? state.until : null;
    const atEnd = state.duration > 0 && state.time >= state.duration - 0.05;
    if (atEnd) await player.seekTo(0);
    set({ until, playing: true, time: atEnd ? 0 : state.time });
    player.play();
    return true;
}

export function pause(): void {
    player?.pause();
    set({ playing: false });
}

/** Moves to `time` in an entry, loading it if another entry was playing, without starting it. */
export async function seek(
    source: PlaySource & { duration?: number },
    time: number,
): Promise<void> {
    const audio = await load(source, source.duration);
    const until = state.until !== null && time < state.until ? state.until : null;
    set({ time, until });
    await audio.seekTo(time);
}

/** Stops and forgets the player when it holds this entry, before the entry's audio is deleted. */
export function stopIfPlaying(entryId: string): void {
    if (state.entryId !== entryId) return;
    player?.pause();
    set(IDLE);
}

export function playbackState(): Playback {
    return state;
}

export function usePlayback(): Playback {
    return useSyncExternalStore(subscribe, () => state);
}
