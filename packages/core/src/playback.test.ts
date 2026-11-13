import { describe, expect, it } from "vitest";
import { clipRange, clock, passageAt, playFrom } from "./playback.ts";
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

describe("passageAt", () => {
    const anchor = { first: 30, last: 77 };

    it("shows the anchor before anything has played", () => {
        expect(passageAt(200, -1, anchor)).toEqual({ first: 30, last: 77 });
    });

    it("keeps the anchor while the current word is inside it", () => {
        expect(passageAt(200, 50, anchor)).toEqual({ first: 30, last: 77 });
    });

    it("turns to the next page of the same size", () => {
        expect(passageAt(200, 78, anchor)).toEqual({ first: 78, last: 125 });
    });

    it("turns back to a shorter first page before the anchor", () => {
        expect(passageAt(200, 5, anchor)).toEqual({ first: 0, last: 29 });
    });

    it("ends the last page at the last word", () => {
        expect(passageAt(100, 99, anchor)).toEqual({ first: 78, last: 99 });
    });

    it("is empty when there are no words", () => {
        expect(passageAt(0, 3, anchor)).toEqual({ first: 0, last: -1 });
    });
});

describe("clock", () => {
    it("writes minutes and seconds", () => {
        expect(clock(192.7)).toBe("3:12");
        expect(clock(0)).toBe("0:00");
    });

    it("adds hours past an hour", () => {
        expect(clock(3727)).toBe("1:02:07");
    });
});
