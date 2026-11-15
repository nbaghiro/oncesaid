import { describe, expect, it } from "vitest";
import {
    formatRecoveryCode,
    newRecoveryCode,
    normalizeRecoveryCode,
    RECOVERY_CODE_LENGTH,
    unwrapKey,
    wrapKey,
} from "./recovery-code.ts";
import { newJournalKey } from "./sealed.ts";

// A seeded stand-in for the phone's random source, so the tests are repeatable.
let seed = 7;
const random = (length: number) =>
    Uint8Array.from({ length }, () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return (seed >> 16) & 255;
    });

describe("recovery codes", () => {
    it("are 24 characters of Crockford base32, in six groups", () => {
        const code = newRecoveryCode(random);
        expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{24}$/);
        expect(code).toHaveLength(RECOVERY_CODE_LENGTH);
        expect(formatRecoveryCode(code)).toMatch(/^(\w{4}-){5}\w{4}$/);
    });

    it("read forgivingly as typed", () => {
        expect(normalizeRecoveryCode("7kqh-2m9d xr4p-ab0c-defg-hjk1")).toBe(
            "7KQH2M9DXR4PAB0CDEFGHJK1",
        );
        expect(normalizeRecoveryCode("7KQH-2M9D-XR4P-ABOC-DEFG-HJKL")).toBe(
            "7KQH2M9DXR4PAB0CDEFGHJK1",
        );
        expect(normalizeRecoveryCode("7KQH-2M9D")).toBe(null);
        expect(normalizeRecoveryCode("7KQH-2M9D-XR4P-ABUC-DEFG-HJKL")).toBe(null);
    });
});

describe("wrapping the journal key", () => {
    it("opens with the code, however it's typed, and not with another", () => {
        const key = newJournalKey(random);
        const code = newRecoveryCode(random);
        const wrapped = wrapKey(key, code, random);
        expect(wrapped.kdf).toBe("hkdf-sha256");
        expect(unwrapKey(wrapped, formatRecoveryCode(code).toLowerCase())).toEqual(key);
        expect(unwrapKey(wrapped, newRecoveryCode(random))).toBe(null);
        expect(unwrapKey(wrapped, "not a code")).toBe(null);
        expect(unwrapKey({ ...wrapped, salt: "AAAA" }, code)).toBe(null);
    });
});
