import { joinWords, type Word } from "./words.ts";

/**
 * A passage of an entry that search can return on its own: a few sentences of text with the time
 * range they cover. Passages overlap so a phrase that crosses a boundary is still found whole.
 */
export type Moment = {
    text: string;
    start: number;
    end: number;
    firstWord: number;
    lastWord: number;
};

export type MomentOptions = {
    /** Words in each passage. */
    size: number;
    /** Words between the starts of two passages. Less than `size`, so passages overlap. */
    stride: number;
};

export const MOMENT_OPTIONS: MomentOptions = { size: 48, stride: 24 };

export function moments(words: readonly Word[], options = MOMENT_OPTIONS): Moment[] {
    const { size, stride } = options;
    if (size < 1 || stride < 1 || stride > size) {
        throw new Error("A moment needs 1 or more words and a stride between 1 and its size.");
    }
    const found: Moment[] = [];
    for (let first = 0; first < words.length; first += stride) {
        const last = Math.min(first + size, words.length) - 1;
        const slice = words.slice(first, last + 1);
        const head = slice[0];
        const tail = slice[slice.length - 1];
        if (head === undefined || tail === undefined) break;
        found.push({
            text: joinWords(slice),
            start: head.start,
            end: tail.end,
            firstWord: first,
            lastWord: last,
        });
        if (last === words.length - 1) break;
    }
    return found;
}
