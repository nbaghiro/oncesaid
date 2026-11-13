import { joinWords, type Word } from "./words.ts";

/**
 * Adds words that just became final, keeping the list sorted by start and never overlapping: an
 * end past the next word's start is clipped to it.
 */
export function appendFinal(words: readonly Word[], incoming: readonly Word[]): Word[] {
    const all = [...words, ...incoming]
        .filter((word) => word.text.length > 0 && Number.isFinite(word.start))
        .map((word, order) => ({ word: { ...word }, order }))
        .sort((a, b) => a.word.start - b.word.start || a.order - b.order)
        .map(({ word }) => word);
    for (let index = 0; index < all.length - 1; index++) {
        const word = all[index];
        const next = all[index + 1];
        if (word !== undefined && next !== undefined && word.end > next.start) {
            word.end = Math.max(word.start, next.start);
        }
    }
    return all;
}

/** Record's live text: the final words in ink, then the words still being decided, faint. */
export function liveText(
    finals: readonly Word[],
    volatile: string,
): { said: string; forming: string } {
    return { said: joinWords(finals), forming: volatile.replace(/\s+/g, " ").trim() };
}

/**
 * A short line for an entry without a title: its first sentence, cut at a word boundary to at
 * most `maxChars` characters with an ellipsis when it had to be shortened.
 */
export function firstLine(words: readonly Word[], maxChars = 80): string {
    const text = joinWords(words).trim();
    const sentence = /^.+?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
    if (sentence.length <= maxChars) return sentence;
    const cut = sentence.slice(0, maxChars - 1);
    const space = cut.lastIndexOf(" ");
    const head = (space > maxChars / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "");
    return `${head}…`;
}
