import { describe, expect, it } from "vitest";
import { decodePeaks, lineHeights, peaksBetween, penLine, resample } from "./peaks.ts";

describe("decodePeaks", () => {
    it("maps bytes to 0..1", () => {
        expect(decodePeaks(Uint8Array.from([0, 255, 51]))).toEqual([0, 1, 0.2]);
    });
});

describe("resample", () => {
    it("keeps the loudest value in each stretch when shrinking", () => {
        expect(resample([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
    });

    it("repeats values when stretching and fills zeros for no peaks", () => {
        expect(resample([0.5, 1], 4)).toEqual([0.5, 0.5, 1, 1]);
        expect(resample([], 3)).toEqual([0, 0, 0]);
        expect(resample([1], 0)).toEqual([]);
    });
});

describe("penLine", () => {
    it("alternates above and below the centre line", () => {
        expect(penLine([1, 1, 0], 10, 20)).toBe("M0.0 2.0 L5.0 18.0 L10.0 10.0");
    });

    it("draws a flat line without enough peaks", () => {
        expect(penLine([], 10, 20)).toBe("M0 10.0 L10.0 10.0");
    });
});

describe("peaksBetween", () => {
    it("takes the peaks for a time range at 50 a second", () => {
        const peaks = Array.from({ length: 200 }, (_, index) => index);
        expect(peaksBetween(peaks, 1, 1.1)).toEqual([50, 51, 52, 53, 54]);
        expect(peaksBetween(peaks, 5, 6)).toEqual([]);
    });
});

describe("lineHeights", () => {
    it("averages each stretch and scales the line by its loudest stretch", () => {
        expect(lineHeights([0.8, 0.8, 0.4, 0.4], 2)).toEqual([1, 0.25]);
    });

    it("keeps a quiet line quiet and silence flat", () => {
        expect(lineHeights([0.25, 0.25], 1)).toEqual([0.25]);
        expect(lineHeights([0, 0, 0.5, 0.5], 2)).toEqual([0, 1]);
        expect(lineHeights([], 2)).toEqual([0, 0]);
        expect(lineHeights([1], 0)).toEqual([]);
    });

    it("never draws speech flatter than a hair", () => {
        expect(lineHeights([1, 0.05], 2)).toEqual([1, 0.06]);
    });
});
