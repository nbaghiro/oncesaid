import { peaksBetween } from "@oncesaid/core/peaks";
import { clock } from "@oncesaid/core/playback";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { usePeaks } from "./entry-peaks.ts";
import { IconButton } from "./icon-button.tsx";
import {
    unkeepMoment,
    useEntries,
    useKept,
    type EntrySummary,
    type KeptMoment,
} from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { PAPER, SCALE, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { Sheet } from "./sheet.tsx";
import { shortDay } from "./entry-dates.ts";

const PLAY = 36;
const PLAY_GAP = 10;

function openMoment(kept: KeptMoment): void {
    router.push({
        pathname: "/entry/[id]",
        params: {
            id: kept.entryId,
            start: String(kept.start),
            first: String(kept.firstWord),
            last: String(kept.lastWord),
        },
    });
}

function confirmRemove(kept: KeptMoment): void {
    Alert.alert("Remove this kept moment?", "The entry stays in Days with all its words.", [
        { text: "Cancel", style: "cancel" },
        {
            text: "Remove",
            style: "destructive",
            onPress: () => {
                unkeepMoment(kept.id).catch(() => undefined);
            },
        },
    ]);
}

/**
 * Text that wraps around the play button in the card's top-right corner: the lines beside the
 * button are laid out narrower, and the rest of the quote runs the full width underneath.
 */
function QuoteAround({ text, beside }: { text: string; beside: number }) {
    const [split, setSplit] = useState<{ text: string; at: number } | null>(null);
    const ready = split !== null && split.text === text;
    if (!ready) {
        return (
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={[styles.quote, { marginRight: PLAY + PLAY_GAP }]}
                onTextLayout={(event) => {
                    const lines = event.nativeEvent.lines.slice(0, beside);
                    const at = lines.reduce((sum, line) => sum + line.text.length, 0);
                    setSplit({ text, at });
                }}
            >
                {text}
            </Text>
        );
    }
    const head = text.slice(0, split.at).trimEnd();
    const tail = text.slice(split.at).trimStart();
    return (
        <View>
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={[styles.quote, { marginRight: PLAY + PLAY_GAP }]}
            >
                {head}
            </Text>
            {tail ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.quote}>
                    {tail}
                </Text>
            ) : null}
        </View>
    );
}

function KeptCard({
    kept,
    entry,
    index,
}: {
    kept: KeptMoment;
    entry: EntrySummary | undefined;
    index: number;
}) {
    const peaks = usePeaks(entry?.peaksPath);
    const when = entry
        ? `${shortDay(entry.createdAt)} · ${clock(kept.start)} into the entry`
        : clock(kept.start);
    return (
        // Not one accessible element, so VoiceOver reaches the quote and the play button.
        <Pressable
            testID={`kept-${index}`}
            accessible={false}
            onPress={() => openMoment(kept)}
            onLongPress={() => confirmRemove(kept)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
            <View style={styles.play}>
                <IconButton
                    icon="play"
                    label="Play this moment"
                    testID={`kept-${index}-play`}
                    filled
                    size={PLAY}
                    onPress={() => openMoment(kept)}
                />
            </View>
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={[styles.when, { marginRight: PLAY + PLAY_GAP }]}
                accessibilityElementsHidden
            >
                {when}
            </Text>
            <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={`${when}. ${kept.text}`}
                accessibilityHint="Opens the moment. Touch and hold to remove it from kept moments."
                accessibilityActions={[{ name: "longpress", label: "Remove from kept moments" }]}
                onAccessibilityTap={() => openMoment(kept)}
                onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "longpress") confirmRemove(kept);
                }}
            >
                <QuoteAround text={kept.text} beside={1} />
            </View>
            <View style={styles.wave}>
                <PenLine
                    peaks={peaks ? peaksBetween(peaks, kept.start, kept.end) : []}
                    height={14}
                    points={46}
                />
            </View>
        </Pressable>
    );
}

/** Moments saved with Keep, newest first. Each opens the entry at its words. */
export function Kept() {
    const kept = useKept();
    const entries = useEntries();
    const byId = new Map((entries ?? []).map((entry) => [entry.id, entry]));
    const count = kept?.length ?? 0;
    return (
        <Sheet scroll testID="kept-screen">
            <PageHeader
                kicker={count === 1 ? "1 moment kept" : `${count} moments kept`}
                title="Kept moments"
                leading={
                    <IconButton
                        icon="back"
                        label="Back"
                        testID="kept-back"
                        onPress={() => router.back()}
                    />
                }
            />
            {kept !== undefined && kept.length === 0 ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.empty} testID="kept-empty">
                    Nothing kept yet. While a moment plays, tap Keep to save it here.
                </Text>
            ) : null}
            <View style={styles.list}>
                {(kept ?? []).map((item, index) => (
                    <KeptCard
                        key={item.id}
                        kept={item}
                        entry={byId.get(item.entryId)}
                        index={index}
                    />
                ))}
            </View>
            {count > 0 ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.foot}>
                    Long-press a moment to remove it.
                </Text>
            ) : null}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    list: { marginTop: 10 },
    card: {
        backgroundColor: "#ffffffcc",
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 10,
    },
    pressed: { opacity: 0.8 },
    play: { position: "absolute", top: 12, right: 12, zIndex: 1 },
    when: { fontFamily: TYPE.label.fontFamily, fontSize: 11.5, color: PAPER.soft, marginBottom: 3 },
    quote: { fontFamily: TYPE.said.fontFamily, fontSize: 16, lineHeight: 22, color: PAPER.ink },
    wave: { marginTop: 6 },
    empty: { ...TYPE.hint, marginTop: 12 },
    foot: { ...TYPE.label, textAlign: "center", marginTop: 6 },
});
