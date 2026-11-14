import { playFrom } from "@oncesaid/core/playback";
import { markWords, queryTerms, quoteCuts, quoteWindow, ftsQuery } from "@oncesaid/core/query";
import { rank, type KeywordHit, type MeaningHit } from "@oncesaid/core/ranking";
import { centre, cosine, fromBytes, mean } from "@oncesaid/core/vectors";
import type { Word } from "@oncesaid/core/words";

import { Embedder, type EmbedInfo } from "../modules/embed/embed.ts";
import { recordErrorMessage } from "../modules/record/record.ts";
import { database } from "./database.ts";
import { parseWords } from "./journal.ts";
import { journalLocale } from "./settings.ts";

/**
 * Ask: keyword search (FTS5) and search by meaning (embeddings), merged by `rank` in core and
 * returned as moments with their quote, marked words and where to start playing.
 */

export type AskWord = Word & { index: number; marked: boolean };

export type AskResult = {
    momentId: string;
    entryId: string;
    createdAt: number;
    duration: number;
    peaksPath: string;
    firstWord: number;
    lastWord: number;
    /** The moment's range in the entry's audio. */
    start: number;
    end: number;
    /** The quoted words, each with its index in the entry and whether it matched. */
    quote: AskWord[];
    /** Indexes of every matched word in the moment. */
    marks: number[];
    /** About 3 seconds before the first match, at a word boundary. */
    playFrom: number;
    score: number;
    keyword: number;
    meaning: number;
};

export type AskOutcome = {
    results: AskResult[];
    terms: string[];
    /** Whether meaning search ran. False on the simulator and before the model is on the phone. */
    meaning: boolean;
};

const KEYWORD_LIMIT = 200;
const MEANING_LIMIT = 200;

const embedInfo = new Map<string, Promise<EmbedInfo>>();

/** Whether meaning search can run for a language, asked once a launch. */
export function embedderFor(locale: string): Promise<EmbedInfo> {
    let found = embedInfo.get(locale);
    if (found === undefined) {
        found = Embedder.info(locale).catch((error: unknown): EmbedInfo => ({
            language: locale,
            available: false,
            model: "",
            dimension: 0,
            reason: recordErrorMessage(error),
        }));
        embedInfo.set(locale, found);
    }
    return found;
}

type IndexRow = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    createdAt: number;
};

type VectorIndex = {
    model: string;
    dimension: number;
    mean: Float32Array;
    rows: IndexRow[];
    vectors: Float32Array[];
};

let loaded: Promise<VectorIndex | null> | null = null;

/** Drops the in-memory vectors, so the next Ask reads them again. Ingest calls it. */
export function invalidateAskIndex(): void {
    loaded = null;
}

async function loadIndex(info: EmbedInfo): Promise<VectorIndex | null> {
    const db = await database();
    const rows = await db.getAllAsync<{
        moment_id: string;
        entry_id: string;
        first_word: number;
        last_word: number;
        created_at: number;
        dimension: number;
        vector: Uint8Array;
    }>(
        `SELECT x.moment_id, m.entry_id, m.first_word, m.last_word, e.created_at, x.dimension, x.vector
         FROM embeddings x JOIN moments m ON m.id = x.moment_id JOIN entries e ON e.id = m.entry_id
         WHERE e.deleted_at IS NULL AND x.model = ?`,
        info.model,
    );
    if (rows.length === 0) return null;
    const raw = rows.map((row) => fromBytes(row.vector, row.dimension));
    const centreOf = mean(raw, info.dimension);
    return {
        model: info.model,
        dimension: info.dimension,
        mean: centreOf,
        rows: rows.map((row) => ({
            momentId: row.moment_id,
            entryId: row.entry_id,
            firstWord: row.first_word,
            lastWord: row.last_word,
            createdAt: row.created_at,
        })),
        vectors: raw.map((vector) => centre(vector, centreOf)),
    };
}

