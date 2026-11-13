import { clock } from "@oncesaid/core/playback";
import { peaksBetween } from "@oncesaid/core/peaks";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { AskResult, AskWord } from "./ask-index.ts";
import { usePeaks } from "./entry-peaks.ts";
import { IconButton } from "./icon-button.tsx";
import { FONT, PAPER } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { SaidText } from "./said-text.tsx";

const PLAY = 36;
/** The play button and the gap the quote's first line leaves beside it. */
const BESIDE = PLAY + 10;

type AskResultCardProps = {
    result: AskResult;
    index: number;
    /** How far through the moment playback is, 0 to 1, or null when another moment is on. */
    played: number | null;
    playing: boolean;
    onPlay: () => void;
    onOpen: () => void;
};

function shortDate(time: number): string {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
    }).format(new Date(time));
}

function marksOf(words: readonly AskWord[]): number[] {
    return words.flatMap((word, index) => (word.marked ? [index] : []));
}

/**
 * The quote, with its first line kept clear of the play button so the text wraps round it. The
 * first line is found by laying the whole quote out at the narrower width once.
 */
function Quote({ words, testID }: { words: readonly AskWord[]; testID: string }) {
    const [width, setWidth] = useState(0);
    const [split, setSplit] = useState<{ width: number; count: number } | null>(null);
    const count = split !== null && split.width === width ? split.count : null;
    const text = words.map((word) => word.text).join(" ");
    const head = count === null ? [] : words.slice(0, count);
    const rest = count === null ? words : words.slice(count);
    return (
        <View
            onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
            accessible
            accessibilityLabel={text}
            testID={testID}
        >
            {width > 0 && count === null ? (
                <View style={[styles.measure, { width: width - BESIDE }]} pointerEvents="none">
                    <Text
                        style={styles.quote}
                        onTextLayout={(event) => {
                            const first = event.nativeEvent.lines[0]?.text ?? "";
                            const tokens = first.split(/\s+/).filter((token) => token.length > 0);
                            let fits = tokens.length;
                            const last = tokens[fits - 1];
                            if (last !== undefined && last !== words[fits - 1]?.text) fits -= 1;
                            setSplit({ width, count: Math.max(0, fits) });
                        }}
                    >
                        {text}
                    </Text>
                </View>
            ) : null}
            {count === null ? null : (
                <>
                    {head.length > 0 ? (
                        <SaidText
                            words={head}
                            marks={marksOf(head)}
                            style={[styles.quote, { marginRight: BESIDE }]}
                            numberOfLines={1}
                        />
                    ) : (
                        <View style={styles.emptyLine} />
                    )}
                    {rest.length > 0 ? (
                        <SaidText words={rest} marks={marksOf(rest)} style={styles.quote} />
                    ) : null}
                </>
            )}
        </View>
    );
}

/** One moment found by Ask: when it was said, the quote with matched words marked, its pen line. */
export function AskResultCard({
    result,
    index,
    played,
    playing,
    onPlay,
    onOpen,
}: AskResultCardProps) {
    const peaks = usePeaks(result.peaksPath);
    const line = peaks ? peaksBetween(peaks, result.start, result.end) : [];
    const date = shortDate(result.createdAt);
    const into = clock(result.playFrom);
    const when = index === 0 ? `${date} · ${into} into the entry` : `${date} · ${into}`;
    return (
        <Pressable
            testID={`result-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`Open the moment from ${date}, ${into} into the entry`}
            onPress={onOpen}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
            <Text style={styles.when}>{when}</Text>
            <Quote words={result.quote} testID={`result-${index}-quote`} />
            <View style={styles.wave}>
                <PenLine peaks={line} height={14} points={46} played={played ?? 0} />
            </View>
            <View style={styles.play}>
                <IconButton
                    icon={playing ? "pause" : "play"}
                    label={playing ? "Pause this moment" : "Play this moment"}
                    testID={`result-${index}-play`}
                    onPress={onPlay}
                    filled
                    size={PLAY}
                />
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: "#ffffffcc",
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 10,
    },
    pressed: { opacity: 0.85 },
    when: {
        fontFamily: FONT.labelMedium,
        fontSize: 11.5,
        lineHeight: 15,
        color: PAPER.soft,
        marginRight: BESIDE,
        marginBottom: 4,
    },
    quote: { fontFamily: FONT.said, fontSize: 16, lineHeight: 22, color: PAPER.ink },
    measure: { position: "absolute", top: 0, left: 0, opacity: 0 },
    emptyLine: { height: 22 },
    wave: { marginTop: 4 },
    play: { position: "absolute", top: 10, right: 12 },
});
