import { NativeModule, requireNativeModule } from "expo";

/**
 * Speech to text on the phone with Apple's SpeechAnalyzer and SpeechTranscriber, live while
 * recording or from a file, with a start and end time for every word. iOS 26 and later only.
 * The contract is in `.docs/plan-v1.md`.
 */

export type Permission = "granted" | "denied" | "undetermined" | "restricted";

/** One word as spoken, in seconds from the start of the entry's audio. */
export type SpokenWord = {
    text: string;
    start: number;
    end: number;
};

export type Transcript = {
    words: SpokenWord[];
    /** The locale SpeechTranscriber actually used, for example "en-US". */
    locale: string;
    /** Names the engine and locale, so entries can be transcribed again when it improves. */
    model: string;
};

export type LocaleStatus = {
    requested: string;
    /** The closest locale SpeechTranscriber supports, if any. */
    resolved?: string;
    supported: boolean;
    installed: boolean;
};

export type TranscribeEvents = {
    /** The words still being decided, replaced on every event. Shown faint on Record. */
    volatile: (event: { text: string }) => void;
    /** Words that won't change, appended in order. */
    final: (event: { words: SpokenWord[] }) => void;
    installProgress: (event: { locale: string; fraction: number }) => void;
    fileProgress: (event: { file: string; fraction: number }) => void;
};

declare class TranscribeNative extends NativeModule<TranscribeEvents> {
    getPermission(): Promise<Permission>;
    requestPermission(): Promise<Permission>;
    localeStatus(locale: string): Promise<LocaleStatus>;
    /** Downloads the locale's model through AssetInventory, reporting `installProgress`. */
    installLocale(locale: string): Promise<void>;
    /** Attaches to the recorder's live audio. Call before `Recorder.start`. */
    startLive(options: { entryId: string; locale: string }): Promise<void>;
    /** Call after `Recorder.stop` resolves. Returns every final word. */
    finishLive(): Promise<Transcript>;
    cancelLive(): Promise<void>;
    transcribeFile(options: { file: string; locale: string }): Promise<Transcript>;
    /**
     * Development builds only. Writes synthesized speech to `output` (a `.caf` path) and
     * resolves with its length in seconds, so the simulator has speech without a microphone.
     */
    devSpeakToFile(options: { text: string; output: string }): Promise<number>;
    /**
     * Development builds only. Plays a file into the running live transcription as the
     * recorder's tap would (44.1 kHz mono, 0.1 second buffers, `speed` times real time), then
     * ends the tap as `Recorder.stop` does. Call between `startLive` and `finishLive`.
     */
    devFeedLive(options: { file: string; speed: number }): Promise<void>;
}

export const Transcriber = requireNativeModule<TranscribeNative>("OncesaidTranscribe");
