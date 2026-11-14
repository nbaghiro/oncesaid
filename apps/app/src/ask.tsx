import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
    Keyboard,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from "react-native";

import { useAccess } from "./access.ts";
import { ask, type AskOutcome, type AskResult } from "./ask-index.ts";
import { AskResultCard } from "./ask-result.tsx";
import { Icon } from "./icons.tsx";
import { InkButton } from "./ink-button.tsx";
import { audioPath } from "./journal-files.ts";
import { useJournalVersion } from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { pause, play, resume, usePlayback } from "./player.ts";
import { SearchStreak } from "./search-streak.tsx";
import { Sheet } from "./sheet.tsx";

/** The streak runs at least one pass, so a quick search still shows it working. */
const STREAK_MS = 1600;

type Search = { query: string; outcome: AskOutcome } | { query: string; failed: true };

function found(count: number): string {
    return count === 1 ? "1 moment in your own voice" : `${count} moments in your own voice`;
}

/** Search what you said, by meaning and keywords, and hear the moments in your own voice. */
export function Ask() {
    const access = useAccess();
    const playback = usePlayback();
    const changes = useJournalVersion();
    const [query, setQuery] = useState("");
    const [search, setSearch] = useState<Search | null>(null);
    const [searching, setSearching] = useState(false);
    const [streak, setStreak] = useState<{ x: number; y: number } | null>(null);
    const host = useRef<ComponentRef<typeof View>>(null);
    const input = useRef<ComponentRef<typeof TextInput>>(null);
    const run = useRef(0);

    /** Runs the query and shows what it finds, unless a newer search started meanwhile. */
    function fetchResults(query: string): Promise<void> {
        const id = ++run.current;
        return ask(query)
            .then((outcome) => {
                if (run.current === id) setSearch({ query, outcome });
            })
            .catch(() => {
                if (run.current === id) setSearch({ query, failed: true });
            })
            .finally(() => {
                if (run.current === id) setSearching(false);
            });
    }

    function runSearch(text: string) {
        const trimmed = text.trim();
        if (trimmed === "") {
            setSearch(null);
            return;
        }
        setSearching(true);
        host.current?.measureInWindow((x, y) => setStreak({ x, y }));
        const id = run.current + 1;
        setTimeout(() => {
            if (run.current === id) setStreak(null);
        }, STREAK_MS);
        fetchResults(trimmed).catch(() => undefined);
    }

    // Search again when the journal changes (a new entry, a delete), without the streak.
    const last = search?.query;
    useEffect(() => {
        if (last && access.canAsk) fetchResults(last).catch(() => undefined);
        // Only the journal's version should start this.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [changes]);

    function playResult(result: AskResult) {
        const on = playback.key === result.momentId && playback.entryId === result.entryId;
        if (on && playback.playing) {
            pause();
            return;
        }
        const inside = on && playback.time >= result.start && playback.time < result.end - 0.05;
        const started = inside
            ? resume()
            : play({
                  entryId: result.entryId,
                  audioPath: audioPath(result.entryId),
                  from: result.playFrom,
                  until: result.end + 0.4,
                  key: result.momentId,
                  duration: result.duration,
              });
        started.catch(() => undefined);
    }

    function openResult(result: AskResult) {
        router.push({
            pathname: "/entry/[id]",
            params: {
                id: result.entryId,
                start: String(result.playFrom),
                first: String(result.firstWord),
                last: String(result.lastWord),
            },
        });
    }

    const results = search && "outcome" in search ? search.outcome.results : [];
    const locked = !access.canAsk;
    const inputScale = Math.min(Math.max(useWindowDimensions().fontScale, 1), SCALE.text);

    return (
        <Sheet tabs scroll testID="ask-screen">
            <View
                ref={host}
                collapsable={false}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
            >
                {streak ? <SearchStreak origin={streak} /> : null}
            </View>
            <PageHeader kicker="Search your voice" title="Ask your journal" />
            <Pressable
                testID={locked ? "ask-paywall" : "ask-box"}
                accessible={locked}
                accessibilityRole={locked ? "button" : undefined}
                accessibilityLabel={locked ? "Searching needs Oncesaid Plus" : undefined}
                onPress={() => (locked ? router.push("/paywall") : input.current?.focus())}
                style={styles.box}
            >
                <View style={styles.mic}>
                    <Icon name="mic" size={18} color={PAPER.ink} />
                </View>
                {/* Scaled by hand: iOS doesn't scale a TextInput's placeholder with its text. */}
                <TextInput
                    allowFontScaling={false}
                    ref={input}
                    testID="ask-input"
                    accessibilityLabel="Ask your journal"
                    style={[
                        styles.input,
                        { fontSize: 18 * inputScale, minHeight: 28 * inputScale },
                    ]}
                    value={query}
                    onChangeText={(text) => {
                        setQuery(text);
                        if (text.trim() === "") setSearch(null);
                    }}
                    onSubmitEditing={() => runSearch(query)}
                    placeholder="Ask about a person, a place or a day"
                    placeholderTextColor={PAPER.faint}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                    autoCorrect={false}
                    editable={!locked}
                    pointerEvents={locked ? "none" : "auto"}
                    selectionColor={PAPER.ink}
                />
            </Pressable>
            {locked ? (
                <View style={styles.lockedBlock}>
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        testID="ask-locked"
                        style={styles.locked}
                    >
                        Your free trial has ended. Searching your journal needs Oncesaid Plus. Every
                        entry is still in Days to play, share and export.
                    </Text>
                    <InkButton
                        label="See Oncesaid Plus"
                        testID="ask-see-plus"
                        onPress={() => router.push("/paywall")}
                        style={styles.plus}
                    />
                </View>
            ) : search === null ? (
                <Text maxFontSizeMultiplier={SCALE.text} testID="ask-hint" style={styles.hint}>
                    Ask in your own words. You&apos;ll get the moments where you said it, and each
                    one plays in your voice from just before the words that matched.
                </Text>
            ) : "failed" in search ? (
                <Text maxFontSizeMultiplier={SCALE.text} testID="ask-failed" style={styles.hint}>
                    Your journal couldn&apos;t be searched just now. Please try again.
                </Text>
            ) : results.length === 0 ? (
                <Text maxFontSizeMultiplier={SCALE.text} testID="ask-empty" style={styles.hint}>
                    {searching
                        ? "Searching your journal."
                        : "Nothing you've said matches that yet. Try a name, a place or another word."}
                </Text>
            ) : (
                <>
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        testID="ask-count"
                        style={styles.found}
                    >
                        {found(results.length)}
                    </Text>
                    {results.map((result, index) => {
                        const on =
                            playback.key === result.momentId && playback.entryId === result.entryId;
                        const span = Math.max(0.1, result.end - result.start);
                        return (
                            <AskResultCard
                                key={result.momentId}
                                result={result}
                                index={index}
                                playing={on && playback.playing}
                                played={
                                    on
                                        ? Math.min(
                                              1,
                                              Math.max(0, (playback.time - result.start) / span),
                                          )
                                        : null
                                }
                                onPlay={() => {
                                    Keyboard.dismiss();
                                    playResult(result);
                                }}
                                onOpen={() => openResult(result)}
                            />
                        );
                    })}
                </>
            )}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    box: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderWidth: 2,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
        paddingVertical: 8,
        paddingHorizontal: 12,
        marginTop: 2,
    },
    mic: { width: 18, height: 18 },
    input: {
        flex: 1,
        fontFamily: FONT.said,
        fontSize: 18,
        minHeight: 28,
        paddingVertical: 2,
        color: PAPER.ink,
    },
    found: { ...TYPE.label, marginTop: 14, marginBottom: 6 },
    hint: { ...TYPE.hint, marginTop: 14 },
    lockedBlock: { marginTop: 14, gap: 14 },
    locked: { ...TYPE.hint },
    plus: { alignSelf: "flex-start" },
});
