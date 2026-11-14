import { lineHeights } from "@oncesaid/core/peaks";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
    Animated,
    Easing,
    Linking,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { InterruptionReason } from "../modules/record/record.ts";
import { useAccess } from "./access.ts";
import { InkButton } from "./ink-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { PAPER, SCALE, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { pause as pausePlayback } from "./player.ts";
import { recordPreview } from "./record-preview.ts";
import {
    dismissRecorderMessage,
    resumeRecording,
    startRecording,
    stopRecording,
    useRecorder,
    type RecorderState,
} from "./recorder.ts";
import { Sheet } from "./sheet.tsx";

const POINTS = 56;
/** Each point of the live line covers 8 peaks (0.16 s); the line fills to here, then scrolls. */
const PEAKS_PER_POINT = 8;
const FILLED_POINTS = 46;
const MICROPHONE_ERROR = "Oncesaid needs the microphone";

const PAUSED: Record<InterruptionReason, string> = {
    call: "Recording paused for a call.",
    siri: "Recording paused because another app needed the microphone.",
    otherAudio: "Recording paused because another app needed the microphone.",
    mediaReset: "Recording paused because the phone's audio restarted.",
    storage: "Recording stopped because your phone is full. Finish to save what's recorded.",
};

function clock(seconds: number): string {
    const whole = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(whole / 60);
    return `${String(minutes).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

function today(): string {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
    }).format(new Date());
}

/** The newest peaks drawn in red from the left, with faint paper ahead of them. */
function liveLine(peaks: readonly number[]): { values: number[]; played: number } {
    const filled = Math.min(FILLED_POINTS, Math.floor(peaks.length / PEAKS_PER_POINT));
    const said = filled > 0 ? lineHeights(peaks.slice(-filled * PEAKS_PER_POINT), filled) : [];
    const values = [...said, ...new Array<number>(POINTS - said.length).fill(0)];
    return { values, played: filled > 1 ? (filled - 1) / (POINTS - 1) : 0 };
}

function DashedRing() {
    const [turn] = useState(() => new Animated.Value(0));
    useEffect(() => {
        const loop = Animated.loop(
            Animated.timing(turn, {
                toValue: 1,
                duration: 14_000,
                easing: Easing.linear,
                useNativeDriver: true,
            }),
        );
        loop.start();
        return () => loop.stop();
    }, [turn]);
    const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
    return (
        <Animated.View style={[styles.ring, { transform: [{ rotate }] }]} pointerEvents="none">
            <Svg width={110} height={110}>
                <Circle
                    cx={55}
                    cy={55}
                    r={54.25}
                    stroke={PAPER.signal}
                    strokeWidth={1.5}
                    strokeDasharray="4.5 4.5"
                    fill="none"
                />
            </Svg>
        </Animated.View>
    );
}

function RecordButton({
    state,
    locked,
    onPress,
}: {
    state: RecorderState;
    locked: boolean;
    onPress: () => void;
}) {
    const going = state.phase === "recording" || state.phase === "paused";
    const busy = state.phase === "starting" || state.phase === "saving";
    const label = going
        ? "Finish recording"
        : locked
          ? "Recording needs Oncesaid Plus"
          : "Start recording";
    return (
        <Pressable
            testID="record-button"
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={onPress}
            style={styles.buttonArea}
        >
            {state.phase === "recording" ? <DashedRing /> : null}
            <View style={styles.button}>
                {going || state.phase === "saving" ? (
                    <View style={[styles.stop, state.phase === "saving" && styles.quiet]} />
                ) : (
                    <View style={[styles.dot, (locked || busy) && styles.quiet]} />
                )}
            </View>
        </Pressable>
    );
}

/** The screen the app opens on: one tap records, the words appear, a tap finishes and saves. */
export function Record() {
    const recorder = useRecorder();
    const access = useAccess();
    const params = useLocalSearchParams<{ preview?: string }>();
    const preview = __DEV__ && params.preview ? recordPreview(params.preview) : null;
    const state = preview?.state ?? recorder;
    const locked = state.phase === "idle" && (preview ? preview.locked : !access.canRecord);
    const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

    const going = state.phase === "recording" || state.phase === "paused";
    const line = liveLine(state.peaks);
    const microphone = state.error?.startsWith(MICROPHONE_ERROR) ?? false;

    function press() {
        if (preview) return;
        if (going) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            stopRecording().catch(() => undefined);
            return;
        }
        if (locked) {
            router.push("/paywall");
            return;
        }
        dismissRecorderMessage();
        pausePlayback();
        startRecording()
            .then((result) => {
                if (result === "paywall") router.push("/paywall");
                if (result === "started") {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
                }
            })
            .catch(() => undefined);
    }

    let note: string | null = null;
    // An error from Continue goes ahead of the pause note, which would otherwise hide it.
    if (state.error) note = state.error;
    else if (state.interruption) note = PAUSED[state.interruption.reason];
    else if (state.nearLimit && going) {
        note = "Five minutes left in this entry. It stops and saves at 30 minutes.";
    } else if (state.reachedLimit && state.phase === "idle") {
        note = "That's 30 minutes, so this entry is saved. Tap to start another.";
    } else if (state.savedEntryId && state.phase === "idle") {
        note = "Saved. You'll find it in Days.";
    }

    let hint = "Tap to start recording.";
    if (state.phase === "recording") hint = "Tap to finish. It saves itself.";
    if (state.phase === "paused") hint = "Continue when you're ready, or finish to save it.";
    if (state.phase === "starting") hint = "Getting ready.";
    if (state.phase === "saving") hint = "Saving this entry.";

    const timer =
        state.phase === "recording"
            ? clock(state.elapsed)
            : state.phase === "paused"
              ? `Paused at ${clock(state.elapsed)}`
              : clock(state.elapsed);

    return (
        <Sheet tabs testID="record-screen">
            <PageHeader kicker={today()} title="Go on, I'm listening." />
            <View style={[styles.timerRow, locked && styles.hidden]}>
                {state.phase === "recording" ? <View style={styles.timerDot} /> : null}
                <Text
                    maxFontSizeMultiplier={SCALE.text}
                    testID="record-timer"
                    style={[styles.timer, state.phase !== "recording" && styles.timerQuiet]}
                >
                    {timer}
                </Text>
            </View>
            {note ? (
                <Text maxFontSizeMultiplier={SCALE.text} testID="record-note" style={styles.note}>
                    {note}
                </Text>
            ) : null}
            <ScrollView
                ref={scroller}
                style={styles.live}
                showsVerticalScrollIndicator={false}
                onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
            >
                {locked ? (
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        testID="record-locked"
                        style={styles.locked}
                    >
                        Your free trial has ended. Recording new entries needs Oncesaid Plus.
                        Everything you&apos;ve recorded stays here to play, share and export.
                    </Text>
                ) : (
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        testID="record-live"
                        style={styles.liveText}
                    >
                        {state.said}
                        {state.said && state.forming ? " " : ""}
                        <Text maxFontSizeMultiplier={SCALE.text} style={styles.forming}>
                            {state.forming}
                        </Text>
                    </Text>
                )}
            </ScrollView>
            <View style={styles.line}>
                <PenLine peaks={line.values} played={line.played} height={52} points={POINTS} />
            </View>
            <RecordButton state={state} locked={locked} onPress={press} />
            {state.phase === "paused" && state.interruption ? (
                <View style={styles.choices}>
                    {state.interruption.canResume ? (
                        <InkButton
                            label="Continue"
                            testID="record-continue"
                            onPress={() => {
                                if (!preview) resumeRecording().catch(() => undefined);
                            }}
                            style={styles.choice}
                        />
                    ) : null}
                    <InkButton
                        label="Finish"
                        variant="ghost"
                        testID="record-finish"
                        onPress={() => {
                            if (!preview) stopRecording().catch(() => undefined);
                        }}
                        style={styles.choice}
                    />
                </View>
            ) : locked ? (
                <InkButton
                    label="See Oncesaid Plus"
                    testID="record-paywall"
                    onPress={() => router.push("/paywall")}
                    style={styles.plus}
                />
            ) : microphone ? (
                <InkButton
                    label="Open Settings"
                    variant="ghost"
                    testID="record-open-settings"
                    onPress={() => {
                        Linking.openSettings().catch(() => undefined);
                    }}
                    style={styles.plus}
                />
            ) : (
                <Text maxFontSizeMultiplier={SCALE.text} testID="record-hint" style={styles.hint}>
                    {hint}
                </Text>
            )}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    timerRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
    timerDot: { width: 11, height: 11, borderRadius: 5.5, backgroundColor: PAPER.signal },
    timer: TYPE.timer,
    hidden: { opacity: 0 },
    timerQuiet: { color: PAPER.soft },
    note: { ...TYPE.label, fontSize: 13, lineHeight: 18, marginTop: 8 },
    live: { flex: 1, marginTop: 14 },
    liveText: TYPE.live,
    forming: { color: PAPER.faint },
    locked: { ...TYPE.live, color: PAPER.soft },
    line: { marginTop: 12, marginBottom: 22 },
    buttonArea: {
        alignSelf: "center",
        width: 110,
        height: 110,
        alignItems: "center",
        justifyContent: "center",
        marginVertical: -9,
    },
    ring: { position: "absolute", top: 0, left: 0, width: 110, height: 110 },
    button: {
        width: 92,
        height: 92,
        borderRadius: 46,
        borderWidth: 2.5,
        borderColor: PAPER.ink,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
    },
    stop: { width: 30, height: 30, borderRadius: 7, backgroundColor: PAPER.signal },
    dot: { width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.signal },
    quiet: { backgroundColor: PAPER.faint },
    hint: { ...TYPE.hint, textAlign: "center", marginTop: 14 },
    choices: { flexDirection: "row", justifyContent: "center", gap: 12, marginTop: 14 },
    choice: { minWidth: 120, borderRadius: 999, paddingVertical: 11 },
    plus: { alignSelf: "center", marginTop: 14 },
});
