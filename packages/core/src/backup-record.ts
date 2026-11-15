import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToUtf8 } from "@noble/ciphers/utils.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import type { Word } from "./words.ts";

/**
 * What the backup keeps of an entry, before it's sealed: its times, words, transcript, the pen
 * line's peaks and its kept moments. The audio is sealed and stored on its own. Derived tables
 * (moments, search, embeddings) aren't kept; a phone rebuilds them.
 */

export type KeptRecord = {
    id: string;
    createdAt: number;
    firstWord: number;
    lastWord: number;
    start: number;
    end: number;
    text: string;
};

export type BackupRecord = {
    id: string;
    createdAt: number;
    duration: number;
    locale: string;
    title: string | null;
    transcriber: string | null;
    words: Word[];
    transcript: string;
    /** `peaks.bin`, base64. */
    peaks: string;
    kept: KeptRecord[];
};

const FORMAT = 1;

/** The sealing context of each part, so a part can't be opened as another entry's. */
export function recordContext(id: string): string {
    return `oncesaid entry ${id} record`;
}

export function audioContext(id: string): string {
    return `oncesaid entry ${id} audio`;
}

/** The record as UTF-8 JSON, with its keys always in the same order. */
export function encodeRecord(record: BackupRecord): Uint8Array {
    const ordered = {
        format: FORMAT,
        id: record.id,
        createdAt: record.createdAt,
        duration: record.duration,
        locale: record.locale,
        title: record.title,
        transcriber: record.transcriber,
        words: record.words.map((word) => ({ text: word.text, start: word.start, end: word.end })),
        transcript: record.transcript,
        peaks: record.peaks,
        kept: [...record.kept]
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .map((kept) => ({
                id: kept.id,
                createdAt: kept.createdAt,
                firstWord: kept.firstWord,
                lastWord: kept.lastWord,
                start: kept.start,
                end: kept.end,
                text: kept.text,
            })),
    };
    return utf8ToBytes(JSON.stringify(ordered));
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

const isNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isStringOrNull = (value: unknown): value is string | null =>
    value === null || typeof value === "string";

function isWord(value: unknown): value is Word {
    return isObject(value) && isString(value.text) && isNumber(value.start) && isNumber(value.end);
}

function isKept(value: unknown): value is KeptRecord {
    return (
        isObject(value) &&
        isString(value.id) &&
        isNumber(value.createdAt) &&
        isNumber(value.firstWord) &&
        isNumber(value.lastWord) &&
        isNumber(value.start) &&
        isNumber(value.end) &&
        isString(value.text)
    );
}

/** The record from opened bytes, or null when they aren't one. */
export function decodeRecord(bytes: Uint8Array): BackupRecord | null {
    let value: unknown;
    try {
        value = JSON.parse(bytesToUtf8(bytes));
    } catch {
        return null;
    }
    if (
        !isObject(value) ||
        value.format !== FORMAT ||
        !isString(value.id) ||
        !isNumber(value.createdAt) ||
        !isNumber(value.duration) ||
        !isString(value.locale) ||
        !isStringOrNull(value.title) ||
        !isStringOrNull(value.transcriber) ||
        !Array.isArray(value.words) ||
        !value.words.every(isWord) ||
        !isString(value.transcript) ||
        !isString(value.peaks) ||
        !Array.isArray(value.kept) ||
        !value.kept.every(isKept)
    ) {
        return null;
    }
    return {
        id: value.id,
        createdAt: value.createdAt,
        duration: value.duration,
        locale: value.locale,
        title: value.title,
        transcriber: value.transcriber,
        words: value.words,
        transcript: value.transcript,
        peaks: value.peaks,
        kept: value.kept,
    };
}

/**
 * A hash of the record's content. The phone keeps the fingerprint of what it last copied, so an
 * entry is sent again only when what would be stored has changed.
 */
export function recordFingerprint(record: BackupRecord): string {
    return bytesToHex(sha256(encodeRecord(record)));
}
