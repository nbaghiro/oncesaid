import { describe, expect, it } from "vitest";
import { ftsQuery, markWords, queryTerms, quoteCuts, quoteWindow, stem } from "./query.ts";
import type { Word } from "./words.ts";

const words = (text: string): Word[] =>
    text.split(" ").map((item, index) => ({ text: item, start: index, end: index + 0.5 }));

describe("queryTerms", () => {
    it("keeps the words worth searching for", () => {
        expect(queryTerms("What did Mum say about the garden?")).toEqual(["mum", "garden"]);
    });

    it("drops possessives, accents and repeats", () => {
        expect(queryTerms("Mum's café, mum")).toEqual(["mum", "cafe"]);
    });

    it("returns nothing for a question made only of stop words", () => {
        expect(queryTerms("what did I say?")).toEqual([]);
    });
});

describe("ftsQuery", () => {
    it("matches any term as a prefix", () => {
        expect(ftsQuery(["mum", "garden"])).toBe('"mum"* OR "garden"*');
    });

    it("escapes quotes and is empty for no terms", () => {
        expect(ftsQuery(['a"b'])).toBe('"a""b"*');
        expect(ftsQuery([])).toBe("");
    });
});

describe("stem", () => {
    it("brings forms of a word together", () => {
        expect(stem("gardening")).toBe("garden");
        expect(stem("Gardens.")).toBe("garden");
        expect(stem("running")).toBe("run");
        expect(stem("stories")).toBe("story");
    });

    it("leaves short words and double s alone", () => {
        expect(stem("is")).toBe("is");
        expect(stem("glass")).toBe("glass");
    });
});

describe("markWords", () => {
    const said = words("Mum called about the garden again. She loves gardening and her gardens.");

    it("marks the words that match by stem or prefix inside the range", () => {
        expect(markWords(said, 0, said.length - 1, ["mum", "garden"])).toEqual([0, 4, 8, 11]);
    });

    it("marks a word that starts with the term's stem, as the keyword search finds it", () => {
        expect(markWords(words("a bag of runner beans"), 0, 4, ["running"])).toEqual([3]);
    });

    it("stays inside the range", () => {
        expect(markWords(said, 5, 9, ["garden"])).toEqual([8]);
    });
});

describe("quoteWindow", () => {
    it("starts a few words before the first mark", () => {
        expect(quoteWindow([20], 0, 100, 10)).toEqual({ first: 14, last: 23 });
    });

    it("starts at the moment when nothing is marked", () => {
        expect(quoteWindow([], 5, 100, 10)).toEqual({ first: 5, last: 14 });
    });

    it("moves back to fill the window near the end", () => {
        expect(quoteWindow([98], 0, 100, 10)).toEqual({ first: 91, last: 100 });
    });

    it("fits a short moment whole", () => {
        expect(quoteWindow([3], 2, 6, 32)).toEqual({ first: 2, last: 6 });
    });

    it("starts at the sentence the match is in", () => {
        const said = words("we sat in the old house all day. Her garden looked so good today.");
        expect(quoteWindow([9], 0, 14, 8, said)).toEqual({ first: 8, last: 14 });
    });

    it("reaches back to a sentence start when it's close", () => {
        const said = words("Then she said the tomatoes go against the east wall again.");
        expect(quoteWindow([9], 0, 10, 32, said)).toEqual({ first: 0, last: 10 });
    });

    it("keeps a few words of context inside a long sentence", () => {
        const said = words(`${"and then ".repeat(10)}the garden grew`);
        expect(quoteWindow([21], 0, 22, 8, said)).toEqual({ first: 15, last: 22 });
    });
});

describe("quoteCuts", () => {
    const words = "We planted beans. The light lasts till 8 and the basil grew."
        .split(" ")
        .map((text) => ({ text }));

    it("sees a quote that starts and ends on sentence boundaries", () => {
        expect(quoteCuts(words, 0, 2)).toEqual({ before: false, after: false });
        expect(quoteCuts(words, 3, words.length - 1)).toEqual({ before: false, after: false });
    });

    it("sees a quote cut inside a sentence at either end", () => {
        expect(quoteCuts(words, 4, 7)).toEqual({ before: true, after: true });
        expect(quoteCuts(words, 1, 2)).toEqual({ before: true, after: false });
    });
});
