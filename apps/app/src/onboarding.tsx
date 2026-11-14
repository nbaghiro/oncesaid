import { TRIAL_DAYS } from "@oncesaid/core/access";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { Recorder } from "../modules/record/record.ts";
import {
    Transcriber,
    type Permission as SpeechPermission,
} from "../modules/transcribe/transcribe.ts";
import { InkButton } from "./ink-button.tsx";
import { languageName } from "./language-name.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { finishOnboarding, journalLocale } from "./settings.ts";
import { Sheet } from "./sheet.tsx";

/** The design's seeded recording, so the first page shows the same pen line every time. */
function sampleLine(seed: number, count: number): number[] {
    let s = seed;
    const out: number[] = [];
    for (let index = 0; index < count; index++) {
        s = (s * 9301 + 49297) % 233280;
        const envelope = 0.35 + 0.65 * Math.abs(Math.sin(index / 5.3 + seed));
        out.push(Math.max(0.08, (s / 233280) * envelope));
    }
    return out;
}

const SAMPLE = sampleLine(3, 56);
const PAGES = 3;

type Ask = "undetermined" | "asking" | "granted" | "denied";

type Model =
    | { kind: "waiting" }
    | { kind: "checking" }
    | { kind: "downloading"; fraction: number }
    | { kind: "ready" }
    | { kind: "unavailable" }
    | { kind: "failed" };

/** Checks the language's transcription model and downloads it if it's missing. */
function prepareLanguage(locale: string, report: (model: Model) => void): void {
    report({ kind: "checking" });
    const subscription = Transcriber.addListener("installProgress", (event) => {
        report({ kind: "downloading", fraction: event.fraction });
    });
    (async () => {
        const status = await Transcriber.localeStatus(locale);
        if (!status.supported) {
            report({ kind: "unavailable" });
            return;
        }
        if (!status.installed) {
            report({ kind: "downloading", fraction: 0 });
            await Transcriber.installLocale(status.resolved ?? locale);
        }
        report({ kind: "ready" });
    })()
        .catch(() => report({ kind: "failed" }))
        .finally(() => subscription.remove());
}

function Dots({ page }: { page: number }) {
    return (
        <View
            style={styles.dots}
            accessible
            accessibilityRole="text"
            accessibilityLabel={`Page ${page + 1} of ${PAGES}`}
        >
            {Array.from({ length: PAGES }, (_, index) => (
                <View key={index} style={[styles.dot, index === page && styles.dotOn]} />
            ))}
        </View>
    );
}

function Intro() {
    return (
        <>
            <PageHeader kicker="Welcome to Oncesaid" title="A journal you speak" />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                Tap once and talk. Your words appear as you speak, and the entry saves itself.
            </Text>
            <View style={styles.sample}>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.sampleText}>
                    Long day at the studio. I think I finally know what I want to say to Sam about
                    spring.
                </Text>
                <PenLine peaks={SAMPLE} height={44} played={1} points={56} />
            </View>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                Later, ask what you said about something, and Oncesaid plays the moment back in your
                own voice.
            </Text>
        </>
    );
}

function Private() {
    return (
        <>
            <PageHeader kicker="Where your journal lives" title="On this iPhone" />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                Your recordings and their words are stored on this phone. There&apos;s no account,
                and Oncesaid never sends them to a server. Speech is turned into text on the phone
                too.
            </Text>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                They leave the phone only when you send a clip of a moment or export your journal,
                or as part of your iPhone&apos;s own iCloud backup if it&apos;s turned on.
            </Text>
        </>
    );
}

function Step({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
    return (
        <View style={styles.step}>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.stepTitle}>
                {title}
            </Text>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.stepDetail}>
                {detail}
            </Text>
            {action ? <View style={styles.stepAction}>{action}</View> : null}
        </View>
    );
}

