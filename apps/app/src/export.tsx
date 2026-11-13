import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { clearExports, writeExport, type ExportProgress } from "./archive.ts";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { useEntryStats } from "./journal.ts";
import { PAPER, TYPE } from "./paper.ts";
import { useModalLift } from "./modal-lift.ts";
import { Sheet } from "./sheet.tsx";

type Phase = "ready" | "writing" | "sharing" | "done" | "failed";

function megabytes(bytes: number): string {
    return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}

/** Writes every entry's audio and transcript into one zip, then opens the share sheet. */
export function ExportEverything() {
    const lift = useModalLift();
    const stats = useEntryStats();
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
    const count = stats?.count ?? 0;

    return (
        <Sheet testID="export-screen">
            <View style={[styles.top, { marginTop: lift }]}>
                <Text style={styles.kicker}>Your journal, as files</Text>
                <IconButton
                    icon="close"
                    label="Close"
                    testID="export-close"
                    size={36}
                    disabled={busy}
                    onPress={() => router.back()}
                />
            </View>
            <Text style={styles.title} accessibilityRole="header">
                Export everything
            </Text>
            <Text style={styles.lead}>
                {`One zip file with the audio of ${count === 1 ? "your entry" : `all ${count} entries`}, a transcript file with every word and its time, and your kept moments. You choose where it goes next, such as Files or AirDrop.`}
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
            {error ? (
                <Text style={styles.error} testID="export-error">
                    The export stopped. {error}
                </Text>
            ) : null}
            <View style={styles.spacer} />
            <Text style={styles.hint}>
                Only the zip leaves your phone, and only where you send it.
            </Text>
            <InkButton
                label={
                    phase === "writing"
                        ? "Writing the zip"
                        : phase === "done"
                          ? "Export again"
                          : "Export"
                }
                testID="export-start"
                disabled={busy || count === 0}
                onPress={() => {
                    run().catch(() => setPhase("failed"));
                }}
            />
        </Sheet>
    );
}

const styles = StyleSheet.create({
    top: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: 36,
    },
    kicker: TYPE.kicker,
    title: { ...TYPE.title, marginTop: -2, marginBottom: 4 },
    lead: { ...TYPE.hint, fontSize: 17, lineHeight: 24, color: PAPER.ink },
    progress: { gap: 8, marginTop: 20 },
    track: {
        height: 12,
        borderRadius: 3,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        backgroundColor: PAPER.sheet,
        overflow: "hidden",
    },
    fill: { height: "100%", backgroundColor: PAPER.ink },
    label: TYPE.label,
    error: { ...TYPE.body, color: PAPER.ink, marginTop: 14 },
    spacer: { flex: 1 },
    hint: { ...TYPE.hint, textAlign: "center", marginBottom: 14 },
});
