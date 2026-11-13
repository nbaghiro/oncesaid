import { Pressable, StyleSheet, Text, View } from "react-native";

import { PAPER, FONT } from "./paper.ts";
import { finishOnboarding } from "./settings.ts";

/** Stands in until the onboarding screen is built: one button that finishes onboarding. */
export function Onboarding() {
    return (
        <View style={styles.page}>
            <Text style={styles.title}>Oncesaid</Text>
            <Pressable
                testID="onboarding-done"
                accessibilityRole="button"
                accessibilityLabel="Start"
                onPress={() => {
                    finishOnboarding().catch(() => undefined);
                }}
                style={styles.button}
            >
                <Text style={styles.label}>Start</Text>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    page: {
        flex: 1,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
        gap: 24,
    },
    title: { fontFamily: FONT.saidBold, fontSize: 30, color: PAPER.ink },
    button: {
        paddingHorizontal: 28,
        height: 48,
        borderRadius: 24,
        backgroundColor: PAPER.ink,
        justifyContent: "center",
    },
    label: { fontFamily: FONT.labelSemiBold, fontSize: 16, color: PAPER.sheet },
});
