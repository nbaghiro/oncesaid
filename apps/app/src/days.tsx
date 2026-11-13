import { dayKey, recentDays } from "@oncesaid/core/year";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { entryLength, entryLengthSpoken, entryWhen, journalSince } from "./entry-dates.ts";
import { usePeaks } from "./entry-peaks.ts";
import { GridLines } from "./grid-lines.tsx";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import {
    deleteEntry,
    useEntries,
    useEntryDays,
    useEntryStats,
    type EntrySummary,
} from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { PAGE, PAPER, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { Squares } from "./squares.tsx";
import { useTabBarSpace } from "./tab-bar.tsx";

/** Ten weeks of squares; tapped, the grid shows about a year at three weeks a row. */
const RECENT = { count: 70, columns: 14 } as const;
const YEAR = { count: 378, columns: 21 } as const;

function lineFor(entry: EntrySummary): { text: string; quiet: boolean } {
    if (entry.status === "recording") return { text: "Recording now.", quiet: true };
    if (entry.status === "transcribing" || entry.status === "indexing") {
        return { text: entry.line || "Writing out the words.", quiet: !entry.line };
    }
    if (entry.line) return { text: entry.line, quiet: false };
    return { text: "No words were picked up in this one.", quiet: true };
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
                    deleteEntry(entry.id).catch(() => {
                        Alert.alert("This entry couldn't be deleted. Please try again.");
                    });
                },
            },
        ],
    );
}

function EntryRow({ entry, index, last }: { entry: EntrySummary; index: number; last: boolean }) {
    const peaks = usePeaks(entry.status === "recording" ? null : entry.peaksPath) ?? [];
    const line = lineFor(entry);
    const when = entryWhen(entry.createdAt);
    return (
        <Pressable
            testID={`days-entry-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`${when}, ${entryLengthSpoken(entry.duration)}. ${line.text}`}
            accessibilityHint="Opens the entry. Touch and hold to delete it."
            disabled={entry.status === "recording"}
            onPress={() => router.push({ pathname: "/entry/[id]", params: { id: entry.id } })}
            onLongPress={() => confirmDelete(entry)}
            style={({ pressed }) => [
                styles.entry,
                last && styles.lastEntry,
                pressed && styles.pressed,
            ]}
        >
            <View style={styles.meta}>
                <Text style={styles.label}>{when}</Text>
                <Text style={styles.label}>{entryLength(entry.duration)}</Text>
            </View>
            <Text style={[styles.line, line.quiet && styles.quiet]} numberOfLines={3}>
                {line.text}
            </Text>
            <PenLine peaks={peaks} height={18} points={60} />
        </Pressable>
    );
}

function YearSquares({ wide, onToggle }: { wide: boolean; onToggle: () => void }) {
    const days = useEntryDays();
    const [today, setToday] = useState(() => dayKey(Date.now()));
    useFocusEffect(
        useCallback(() => {
            setToday(dayKey(Date.now()));
        }, []),
    );
    const shape = wide ? YEAR : RECENT;
    const cells = recentDays(days ?? new Set(), today, shape.count);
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
        </View>
    );
}

function EmptyJournal() {
    return (
        <View style={styles.empty} testID="days-empty">
            <Text style={styles.emptyText}>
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
    pressed: { opacity: 0.6 },
    meta: { flexDirection: "row", justifyContent: "space-between" },
    label: TYPE.label,
    line: { ...TYPE.said, lineHeight: 24, marginTop: 3, marginBottom: 1 },
    quiet: { color: PAPER.soft },
    empty: { paddingTop: 6, gap: 16, alignItems: "flex-start" },
    emptyText: { ...TYPE.hint, fontSize: 17, lineHeight: 24 },
    emptyButton: { paddingVertical: 9, paddingHorizontal: 14 },
});
