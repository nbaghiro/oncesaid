import { MOMENT_OPTIONS } from "@oncesaid/core/moments";
import { clock, passageAt } from "@oncesaid/core/playback";
import { firstLine } from "@oncesaid/core/transcript";
import { joinWords, wordAt } from "@oncesaid/core/words";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";

import { momentWhen, partOfDay } from "./entry-dates.ts";
import { usePeaks } from "./entry-peaks.ts";
import { IconButton } from "./icon-button.tsx";
import { journalFile } from "./journal-files.ts";
import { InkButton } from "./ink-button.tsx";
import { keepMoment, unkeepMoment, useEntry, useKeptMoment, type Entry } from "./journal.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { PenLine } from "./pen-line.tsx";
import { pause, play, playbackState, resume, seek, usePlayback } from "./player.ts";
import { SaidText } from "./said-text.tsx";
import { Sheet } from "./sheet.tsx";

/** A moment plays on a little past its last word, so the voice isn't cut mid-breath. */
const TAIL = 0.5;
const SIDE_WIDTH = 104;

function number(value: string | undefined): number | null {
    if (value === undefined) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function BackButton() {
    return (
        <IconButton
            icon="back"
            label="Back"
            testID="moment-back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/days"))}
        />
    );
}

/** Says why there are no words, and that the recording plays when its file is there. */
function noWords(entry: Entry): string {
    const plays = journalFile(entry.audioPath).exists;
    if (entry.statusDetail) {
        return plays
            ? `${entry.statusDetail} The recording still plays in full.`
            : entry.statusDetail;
    }
    return plays
        ? "No words were picked up in this one. It still plays in full."
        : "No words were picked up in this one.";
}

/** VoiceOver's swipe up or down moves this many seconds. */
const STEP = 5;

