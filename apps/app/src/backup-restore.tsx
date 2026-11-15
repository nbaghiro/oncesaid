import { idTime, restoreDays, type BackupEntry } from "@oncesaid/core/backup-progress";
import { normalizeRecoveryCode } from "@oncesaid/core/recovery-code";
import { problemCode, type ProblemCode } from "@oncesaid/core/service-problem";
import { dayKey } from "@oncesaid/core/year";
import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { backend, useBackupState, useSession } from "./backend.ts";
import { backupProblemText } from "./backup-problem.ts";
import { Hatch } from "./hatch.tsx";
import { InkButton } from "./ink-button.tsx";
import { useEntries } from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { ProblemNote } from "./problem-note.tsx";
import { Sheet } from "./sheet.tsx";
import { Squares } from "./squares.tsx";

/** The same year as on Days: 18 weeks of 21 days. */
const YEAR = { count: 378, columns: 21 } as const;

// The ids in the backup this phone can't open yet, from signing in. Kept here rather than in the
// route, which would carry every id in its URL.
let locked: readonly string[] = [];

/** Opens the restore page for a backup that holds `entries`. */
export function showRestore(entries: readonly string[]): void {
    locked = entries;
    router.replace("/backup-restore");
}

function asEntries(ids: readonly string[]): BackupEntry[] {
    return ids.flatMap((id) => {
        const createdAt = idTime(id);
        return createdAt === null ? [] : [{ id, createdAt }];
    });
}

function confirmDelete(onLeaving: () => void, onDeleted: () => void) {
    Alert.alert(
        "Delete this backup?",
        "Without the recovery sheet, nobody can open it, including us. Deleting it removes the account and everything stored with it. The entries on this phone stay, and you can start a new backup with them.",
        [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete backup",
                style: "destructive",
                onPress: () => {
                    onLeaving();
                    (async () => {
                        const accountId = backend?.account.session()?.accountId;
                        await backend?.account.deleteAccount();
                        if (accountId) await backend?.backup.forget(accountId);
                        onDeleted();
                    })().catch(() => {
                        Alert.alert(
                            "The backup couldn't be deleted.",
                            "Check your connection and try again.",
                        );
                    });
                },
            },
        ],
    );
}

/**
 * Bringing a backup onto this phone. First the recovery code, which unwraps the journal key;
 * then the year, with the days still in the backup hatched, turning to ink as their entries are
 * opened and written to the journal; then a short note that it's done.
 */
