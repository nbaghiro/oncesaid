import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { AccountJson, CodeSent, SignedIn } from "@oncesaid/core/backup-api";
import {
    CODE_TTL_MS,
    isEmail,
    MAX_ATTEMPTS,
    normalizeEmail,
    RESEND_AFTER_MS,
} from "@oncesaid/core/sign-in-code";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";

import { accounts, db, emailCodes, sessions } from "./db.ts";
import {
    ApiError,
    body,
    clientIp,
    limiter,
    log,
    maskEmail,
    reviewAccounts,
    sessionSecret,
} from "./http.ts";
import { mail } from "./mail.ts";
import { keys, removePrefix } from "./storage.ts";

/**
 * Sign-in with an email code, as LingerCam does it: six digits, good for 10 minutes and five
 * tries, a new one no sooner than 30 seconds after the last. Accounts in REVIEW_ACCOUNTS take
 * their fixed code and get no email. A session lasts 180 days from when it was last used.
 */

export const SESSION_DAYS = 180;

const DAY_MS = 86_400_000;
// A code has a million values and five guesses; these keep the total guesses per address small.
const startsPerEmail = limiter("start-email", 5, 15 * 60_000);
const startsPerEmailDay = limiter("start-email-day", 20, DAY_MS);
const startsPerIp = limiter("start-ip", 20, 15 * 60_000);
const verifiesPerIp = limiter("verify-ip", 50, 15 * 60_000);

export type Account = typeof accounts.$inferSelect;

export function accountJson(account: Account): AccountJson {
    return { id: account.id, email: account.email, createdAt: account.createdAt.toISOString() };
}

function hashCode(email: string, code: string): string {
    return createHmac("sha256", sessionSecret).update(`${email}:${code}`).digest("hex");
}

function hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

export async function createSession(accountId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await db.insert(sessions).values({ tokenHash: hashToken(token), accountId, method: "email" });
    return token;
}

function bearer(c: Context): string | null {
    return c.req.header("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}

/** The signed-in account, or null. Using a session keeps it alive for another SESSION_DAYS. */
export async function currentAccount(c: Context): Promise<Account | null> {
    const token = bearer(c);
    if (!token) return null;
    const [row] = await db
        .update(sessions)
        .set({ expiresAt: sql`now() + make_interval(days => ${SESSION_DAYS})` })
        .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, sql`now()`)))
        .returning({ accountId: sessions.accountId });
    if (!row) return null;
    const [account] = await db.select().from(accounts).where(eq(accounts.id, row.accountId));
    return account ?? null;
}

export async function requireAccount(c: Context): Promise<Account> {
    const account = await currentAccount(c);
    if (!account) throw new ApiError(401, "signed-out", "Sign in to continue.");
    return account;
}

export async function findOrCreateAccount(email: string): Promise<Account> {
    const [created] = await db
        .insert(accounts)
        .values({ email })
        .onConflictDoNothing({ target: accounts.email })
        .returning();
    if (created) return created;
    const [found] = await db.select().from(accounts).where(eq(accounts.email, email));
    if (!found) throw new Error(`Account ${email} vanished`);
    return found;
}

/** Deletes the account's sealed files, then the account; every other row cascades from it. */
export async function deleteAccount(accountId: string): Promise<void> {
    await removePrefix(keys.account(accountId));
    await db.delete(accounts).where(eq(accounts.id, accountId));
}

const Email = z.string().max(320);

function emailOf(raw: string): string {
    const email = normalizeEmail(raw);
    if (!isEmail(email)) {
        throw new ApiError(400, "invalid-email", "That doesn't look like an email address.");
    }
    return email;
}

export const accountRoutes = new Hono();

