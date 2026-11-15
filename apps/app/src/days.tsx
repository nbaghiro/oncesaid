import { copiedCount } from "@oncesaid/core/backup-progress";
import { dayKey, recentDays } from "@oncesaid/core/year";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { backend, useBackupState, useSession } from "./backend.ts";
import { entryLength, entryLengthSpoken, entryWhen, journalSince } from "./entry-dates.ts";
import { usePeaks } from "./entry-peaks.ts";
import { GridLines } from "./grid-lines.tsx";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import {
    deleteEntry,
    useEntries,
    useEntryCounts,
    useEntryStats,
    type EntrySummary,
} from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAGE, PAPER, SCALE, TYPE } from "./paper.ts";
import { journalFile } from "./journal-files.ts";
import { PenLine } from "./pen-line.tsx";
import { stopIfPlaying } from "./player.ts";
import { useRecorder } from "./recorder.ts";
import { Squares, SquaresKey } from "./squares.tsx";
import { useTabBarSpace } from "./tab-bar.tsx";

/** Ten weeks of squares; tapped, the grid shows about a year at three weeks a row. */
const RECENT = { count: 70, columns: 14 } as const;
const YEAR = { count: 378, columns: 21 } as const;

function lineFor(entry: EntrySummary, recording: boolean): { text: string; quiet: boolean } {
    if (entry.status === "recording") {
        if (recording) return { text: "Recording now.", quiet: true };
        return {
            text: entry.statusDetail ?? "Oncesaid will finish saving this the next time it opens.",
            quiet: true,
        };
    }
    if (entry.status === "transcribing" || entry.status === "indexing") {
        return {
            text: entry.line || entry.statusDetail || "Writing out the words.",
            quiet: !entry.line,
        };
    }
    if (entry.status === "failed" && !hasAudio(entry)) {
        return { text: "This recording couldn't be saved.", quiet: true };
    }
    if (entry.line) return { text: entry.line, quiet: false };
    if (entry.statusDetail) return { text: entry.statusDetail, quiet: true };
    return { text: "No words were picked up in this one.", quiet: true };
}

/** A failed entry can still have its audio, for example when only transcription failed. */
function hasAudio(entry: EntrySummary): boolean {
    return entry.duration > 0 && journalFile(entry.audioPath).exists;
}

function confirmDelete(entry: EntrySummary) {
    Alert.alert(
        "Delete this entry?",
        `${entryWhen(entry.createdAt)}. Its recording and words are removed from this phone, and this can't be undone.`,
        [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    stopIfPlaying(entry.id);
                    deleteEntry(entry.id).catch(() => {
                        Alert.alert("This entry couldn't be deleted. Please try again.");
                    });
                },
            },
        ],
    );
}

function EntryRow({ entry, index, last }: { entry: EntrySummary; index: number; last: boolean }) {
    const recorder = useRecorder();
    const recording = recorder.phase !== "idle" && recorder.entryId === entry.id;
    const playable = entry.status !== "recording" && (entry.status !== "failed" || hasAudio(entry));
    const peaks = usePeaks(playable ? entry.peaksPath : null) ?? [];
    const line = lineFor(entry, recording);
    const when = entryWhen(entry.createdAt);
    const length = playable ? entryLength(entry.duration) : "";
    return (
        <Pressable
            testID={`days-entry-${index}`}
            accessibilityRole="button"
            accessibilityLabel={
                playable
                    ? `${when}, ${entryLengthSpoken(entry.duration)}. ${line.text}`
                    : `${when}. ${line.text}`
            }
            accessibilityHint={
                playable
                    ? "Opens the entry. Touch and hold to delete it."
                    : "Touch and hold to delete it."
            }
            disabled={recording}
            onPress={() => {
                if (playable) router.push({ pathname: "/entry/[id]", params: { id: entry.id } });
            }}
            onLongPress={() => confirmDelete(entry)}
            style={({ pressed }) => [
                styles.entry,
                last && styles.lastEntry,
                pressed && styles.pressed,
            ]}
        >
            <View style={styles.meta}>
                <Text maxFontSizeMultiplier={SCALE.label} style={[styles.label, styles.when]}>
                    {when}
                </Text>
                {length ? (
                    <Text maxFontSizeMultiplier={SCALE.label} style={[styles.label, styles.length]}>
                        {length}
                    </Text>
                ) : null}
            </View>
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={[styles.line, line.quiet && styles.quiet]}
                numberOfLines={3}
            >
                {line.text}
            </Text>
            {playable ? <PenLine peaks={peaks} height={18} /> : null}
        </Pressable>
    );
}

function YearSquares({ wide, onToggle }: { wide: boolean; onToggle: () => void }) {
    const counts = useEntryCounts();
    const [today, setToday] = useState(() => dayKey(Date.now()));
    useFocusEffect(
        useCallback(() => {
            setToday(dayKey(Date.now()));
        }, []),
    );
    const shape = wide ? YEAR : RECENT;
    const cells = recentDays(counts ?? new Map(), today, shape.count);
    return (
        <View style={styles.squares}>
            <Squares
                cells={cells}
                columns={shape.columns}
                onPress={onToggle}
                testID="days-squares"
                accessibilityLabel={
                    wide
                        ? "Days with entries over the last year. Show the last ten weeks."
                        : "Days with entries over the last ten weeks. Show the whole year."
                }
            />
            {wide ? <SquaresKey /> : null}
        </View>
    );
}

