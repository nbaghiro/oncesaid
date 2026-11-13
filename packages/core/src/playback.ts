import { wordAt, type Word } from "./words.ts";

/** Seconds of the entry played before the words that matched, so a result starts mid-thought. */
export const PREROLL = 3;

/**
 * Where to start playing a search result: about `preroll` seconds before the match, moved back to
 * the start of the word playing there so playback never begins partway through a word.
 */
export function playFrom(words: readonly Word[], matchStart: number, preroll = PREROLL): number {
    const target = Math.max(0, matchStart - preroll);
    const index = wordAt(words, target);
    return index < 0 ? 0 : (words[index]?.start ?? 0);
}

/** The longest clip that can be shared from one moment. */
export const CLIP_MAX = 30;

/**
 * The range of a shared clip: from the first chosen word to the last, kept within `max` seconds
 * by ending at the last whole word that fits.
 */
export function clipRange(
    words: readonly Word[],
    firstWord: number,
    lastWord: number,
    max = CLIP_MAX,
): { start: number; end: number } {
    const first = words[firstWord];
    if (first === undefined || lastWord < firstWord) {
        throw new Error("A clip needs a first word and a last word after it.");
    }
    let end = first.end;
    for (let index = firstWord; index <= lastWord && index < words.length; index++) {
        const word = words[index];
        if (word === undefined || word.end - first.start > max) break;
        end = word.end;
    }
    return { start: first.start, end };
}

/**
 * The words shown while an entry plays. The anchor (usually the moment that was found) is one
 * page, and pages of the same size run from it in both directions, so the page holding `current`
 * is shown. Before anything has played (`current` below 0) the anchor is shown.
 */
export function passageAt(
    count: number,
    current: number,
    anchor: { first: number; last: number },
): { first: number; last: number } {
    if (count <= 0) return { first: 0, last: -1 };
    const anchorFirst = Math.min(Math.max(0, anchor.first), count - 1);
    const size = Math.max(1, anchor.last - anchorFirst + 1);
    if (current < 0)
        return { first: anchorFirst, last: Math.min(count - 1, anchorFirst + size - 1) };
    const page = Math.floor((Math.min(current, count - 1) - anchorFirst) / size);
    const first = anchorFirst + page * size;
    return { first: Math.max(0, first), last: Math.min(count - 1, first + size - 1) };
}

/** A time in the entry as "3:12", or "1:02:07" past an hour. */
export function clock(seconds: number): string {
    const whole = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const rest = String(whole % 60).padStart(2, "0");
    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
        : `${minutes}:${rest}`;
}
