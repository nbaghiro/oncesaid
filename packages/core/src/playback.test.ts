import { describe, expect, it } from "vitest";
import { clipRange, playFrom } from "./playback.ts";
import type { Word } from "./words.ts";

const words: Word[] = Array.from({ length: 20 }, (_, index) => ({
    text: `w${index}`,
    start: index * 2,
    end: index * 2 + 1.5,
}));

describe("playFrom", () => {
    it("starts at the word playing a few seconds before the match", () => {
        expect(playFrom(words, 13)).toBe(10);
    });

    it("never starts before the beginning", () => {
        expect(playFrom(words, 1)).toBe(0);
    });
});

describe("clipRange", () => {
    it("runs from the first chosen word to the end of the last", () => {
        expect(clipRange(words, 2, 4)).toEqual({ start: 4, end: 9.5 });
    });

    it("stops at the last whole word that fits the limit", () => {
        expect(clipRange(words, 0, 19, 10)).toEqual({ start: 0, end: 9.5 });
    });

    it("rejects a range that ends before it starts", () => {
        expect(() => clipRange(words, 5, 2)).toThrow();
    });
});
