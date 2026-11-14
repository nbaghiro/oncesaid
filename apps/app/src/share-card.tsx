import type { Word } from "@oncesaid/core/words";
import type { ComponentRef, Ref } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GridLines } from "./grid-lines.tsx";
import { FONT, PAPER, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { SaidText } from "./said-text.tsx";

type ShareCardProps = {
    kicker: string;
    words: readonly Word[];
    peaks: readonly number[];
    /** "0:14 clip with captions". */
    length: string;
    /** For a video frame: the word lit now (-1 before the first). Leave out for plain text. */
    current?: number | undefined;
    /** How much of the clip has played, 0 to 1. The still card draws the whole line in red. */
    played?: number;
};

/** The quote shrinks for longer moments so a 30 second clip still fits the card. */
function quoteSize(count: number): { fontSize: number; lineHeight: number } {
    if (count <= 18) return { fontSize: 26, lineHeight: 34 };
    if (count <= 34) return { fontSize: 22, lineHeight: 30 };
    if (count <= 55) return { fontSize: 19, lineHeight: 26 };
    return { fontSize: 17, lineHeight: 23 };
}

function quoted(words: readonly Word[]): Word[] {
    return words.map((word, index) => {
        let text = word.text;
        if (index === 0) text = `“${text.charAt(0).toUpperCase()}${text.slice(1)}`;
        if (index === words.length - 1) text = `${text.replace(/[,;:]+$/, "")}”`;
        return { ...word, text };
    });
}

/** The share card: grid paper, an ink outline and a solid offset shadow. */
export function ShareCard({ kicker, words, peaks, length, current, played = 1 }: ShareCardProps) {
    return (
        <View style={styles.shadowBox}>
            <View style={styles.shadow} />
            <View style={styles.card}>
                <GridLines square={16} top={9} left={19} />
                <Text allowFontScaling={false} style={styles.kicker}>
                    {kicker}
                </Text>
                <SaidText
                    words={quoted(words)}
                    {...(current === undefined ? {} : { current })}
                    style={[styles.quote, quoteSize(words.length)]}
                    testID="share-quote"
                />
                <PenLine peaks={peaks} height={30} played={played} points={44} />
                <View style={styles.sig}>
                    <Text allowFontScaling={false} style={styles.sigText}>
                        {length}
                    </Text>
                    <Text allowFontScaling={false} style={styles.sigText}>
                        Oncesaid
                    </Text>
                </View>
            </View>
        </View>
    );
}

export const FRAME = { width: 360, height: 640 } as const;

/** A 9:16 sheet holding the card, captured as each video frame (1080 by 1920 pixels). */
export function ShareFrame({
    ref,
    ...props
}: ShareCardProps & { ref?: Ref<ComponentRef<typeof View>> }) {
    return (
        <View ref={ref} collapsable={false} style={styles.frame}>
            <GridLines />
            <ShareCard {...props} />
        </View>
    );
}

const SHADOW = 6;

const styles = StyleSheet.create({
    shadowBox: { paddingRight: SHADOW, paddingBottom: SHADOW },
    shadow: {
        position: "absolute",
        top: SHADOW,
        left: SHADOW,
        right: 0,
        bottom: 0,
        borderRadius: 18,
        backgroundColor: PAPER.ink,
    },
    card: {
        backgroundColor: PAPER.sheet,
        borderWidth: 2,
        borderColor: PAPER.ink,
        borderRadius: 18,
        padding: 18,
        overflow: "hidden",
    },
    kicker: TYPE.kicker,
    quote: {
        fontFamily: FONT.saidBold,
        color: PAPER.ink,
        marginTop: 8,
        marginBottom: 14,
    },
    sig: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
    sigText: TYPE.label,
    frame: {
        width: FRAME.width,
        height: FRAME.height,
        backgroundColor: PAPER.sheet,
        justifyContent: "center",
        paddingHorizontal: 22,
    },
});
