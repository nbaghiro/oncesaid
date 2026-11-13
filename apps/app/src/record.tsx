import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PAPER } from "./paper.ts";

/** The screen the app opens on. Recording itself arrives with the `record` module. */
export function Record() {
    return (
        <SafeAreaView style={styles.page}>
            <StatusBar style="dark" />
            <Text style={styles.kicker}>Today</Text>
            <Text style={styles.title}>Go on, I&apos;m listening.</Text>
            <View style={styles.spacer} />
            <View style={styles.button} accessibilityRole="button" accessibilityLabel="Record">
                <View style={styles.dot} />
            </View>
            <Text style={styles.hint}>Recording isn&apos;t built yet.</Text>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: PAPER.sheet, paddingHorizontal: 22, paddingBottom: 26 },
    kicker: { marginTop: 12, fontSize: 12, color: PAPER.soft },
    title: { fontSize: 30, fontWeight: "700", color: PAPER.ink },
    spacer: { flex: 1 },
    button: {
        alignSelf: "center",
        width: 92,
        height: 92,
        borderRadius: 46,
        borderWidth: 2.5,
        borderColor: PAPER.ink,
        alignItems: "center",
        justifyContent: "center",
    },
    dot: { width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.signal },
    hint: { marginTop: 14, textAlign: "center", fontSize: 14, color: PAPER.soft },
});