function Permissions() {
    const [microphone, setMicrophone] = useState<Ask>("undetermined");
    const [speech, setSpeech] = useState<Ask>("undetermined");
    const [model, setModel] = useState<Model>({ kind: "waiting" });
    const locale = journalLocale();
    const language = languageName(locale);

    const preparing = useRef(false);

    function speechAnswer(value: SpeechPermission): void {
        const next =
            value === "granted" ? "granted" : value === "undetermined" ? "undetermined" : "denied";
        setSpeech(next);
        if (next !== "granted" || preparing.current) return;
        preparing.current = true;
        prepareLanguage(locale, setModel);
    }

    useEffect(() => {
        Recorder.getPermission()
            .then((value) => setMicrophone(value))
            .catch(() => undefined);
        Transcriber.getPermission()
            .then(speechAnswer)
            .catch(() => undefined);
        // Runs once on mount; speechAnswer only reads the locale, which doesn't change here.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function askMicrophone() {
        setMicrophone("asking");
        setMicrophone(await Recorder.requestPermission());
    }

    async function askSpeech() {
        setSpeech("asking");
        speechAnswer(await Transcriber.requestPermission());
    }

    const openSettings = (
        <InkButton
            label="Open Settings"
            variant="ghost"
            testID="onboarding-open-settings"
            onPress={() => {
                Linking.openSettings().catch(() => undefined);
            }}
        />
    );

    const modelDetail =
        model.kind === "downloading"
            ? `Downloading ${language} for transcription, ${Math.round(model.fraction * 100)}%. You can start while it finishes.`
            : model.kind === "ready"
              ? `${language} is ready for transcription.`
              : model.kind === "unavailable"
                ? `This phone can't turn ${language} speech into text yet. Recordings still save and play.`
                : model.kind === "failed"
                  ? `${language} couldn't be downloaded just now. Oncesaid will try again when you record.`
                  : model.kind === "checking"
                    ? `Checking ${language} for transcription.`
                    : null;

    return (
        <>
            <PageHeader kicker="Two permissions" title="Microphone and speech" />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                iPhone asks before an app can use either. Both are used only on this phone.
            </Text>
            <Step
                title="Microphone"
                detail={
                    microphone === "granted"
                        ? "Allowed. Oncesaid can record your entries."
                        : microphone === "denied"
                          ? "Turned off. Recording needs it, and you can allow it in Settings."
                          : "To record your entries."
                }
                action={
                    microphone === "denied" ? (
                        openSettings
                    ) : microphone === "granted" ? undefined : (
                        <InkButton
                            label="Allow microphone"
                            variant="ghost"
                            icon="mic"
                            testID="onboarding-microphone"
                            disabled={microphone === "asking"}
                            onPress={() => {
                                askMicrophone().catch(() => setMicrophone("undetermined"));
                            }}
                        />
                    )
                }
            />
            <Step
                title="Speech recognition"
                detail={
                    speech === "granted"
                        ? (modelDetail ?? "Allowed.")
                        : speech === "denied"
                          ? "Turned off. Entries still record and play, but their words can't be searched."
                          : "To turn your recordings into text on this phone, so you can search what you said."
                }
                action={
                    speech === "denied" ? (
                        openSettings
                    ) : speech === "granted" ? undefined : (
                        <InkButton
                            label="Allow speech recognition"
                            variant="ghost"
                            testID="onboarding-speech"
                            disabled={speech === "asking"}
                            onPress={() => {
                                askSpeech().catch(() => setSpeech("undetermined"));
                            }}
                        />
                    )
                }
            />
        </>
    );
}

/** Three short pages, ending with the microphone and speech permissions. */
export function Onboarding() {
    const [page, setPage] = useState(0);
    const [finishing, setFinishing] = useState(false);
    const last = page === PAGES - 1;
    return (
        <Sheet testID={`onboarding-page-${page}`}>
            <View style={styles.content}>
                {page === 0 ? <Intro /> : page === 1 ? <Private /> : <Permissions />}
            </View>
            <Dots page={page} />
            {last ? (
                <Text
                    maxFontSizeMultiplier={SCALE.text}
                    style={styles.trial}
                    testID="onboarding-trial"
                >
                    Your {TRIAL_DAYS}-day free trial starts when you tap Start. It needs no payment
                    details.
                </Text>
            ) : null}
            <View style={styles.actions}>
                {page > 0 ? (
                    <InkButton
                        label="Back"
                        variant="ghost"
                        testID="onboarding-back"
                        onPress={() => setPage(page - 1)}
                    />
                ) : null}
                <InkButton
                    label={last ? "Start" : "Next"}
                    testID={last ? "onboarding-done" : "onboarding-next"}
                    disabled={finishing}
                    style={styles.next}
                    onPress={() => {
                        if (!last) {
                            setPage(page + 1);
                            return;
                        }
                        setFinishing(true);
                        finishOnboarding().catch(() => setFinishing(false));
                    }}
                />
            </View>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    content: { flex: 1 },
    lead: { ...TYPE.body, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 10 },
    sample: { marginVertical: 22, gap: 12 },
    sampleText: { ...TYPE.live, color: PAPER.soft },
    step: {
        marginTop: 18,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
        paddingVertical: 12,
        paddingHorizontal: 14,
    },
    stepTitle: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.ink },
    stepDetail: { ...TYPE.body, fontSize: 14, lineHeight: 20, marginTop: 3 },
    stepAction: { flexDirection: "row", marginTop: 10 },
    dots: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 14 },
    dot: { width: 10, height: 10, borderRadius: 2, borderWidth: 1.2, borderColor: PAPER.ink },
    dotOn: { backgroundColor: PAPER.ink },
    trial: { ...TYPE.label, textAlign: "center", marginBottom: 12 },
    actions: { flexDirection: "row", gap: 10, alignItems: "center" },
    next: { flex: 1 },
});
