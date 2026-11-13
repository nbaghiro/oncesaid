/** Peaks are stored 50 a second, one byte each. */
export const PEAKS_PER_SECOND = 50;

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

/**
 * The design's pen line as an SVG path: points evenly spaced across `width`, alternating above
 * and below the centre line by each peak's height. A flat line when there are no peaks.
 */
export function penLine(peaks: readonly number[], width: number, height: number): string {
    const middle = height / 2;
    const reach = Math.max(0, middle - 2);
    if (peaks.length < 2) {
        return `M0 ${middle.toFixed(1)} L${width.toFixed(1)} ${middle.toFixed(1)}`;
    }
    const step = width / (peaks.length - 1);
    return peaks
        .map((peak, index) => {
            const y = middle + (index % 2 ? 1 : -1) * Math.min(1, Math.max(0, peak)) * reach;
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
