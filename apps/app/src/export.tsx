import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { clearExports, writeExport, type ExportProgress } from "./archive.ts";
import { FONT, PAPER, SQUARE } from "./paper.ts";

type Phase = "ready" | "writing" | "sharing" | "done" | "failed";

function megabytes(bytes: number): string {
    return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}

export function ExportEverything() {
    const [phase, setPhase] = useState<Phase>("ready");
    const [progress, setProgress] = useState<ExportProgress>({ written: 0, total: 0 });
    const [error, setError] = useState<string | null>(null);

    async function run() {
        setPhase("writing");
        setError(null);
        try {
            const file = await writeExport(setProgress);
            setPhase("sharing");
            await Sharing.shareAsync(file.uri, {
                mimeType: "application/zip",
                UTI: "public.zip-archive",
                dialogTitle: "Export everything",
            });
            setPhase("done");
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : String(reason));
            setPhase("failed");
        } finally {
            clearExports();
        }
    }

    const fraction = progress.total > 0 ? Math.min(1, progress.written / progress.total) : 0;
    const busy = phase === "writing" || phase === "sharing";

    return (
        <SafeAreaView style={styles.page}>
            <Text style={styles.kicker}>Your journal, as files</Text>
            <Text style={styles.title}>Export everything</Text>
            <Text style={styles.body}>
                This makes one zip file with every entry's audio and a transcript file with the
                words and their times. You choose where it goes next, such as Files or AirDrop.
            </Text>
            {busy || phase === "done" ? (
                <View style={styles.progress}>
                    <View style={styles.track}>
                        <View style={[styles.fill, { width: `${Math.round(fraction * 100)}%` }]} />
                    </View>
                    <Text style={styles.label} testID="export-progress">
                        {phase === "done"
                            ? "Done. The zip has been removed from Oncesaid's storage."
                            : `${megabytes(progress.written)} of ${megabytes(progress.total)}`}
                    </Text>
                </View>
            ) : null}
            {error ? <Text style={styles.label}>The export stopped: {error}</Text> : null}
            <View style={styles.actions}>
                <Pressable
                    testID="export-start"
                    accessibilityRole="button"
                    accessibilityLabel="Export everything"
                    disabled={busy}
                    onPress={() => {
                        run().catch(() => setPhase("failed"));
                    }}
                    style={[styles.button, busy && styles.buttonBusy]}
                >
                    <Text style={styles.buttonText}>
                        {phase === "writing"
                            ? "Writing the zip"
                            : phase === "done"
                              ? "Export again"
                              : "Export"}
                    </Text>
                </Pressable>
                <Pressable
                    testID="export-close"
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    disabled={busy}
                    onPress={() => router.back()}
                    style={styles.secondary}
                >
                    <Text style={styles.secondaryText}>Close</Text>
                </Pressable>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: PAPER.sheet, paddingHorizontal: SQUARE, gap: 12 },
    kicker: {
        marginTop: SQUARE,
        fontFamily: FONT.labelSemiBold,
        fontSize: 12,
        letterSpacing: 1,
        textTransform: "uppercase",
        color: PAPER.faint,
    },
    title: { fontFamily: FONT.saidBold, fontSize: 32, color: PAPER.ink },
    body: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.soft },
    progress: { gap: 8, marginTop: 8 },
    track: {
        height: 10,
        borderRadius: 5,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        overflow: "hidden",
    },
    fill: { height: "100%", backgroundColor: PAPER.ink },
    label: { fontFamily: FONT.label, fontSize: 14, color: PAPER.soft },
    actions: { marginTop: 16, gap: 10 },
    button: {
        height: 52,
        borderRadius: 26,
        backgroundColor: PAPER.ink,
        alignItems: "center",
        justifyContent: "center",
    },
    buttonBusy: { opacity: 0.5 },
    buttonText: { fontFamily: FONT.labelSemiBold, fontSize: 16, color: PAPER.sheet },
    secondary: {
        height: 48,
        borderRadius: 24,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        alignItems: "center",
        justifyContent: "center",
    },
    secondaryText: { fontFamily: FONT.labelSemiBold, fontSize: 16, color: PAPER.ink },
});
