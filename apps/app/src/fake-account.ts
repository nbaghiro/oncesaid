import type { AccountService, CodeRequest, Session, SignInMethod } from "@oncesaid/core/account";
import { ServiceProblem } from "@oncesaid/core/service-problem";
import {
    checkCode,
    CODE_TTL_MS,
    isEmail,
    MAX_ATTEMPTS,
    normalizeEmail,
    RESEND_AFTER_MS,
    secondsUntil,
    type StoredCode,
} from "@oncesaid/core/sign-in-code";

import { newId } from "./ids.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Development builds only, until the account service exists. No email is sent and every code is
 * 000000. Apple and Google sign in as a made-up address after a short pause. The session is kept
 * in the settings table; the dev tools can make every call fail as if there were no connection.
 */

export const DEV_CODE = "000000";
const DEV_EMAIL = "nora.k@example.com";

let pending: (StoredCode & { email: string; sentAt: number }) | null = null;
const listeners = new Set<(session: Session | null) => void>();

function pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits like a request would, then fails if the dev tools have turned the connection off. */
async function reach(): Promise<void> {
    await pause(500);
    if (getSetting("devOffline")) throw new ServiceProblem("network");
}

async function keep(email: string, method: SignInMethod): Promise<Session> {
    const session: Session = {
        accountId: newId(),
        email,
        method,
        token: newId(),
        createdAt: Date.now(),
    };
    await setSetting("devSession", session);
    for (const listener of listeners) listener(session);
    return session;
}

export const fakeAccount: AccountService = {
    async signInWithApple() {
        await reach();
        return keep(DEV_EMAIL, "apple");
    },
    async signInWithGoogle() {
        await reach();
        return keep(DEV_EMAIL, "google");
    },
    async requestCode(raw): Promise<CodeRequest> {
        const email = normalizeEmail(raw);
        if (!isEmail(email)) throw new ServiceProblem("invalid_email");
        await reach();
        const now = Date.now();
        if (pending?.email === email) {
            const wait = secondsUntil(pending.sentAt + RESEND_AFTER_MS, now);
            if (wait > 0) throw new ServiceProblem("too_soon", wait);
        }
        pending = { email, code: DEV_CODE, expiresAt: now + CODE_TTL_MS, attempts: 0, sentAt: now };
        return { email, expiresAt: pending.expiresAt, resendAt: now + RESEND_AFTER_MS };
    },
    async verifyCode(raw, code) {
        const email = normalizeEmail(raw);
        await reach();
        const stored = pending?.email === email ? pending : null;
        const check = checkCode(stored, code, Date.now());
        if (check === "wrong" && stored) {
            stored.attempts += 1;
            if (stored.attempts >= MAX_ATTEMPTS) throw new ServiceProblem("too_many_tries");
        }
        if (check === "wrong") throw new ServiceProblem("wrong_code");
        if (check === "missing") throw new ServiceProblem("expired_code");
        if (check === "expired") throw new ServiceProblem("expired_code");
        if (check === "too_many") throw new ServiceProblem("too_many_tries");
        pending = null;
        return keep(email, "email");
    },
    session() {
        return getSetting("devSession");
    },
    async signOut() {
        pending = null;
        await setSetting("devSession", null);
        for (const listener of listeners) listener(null);
    },
    onChange(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
};
