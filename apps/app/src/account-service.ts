import type { AccountService, CodeRequest, Session } from "@oncesaid/core/account";
import type { CodeSent, SignedIn } from "@oncesaid/core/backup-api";
import { ServiceProblem } from "@oncesaid/core/service-problem";
import { isEmail, normalizeEmail } from "@oncesaid/core/sign-in-code";

import { callApi } from "./api-client.ts";
import { readSessionItem, saveSessionItem } from "./journal-key.ts";

/**
 * The account over the API: email codes, the session in the Keychain, sign-out and deleting the
 * account. Apple and Google aren't offered: they need a paid developer team, client ids and
 * server verification that don't exist yet, so `methods` leaves them out.
 */

const listeners = new Set<(session: Session | null) => void>();

// Read once from the Keychain, then kept here, so `session()` stays synchronous.
let current: { session: Session | null } | null = null;

function parse(raw: string | null): Session | null {
    if (raw === null) return null;
    try {
        return JSON.parse(raw) as Session;
    } catch {
        return null;
    }
}

async function keep(session: Session | null): Promise<void> {
    current = { session };
    await saveSessionItem(session === null ? null : JSON.stringify(session));
    for (const listener of listeners) listener(session);
}

export const accountService: AccountService = {
    methods: ["email"],
    async signInWithApple() {
        throw new ServiceProblem("unavailable");
    },
    async signInWithGoogle() {
        throw new ServiceProblem("unavailable");
    },
    async requestCode(raw): Promise<CodeRequest> {
        const email = normalizeEmail(raw);
        if (!isEmail(email)) throw new ServiceProblem("invalid_email");
        const sent = await callApi<CodeSent>("POST", "/v1/auth/email/start", { json: { email } });
        return { email: sent.email, expiresAt: sent.expiresAt, resendAt: sent.resendAt };
    },
    async verifyCode(raw, code) {
        const email = normalizeEmail(raw);
        const signedIn = await callApi<SignedIn>("POST", "/v1/auth/email/verify", {
            json: { email, code },
        });
        const session: Session = {
            accountId: signedIn.account.id,
            email: signedIn.account.email,
            method: "email",
            token: signedIn.token,
            createdAt: Date.now(),
        };
        await keep(session);
        return session;
    },
    session() {
        current ??= { session: parse(readSessionItem()) };
        return current.session;
    },
    async signOut() {
        const token = this.session()?.token;
        await keep(null);
        // The phone is signed out either way; the server forgets the session when it can.
        if (token) {
            await callApi("POST", "/v1/auth/sign-out", { token }).catch(() => undefined);
        }
    },
    async deleteAccount() {
        const token = this.session()?.token;
        if (!token) throw new ServiceProblem("signed_out");
        await callApi("DELETE", "/v1/me", { token });
        await keep(null);
    },
    onChange(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
};

/** After a fresh install the session item may be left from before; it's already gone. */
export function resetSessionCache(): void {
    current = null;
}
