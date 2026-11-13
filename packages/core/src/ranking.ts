export type KeywordHit = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    createdAt: number;
    /** FTS5's bm25(): lower is better, usually negative. */
    bm25: number;
};

export type MeaningHit = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    createdAt: number;
    /** Cosine similarity of centred vectors, -1 to 1. */
    similarity: number;
};

export type Ranked = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    score: number;
    keyword: number;
    meaning: number;
};

export const KEYWORD_WEIGHT = 0.6;
export const MEANING_WEIGHT = 0.4;
/** Meaning hits below this similarity are noise for a mean-pooled model and are dropped. */
export const MEANING_FLOOR = 0.2;
export const RESULT_LIMIT = 20;

type Candidate = Ranked & { createdAt: number };

/**
 * Merges keyword and meaning hits into one list: keyword scores normalised against this query's
 * best hit, meaning scores rescaled from the floor, then 0.6 × keyword + 0.4 × meaning. Moments
 * that overlap in the same entry keep only the best, and ties go to the newer entry.
 */
export function rank(
    keyword: readonly KeywordHit[],
    meaning: readonly MeaningHit[],
    limit = RESULT_LIMIT,
): Ranked[] {
    const candidates = new Map<string, Candidate>();
    const take = (hit: KeywordHit | MeaningHit): Candidate => {
        const found = candidates.get(hit.momentId);
        if (found) return found;
        const fresh: Candidate = {
            momentId: hit.momentId,
            entryId: hit.entryId,
            firstWord: hit.firstWord,
            lastWord: hit.lastWord,
            createdAt: hit.createdAt,
            score: 0,
            keyword: 0,
            meaning: 0,
        };
        candidates.set(hit.momentId, fresh);
        return fresh;
    };

    const best = Math.max(0, ...keyword.map((hit) => -hit.bm25));
    for (const hit of keyword) {
        const strength = -hit.bm25;
        const candidate = take(hit);
        candidate.keyword = Math.max(
            candidate.keyword,
            best > 0 ? Math.max(0, strength) / best : 1,
        );
    }
    for (const hit of meaning) {
        if (!(hit.similarity >= MEANING_FLOOR)) continue;
        const candidate = take(hit);
        const scaled = Math.min(1, (hit.similarity - MEANING_FLOOR) / (1 - MEANING_FLOOR));
        candidate.meaning = Math.max(candidate.meaning, scaled);
    }

    const sorted = [...candidates.values()]
        .map((candidate) => ({
            ...candidate,
            score: KEYWORD_WEIGHT * candidate.keyword + MEANING_WEIGHT * candidate.meaning,
        }))
        .filter((candidate) => candidate.score > 0)
        .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt);

    const kept: Candidate[] = [];
    for (const candidate of sorted) {
        if (kept.length >= limit) break;
        const overlaps = kept.some(
            (other) =>
                other.entryId === candidate.entryId &&
                other.firstWord <= candidate.lastWord &&
                candidate.firstWord <= other.lastWord,
        );
        if (!overlaps) kept.push(candidate);
    }
    return kept.map(({ createdAt: _createdAt, ...ranked }) => ranked);
}
