import { peaksBetween } from "@oncesaid/core/peaks";
import { clock } from "@oncesaid/core/playback";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { captureCard } from "./card-capture.ts";
import { usePeaks } from "./entry-peaks.ts";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { useEntry, type Entry } from "./journal.ts";
import { PAPER, SCALE, TYPE } from "./paper.ts";
import { ShareCard, ShareFrame, FRAME } from "./share-card.tsx";
import {
    clipErrorMessage,
    clipPlan,
    makeAudio,
    makeVideo,
    sendClip,
    type ClipPlan,
} from "./share-clip.ts";
import { Sheet } from "./sheet.tsx";
import { dayAndMonth } from "./entry-dates.ts";

type Phase =
    | { kind: "ready" }
    | { kind: "making"; what: "video" | "audio"; fraction: number }
    | { kind: "sending" }
    | { kind: "failed"; message: string };

function whole(value: string | string[] | undefined): number {
    const text = Array.isArray(value) ? value[0] : value;
    const number = Number(text);
    return text !== undefined && text !== "" && Number.isInteger(number) ? number : -1;
}

function cardKicker(entry: Entry): string {
    const day = dayAndMonth(entry.createdAt);
    return entry.title ? `${entry.title}, ${day}` : day;
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
}

/** One moment as a short captioned clip. Params: `entry`, `first` and `last` (word indexes). */
export function Share() {
    const params = useLocalSearchParams<{ entry: string; first: string; last: string }>();
    const entryId = Array.isArray(params.entry) ? params.entry[0] : params.entry;
    const entry = useEntry(entryId ?? "");
    const peaks = usePeaks(entry ? entry.peaksPath : undefined);
    const plan = entry ? clipPlan(entry.words, whole(params.first), whole(params.last)) : null;

    return (
        <Sheet modal testID="share-screen">
            <View style={styles.top}>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.kicker}>
                    Share this moment
                </Text>
                <IconButton
                    icon="close"
                    label="Close"
                    testID="share-close"
                    size={36}
                    onPress={() => router.back()}
                />
            </View>
            {entry === undefined ? null : entry === null || plan === null ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.note} testID="share-missing">
                    This moment can&apos;t be shared. Its entry may have been deleted, or it has no
                    words to show.
                </Text>
            ) : (
                <ShareBody entry={entry} plan={plan} peaks={peaks ?? []} />
            )}
        </Sheet>
    );
}

function ShareBody({ entry, plan, peaks }: { entry: Entry; plan: ClipPlan; peaks: number[] }) {
    const [phase, setPhase] = useState<Phase>({ kind: "ready" });
    const [step, setStep] = useState<number | null>(null);
    const stage = useRef<ComponentRef<typeof View>>(null);
    const clipPeaks = peaksBetween(peaks, plan.start, plan.end);
    const seconds = plan.end - plan.start;
    const length = `${clock(seconds)} clip with captions`;
    const kicker = cardKicker(entry);
    const busy = phase.kind === "making" || phase.kind === "sending";

    async function capture(index: number): Promise<string> {
        setStep(index);
        await nextFrame();
        return captureCard(stage.current, { width: FRAME.width * 3, height: FRAME.height * 3 });
    }

    async function send(what: "video" | "audio") {
        setPhase({ kind: "making", what, fraction: 0 });
        try {
            const file =
                what === "video"
                    ? await makeVideo({
                          audioPath: entry.audioPath,
                          plan,
                          capture,
                          onProgress: (fraction) => setPhase({ kind: "making", what, fraction }),
                      })
                    : await makeAudio(entry.audioPath, plan);
            setStep(null);
            setPhase({ kind: "sending" });
            await sendClip(file, what);
            setPhase({ kind: "ready" });
        } catch (error) {
            setStep(null);
            setPhase({ kind: "failed", message: clipErrorMessage(error) });
        }
    }

    const current = step === null ? undefined : plan.steps[step];
    const label =
        phase.kind === "making" && phase.what === "video"
            ? `Making the clip, ${Math.round(phase.fraction * 100)}%`
            : phase.kind === "making"
              ? "Cutting the audio"
              : "Send clip";

    return (
        <View style={styles.body}>
            {current ? (
                <View style={styles.stage} pointerEvents="none">
                    <ShareFrame
                        ref={stage}
                        kicker={kicker}
                        words={plan.words}
                        peaks={clipPeaks}
                        length={length}
                        current={current.current}
                        played={seconds > 0 ? current.start / seconds : 0}
                    />
                </View>
            ) : null}
            <View style={styles.page}>
                <View style={styles.cardSpace}>
                    <ShareCard
                        kicker={kicker}
                        words={plan.words}
                        peaks={clipPeaks}
                        length={length}
                    />
                </View>
                <View style={styles.spacer} />
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.hint} testID="share-hint">
                    {busy
                        ? "Keep Oncesaid open while the clip is made."
                        : "Only this clip leaves your phone."}
                </Text>
                {phase.kind === "failed" ? (
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        style={styles.error}
                        testID="share-error"
                    >
                        {phase.message}
                    </Text>
                ) : null}
                <InkButton
                    label={label}
                    testID="share-send"
                    disabled={busy}
                    onPress={() => {
                        send("video").catch(() => setPhase({ kind: "ready" }));
                    }}
                />
                <InkButton
                    label="Send audio only"
                    variant="ghost"
                    testID="share-send-audio"
                    disabled={busy}
                    style={styles.audio}
                    onPress={() => {
                        send("audio").catch(() => setPhase({ kind: "ready" }));
                    }}
                />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    top: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: 36,
    },
    kicker: TYPE.kicker,
    note: { ...TYPE.body, marginTop: 16 },
    body: { flex: 1 },
    // Drawn off the side of the screen: it only exists to be captured.
    stage: { position: "absolute", top: 0, left: -FRAME.width - 200 },
    page: { flex: 1 },
    cardSpace: { marginTop: 16 },
    spacer: { flex: 1, minHeight: 20 },
    hint: { ...TYPE.hint, textAlign: "center", marginBottom: 14 },
    error: { ...TYPE.body, fontSize: 14, color: PAPER.soft, marginBottom: 12, textAlign: "center" },
    audio: { alignSelf: "center", marginTop: 12 },
});
