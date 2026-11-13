import type { EmbedInfo } from "./embed";
import { Embedder } from "./embed";

/**
 * Development builds only. Checks the model on the simulator and ranks a few journal-like
 * passages against queries, for the dev tools and the merge step. Ranking uses vectors centred
 * on the passages' mean, as search does, so the order says whether meaning search is usable.
 */

const PASSAGES = [
    "Mum came over and we planted basil and tomatoes in the garden this morning.",
    "We swam out to the raft on the lake and the water was colder than last week.",
    "Made pancakes for breakfast and burnt the first one, as usual.",
    "Long day at the studio, the client wants the whole deck changed again.",
];

const QUERIES: { query: string; expected: number }[] = [
    { query: "gardening and plants", expected: 0 },
    { query: "swimming", expected: 1 },
    { query: "breakfast", expected: 2 },
    { query: "work stress", expected: 3 },
];

export type EmbedHarnessReport = {
    info: EmbedInfo;
    prepareError: string | null;
    /** Why embedding failed after `info` reported the model available, if it did. */
    embedError: string | null;
    msPerPassage: number;
    emptyTextIsZero: boolean;
    rankings: { query: string; best: number; expected: number; scores: number[] }[];
    /** How many queries ranked their expected passage first. */
    correct: number;
};

function row(vectors: Float32Array, index: number, dimension: number): Float32Array {
    return vectors.subarray(index * dimension, (index + 1) * dimension);
}

function centred(vector: Float32Array, mean: Float32Array): Float32Array {
    const out = vector.map((value, i) => value - (mean[i] ?? 0));
    const norm = Math.sqrt(out.reduce((sum, value) => sum + value * value, 0)) || 1;
    return out.map((value) => value / norm);
}

function dot(a: Float32Array, b: Float32Array): number {
    return a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
}

function message(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export async function runEmbedHarness(language = "en-US"): Promise<EmbedHarnessReport> {
    let prepareError: string | null = null;
    try {
        await Embedder.prepare(language);
    } catch (error) {
        prepareError = message(error);
    }
    try {
        return await rankPassages(language, prepareError);
    } catch (error) {
        const info = await Embedder.info(language);
        return {
            info,
            prepareError,
            embedError: message(error),
            msPerPassage: 0,
            emptyTextIsZero: false,
            rankings: [],
            correct: 0,
        };
    }
}

async function rankPassages(
    language: string,
    prepareError: string | null,
): Promise<EmbedHarnessReport> {
    const info = await Embedder.info(language);
    if (!info.available) {
        return {
            info,
            prepareError,
            embedError: null,
            msPerPassage: 0,
            emptyTextIsZero: false,
            rankings: [],
            correct: 0,
        };
    }

    const started = Date.now();
    const passages = await Embedder.embed([...PASSAGES, ""], language);
    const msPerPassage = (Date.now() - started) / PASSAGES.length;
    const { dimension, vectors } = passages;
    const emptyTextIsZero = row(vectors, PASSAGES.length, dimension).every((v) => v === 0);

    const mean = new Float32Array(dimension);
    for (let p = 0; p < PASSAGES.length; p += 1) {
        row(vectors, p, dimension).forEach((value, i) => {
            mean[i] = (mean[i] ?? 0) + value / PASSAGES.length;
        });
    }
    const rows = PASSAGES.map((_, p) => centred(row(vectors, p, dimension), mean));

    const queries = await Embedder.embed(
        QUERIES.map((q) => q.query),
        language,
    );
    const rankings = QUERIES.map(({ query, expected }, q) => {
        const vector = centred(row(queries.vectors, q, dimension), mean);
        const scores = rows.map((r) => Math.round(dot(vector, r) * 100) / 100);
        const best = scores.indexOf(Math.max(...scores));
        return { query, best, expected, scores };
    });

    return {
        info,
        prepareError,
        embedError: null,
        msPerPassage,
        emptyTextIsZero,
        rankings,
        correct: rankings.filter((r) => r.best === r.expected).length,
    };
}
