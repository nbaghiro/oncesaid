import { utf8ToBytes } from "@noble/ciphers/utils.js";
import { describe, expect, it } from "vitest";
import { fromBase64, toBase64 } from "./base64.ts";

describe("base64", () => {
    it("matches the standard encoding at every padding length", () => {
        const cases: [string, string][] = [
            ["", ""],
            ["f", "Zg=="],
            ["fo", "Zm8="],
            ["foo", "Zm9v"],
            ["foob", "Zm9vYg=="],
            ["fooba", "Zm9vYmE="],
            ["foobar", "Zm9vYmFy"],
        ];
        for (const [text, encoded] of cases) {
            const bytes = utf8ToBytes(text);
            expect(toBase64(bytes)).toBe(encoded);
            expect(fromBase64(encoded)).toEqual(bytes);
        }
    });

    it("round-trips every byte value", () => {
        const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
        expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    });

    it("refuses what isn't base64", () => {
        expect(() => fromBase64("ab$d")).toThrow();
        expect(() => fromBase64("abcde")).toThrow();
    });
});
