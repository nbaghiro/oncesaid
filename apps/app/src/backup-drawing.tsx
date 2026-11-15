import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { entryWhen } from "./entry-dates.ts";
import { usePeaks } from "./entry-peaks.ts";
import { Hatch } from "./hatch.tsx";
import { useEntries } from "./journal.ts";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { INTRO_VOICE } from "./sample-voice.ts";

/** Before the journal has an entry, the drawing uses the onboarding's sample voice. */
const SAMPLE_LINE = "Long day at the studio. I think I finally know what I want to say";

function Arrow() {
    return (
        <View style={styles.arrow}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                    d="M4 12h15M14 7l5 5-5 5"
                    stroke={PAPER.ink}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </Svg>
        </View>
    );
}

function Caption({ lines }: { lines: string }) {
    return (
        <Text maxFontSizeMultiplier={SCALE.label} style={styles.caption}>
            {lines}
        </Text>
    );
}

/**
 * What backup does to an entry, drawn with the journal's own pieces: the newest entry with its
 * red pen line, the hatched square it becomes on the phone, and the stored copies. `failed`
 * fades it and leaves the copies as dashed outlines, for when the service can't be reached.
 */
export function BackupDrawing({ failed = false }: { failed?: boolean }) {
    const latest = useEntries()?.find((entry) => entry.line !== "" && entry.duration > 0);
    const peaks = usePeaks(latest?.peaksPath ?? null);
    const voice = latest ? (peaks ?? []) : INTRO_VOICE;
    return (
        <View
            style={[styles.flow, failed && styles.faded]}
            accessible
            accessibilityLabel={
                failed
                    ? "Your entry is encrypted on this phone, but no copy could be stored."
                    : "Your entry is encrypted on this phone, then stored as a copy."
            }
            testID="backup-drawing"
        >
            <View style={styles.step}>
                <View style={styles.card}>
                    <Text maxFontSizeMultiplier={1} numberOfLines={1} style={styles.when}>
                        {latest ? entryWhen(latest.createdAt) : "Today"}
                    </Text>
                    <Text maxFontSizeMultiplier={1} numberOfLines={2} style={styles.said}>
                        {latest?.line ?? SAMPLE_LINE}
                    </Text>
                    <PenLine peaks={voice} height={14} played={1} />
                </View>
                <Caption lines="Your entry" />
            </View>
            <Arrow />
            <View style={styles.square}>
                <View style={styles.one}>
                    <Hatch />
                </View>
                <Caption lines={"Encrypted\non this phone"} />
            </View>
            <Arrow />
            <View style={styles.square}>
                <View style={styles.stack}>
                    {[
                        { left: 0, top: 12 },
                        { left: 6, top: 6 },
                        { left: 12, top: 0 },
                    ].map((place) => (
                        <View
                            key={place.left}
                            style={[styles.copy, place, failed && styles.copyMissing]}
                        >
                            {failed ? null : <Hatch />}
                        </View>
                    ))}
                </View>
                <Caption lines={"Stored\nas a copy"} />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    flow: { flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 6 },
    faded: { opacity: 0.45 },
    step: { flex: 1 },
    card: {
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 12,
        backgroundColor: PAPER.sheet,
        paddingVertical: 8,
        paddingHorizontal: 10,
    },
    when: { ...TYPE.kicker, fontSize: 11 },
    said: { ...TYPE.said, fontSize: 14.5, lineHeight: 19, marginTop: 2, marginBottom: 4 },
    arrow: { width: 20, alignItems: "center" },
    square: { width: 78, alignItems: "center" },
    one: {
        width: 44,
        height: 44,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 6,
        overflow: "hidden",
    },
    stack: { width: 48, height: 48 },
    copy: {
        position: "absolute",
        width: 36,
        height: 36,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 5,
        overflow: "hidden",
        backgroundColor: PAPER.sheet,
    },
    copyMissing: { borderStyle: "dashed" },
    caption: {
        fontFamily: FONT.labelMedium,
        fontSize: 11.5,
        lineHeight: 15,
        color: PAPER.soft,
        textAlign: "center",
        marginTop: 7,
    },
});
