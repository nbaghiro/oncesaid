import { formatRecoveryCode } from "@oncesaid/core/recovery-code";
import * as Sharing from "expo-sharing";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { useSession } from "./backend.ts";
import { captureCard } from "./card-capture.ts";
import { fullDate } from "./entry-dates.ts";
import { Hatch } from "./hatch.tsx";
import { InkButton } from "./ink-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE } from "./paper.ts";
import { Sheet } from "./sheet.tsx";

/** The sheet's solid offset shadow, as on the share card. */
const SHADOW = 5;

/**
 * The recovery sheet, shown once when a key is made. Its code wraps the journal key, so it's how
 * a new phone opens the backup. Oncesaid doesn't keep it: once this page closes, only the sheet
 * the person saved has it.
 */
export function BackupRecovery() {
    const { code = "" } = useLocalSearchParams<{ code?: string }>();
    const session = useSession();
    const sheet = useRef<ComponentRef<typeof View>>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [saving, setSaving] = useState(false);
    const [made] = useState(() => fullDate(Date.now()));
    const groups = formatRecoveryCode(code).split("-");
    const rows = [groups.slice(0, 3), groups.slice(3)];

    async function save() {
        setSaving(true);
        try {
            const uri = await captureCard(sheet.current, {
                width: Math.round(size.width * 3),
                height: Math.round(size.height * 3),
            });
            await Sharing.shareAsync(uri, {
                mimeType: "image/png",
                UTI: "public.png",
                dialogTitle: "Save your recovery sheet",
            });
        } catch {
            Alert.alert(
                "The sheet couldn't be saved as an image.",
                "Write the code down instead, exactly as it's shown.",
            );
        } finally {
            setSaving(false);
        }
    }

    return (
        <Sheet scroll testID="backup-recovery-screen" style={styles.grow}>
            <PageHeader kicker="Encrypted backup" title="Your recovery sheet" />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                This code opens your backup on a new phone. Save it somewhere that isn&apos;t this
                phone. We don&apos;t keep it, and it won&apos;t be shown again.
            </Text>

            <View style={styles.sheetBox}>
                <View style={styles.shadow} />
                <View
                    ref={sheet}
                    collapsable={false}
                    style={styles.sheet}
                    onLayout={(event) => setSize(event.nativeEvent.layout)}
                    testID="backup-recovery-sheet"
                >
                    <View style={styles.titleRow}>
                        <View style={styles.mark}>
                            <Hatch pitch={3} thickness={1} />
                        </View>
                        <Text maxFontSizeMultiplier={SCALE.label} style={styles.title}>
                            Oncesaid recovery sheet
                        </Text>
                    </View>
                    <Text maxFontSizeMultiplier={SCALE.label} style={styles.meta}>
                        {session ? `For ${session.email}. ` : ""}Made {made}.
                    </Text>
                    <View
                        style={styles.code}
                        accessible
                        accessibilityLabel={`Recovery code: ${[...code].join(" ")}`}
                        testID="backup-recovery-code"
                    >
                        {rows.map((row) => (
                            <View key={row.join("")} style={styles.codeRow}>
                                {row.map((group) => (
                                    <View key={group} style={styles.group}>
                                        <Text
                                            maxFontSizeMultiplier={1.2}
                                            selectable
                                            style={styles.groupText}
                                        >
                                            {group}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        ))}
                    </View>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.note}>
                        To open your backup on a new phone, sign in with this email address and type
                        this code. Anyone with the code and access to your email can read your
                        journal, so keep it somewhere private.
                    </Text>
                </View>
            </View>

            <View style={styles.spacer} />
            <View style={styles.buttons}>
                <InkButton
                    label={saving ? "Saving" : "Save as image"}
                    testID="backup-recovery-save"
                    disabled={saving || size.width === 0}
                    onPress={() => {
                        save().catch(() => setSaving(false));
                    }}
                />
                <InkButton
                    label="I've saved it"
                    variant="outline"
                    testID="backup-recovery-done"
                    onPress={() => router.replace("/backup-status")}
                />
            </View>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    grow: { flexGrow: 1 },
    lead: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 8 },
    sheetBox: { marginTop: 20, paddingRight: SHADOW, paddingBottom: SHADOW },
    shadow: {
        position: "absolute",
        top: SHADOW,
        left: SHADOW,
        right: 0,
        bottom: 0,
        borderRadius: 18,
        backgroundColor: PAPER.ink,
    },
    sheet: {
        borderWidth: 2,
        borderColor: PAPER.ink,
        borderRadius: 18,
        backgroundColor: PAPER.sheet,
        paddingTop: 16,
        paddingHorizontal: 16,
        paddingBottom: 18,
    },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    mark: {
        width: 14,
        height: 14,
        borderWidth: 1.4,
        borderColor: PAPER.ink,
        borderRadius: 3,
        overflow: "hidden",
    },
    title: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.ink },
    meta: { fontFamily: FONT.labelMedium, fontSize: 12.5, color: PAPER.soft, marginTop: 4 },
    code: { gap: 8, marginTop: 16 },
    codeRow: { flexDirection: "row", gap: 8 },
    group: {
        flex: 1,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 8,
    },
    groupText: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 19,
        letterSpacing: 2,
        color: PAPER.ink,
        fontVariant: ["tabular-nums"],
    },
    note: {
        fontFamily: FONT.label,
        fontSize: 13.5,
        lineHeight: 19,
        color: PAPER.soft,
        marginTop: 14,
    },
    spacer: { flexGrow: 1, minHeight: 24 },
    buttons: { gap: 10 },
});
