/** Peaks are stored 50 a second, one byte each. */
export const PEAKS_PER_SECOND = 50;

/** The recorder maps -50 dBFS to 0 dBFS onto 0 to 1. */
const FLOOR_DECIBELS = -50;

/** Points between the pen line's turns. */
export const PEN_SPACING = 2.5;

/** Quieter than this is never voice, even in a silent room: -44 dBFS. */
const QUIETEST_GATE = 10 ** (-44 / 20);

/** Voice never draws flatter than this, so a soft word still shows. */
const LEAST_VOICE = 0.1;

/** `peaks.bin` bytes as loudness values from 0 to 1. */
export function decodePeaks(bytes: Uint8Array): number[] {
    return Array.from(bytes, (byte) => byte / 255);
}

/**
 * `count` values drawn from the peaks: the loudest in each stretch when shrinking, so short words
 * don't vanish, and the nearest value when stretching.
 */
export function resample(peaks: readonly number[], count: number): number[] {
    if (count <= 0) return [];
    if (peaks.length === 0) return new Array<number>(count).fill(0);
    const out: number[] = [];
    for (let index = 0; index < count; index++) {
        const from = Math.floor((index * peaks.length) / count);
        const to = Math.max(from + 1, Math.floor(((index + 1) * peaks.length) / count));
        let loudest = 0;
        for (let peak = from; peak < to && peak < peaks.length; peak++) {
            loudest = Math.max(loudest, peaks[peak] ?? 0);
        }
        out.push(loudest);
    }
    return out;
}

/** A stored peak (0 to 1 on the recorder's dB scale) as linear amplitude. */
export function amplitude(peak: number): number {
    return peak > 0 ? 10 ** ((Math.min(1, peak) - 1) * (-FLOOR_DECIBELS / 20)) : 0;
}

function quantile(sorted: readonly number[], at: number): number {
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * at))] ?? 0;
}

/**
 * `count` heights from 0 to 1 for drawing a stored or found stretch of voice.
 *
 * Peaks are stored on a dB scale, where speech sits near the top, so they're turned back into
 * amplitude first: that keeps the dips between syllables deep. Each stretch is the average of its
 * peaks. Anything under a gate just above the room's own floor (from the quietest tenth of the
 * peaks that aren't digital silence, so padding doesn't lower it) is a pause and draws flat. The rest is scaled to 1.8 times the average voiced stretch,
 * as Telegram's voice notes do, so one loud word can't flatten the others.
 */
export function lineHeights(peaks: readonly number[], count: number): number[] {
    if (count <= 0) return [];
    const flat = new Array<number>(count).fill(0);
    if (peaks.length === 0) return flat;
    const amplitudes = peaks.map(amplitude);
    const sorted = amplitudes.filter((value) => value > 0).sort((a, b) => a - b);
    if (sorted.length === 0) return flat;
    const gate = Math.max(
        QUIETEST_GATE,
        Math.min(quantile(sorted, 0.1) * 2.5, quantile(sorted, 0.9) * 0.05),
    );
    const levels: number[] = [];
    for (let index = 0; index < count; index++) {
        const from = Math.floor((index * amplitudes.length) / count);
        const to = Math.max(from + 1, Math.floor(((index + 1) * amplitudes.length) / count));
        let sum = 0;
        let seen = 0;
        for (let peak = from; peak < to && peak < amplitudes.length; peak++) {
            sum += amplitudes[peak] ?? 0;
            seen += 1;
        }
        levels.push(seen > 0 ? sum / seen : 0);
    }
    const voiced = levels.filter((level) => level > gate);
    if (voiced.length === 0) return flat;
    const mean = voiced.reduce((total, level) => total + level, 0) / voiced.length;
    const reference = Math.max(gate * 4, Math.min(Math.max(...voiced), mean * 1.8));
    return levels.map((level) =>
        level > gate ? Math.max(LEAST_VOICE, Math.min(1, (level - gate) / (reference - gate))) : 0,
    );
}

/** How many turns the pen line makes across `width` points. */
export function penPoints(width: number): number {
    return Math.max(2, Math.round(width / PEN_SPACING) + 1);
}

/** How many of `count` points are drawn red when `played` (0 to 1) of the line has played. */
export function playedPoints(count: number, played: number): number {
    if (count < 2 || !(played > 0)) return 0;
    return Math.round((count - 1) * Math.min(1, played));
}

/**
 * The design's pen line as an SVG path: points evenly spaced across `width`, alternating above
 * and below the centre line by each height. A height of 0 sits on the centre line, so a pause
 * draws straight. A flat line when there are no heights.
 */
export function penLine(heights: readonly number[], width: number, height: number): string {
    const middle = height / 2;
    const reach = Math.max(0, middle - 1.5);
    if (heights.length < 2) {
        return `M0 ${middle.toFixed(1)} L${width.toFixed(1)} ${middle.toFixed(1)}`;
    }
    const step = width / (heights.length - 1);
    return heights
        .map((value, index) => {
            const y = middle + (index % 2 ? 1 : -1) * Math.min(1, Math.max(0, value)) * reach;
            return `${index ? "L" : "M"}${(index * step).toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" ");
}

/** The peaks covering `start` to `end` seconds of the entry. */
export function peaksBetween(peaks: readonly number[], start: number, end: number): number[] {
    const from = Math.max(0, Math.floor(start * PEAKS_PER_SECOND));
    const to = Math.min(peaks.length, Math.ceil(end * PEAKS_PER_SECOND - 1e-6));
    return to > from ? peaks.slice(from, to) : [];
}
