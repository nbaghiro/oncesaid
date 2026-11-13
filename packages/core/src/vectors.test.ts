import { describe, expect, it } from "vitest";
import { centre, cosine, fromBytes, mean, toBytes } from "./vectors.ts";

const v = (...values: number[]) => Float32Array.from(values);

describe("cosine", () => {
    it("is 1 for the same direction and 0 for a right angle", () => {
        expect(cosine(v(1, 2), v(2, 4))).toBeCloseTo(1);
        expect(cosine(v(1, 0), v(0, 3))).toBe(0);
    });

    it("is 0, not NaN, for a zero vector", () => {
        expect(cosine(v(0, 0), v(1, 1))).toBe(0);
    });
});

describe("mean and centre", () => {
    it("averages value by value", () => {
        expect(Array.from(mean([v(1, 3), v(3, 5)], 2))).toEqual([2, 4]);
        expect(Array.from(mean([], 2))).toEqual([0, 0]);
    });

    it("subtracts the mean and normalises", () => {
        const centred = centre(v(4, 4), v(1, 0));
        expect(centred[0]).toBeCloseTo(0.6);
        expect(centred[1]).toBeCloseTo(0.8);
    });

    it("gives zeros for a vector equal to the mean", () => {
        expect(Array.from(centre(v(1, 2), v(1, 2)))).toEqual([0, 0]);
    });
});

describe("bytes", () => {
    it("round-trips little-endian Float32", () => {
        const bytes = toBytes(v(1.5, -2));
        expect(Array.from(bytes.slice(0, 4))).toEqual([0, 0, 192, 63]);
        expect(Array.from(fromBytes(bytes, 2))).toEqual([1.5, -2]);
    });

    it("reads from an offset view and rejects short input", () => {
        const padded = new Uint8Array(9);
        padded.set(toBytes(v(3, 4)), 1);
        expect(Array.from(fromBytes(padded.subarray(1), 2))).toEqual([3, 4]);
        expect(() => fromBytes(new Uint8Array(4), 2)).toThrow();
    });
});
