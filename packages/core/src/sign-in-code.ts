/**
 * The rules for email sign-in codes, as LingerCam's sign-in has them: six digits, good for 10
 * minutes and five tries, and a new code no sooner than 30 seconds after the last one.
 */

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 10 * 60_000;
export const RESEND_AFTER_MS = 30_000;
export const MAX_ATTEMPTS = 5;

export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

export function isEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

/** Keeps the digits of what was typed or pasted, at most six. */
export function cleanCode(input: string): string {
    return input.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export type StoredCode = { code: string; expiresAt: number; attempts: number };

export type CodeCheck = "ok" | "missing" | "expired" | "too_many" | "wrong";

/** Checks a typed code against the one sent. A wrong try counts toward the five. */
export function checkCode(stored: StoredCode | null, typed: string, now: number): CodeCheck {
    if (stored === null) return "missing";
    if (stored.attempts >= MAX_ATTEMPTS) return "too_many";
    if (now >= stored.expiresAt) return "expired";
    return cleanCode(typed) === stored.code ? "ok" : "wrong";
}

/** Whole seconds until `at`, 0 once it has passed: the resend countdown. */
export function secondsUntil(at: number | null, now: number): number {
    if (at === null) return 0;
    return Math.max(0, Math.ceil((at - now) / 1000));
}
