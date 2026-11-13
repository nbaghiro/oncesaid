import { StyleSheet, Text, View } from "react-native";
import { PAPER } from "./paper.ts";

/** Stands in for a screen until its builder replaces it. Removed once every screen exists. */
export function Placeholder({ title }: { title: string }) {
    return (
        <View style={styles.page}>
            <Text style={styles.title}>{title}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    page: {
        flex: 1,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
    },
    title: { fontFamily: "Kalam-Bold", fontSize: 30, color: PAPER.ink },
});
