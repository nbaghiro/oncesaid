/** One spoken word with where it sits in the entry's audio, in seconds from the start. */
export type Word = {
    text: string;
    start: number;
    end: number;
};

/** The index of the word playing at `time`, or the last word that started before it. */
export function wordAt(words: readonly Word[], time: number): number {
    let low = 0;
    let high = words.length - 1;
    let found = -1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const word = words[middle];
        if (word === undefined) break;
        if (word.start <= time) {
            found = middle;
            low = middle + 1;
        } else {
            high = middle - 1;
        }
    }
    return found;
}

/** Joins words back into readable text, keeping punctuation attached to the word before it. */
export function joinWords(words: readonly Word[]): string {
    return words
        .map((word) => word.text)
        .join(" ")
        .replace(/\s+([.,!?;:])/g, "$1");
}
