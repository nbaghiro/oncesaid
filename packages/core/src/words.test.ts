import { describe, expect, it } from "vitest";
import { joinWords, wordAt, type Word } from "./words.ts";

const words: Word[] = [
    { text: "She", start: 0, end: 0.3 },
    { text: "said", start: 0.3, end: 0.6 },
    { text: "east", start: 0.6, end: 1 },
    { text: "wall", start: 1, end: 1.4 },
    { text: ".", start: 1.4, end: 1.4 },
];

describe("wordAt", () => {
    it("finds the word playing at a time", () => {
        expect(wordAt(words, 0.65)).toBe(2);
        expect(wordAt(words, 1)).toBe(3);
    });

    it("returns -1 before the first word and the last word after the end", () => {
        expect(wordAt([{ text: "Hi", start: 0.5, end: 1 }], 0.2)).toBe(-1);
        expect(wordAt(words, 9)).toBe(4);
    });
});

describe("joinWords", () => {
    it("keeps punctuation on the word before it", () => {
        expect(joinWords(words)).toBe("She said east wall.");
    });
});
