import { describe, expect, it } from "vitest";
import { rank, type KeywordHit, type MeaningHit } from "./ranking.ts";

const keyword = (momentId: string, bm25: number, extra: Partial<KeywordHit> = {}): KeywordHit => ({
    momentId,
    entryId: momentId,
    firstWord: 0,
    lastWord: 47,
    createdAt: 1,
    bm25,
    ...extra,
});

const meaning = (
    momentId: string,
    similarity: number,
    extra: Partial<MeaningHit> = {},
): MeaningHit => ({
    momentId,
    entryId: momentId,
    firstWord: 0,
    lastWord: 47,
    createdAt: 1,
    similarity,
    ...extra,
});

describe("rank", () => {
    it("normalises keyword scores against the best hit", () => {
        const ranked = rank([keyword("a", -4), keyword("b", -2)], []);
        expect(ranked.map((hit) => [hit.momentId, hit.keyword])).toEqual([
            ["a", 1],
            ["b", 0.5],
        ]);
        expect(ranked[0]?.score).toBeCloseTo(0.6);
    });

    it("drops weak meaning hits and rescales the rest", () => {
        const ranked = rank([], [meaning("a", 0.1), meaning("b", 0.6)]);
        expect(ranked).toHaveLength(1);
        expect(ranked[0]?.meaning).toBeCloseTo(0.5);
        expect(ranked[0]?.score).toBeCloseTo(0.2);
    });

    it("adds both scores for a moment found both ways", () => {
        const ranked = rank([keyword("a", -1), keyword("b", -1)], [meaning("b", 1)]);
        expect(ranked[0]?.momentId).toBe("b");
        expect(ranked[0]?.score).toBeCloseTo(1);
    });

    it("keeps only the best of overlapping moments in one entry", () => {
        const ranked = rank(
            [
                keyword("a", -3, { entryId: "e", firstWord: 0, lastWord: 47 }),
                keyword("b", -2, { entryId: "e", firstWord: 24, lastWord: 71 }),
                keyword("c", -1, { entryId: "e", firstWord: 48, lastWord: 95 }),
            ],
            [],
        );
        expect(ranked.map((hit) => hit.momentId)).toEqual(["a", "c"]);
    });

    it("breaks ties with the newer entry and respects the limit", () => {
        const ranked = rank(
            [keyword("old", -1, { createdAt: 1 }), keyword("new", -1, { createdAt: 2 })],
            [],
            1,
        );
        expect(ranked.map((hit) => hit.momentId)).toEqual(["new"]);
    });

    it("returns nothing for no hits", () => {
        expect(rank([], [])).toEqual([]);
    });
});
