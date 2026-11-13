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