/** Under the year: whether the entries are backed up, and the way in to backup. */
function BackupLine({ entries }: { entries: readonly EntrySummary[] }) {
    const session = useSession();
    const state = useBackupState();
    if (backend === null || entries.length === 0) return null;
    const on = session !== null && state.on;
    const count = copiedCount(entries, new Set(state.copied));
    const text = !on
        ? count.total === 1
            ? "This entry is only on this phone."
            : `These ${count.total} entries are only on this phone.`
        : count.copied === count.total
          ? count.total === 1
              ? "This entry is backed up."
              : `All ${count.total} entries are backed up.`
          : `${count.copied} of ${count.total} entries are backed up.`;
    return (
        <View style={styles.backup}>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.backupText} testID="days-backup">
                {text}
            </Text>
            <InkButton
                label={on ? "See backup" : "Back them up"}
                variant="ghost"
                testID="days-backup-open"
                onPress={() => router.push(on ? "/backup-status" : "/backup")}
            />
        </View>
    );
}

function EmptyJournal() {
    return (
        <View style={styles.empty} testID="days-empty">
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.emptyText}>
                Your entries will show up here, newest first. Each day you record something fills in
                a square.
            </Text>
            <InkButton
                label="Record your first entry"
                icon="mic"
                variant="ghost"
                testID="days-record-first"
                onPress={() => router.navigate("/")}
                style={styles.emptyButton}
            />
            {backend ? (
                <InkButton
                    label="Restore from a backup"
                    variant="ghost"
                    testID="days-restore"
                    onPress={() => router.push({ pathname: "/backup", params: { restore: "1" } })}
                />
            ) : null}
        </View>
    );
}

/** Recent days as squares, then every entry newest first with its pen line. */
export function Days() {
    const insets = useSafeAreaInsets();
    const tabSpace = useTabBarSpace();
    const entries = useEntries();
    const stats = useEntryStats();
    const [wide, setWide] = useState(false);
    const list = entries ?? [];

    const header = (
        <>
            <PageHeader
                kicker={stats ? journalSince(stats.count, stats.firstAt) : " "}
                title="Days"
                actions={
                    <>
                        <IconButton
                            icon="keep"
                            label="Kept moments"
                            testID="days-kept"
                            onPress={() => router.push("/kept")}
                        />
                        <IconButton
                            icon="settings"
                            label="Settings"
                            testID="days-settings"
                            onPress={() => router.push("/settings")}
                        />
                    </>
                }
            />
            <YearSquares wide={wide} onToggle={() => setWide((value) => !value)} />
            {wide ? <BackupLine entries={list} /> : null}
        </>
    );

    return (
        <View style={styles.page} testID="days-screen">
            <GridLines />
            <FlatList
                data={list}
                keyExtractor={(entry) => entry.id}
                renderItem={({ item, index }) => (
                    <EntryRow entry={item} index={index} last={index === list.length - 1} />
                )}
                ListHeaderComponent={header}
                ListEmptyComponent={entries ? <EmptyJournal /> : undefined}
                style={[styles.list, { marginTop: insets.top }]}
                contentContainerStyle={{
                    paddingTop: PAGE.top,
                    paddingHorizontal: PAGE.side,
                    paddingBottom: tabSpace,
                }}
                showsVerticalScrollIndicator={false}
                initialNumToRender={8}
                windowSize={7}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: PAPER.sheet },
    list: { flex: 1 },
    squares: { marginTop: 6, marginBottom: 14 },
    entry: {
        paddingTop: 10,
        paddingBottom: 12,
        borderBottomWidth: 1.5,
        borderBottomColor: PAPER.ink,
    },
    lastEntry: { borderBottomWidth: 0 },
    backup: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        marginTop: -2,
        marginBottom: 12,
        paddingTop: 12,
        borderTopWidth: 1.5,
        borderTopColor: PAPER.ink,
    },
    backupText: {
        flex: 1,
        fontFamily: FONT.label,
        fontSize: 14,
        lineHeight: 19,
        color: PAPER.ink,
    },
    pressed: { opacity: 0.6 },
    meta: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        columnGap: 12,
    },
    when: { flexShrink: 1 },
    length: { flexShrink: 0, marginLeft: "auto" },
    label: TYPE.label,
    line: { ...TYPE.said, lineHeight: 24, marginTop: 3, marginBottom: 1 },
    quiet: { color: PAPER.soft },
    empty: { paddingTop: 6, gap: 16, alignItems: "flex-start" },
    emptyText: { ...TYPE.hint, fontSize: 17, lineHeight: 24 },
    emptyButton: { paddingVertical: 9, paddingHorizontal: 14 },
});
