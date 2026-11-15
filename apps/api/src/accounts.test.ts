import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";

import { accounts, db, emailCodes } from "./db.ts";
import { mail } from "./mail.ts";
import { call, capture, newEmail } from "./testing.ts";

async function codeFor(email: string): Promise<string> {
    const sent = await capture(async () => {
        const res = await call("POST", "/v1/auth/email/start", { json: { email } });
        expect(res.status).toBe(200);
    });
    const code = sent[0]?.subject.match(/^(\d{6}) /)?.[1];
    if (!code) throw new Error("No code was sent");
    return code;
}

async function signIn(email: string): Promise<string> {
    const code = await codeFor(email);
    const res = await call("POST", "/v1/auth/email/verify", { json: { email, code } });
    expect(res.status).toBe(200);
    return String(res.body.token);
}

describe("email codes", () => {
    test("sign in, create the account on first use, and say when the code ends", async () => {
        const email = newEmail();
        const before = Date.now();
        let reply: Record<string, unknown> = {};
        const sent = await capture(async () => {
            const res = await call("POST", "/v1/auth/email/start", {
                json: { email: ` ${email.toUpperCase()} ` },
            });
            expect(res.status).toBe(200);
            reply = res.body;
        });
        expect(sent).toHaveLength(1);
        expect(sent[0]?.to).toBe(email);
        expect(reply.email).toBe(email);
        expect(Number(reply.expiresAt) - before).toBeGreaterThanOrEqual(10 * 60_000 - 1000);
        expect(Number(reply.resendAt) - before).toBeGreaterThanOrEqual(30_000 - 1000);

        const code = sent[0]?.subject.slice(0, 6) ?? "";
        const res = await call("POST", "/v1/auth/email/verify", { json: { email, code } });
        expect(res.status).toBe(200);
        expect(res.body.account?.email).toBe(email);
        const me = await call("GET", "/v1/me", { token: String(res.body.token) });
        expect(me.body.account?.id).toBe(res.body.account?.id);

        const again = await call("POST", "/v1/auth/email/verify", { json: { email, code } });
        expect(again.body.code).toBe("code-expired");
    });

    test("refuse a second code within 30 seconds, with how long to wait", async () => {
        const email = newEmail();
        await codeFor(email);
        const res = await call("POST", "/v1/auth/email/start", { json: { email } });
        expect(res.status).toBe(429);
        expect(res.body.code).toBe("too-soon");
        expect(Number(res.body.retryAfter)).toBeGreaterThan(25);
        await db
            .update(emailCodes)
            .set({ sentAt: new Date(Date.now() - 31_000) })
            .where(eq(emailCodes.email, email));
        await codeFor(email);
    });

    test("take five tries, then lock the code", async () => {
        const email = newEmail();
        const code = await codeFor(email);
        const wrong = code === "000000" ? "111111" : "000000";
        for (let i = 1; i <= 4; i++) {
            const res = await call("POST", "/v1/auth/email/verify", {
                json: { email, code: wrong },
            });
            expect(res.body.code).toBe("wrong-code");
        }
        const fifth = await call("POST", "/v1/auth/email/verify", { json: { email, code: wrong } });
        expect(fifth.body.code).toBe("code-locked");
        const right = await call("POST", "/v1/auth/email/verify", { json: { email, code } });
        expect(right.body.code).toBe("code-locked");
    });

    test("stop working after 10 minutes", async () => {
        const email = newEmail();
        const code = await codeFor(email);
        await db
            .update(emailCodes)
            .set({ expiresAt: new Date(Date.now() - 1000) })
            .where(eq(emailCodes.email, email));
        const res = await call("POST", "/v1/auth/email/verify", { json: { email, code } });
        expect(res.body.code).toBe("code-expired");
    });

    test("refuse what isn't an email address", async () => {
        const res = await call("POST", "/v1/auth/email/start", { json: { email: "nora" } });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("invalid-email");
    });

    test("say so when the email can't be sent", async () => {
        const send = mail.send;
        mail.send = async () => {
            throw new Error("smtp down");
        };
        try {
            const res = await call("POST", "/v1/auth/email/start", { json: { email: newEmail() } });
            expect(res.status).toBe(502);
            expect(res.body.code).toBe("email-failed");
        } finally {
            mail.send = send;
        }
    });
});

describe("review accounts", () => {
    test("sign in with their fixed code, get no email and no waits", async () => {
        const email = newEmail();
        process.env.REVIEW_ACCOUNTS = `${email}:246810`;
        try {
            const sent = await capture(async () => {
                for (let i = 0; i < 3; i++) {
                    const res = await call("POST", "/v1/auth/email/start", { json: { email } });
                    expect(res.status).toBe(200);
                }
            });
            expect(sent).toHaveLength(0);
            const res = await call("POST", "/v1/auth/email/verify", {
                json: { email, code: "246810" },
            });
            expect(res.status).toBe(200);
        } finally {
            process.env.REVIEW_ACCOUNTS = "";
        }
    });
});

describe("sessions", () => {
    test("end on sign-out", async () => {
        const token = await signIn(newEmail());
        expect((await call("GET", "/v1/me", { token })).status).toBe(200);
        expect((await call("POST", "/v1/auth/sign-out", { token })).status).toBe(204);
        const after = await call("GET", "/v1/me", { token });
        expect(after.status).toBe(401);
        expect(after.body.code).toBe("signed-out");
    });

    test("end, with the account, when it's deleted", async () => {
        const email = newEmail();
        const token = await signIn(email);
        expect((await call("DELETE", "/v1/me", { token })).status).toBe(204);
        expect((await call("GET", "/v1/me", { token })).status).toBe(401);
        expect(await db.select().from(accounts).where(eq(accounts.email, email))).toEqual([]);
    });
});