accountRoutes.post("/v1/auth/email/start", async (c) => {
    const email = emailOf((await body(c, z.object({ email: Email }))).email);
    startsPerIp.take(clientIp(c));
    const fixed = reviewAccounts().get(email) ?? null;
    const now = Date.now();
    // Review and test accounts may sign in many times in a row, so the waits don't apply.
    if (fixed === null) {
        const [last] = await db
            .select({ sentAt: emailCodes.sentAt })
            .from(emailCodes)
            .where(eq(emailCodes.email, email));
        const wait = last ? last.sentAt.getTime() + RESEND_AFTER_MS - now : 0;
        if (wait > 0) {
            throw new ApiError(
                429,
                "too-soon",
                "A code was sent a moment ago.",
                Math.ceil(wait / 1000),
            );
        }
        startsPerEmail.take(email);
        startsPerEmailDay.take(email);
    }
    const code = fixed ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
    const expiresAt = new Date(now + CODE_TTL_MS);
    const sentAt = new Date(now);
    const codeHash = hashCode(email, code);
    await db
        .insert(emailCodes)
        .values({ email, codeHash, expiresAt, sentAt })
        .onConflictDoUpdate({
            target: emailCodes.email,
            set: { codeHash, expiresAt, sentAt, attempts: 0 },
        });
    if (fixed === null) {
        try {
            await mail.send({
                to: email,
                subject: `${code} is your Oncesaid code`,
                text: `Your Oncesaid sign-in code is ${code}.\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.\n`,
            });
        } catch (error) {
            log("error", "sign-in email failed", { email: maskEmail(email), error: String(error) });
            throw new ApiError(502, "email-failed", "We couldn't send the email. Try again soon.");
        }
    }
    const sent: CodeSent = {
        email,
        expiresAt: expiresAt.getTime(),
        resendAt: now + RESEND_AFTER_MS,
    };
    return c.json(sent);
});

accountRoutes.post("/v1/auth/email/verify", async (c) => {
    const input = await body(c, z.object({ email: Email, code: z.string().regex(/^\d{6}$/) }));
    const email = emailOf(input.email);
    verifiesPerIp.take(clientIp(c));
    // The try is counted before the code is compared, in one statement, so parallel guesses
    // can't get past the limit.
    const [row] = await db
        .update(emailCodes)
        .set({ attempts: sql`${emailCodes.attempts} + 1` })
        .where(
            and(
                eq(emailCodes.email, email),
                lt(emailCodes.attempts, MAX_ATTEMPTS),
                gt(emailCodes.expiresAt, sql`now()`),
            ),
        )
        .returning({ codeHash: emailCodes.codeHash, attempts: emailCodes.attempts });
    if (!row) {
        const [held] = await db
            .select({ attempts: emailCodes.attempts })
            .from(emailCodes)
            .where(and(eq(emailCodes.email, email), gt(emailCodes.expiresAt, sql`now()`)));
        if (held && held.attempts >= MAX_ATTEMPTS) {
            throw new ApiError(400, "code-locked", "That code had too many wrong tries.");
        }
        throw new ApiError(400, "code-expired", "That code has expired. Ask for a new one.");
    }
    const expected = Buffer.from(row.codeHash, "hex");
    const given = Buffer.from(hashCode(email, input.code), "hex");
    if (!timingSafeEqual(expected, given)) {
        if (row.attempts >= MAX_ATTEMPTS) {
            throw new ApiError(400, "code-locked", "That code had too many wrong tries.");
        }
        throw new ApiError(400, "wrong-code", "That code doesn't match.");
    }
    await db.delete(emailCodes).where(eq(emailCodes.email, email));
    await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
    const account = await findOrCreateAccount(email);
    const signedIn: SignedIn = {
        token: await createSession(account.id),
        account: accountJson(account),
    };
    return c.json(signedIn);
});

accountRoutes.post("/v1/auth/sign-out", async (c) => {
    const token = bearer(c);
    if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
    return c.body(null, 204);
});

accountRoutes.get("/v1/me", async (c) => c.json({ account: accountJson(await requireAccount(c)) }));

accountRoutes.delete("/v1/me", async (c) => {
    const account = await requireAccount(c);
    await deleteAccount(account.id);
    log("info", "account deleted", { accountId: account.id });
    return c.body(null, 204);
});