export function BackupRestore() {
    const session = useSession();
    const state = useBackupState();
    const entries = useEntries();
    const [today] = useState(() => dayKey(Date.now()));
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<ProblemCode | null>(null);
    const [unlocked, setUnlocked] = useState(false);
    const [restored, setRestored] = useState(0);
    const [leaving, setLeaving] = useState(false);

    if (session === null || backend === null) {
        return leaving ? null : <Redirect href="/backup" />;
    }

    const onPhone = (entries ?? []).map((entry) => ({ id: entry.id, createdAt: entry.createdAt }));
    const here = new Set(onPhone.map((entry) => entry.id));
    const waiting = asEntries(
        unlocked ? (state.restore?.waiting ?? []) : locked.filter((id) => !here.has(id)),
    );
    const days = restoreDays(onPhone, waiting, today, YEAR.count);
    const restoring = unlocked && state.restore !== null;
    const done = unlocked && state.restore === null && state.problem === null;
    const interrupted = unlocked && state.restore === null && state.problem !== null;

    async function unlock() {
        if (!backend || session === null) return;
        setBusy(true);
        setProblem(null);
        try {
            await backend.backup.unlock(session, typed);
            setRestored(locked.filter((id) => !here.has(id)).length);
            setUnlocked(true);
        } catch (error) {
            setProblem(problemCode(error));
        } finally {
            setBusy(false);
        }
    }

    const ready = normalizeRecoveryCode(typed) !== null;
    const title = done
        ? "Your journal is back"
        : unlocked
          ? "Restoring your journal"
          : "Open your backup";
    const shownProblem = interrupted ? state.problem : problem;
    const problemText = shownProblem ? backupProblemText(shownProblem) : null;

    return (
        <Sheet scroll testID="backup-restore-screen" style={styles.grow}>
            <PageHeader kicker={`Signed in as ${session.email}`} title={title} />
            <View style={styles.squares}>
                <Squares
                    cells={days}
                    columns={YEAR.columns}
                    testID="backup-restore-squares"
                    accessibilityLabel={`Days over the last year. Hatched days are still in the backup. ${waiting.length} entries to bring back.`}
                />
            </View>
            <View style={styles.legend}>
                <View style={styles.legendItem}>
                    <View style={styles.legendSquare}>
                        <Hatch pitch={3} thickness={1} />
                    </View>
                    <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                        In the backup
                    </Text>
                </View>
                <View style={styles.legendItem}>
                    <View style={[styles.legendSquare, styles.filled]} />
                    <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                        On this phone
                    </Text>
                </View>
            </View>

            {unlocked ? (
                <>
                    <Text
                        maxFontSizeMultiplier={SCALE.label}
                        style={styles.progress}
                        testID="backup-restore-progress"
                    >
                        <Text style={styles.count}>
                            {restoring && state.restore
                                ? `${state.restore.done} of ${state.restore.total}`
                                : `${restored} of ${restored}`}
                        </Text>{" "}
                        {restored === 1 ? "entry" : "entries"} on this phone
                    </Text>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                        {done
                            ? "Everything in the backup is on this phone again, and backup carries on from here: new entries are copied as you record them."
                            : "Each entry is opened on this phone as it arrives. You can keep using Oncesaid while this runs."}
                    </Text>
                </>
            ) : (
                <>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                        This account&apos;s backup holds {locked.length}{" "}
                        {locked.length === 1 ? "entry" : "entries"}. Type the code from your
                        recovery sheet to open it on this phone.
                    </Text>
                    <View style={[styles.field, problem !== null && styles.fieldWrong]}>
                        <TextInput
                            testID="backup-restore-code"
                            accessibilityLabel="Recovery code"
                            value={typed}
                            maxLength={40}
                            onChangeText={(text) => {
                                setTyped(text);
                                setProblem(null);
                            }}
                            onSubmitEditing={() => {
                                if (ready && !busy) unlock().catch(() => setBusy(false));
                            }}
                            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                            placeholderTextColor={PAPER.faint}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            spellCheck={false}
                            autoComplete="off"
                            returnKeyType="go"
                            submitBehavior="submit"
                            selectionColor={PAPER.ink}
                            maxFontSizeMultiplier={SCALE.text}
                            style={styles.input}
                        />
                    </View>
                </>
            )}

            {problemText ? (
                <View style={styles.problem}>
                    <ProblemNote
                        title={problemText.title}
                        detail={problemText.detail}
                        testID="backup-restore-problem"
                    />
                </View>
            ) : null}

            <View style={styles.spacer} />
            {done ? (
                <View style={styles.buttons}>
                    <InkButton
                        label="Done"
                        testID="backup-restore-done"
                        onPress={() => router.back()}
                    />
                    <InkButton
                        label="See backup"
                        variant="ghost"
                        testID="backup-restore-status"
                        onPress={() => router.replace("/backup-status")}
                    />
                </View>
            ) : interrupted ? (
                <InkButton
                    label="Try again"
                    testID="backup-restore-retry"
                    onPress={() => backend?.backup.resume()}
                />
            ) : unlocked ? null : (
                <>
                    <InkButton
                        label={busy ? "Opening" : "Open backup"}
                        testID="backup-restore-open"
                        disabled={!ready || busy}
                        onPress={() => {
                            unlock().catch(() => setBusy(false));
                        }}
                    />
                    <View style={styles.links}>
                        <Pressable
                            testID="backup-restore-not-now"
                            accessibilityRole="button"
                            hitSlop={8}
                            onPress={() => {
                                setLeaving(true);
                                backend?.account.signOut().catch(() => undefined);
                                router.back();
                            }}
                        >
                            <Text maxFontSizeMultiplier={SCALE.label} style={styles.link}>
                                Not now
                            </Text>
                        </Pressable>
                        <Pressable
                            testID="backup-restore-lost"
                            accessibilityRole="button"
                            hitSlop={8}
                            onPress={() =>
                                confirmDelete(
                                    () => setLeaving(true),
                                    () => router.back(),
                                )
                            }
                        >
                            <Text maxFontSizeMultiplier={SCALE.label} style={styles.link}>
                                Lost your recovery sheet?
                            </Text>
                        </Pressable>
                    </View>
                </>
            )}
        </Sheet>
    );
}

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
    filled: { backgroundColor: `${PAPER.ink}80` },
    progress: {
        fontFamily: FONT.labelMedium,
        fontSize: 13,
        lineHeight: 18,
        color: PAPER.soft,
        marginTop: 8,
    },
    count: { fontFamily: FONT.labelSemiBold, color: PAPER.ink },
    lead: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 16 },
    field: {
        height: 50,
        marginTop: 18,
        paddingHorizontal: 14,
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
    },
    fieldWrong: { borderStyle: "dashed" },
    input: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 16,
        letterSpacing: 1.2,
        color: PAPER.ink,
        height: 48,
        fontVariant: ["tabular-nums"],
    },
    problem: { marginTop: 14 },
    spacer: { flexGrow: 1, minHeight: 24 },
    buttons: { gap: 10 },
    links: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: 16,
        paddingHorizontal: 2,
    },
    link: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 14,
        color: PAPER.ink,
        textDecorationLine: "underline",
    },
});
