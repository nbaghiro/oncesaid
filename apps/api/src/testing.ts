import { randomBytes } from "node:crypto";
import { ulid } from "ulid";

import { createSession, findOrCreateAccount } from "./accounts.ts";
import { migrate, sql } from "./db.ts";
import { mail, type Mail } from "./mail.ts";
import { createApp } from "./server.ts";
import { removePrefix } from "./storage.ts";

/**
 * Shared by the integration tests, and their global setup: each run starts from an empty test
 * database and an empty test bucket.
 */
export default async function setup(): Promise<() => Promise<void>> {
    await sql.unsafe(`
        drop schema if exists public cascade;
        drop schema if exists drizzle cascade;
        create schema public;
    `);
    await migrate();
    await removePrefix("");
    return async () => {
        await sql.end({ timeout: 5 });
    };
}

export const app = createApp();

/** A parsed JSON reply, loosely typed so tests can reach into any route's shape. */
export type Loose = { readonly [key: string]: Loose } & { readonly [index: number]: Loose };

export type Reply = { status: number; body: Loose };

export async function call(
    method: string,
    path: string,
    options: { token?: string; json?: unknown; ip?: string } = {},
): Promise<Reply> {
    const headers: Record<string, string> = {
        "x-forwarded-for": options.ip ?? newAddress(),
    };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    let body: string | undefined;
    if (options.json !== undefined && method !== "GET") {
        headers["content-type"] = "application/json";
        body = JSON.stringify(options.json);
    }
    const res = await app.request(path, { method, headers, ...(body ? { body } : {}) });
    const text = await res.text();
    let parsed: unknown;
    try {
        parsed = text ? JSON.parse(text) : {};
    } catch {
        parsed = { text };
    }
    return { status: res.status, body: parsed as Loose };
}

/** A made-up client address, so tests don't share the per-address limits. */
export function newAddress(): string {
    const [a = 0, b = 0, c = 0] = randomBytes(3);
    return `10.${a}.${b}.${c}`;
}

export function newEmail(): string {
    return `test-${randomBytes(5).toString("hex")}@example.org`;
}

export async function newAccount(): Promise<{ token: string; accountId: string }> {
    const account = await findOrCreateAccount(newEmail());
    return { token: await createSession(account.id), accountId: account.id };
}

export function newEntryId(time = Date.now()): string {
    return ulid(time);
}

/** Every email sent while `run` runs, instead of sending them. */
export async function capture(run: () => Promise<void>): Promise<Mail[]> {
    const sent: Mail[] = [];
    const send = mail.send;
    mail.send = async (message) => {
        sent.push(message);
    };
    try {
        await run();
    } finally {
        mail.send = send;
    }
    return sent;
}

export async function upload(url: string, data: Uint8Array): Promise<number> {
    const res = await fetch(url, {
        method: "PUT",
        body: data,
        headers: { "content-type": "application/octet-stream" },
    });
    return res.status;
}
