import { backupDays, copiedCount } from "@oncesaid/core/backup-progress";
import { dayKey } from "@oncesaid/core/year";
import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { backend, useBackupState, useSession } from "./backend.ts";
import { backupProblemText } from "./backup-problem.ts";
import { Hatch } from "./hatch.tsx";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { useEntries } from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { ProblemNote } from "./problem-note.tsx";
import { Sheet } from "./sheet.tsx";
import { Squares } from "./squares.tsx";

/** The same year as on Days: 18 weeks of 21 days. */
const YEAR = { count: 378, columns: 21 } as const;

function KeyIcon() {
    return (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Circle cx={8} cy={15} r={4} stroke={PAPER.ink} strokeWidth={1.9} />
            <Path
                d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"
                stroke={PAPER.ink}
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </Svg>
    );
}

function failed(title: string) {
    Alert.alert(title, "Check your connection and try again. Your journal is unchanged.");
}

function confirmTurnOff() {
    Alert.alert(
        "Turn off backup?",
        "Oncesaid stops copying and signs you out on this phone. Your journal stays on this phone, and what's already backed up stays until you delete it.",
        [
            { text: "Cancel", style: "cancel" },
            {
                text: "Turn off",
                style: "destructive",
                onPress: () => {
                    (async () => {
                        await backend?.backup.stop();
                        await backend?.account.signOut();
                        router.back();
                    })().catch(() => failed("Backup couldn't be turned off."));
                },
            },
        ],
    );
}

function confirmNewSheet() {
    Alert.alert(
        "Make a new recovery sheet?",
        "The code on your old sheet stops working, and the new one is shown once for you to save.",
        [
            { text: "Cancel", style: "cancel" },
            {
                text: "Make a new sheet",
                onPress: () => {
                    (async () => {
                        const code = await backend?.backup.newRecoveryCode();
                        if (code) router.push({ pathname: "/backup-recovery", params: { code } });
                    })().catch(() => failed("A new recovery sheet couldn't be made."));
                },
            },
        ],
    );
}

function confirmDelete() {
    Alert.alert(
        "Delete your backup and account?",
        "Everything stored in the backup is deleted straight away, with your account and email address. Your journal stays on this phone.",
        [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    (async () => {
                        const accountId = backend?.account.session()?.accountId;
                        await backend?.account.deleteAccount();
                        if (accountId) await backend?.backup.forget(accountId);
                        router.back();
                    })().catch(() => failed("Your backup couldn't be deleted."));
                },
            },
        ],
    );
}

/**
 * Backup's status, and the confirmation straight after signing in: the year fills with hatching
 * as each day's entries are copied, oldest first.
 */
