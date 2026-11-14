import type { Word } from "./words.ts";

/** Words a question is made of that say nothing about what to find. */
const STOP_WORDS = new Set(
    (
        "a about above after again all also am an and any are as at be been before being below " +
        "between both but by can could did do does doing done down during each else ever few " +
        "for from further get got had has have having he her here hers herself him himself his " +
        "how i if in into is it its itself just let me mine more most my myself no nor not now " +
        "of off on once only or other our ours ourselves out over own really said same say " +
        "saying says she should so some such tell than that the their theirs them themselves " +
        "then there these they this those through to too told under until up us very was we " +
        "were what when where which while who whom whose why will with would you your yours " +
        "yourself yourselves anything something thing things talk talked talking mention " +
        "mentioned remember time times"
    ).split(" "),
);

function normalise(word: string): string {
    return word
        .toLowerCase()
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .replace(/['’]s$/u, "")
        .replace(/[^\p{L}\p{N}]/gu, "");
}

/** The words of a question worth searching for, lowercased, without stop or question words. */
export function queryTerms(query: string): string[] {
    const terms: string[] = [];
    for (const raw of query.split(/[^\p{L}\p{N}'’]+/u)) {
        const term = normalise(raw);
        if (term.length === 0 || STOP_WORDS.has(term) || terms.includes(term)) continue;
        terms.push(term);
    }
    return terms;
}

/** An FTS5 query matching any term as a prefix: `"mum"* OR "garden"*`. Empty for no terms. */
export function ftsQuery(terms: readonly string[]): string {
    return terms
        .map((term) => term.replace(/"/g, '""').trim())
        .filter((term) => term.length > 0)
        .map((term) => `"${term}"*`)
        .join(" OR ");
}

const SUFFIXES = ["ingly", "edly", "ing", "ies", "ied", "ed", "es", "ly", "s"];

/**
 * A light English stemmer, close enough to FTS5's porter tokenizer to mark the words that made a
 * moment match: "gardening", "gardens" and "garden" all become "garden".
 */
export function stem(word: string): string {
    const base = normalise(word);
    for (const suffix of SUFFIXES) {
        if (base.length - suffix.length < 3 || !base.endsWith(suffix)) continue;
        let root = base.slice(0, -suffix.length);
        if (suffix === "ies" || suffix === "ied") root += "y";
        if (suffix === "s" && root.endsWith("s")) return base;
        if (/(.)\1$/.test(root) && !/[lsz]$/.test(root)) root = root.slice(0, -1);
        return root;
    }
    return base;
}

/**
 * The indexes, between `firstWord` and `lastWord`, of the words that match a term: the same stem,
 * or a word that starts with the term or its stem, as FTS5 matches a prefix of the porter stem
 * ("running" finds "runner").
 */
export function markWords(
    words: readonly Word[],
    firstWord: number,
    lastWord: number,
    terms: readonly string[],
): number[] {
    const wanted = terms.map((term) => ({ term: normalise(term), stem: stem(term) }));
    const marks: number[] = [];
    const last = Math.min(lastWord, words.length - 1);
    for (let index = Math.max(0, firstWord); index <= last; index++) {
        const text = words[index]?.text;
        if (text === undefined) continue;
        const plain = normalise(text);
        const root = stem(text);
        if (plain.length === 0) continue;
        const matches = wanted.some(
            (term) =>
                term.stem === root ||
                plain.startsWith(term.term) ||
                (term.stem.length >= 3 && plain.startsWith(term.stem)),
        );
        if (matches) {
            marks.push(index);
        }
    }
    return marks;
}

/** How far back a quote reaches for the start of the sentence its match is in. */
const SENTENCE_REACH = 12;

const ENDS_SENTENCE = /[.!?]["')\]]*$/;

function startsSentence(words: readonly { text: string }[], index: number, floor: number): boolean {
    return index === floor || ENDS_SENTENCE.test(words[index - 1]?.text ?? "");
}

/**
 * Whether a quote of `words[first..last]` opens or closes partway through a sentence, so the card
 * can mark the cut with an ellipsis, as Days does.
 */
export function quoteCuts(
    words: readonly { text: string }[],
    first: number,
    last: number,
): { before: boolean; after: boolean } {
    return {
        before: first > 0 && !startsSentence(words, first, 0),
        after: last < words.length - 1 && !ENDS_SENTENCE.test(words[last]?.text ?? ""),
    };
}

/**
 * The words a result card quotes: up to `max` words, from the start of the sentence the first
 * mark is in when that's close, otherwise a few words before the mark so it reads in context,
 * or from the moment's start when nothing is marked. Without `words`, sentences aren't known.
 */
export function quoteWindow(
    marks: readonly number[],
    firstWord: number,
    lastWord: number,
    max = 32,
    words: readonly { text: string }[] = [],
): { first: number; last: number } {
    const size = Math.max(1, max);
    const mark = marks.find((index) => index >= firstWord && index <= lastWord);
    let first = mark === undefined ? firstWord : Math.max(firstWord, mark - 6);
    if (mark !== undefined && words.length > 0) {
        const floor = Math.max(firstWord, mark - SENTENCE_REACH);
        let start = mark;
        while (start > floor && !startsSentence(words, start, firstWord)) start -= 1;
        if (startsSentence(words, start, firstWord)) {
            first = start;
        } else {
            for (let index = first; index <= mark; index++) {
                if (startsSentence(words, index, firstWord)) {
                    first = index;
                    break;
                }
            }
        }
    }
    const last = Math.min(lastWord, first + size - 1);
    const fill = Math.max(firstWord, Math.min(first, last - size + 1));
    if (words.length === 0) return { first: fill, last };
    // Filling a short quote backwards stops at a sentence start, so it doesn't open mid-sentence.
    for (let index = fill; index < first; index++) {
        if (startsSentence(words, index, firstWord)) return { first: index, last };
    }
    return { first, last };
}
