import { StyleSheet, Text, View } from "react-native";

import { FONT, PAPER, SCALE } from "./paper.ts";

type ProblemNoteProps = { title: string; detail: string; testID: string };

/** A problem in ink, never red: a small ink square with "!", what happened and what to do next. */
export function ProblemNote({ title, detail, testID }: ProblemNoteProps) {
    return (
        <View
            style={styles.note}
            testID={testID}
            accessible
            accessibilityRole="alert"
            accessibilityLabel={`${title} ${detail}`}
        >
            <View style={styles.bang}>
                <Text maxFontSizeMultiplier={1} style={styles.bangText}>
                    !
                </Text>
            </View>
            <View style={styles.words}>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.title}>
                    {title}
                </Text>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.detail}>
                    {detail}
                </Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    note: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        paddingVertical: 11,
        paddingHorizontal: 13,
        backgroundColor: PAPER.sheet,
    },
    bang: {
        width: 20,
        height: 20,
        borderRadius: 5,
        backgroundColor: PAPER.ink,
        alignItems: "center",
        justifyContent: "center",
    },
    bangText: { fontFamily: FONT.labelBold, fontSize: 13, color: PAPER.sheet },
    words: { flex: 1, gap: 2 },
    title: { fontFamily: FONT.labelSemiBold, fontSize: 14.5, lineHeight: 20, color: PAPER.ink },
    detail: { fontFamily: FONT.label, fontSize: 13.5, lineHeight: 19, color: PAPER.soft },
});