export function BackupStatus() {
    const session = useSession();
    const state = useBackupState();
    const entries = useEntries();
    const [today] = useState(() => dayKey(Date.now()));

    if (session === null || !state.on) return <Redirect href="/backup" />;

    const list = entries ?? [];
    const copied = new Set(state.copied);
    const days = backupDays(list, copied, today, YEAR.count);
    const count = copiedCount(list, copied);
    const done = entries !== undefined && count.copied === count.total;

    return (
        <Sheet scroll testID="backup-status-screen" style={styles.grow}>
            <PageHeader
                kicker={`Signed in as ${session.email}`}
                title="Backup is on"
                leading={
                    <IconButton
                        icon="close"
                        label="Close"
                        testID="backup-status-close"
                        onPress={() => router.back()}
                    />
                }
            />
            <View style={styles.squares}>
                <Squares
                    cells={days}
                    columns={YEAR.columns}
                    testID="backup-squares"
                    accessibilityLabel={`Days over the last year. Hatched days are copied. ${count.copied} of ${count.total} entries copied.`}
                />
            </View>
            <View style={styles.legend}>
                <View style={styles.legendItem}>
                    <View style={styles.legendSquare}>
                        <Hatch pitch={3} thickness={1} />
                    </View>
                    <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                        Copied
                    </Text>
                </View>
                <View style={styles.legendItem}>
                    <View style={[styles.legendSquare, styles.waiting]} />
                    <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                        Waiting
                    </Text>
                </View>
            </View>
            <View style={styles.progress}>
                <Text
                    maxFontSizeMultiplier={SCALE.label}
                    style={styles.progressText}
                    testID="backup-progress"
                >
                    <Text style={styles.progressCount}>
                        {count.copied} of {count.total}
                    </Text>{" "}
                    {count.total === 1 ? "entry" : "entries"} copied
                </Text>
                <Text maxFontSizeMultiplier={SCALE.label} style={styles.progressText}>
                    {state.problem === "network"
                        ? "Waiting for a connection"
                        : state.restore
                          ? "Restoring"
                          : done
                            ? "Up to date"
                            : "Copying now"}
                </Text>
            </View>
            {state.problem ? (
                <View style={styles.problem}>
                    <ProblemNote
                        title={backupProblemText(state.problem).title}
                        detail={
                            state.problem === "network"
                                ? "Your journal is unchanged and still on this phone. Copying carries on when you're online."
                                : backupProblemText(state.problem).detail
                        }
                        testID="backup-status-problem"
                    />
                </View>
            ) : null}

            <View style={styles.keyBox} testID="backup-key-note">
                <View style={styles.keyShadow} />
                <View style={styles.keyNote}>
                    <View style={styles.keyTitleRow}>
                        <KeyIcon />
                        <Text maxFontSizeMultiplier={SCALE.text} style={styles.keyTitle}>
                            Only your devices can open this backup
                        </Text>
                    </View>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.keyText}>
                        The key is kept in this iPhone&apos;s Keychain and on your recovery sheet.{" "}
                        <Text style={styles.keyStrong}>
                            If you lose this iPhone and the recovery sheet, nobody can read this
                            backup, including us.
                        </Text>{" "}
                        The encrypted files would still exist, but they couldn&apos;t be opened.
                    </Text>
                </View>
            </View>

            <View style={styles.spacer} />
            <InkButton
                label="Make a new recovery sheet"
                variant="outline"
                testID="backup-recovery-sheet"
                onPress={confirmNewSheet}
            />
            <Pressable
                testID="backup-turn-off"
                accessibilityRole="button"
                hitSlop={8}
                onPress={confirmTurnOff}
                style={styles.turnOff}
            >
                <Text maxFontSizeMultiplier={SCALE.label} style={styles.turnOffText}>
                    Turn off backup
                </Text>
            </Pressable>
            <Pressable
                testID="backup-delete"
                accessibilityRole="button"
                hitSlop={8}
                onPress={confirmDelete}
                style={styles.delete}
            >
                <Text maxFontSizeMultiplier={SCALE.label} style={styles.turnOffText}>
                    Delete backup and account
                </Text>
            </Pressable>
        </Sheet>
    );
}

/** The share card's solid offset shadow. */
const SHADOW = 5;

const styles = StyleSheet.create({
    grow: { flexGrow: 1 },
    squares: { marginTop: 4 },
    legend: { flexDirection: "row", gap: 14, marginTop: 8 },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
    legendSquare: {
        width: 11,
        height: 11,
        borderWidth: 1.2,
        borderColor: PAPER.ink,
        borderRadius: 2,
        overflow: "hidden",
    },
    waiting: { backgroundColor: `${PAPER.ink}80` },
    progress: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 10,
        marginTop: 8,
    },
    progressText: { fontFamily: FONT.labelMedium, fontSize: 13, lineHeight: 18, color: PAPER.soft },
    progressCount: { fontFamily: FONT.labelSemiBold, color: PAPER.ink },
    keyBox: { marginTop: 18, paddingRight: SHADOW, paddingBottom: SHADOW },
    keyShadow: {
        position: "absolute",
        top: SHADOW,
        left: SHADOW,
        right: 0,
        bottom: 0,
        borderRadius: 18,
        backgroundColor: PAPER.ink,
    },
    keyNote: {
        borderWidth: 2,
        borderColor: PAPER.ink,
        borderRadius: 18,
        backgroundColor: PAPER.sheet,
        paddingTop: 15,
        paddingHorizontal: 16,
        paddingBottom: 16,
    },
    keyTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    keyTitle: {
        flex: 1,
        fontFamily: FONT.labelSemiBold,
        fontSize: 15,
        lineHeight: 20,
        color: PAPER.ink,
    },
    keyText: {
        fontFamily: FONT.label,
        fontSize: 14,
        lineHeight: 20,
        color: PAPER.soft,
        marginTop: 6,
    },
    keyStrong: { fontFamily: FONT.labelSemiBold, color: PAPER.ink },
    spacer: { flexGrow: 1, minHeight: 24 },
    turnOff: { alignSelf: "center", marginTop: 14, paddingVertical: 4 },
    delete: { alignSelf: "center", marginTop: 8, paddingVertical: 4 },
    problem: { marginTop: 14 },
    turnOffText: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 14,
        color: PAPER.ink,
        textDecorationLine: "underline",
    },
});
