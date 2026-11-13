import { File, Paths } from "expo-file-system";
import { type SpokenWord, Transcriber } from "./transcribe.ts";

/**
 * Development builds only. Exercises the transcribe module end to end on the simulator, with no
 * microphone and no record module: it synthesizes speech to a file, transcribes the file, then
 * plays the same file through a live transcription and reports what came back. Call it from the
 * dev tools; the steps are described in `.docs/plan-v1.md` under "transcribe".
 */

export const HARNESS_TEXT =
    "My mum said the garden needs rain. We walked down to the lake again, and then made pancakes.";

export type HarnessStep = { step: string; ok: boolean; detail: string; ms: number };

export type HarnessReport = {
    ok: boolean;
    steps: HarnessStep[];
    fileWords: SpokenWord[];
    liveWords: SpokenWord[];
    volatileEvents: number;
    finalEvents: number;
};

function plainPath(file: File): string {
    return decodeURI(file.uri.replace(/^file:\/\//, ""));
}

function describe(words: readonly SpokenWord[]): string {
    const text = words.map((word) => word.text).join(" ");
    const last = words.at(-1);
    return `${words.length} words, ending at ${last ? last.end.toFixed(2) : "0"} s: ${text}`;
}

export async function runTranscribeHarness(
    options: { locale?: string; text?: string; speed?: number } = {},
): Promise<HarnessReport> {
    const locale = options.locale ?? "en-US";
    const steps: HarnessStep[] = [];
    const report: HarnessReport = {
        ok: false,
        steps,
        fileWords: [],
        liveWords: [],
        volatileEvents: 0,
        finalEvents: 0,
    };

    async function step<T>(name: string, run: () => Promise<T>, detail: (value: T) => string) {
        const started = Date.now();
        try {
            const value = await run();
            steps.push({ step: name, ok: true, detail: detail(value), ms: Date.now() - started });
            return value;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            steps.push({ step: name, ok: false, detail: message, ms: Date.now() - started });
            throw error;
        }
    }

    const volatile = Transcriber.addListener("volatile", () => {
        report.volatileEvents += 1;
    });
    const final = Transcriber.addListener("final", () => {
        report.finalEvents += 1;
    });

    try {
        await step(
            "permission",
            () => Transcriber.requestPermission(),
            (value) => value,
        );
        const status = await step(
            "locale",
            () => Transcriber.localeStatus(locale),
            (value) => JSON.stringify(value),
        );
        if (status.supported && !status.installed) {
            await step(
                "install",
                () => Transcriber.installLocale(locale),
                () => "installed",
            );
        }

        const file = new File(Paths.cache, "transcribe-harness.caf");
        const path = plainPath(file);
        await step(
            "speak",
            () => Transcriber.devSpeakToFile({ text: options.text ?? HARNESS_TEXT, output: path }),
            (seconds) => `${seconds.toFixed(2)} s of speech at ${path}`,
        );

        const fromFile = await step(
            "transcribeFile",
            () => Transcriber.transcribeFile({ file: path, locale }),
            (transcript) => `${transcript.model}, ${describe(transcript.words)}`,
        );
        report.fileWords = fromFile.words;

        await step(
            "startLive",
            () => Transcriber.startLive({ entryId: "harness", locale }),
            () => "attached to the live audio tap",
        );
        await step(
            "devFeedLive",
            () => Transcriber.devFeedLive({ file: path, speed: options.speed ?? 2 }),
            () => "fed and ended",
        );
        const live = await step(
            "finishLive",
            () => Transcriber.finishLive(),
            (transcript) => `${transcript.model}, ${describe(transcript.words)}`,
        );
        report.liveWords = live.words;
        report.ok = fromFile.words.length > 0 && live.words.length > 0;
    } catch {
        await Transcriber.cancelLive().catch(() => undefined);
    } finally {
        volatile.remove();
        final.remove();
    }
    return report;
}
