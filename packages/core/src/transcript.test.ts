import { describe, expect, it } from "vitest";
import { appendFinal, firstLine, liveText } from "./transcript.ts";
import type { Word } from "./words.ts";

const word = (text: string, start: number, end: number): Word => ({ text, start, end });

describe("appendFinal", () => {
    it("appends in order and clips an end that runs into the next word", () => {
        const words = appendFinal([word("Long", 0, 0.5)], [word("day.", 0.4, 0.9)]);
        expect(words).toEqual([word("Long", 0, 0.4), word("day.", 0.4, 0.9)]);
    });

    it("sorts words that arrive out of order and drops empty ones", () => {
        const words = appendFinal([word("b", 2, 3)], [word("a", 1, 1.5), word("", 4, 5)]);
        expect(words.map((item) => item.text)).toEqual(["a", "b"]);
    });

    it("leaves the input lists untouched", () => {
        const first = [word("a", 0, 2)];
        appendFinal(first, [word("b", 1, 2)]);
        expect(first[0]?.end).toBe(2);
    });
});

describe("liveText", () => {
    it("joins the final words and tidies the forming text", () => {
        expect(liveText([word("Hello", 0, 1), word("there.", 1, 2)], "  how  are ")).toEqual({
            said: "Hello there.",
            forming: "how are",
        });
    });
});

describe("firstLine", () => {
    const sentence = (text: string) =>
        text.split(" ").map((item, index) => word(item, index, index + 1));

    it("stops at the end of the first sentence", () => {
        expect(firstLine(sentence("Long day . Then more"))).toBe("Long day.");
    });

    it("cuts a long sentence at a word with an ellipsis", () => {
        const line = firstLine(sentence("one two three four five six seven eight"), 20);
        expect(line).toBe("one two three four…");
        expect(line.length).toBeLessThanOrEqual(20);
    });

    it("is empty for no words", () => {
        expect(firstLine([])).toBe("");
    });
});