/** The pen line of the whole entry, played part in red, that a finger can drag through. */
function Scrubber({
    peaks,
    time,
    duration,
    onSeek,
}: {
    peaks: readonly number[];
    time: number;
    duration: number;
    onSeek: (fraction: number) => void;
}) {
    const [width, setWidth] = useState(0);
    const played = duration > 0 ? time / duration : 0;
    const at = (event: GestureResponderEvent) => {
        if (width > 0) onSeek(Math.min(1, Math.max(0, event.nativeEvent.locationX / width)));
    };
    const step = (seconds: number) => {
        if (duration > 0) onSeek(Math.min(1, Math.max(0, (time + seconds) / duration)));
    };
    return (
        <View
            testID="moment-scrubber"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Position in the entry"
            accessibilityValue={{ text: `${clock(time)} of ${clock(duration)}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === "increment") step(STEP);
                if (event.nativeEvent.actionName === "decrement") step(-STEP);
            }}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            style={styles.scrubber}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={at}
            onResponderMove={at}
        >
            <View pointerEvents="none">
                {width > 0 ? (
                    <PenLine peaks={peaks} width={width} height={46} points={60} played={played} />
                ) : null}
            </View>
        </View>
    );
}

function Passage({
    entry,
    start,
    first,
    last,
}: {
    entry: Entry;
    start: number;
    first: number | null;
    last: number | null;
}) {
    const playback = usePlayback();
    const peaks = usePeaks(entry.peaksPath) ?? [];
    const words = entry.words;
    const hasRange = first !== null && last !== null && last >= first && first < words.length;
    // A found moment starts playing a little before its first word, so those words show too.
    const anchor = hasRange
        ? {
              first: Math.max(0, Math.min(first, wordAt(words, start))),
              last: Math.min(last, words.length - 1),
          }
        : { first: 0, last: Math.min(words.length, MOMENT_OPTIONS.size) - 1 };
    const momentEnd = hasRange ? (words[anchor.last]?.end ?? entry.duration) + TAIL : null;
    const source = { entryId: entry.id, audioPath: entry.audioPath, duration: entry.duration };

    const mine = playback.entryId === entry.id;
    const duration = mine && playback.duration > 0 ? playback.duration : entry.duration;
    const time = mine ? playback.time : start;
    const current = mine ? wordAt(words, time) : -1;
    const passage = passageAt(words.length, current, anchor);
    const shown = words.slice(passage.first, passage.last + 1);
    const kept = useKeptMoment(entry.id, passage.first, passage.last);

    // Leaving the screen stops this entry, so audio never plays on with nothing showing it.
    useEffect(
        () => () => {
            if (playbackState().entryId === entry.id && playbackState().playing) pause();
        },
        [entry.id],
    );

    function toggle() {
        if (mine && playback.playing) {
            pause();
            return;
        }
        const ended = momentEnd !== null && playback.time >= momentEnd - TAIL - 0.05;
        const atEnd = duration > 0 && playback.time >= duration - 0.05;
        const started =
            mine && playback.time > 0 && !ended && !atEnd
                ? resume()
                : play({ ...source, from: start, until: momentEnd, key: "moment" });
        started.catch(() => undefined);
    }

    function full() {
        play({ ...source, from: 0, until: null, key: "full" }).catch(() => undefined);
    }

    function keep() {
        const head = words[passage.first];
        const tail = words[passage.last];
        if (head === undefined || tail === undefined) return;
        const write = kept
            ? unkeepMoment(kept.id)
            : keepMoment({
                  entryId: entry.id,
                  firstWord: passage.first,
                  lastWord: passage.last,
                  start: head.start,
                  end: tail.end,
                  text: joinWords(shown),
              });
        write.catch(() => undefined);
    }

    // Untitled, a passage from the start would repeat the opening line right under it.
    const title =
        entry.title || (passage.first > 0 && firstLine(words, 44)) || partOfDay(entry.createdAt);
    const playing = mine && playback.playing;
    return (
        <>
            <PageHeader
                kicker={momentWhen(entry.createdAt)}
                title={title}
                leading={
                    <View style={styles.leading}>
                        <BackButton />
                        <IconButton
                            icon="share"
                            label="Share this moment"
                            testID="moment-share"
                            disabled={shown.length === 0}
                            onPress={() =>
                                router.push({
                                    pathname: "/share",
                                    params: {
                                        entry: entry.id,
                                        first: String(passage.first),
                                        last: String(passage.last),
                                    },
                                })
                            }
                        />
                    </View>
                }
            />
            <ScrollView style={styles.passage} showsVerticalScrollIndicator={false}>
                {shown.length > 0 ? (
                    <SaidText
                        testID="moment-words"
                        words={shown}
                        {...(mine ? { current: current - passage.first } : {})}
                        style={styles.karaoke}
                    />
                ) : (
                    <Text
                        maxFontSizeMultiplier={SCALE.text}
                        testID="moment-no-words"
                        style={styles.noWords}
                    >
                        {noWords(entry)}
                    </Text>
                )}
            </ScrollView>
            <Scrubber
                peaks={peaks}
                time={time}
                duration={duration}
                onSeek={(fraction) => {
                    seek(source, fraction * duration).catch(() => undefined);
                }}
            />
            <View style={styles.times}>
                <Text maxFontSizeMultiplier={SCALE.text} testID="moment-time" style={styles.time}>
                    {clock(time)}
                </Text>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.time}>
                    {clock(duration)}
                </Text>
            </View>
            <View style={styles.controls}>
                <View style={styles.side}>
                    <InkButton
                        label="Full"
                        icon="full"
                        variant="ghost"
                        testID="moment-full"
                        accessibilityLabel="Play the whole entry"
                        onPress={full}
                        style={styles.sideButton}
                    />
                </View>
                <IconButton
                    icon={playing ? "pause" : "play"}
                    label={playing ? "Pause" : "Play this moment"}
                    testID="moment-play"
                    onPress={toggle}
                    filled
                    size={64}
                />
                <View style={[styles.side, styles.sideEnd]}>
                    <InkButton
                        label={kept ? "Kept" : "Keep"}
                        icon={kept ? "kept" : "keep"}
                        variant="ghost"
                        testID="moment-keep"
                        accessibilityLabel={
                            kept ? "Kept. Tap to stop keeping it" : "Keep this moment"
                        }
                        disabled={shown.length === 0}
                        onPress={keep}
                        style={styles.sideButton}
                    />
                </View>
            </View>
        </>
    );
}

/** An entry playing with its words lighting up, opened at a found moment or from the start. */
export function Moment() {
    const params = useLocalSearchParams<{
        id: string;
        start?: string;
        first?: string;
        last?: string;
    }>();
    const entry = useEntry(params.id);
    return (
        <Sheet testID="moment-screen">
            {entry === undefined ? null : entry === null || entry.deletedAt !== null ? (
                <>
                    <PageHeader kicker="Oncesaid" title="Not found" leading={<BackButton />} />
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.noWords}>
                        This entry isn&apos;t in your journal any more.
                    </Text>
                </>
            ) : (
                <Passage
                    entry={entry}
                    start={number(params.start) ?? 0}
                    first={number(params.first)}
                    last={number(params.last)}
                />
            )}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    leading: { flex: 1, flexDirection: "row", justifyContent: "space-between" },
    passage: { flex: 1, marginTop: 6 },
    karaoke: { fontFamily: FONT.said, fontSize: 23, lineHeight: 32, color: PAPER.ink },
    noWords: { ...TYPE.hint, marginTop: 6 },
    scrubber: { paddingVertical: 8, marginTop: 4 },
    times: { flexDirection: "row", justifyContent: "space-between", marginTop: -2 },
    time: {
        fontFamily: FONT.labelMedium,
        fontSize: 11.5,
        color: PAPER.soft,
        fontVariant: ["tabular-nums"],
    },
    controls: { flexDirection: "row", alignItems: "center", marginTop: 14 },
    side: { flex: 1, alignItems: "flex-start" },
    sideEnd: { alignItems: "flex-end" },
    sideButton: { width: SIDE_WIDTH },
});
