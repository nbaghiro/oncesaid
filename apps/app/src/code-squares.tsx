import { CODE_LENGTH, cleanCode } from "@oncesaid/core/sign-in-code";
import { useRef, type ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FONT, PAPER } from "./paper.ts";

type CodeSquaresProps = {
    value: string;
    onChange: (code: string) => void;
    /** `wrong` draws dashed boxes; `off` greys them when the code can't be used any more. */
    state?: "ready" | "wrong" | "off";
    testID: string;
};

/**
 * The six digits in squares on the grid, two grid squares wide each. One hidden field takes the
 * typing, so iOS can offer the code from Mail and a pasted code fills every square.
 */
export function CodeSquares({ value, onChange, state = "ready", testID }: CodeSquaresProps) {
    const input = useRef<ComponentRef<typeof TextInput>>(null);
    const off = state === "off";
    return (
        <Pressable
            onPress={() => input.current?.focus()}
            style={styles.row}
            accessible={false}
            disabled={off}
        >
            {Array.from({ length: CODE_LENGTH }, (_, index) => {
                const digit = value[index] ?? "";
                const current = state === "ready" && index === value.length;
                return (
                    <View
                        key={index}
                        style={[
                            styles.box,
                            current && styles.current,
                            state === "wrong" && styles.wrong,
                            off && styles.off,
                        ]}
                    >
                        {current ? <View style={styles.caret} /> : null}
                        <Text
                            maxFontSizeMultiplier={1}
                            style={[styles.digit, off && styles.offText]}
                        >
                            {digit}
                        </Text>
                    </View>
                );
            })}
            <TextInput
                ref={input}
                testID={testID}
                accessibilityLabel="Sign-in code"
                value={value}
                onChangeText={(text) => onChange(cleanCode(text))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={CODE_LENGTH}
                autoFocus={!off}
                editable={!off}
                caretHidden
                selectionColor="transparent"
                style={styles.hidden}
            />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: 20,
        marginBottom: 12,
    },
    box: {
        width: 40,
        height: 40,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 6,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
    },
    current: { borderWidth: 2.5 },
    wrong: { borderWidth: 2.5, borderStyle: "dashed" },
    off: { borderColor: PAPER.faint },
    caret: { position: "absolute", width: 2, height: 20, backgroundColor: PAPER.ink },
    digit: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 22,
        color: PAPER.ink,
        fontVariant: ["tabular-nums"],
    },
    offText: { color: PAPER.faint },
    hidden: { ...StyleSheet.absoluteFill, opacity: 0.011, color: "transparent" },
});
