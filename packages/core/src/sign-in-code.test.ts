import { describe, expect, it } from "vitest";
import {
    checkCode,
    cleanCode,
    CODE_TTL_MS,
    isEmail,
    MAX_ATTEMPTS,
    normalizeEmail,
    RESEND_AFTER_MS,
    secondsUntil,
} from "./sign-in-code.ts";

describe("emails", () => {
    it("recognises an address and normalises it", () => {
        expect(isEmail(" Nora.K@Example.com ")).toBe(true);
        expect(isEmail("nora@example")).toBe(false);
        expect(isEmail("nora example.com")).toBe(false);
        expect(isEmail("")).toBe(false);
        expect(normalizeEmail(" Nora.K@Example.com ")).toBe("nora.k@example.com");
    });
});

describe("codes", () => {
    it("keeps at most six digits of what was typed or pasted", () => {
        expect(cleanCode("482 913")).toBe("482913");
        expect(cleanCode("48-29-13-77")).toBe("482913");
        expect(cleanCode("abc")).toBe("");
    });

    it("lasts 10 minutes and five tries", () => {
        expect(CODE_TTL_MS).toBe(600_000);
        expect(MAX_ATTEMPTS).toBe(5);
        const stored = { code: "000000", expiresAt: CODE_TTL_MS, attempts: 0 };
        expect(checkCode(stored, "000 000", 0)).toBe("ok");
        expect(checkCode(stored, "123456", 0)).toBe("wrong");
        expect(checkCode(stored, "000000", CODE_TTL_MS - 1)).toBe("ok");
        expect(checkCode(stored, "000000", CODE_TTL_MS)).toBe("expired");
        expect(checkCode({ ...stored, attempts: 4 }, "000000", 0)).toBe("ok");
        expect(checkCode({ ...stored, attempts: 5 }, "000000", 0)).toBe("too_many");
        expect(checkCode(null, "000000", 0)).toBe("missing");
    });

    it("counts down 30 seconds to a new code", () => {
        expect(RESEND_AFTER_MS).toBe(30_000);
        expect(secondsUntil(null, 0)).toBe(0);
        expect(secondsUntil(RESEND_AFTER_MS, 0)).toBe(30);
        expect(secondsUntil(RESEND_AFTER_MS, 6_000)).toBe(24);
        expect(secondsUntil(RESEND_AFTER_MS, 29_001)).toBe(1);
        expect(secondsUntil(RESEND_AFTER_MS, 30_000)).toBe(0);
        expect(secondsUntil(RESEND_AFTER_MS, 45_000)).toBe(0);
    });
});
