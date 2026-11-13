import { describe, expect, it } from "vitest";
import { moments } from "./moments.ts";
import type { Word } from "./words.ts";

const words: Word[] = Array.from({ length: 10 }, (_, index) => ({
    text: `w${index}`,
    start: index,
    end: index + 0.8,
}));

describe("moments", () => {
    it("makes overlapping passages that cover every word", () => {
        const found = moments(words, { size: 4, stride: 3 });
        expect(found.map((moment) => [moment.firstWord, moment.lastWord])).toEqual([
            [0, 3],
            [3, 6],
            [6, 9],
        ]);
        expect(found[1]).toMatchObject({ text: "w3 w4 w5 w6", start: 3, end: 6.8 });
    });

    it("ends the last passage at the last word", () => {
        const found = moments(words, { size: 4, stride: 4 });
        expect(found.at(-1)).toMatchObject({ firstWord: 8, lastWord: 9 });
    });

    it("returns nothing for an empty entry and rejects a stride wider than the passage", () => {
        expect(moments([])).toEqual([]);
        expect(() => moments(words, { size: 2, stride: 3 })).toThrow();
    });
});
