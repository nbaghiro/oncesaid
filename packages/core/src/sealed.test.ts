import { utf8ToBytes } from "@noble/ciphers/utils.js";
import { describe, expect, it } from "vitest";
import { keyId, newJournalKey, open, seal, sealedLength } from "./sealed.ts";

// A seeded stand-in for the phone's random source, so the tests are repeatable.
let seed = 7;
const random = (length: number) =>
    Uint8Array.from({ length }, () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return (seed >> 16) & 255;
    });
const text = utf8ToBytes("Mum called about the garden again.");

describe("sealed blobs", () => {
    it("opens with the same key and context", () => {
        const key = newJournalKey(random);
        const sealed = seal(key, text, "entry A record", random);
        expect(sealed.length).toBe(sealedLength(text.length));
        expect(open(key, sealed, "entry A record")).toEqual(text);
    });

    it("uses a new nonce each time", () => {
        const key = newJournalKey(random);
        expect(seal(key, text, "x", random)).not.toEqual(seal(key, text, "x", random));
    });

    it("won't open with another key, another context or a changed byte", () => {
        const key = newJournalKey(random);
        const sealed = seal(key, text, "entry A record", random);
        expect(open(newJournalKey(random), sealed, "entry A record")).toBe(null);
        expect(open(key, sealed, "entry B record")).toBe(null);
        const changed = sealed.slice();
        changed[40] = (changed[40] ?? 0) ^ 1;
        expect(open(key, changed, "entry A record")).toBe(null);
        expect(open(key, sealed.subarray(0, 20), "entry A record")).toBe(null);
    });
});

describe("key ids", () => {
    it("are stable for a key and differ between keys", () => {
        const key = newJournalKey(random);
        expect(keyId(key)).toMatch(/^[0-9a-f]{32}$/);
        expect(keyId(key)).toBe(keyId(key.slice()));
        expect(keyId(newJournalKey(random))).not.toBe(keyId(key));
    });
});
