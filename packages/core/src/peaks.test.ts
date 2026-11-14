import { describe, expect, it } from "vitest";
import {
    amplitude,
    decodePeaks,
    lineHeights,
    peaksBetween,
    penLine,
    penPoints,
    playedPoints,
    resample,
} from "./peaks.ts";

/** `seconds` of peaks at a level in dBFS, as the recorder stores them. */
function at(decibels: number, seconds: number): number[] {
    const value = Math.min(1, Math.max(0, (decibels + 50) / 50));
    return new Array<number>(Math.round(seconds * 50)).fill(value);
}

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

describe("amplitude", () => {
    it("turns the stored dB scale back into amplitude", () => {
        expect(amplitude(1)).toBe(1);
        expect(amplitude(0)).toBe(0);
        expect(amplitude(0.6)).toBeCloseTo(0.1);
    });
});

describe("lineHeights", () => {
    it("draws silence and a steady room flat", () => {
        expect(lineHeights(at(-80, 3), 10)).toEqual(new Array<number>(10).fill(0));
        expect(lineHeights(at(-46, 3), 10)).toEqual(new Array<number>(10).fill(0));
        expect(lineHeights([], 2)).toEqual([0, 0]);
        expect(lineHeights([1], 0)).toEqual([]);
    });

    it("draws a single word and keeps the room around it flat", () => {
        const peaks = [...at(-48, 1), ...at(-12, 0.4), ...at(-48, 1)];
        const heights = lineHeights(peaks, 24);
        const loud = heights
            .map((height, index) => (height > 0 ? index : -1))
            .filter((i) => i >= 0);
        expect(loud.length).toBeGreaterThan(0);
        expect(Math.min(...loud)).toBeGreaterThanOrEqual(9);
        expect(Math.max(...loud)).toBeLessThanOrEqual(14);
        expect(Math.max(...heights)).toBe(1);
    });

    it("keeps the dip between two syllables deep", () => {
        const peaks = [...at(-8, 0.2), ...at(-26, 0.2), ...at(-8, 0.2)];
        const [first, dip, last] = lineHeights(peaks, 3);
        expect(first).toBe(1);
        expect(last).toBe(1);
        expect(dip).toBeLessThan(0.2);
    });

    it("doesn't let one loud word flatten the rest", () => {
        const speech = [...at(-14, 2), ...at(-1, 0.2), ...at(-14, 2)];
        const heights = lineHeights(speech, 22);
        expect(Math.max(...heights)).toBe(1);
        expect(heights[2]).toBeGreaterThan(0.4);
    });

    it("never draws a soft word flatter than a hair", () => {
        const peaks = [...at(-6, 1), ...at(-30, 1)];
        expect(lineHeights(peaks, 2)).toEqual([1, 0.1]);
    });

    it("draws a long entry at a small width with its pauses lower", () => {
        const phrase = [...at(-12, 2), ...at(-60, 0.5)];
        const peaks = Array.from({ length: 720 }, () => phrase).flat();
        const heights = lineHeights(peaks, 56);
        expect(heights).toHaveLength(56);
        expect(heights.every((height) => height >= 0 && height <= 1)).toBe(true);
        expect(Math.max(...heights)).toBeGreaterThan(0.4);

        const spoken = [...at(-12, 20), ...at(-60, 20)];
        const halves = lineHeights(spoken, 10);
        expect(halves.slice(0, 5).every((height) => height > 0)).toBe(true);
        expect(halves.slice(5)).toEqual([0, 0, 0, 0, 0]);
    });
});

describe("penPoints and playedPoints", () => {
    it("makes a turn every 2.5 points", () => {
        expect(penPoints(356)).toBe(143);
        expect(penPoints(0)).toBe(2);
    });

    it("splits the line where it has played", () => {
        expect(playedPoints(141, 0.5)).toBe(70);
        expect(playedPoints(141, 1)).toBe(140);
        expect(playedPoints(141, 2)).toBe(140);
        expect(playedPoints(141, 0)).toBe(0);
        expect(playedPoints(141, Number.NaN)).toBe(0);
        expect(playedPoints(1, 0.5)).toBe(0);
    });
});

describe("penLine", () => {
    it("alternates above and below the centre line", () => {
        expect(penLine([1, 1, 0], 10, 20)).toBe("M0.0 1.5 L5.0 18.5 L10.0 10.0");
    });

    it("runs straight along the centre through a pause", () => {
        expect(penLine([0, 0, 0], 10, 20)).toBe("M0.0 10.0 L5.0 10.0 L10.0 10.0");
    });

    it("draws a flat line without enough heights", () => {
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
