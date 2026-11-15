import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { describe, expect, it } from "vitest";
import {
    audioContext,
    decodeRecord,
    encodeRecord,
    recordContext,
    recordFingerprint,
    type BackupRecord,
} from "./backup-record.ts";

const record: BackupRecord = {
    id: "01JQ0000000000000000000000",
    createdAt: 1_760_000_000_000,
    duration: 12.5,
    locale: "en-US",
    title: null,
    transcriber: "apple.speechtranscriber/en-US",
    words: [
        { text: "Mum", start: 0, end: 0.3 },
        { text: "rang.", start: 0.3, end: 0.7 },
    ],
    transcript: "Mum rang.",
    peaks: "AQID",
    kept: [
        {
            id: "k2",
            createdAt: 2,
            firstWord: 0,
            lastWord: 1,
            start: 0,
            end: 0.7,
            text: "Mum rang.",
        },
        { id: "k1", createdAt: 1, firstWord: 0, lastWord: 0, start: 0, end: 0.3, text: "Mum" },
    ],
};

describe("backup records", () => {
    it("round-trip through their bytes", () => {
        const decoded = decodeRecord(encodeRecord(record));
        expect(decoded?.id).toBe(record.id);
        expect(decoded?.words).toEqual(record.words);
        expect(decoded?.kept.map((kept) => kept.id)).toEqual(["k1", "k2"]);
    });

    it("have the same fingerprint whatever order the keys and kept moments came in", () => {
        const shuffled: BackupRecord = {
            ...record,
            words: record.words.map((word) => ({
                end: word.end,
                start: word.start,
                text: word.text,
            })),
            kept: [...record.kept].reverse(),
        };
        expect(recordFingerprint(shuffled)).toBe(recordFingerprint(record));
        expect(recordFingerprint({ ...record, title: "Garden" })).not.toBe(
            recordFingerprint(record),
        );
    });

    it("refuse bytes that aren't a record", () => {
        expect(decodeRecord(utf8ToBytes("{}"))).toBe(null);
        expect(decodeRecord(utf8ToBytes("not json"))).toBe(null);
        const bad = JSON.parse(bytesToUtf8(encodeRecord(record)));
        bad.words = [{ text: "Mum" }];
        expect(decodeRecord(utf8ToBytes(JSON.stringify(bad)))).toBe(null);
    });

    it("seal each part under its own context", () => {
        expect(recordContext("a")).not.toBe(audioContext("a"));
        expect(recordContext("a")).not.toBe(recordContext("b"));
    });
});