async function keywordHits(terms: string[]): Promise<KeywordHit[]> {
    const match = ftsQuery(terms);
    if (match === "") return [];
    const db = await database();
    const rows = await db.getAllAsync<{
        id: string;
        entry_id: string;
        first_word: number;
        last_word: number;
        created_at: number;
        score: number;
    }>(
        `SELECT m.id, m.entry_id, m.first_word, m.last_word, e.created_at,
                bm25(moments_search) AS score
         FROM moments_search
         JOIN moments m ON m.rowid = moments_search.rowid
         JOIN entries e ON e.id = m.entry_id
         WHERE moments_search MATCH ? AND e.deleted_at IS NULL
         ORDER BY score LIMIT ?`,
        match,
        KEYWORD_LIMIT,
    );
    return rows.map((row) => ({
        momentId: row.id,
        entryId: row.entry_id,
        firstWord: row.first_word,
        lastWord: row.last_word,
        createdAt: row.created_at,
        bm25: row.score,
    }));
}

async function meaningHits(query: string, terms: string[]): Promise<MeaningHit[] | null> {
    const locale = journalLocale();
    const info = await embedderFor(locale);
    if (!info.available) return null;
    if (loaded === null) loaded = loadIndex(info);
    const index = await loaded;
    if (index === null || index.model !== info.model) return [];
    const text = terms.length > 0 ? terms.join(" ") : query.trim();
    const embedded = await Embedder.embed([text], locale);
    if (embedded.model !== index.model) return [];
    const target = centre(embedded.vectors.subarray(0, index.dimension), index.mean);
    return index.rows
        .map((row, position) => ({
            ...row,
            similarity: cosine(target, index.vectors[position] ?? new Float32Array(0)),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, MEANING_LIMIT);
}

/** Searches the journal. An empty query returns no results. */
export async function ask(query: string): Promise<AskOutcome> {
    const terms = queryTerms(query);
    if (query.trim() === "") return { results: [], terms, meaning: false };

    const [keyword, meaning] = await Promise.all([
        keywordHits(terms),
        meaningHits(query, terms).catch(() => null),
    ]);
    const ranked = rank(keyword, meaning ?? []);
    if (ranked.length === 0) return { results: [], terms, meaning: meaning !== null };

    const db = await database();
    const ids = [...new Set(ranked.map((hit) => hit.entryId))];
    const entries = await db.getAllAsync<{
        id: string;
        created_at: number;
        duration: number;
        peaks_path: string;
        words: string;
    }>(
        `SELECT id, created_at, duration, peaks_path, words FROM entries
         WHERE id IN (${ids.map(() => "?").join(", ")})`,
        ...ids,
    );
    const byId = new Map(
        entries.map((entry) => [entry.id, { ...entry, parsed: parseWords(entry.words) }]),
    );

    const results: AskResult[] = [];
    for (const hit of ranked) {
        const entry = byId.get(hit.entryId);
        if (entry === undefined) continue;
        const words = entry.parsed;
        const first = words[hit.firstWord];
        const last = words[hit.lastWord];
        if (first === undefined || last === undefined) continue;
        const marks = markWords(words, hit.firstWord, hit.lastWord, terms);
        const window = quoteWindow(marks, hit.firstWord, hit.lastWord, 32, words);
        const matchStart =
            marks[0] === undefined ? first.start : (words[marks[0]]?.start ?? first.start);
        const marked = new Set(marks);
        const cuts = quoteCuts(words, window.first, window.last);
        const quote = words.slice(window.first, window.last + 1).map((word, offset) => ({
            ...word,
            index: window.first + offset,
            marked: marked.has(window.first + offset),
        }));
        const head = quote[0];
        const tail = quote[quote.length - 1];
        if (cuts.before && head) quote[0] = { ...head, text: `…${head.text}` };
        if (cuts.after && tail) {
            quote[quote.length - 1] = { ...tail, text: `${tail.text.replace(/[,;:]+$/, "")}…` };
        }
        results.push({
            momentId: hit.momentId,
            entryId: hit.entryId,
            createdAt: entry.created_at,
            duration: entry.duration,
            peaksPath: entry.peaks_path,
            firstWord: hit.firstWord,
            lastWord: hit.lastWord,
            start: first.start,
            end: last.end,
            quote,
            marks,
            playFrom: playFrom(words, matchStart),
            score: hit.score,
            keyword: hit.keyword,
            meaning: hit.meaning,
        });
    }
    return { results, terms, meaning: meaning !== null };
}
