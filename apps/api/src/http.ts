import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

/** An error the phone can act on. Rendered as `{ code, message }`, with `retryAfter` if set. */
export class ApiError extends Error {
    readonly status: ContentfulStatusCode;
    readonly code: string;
    readonly retryAfter: number | null;

    constructor(
        status: ContentfulStatusCode,
        code: string,
        message: string,
        retryAfter: number | null = null,
    ) {
        super(message);
        this.status = status;
        this.code = code;
        this.retryAfter = retryAfter;
    }
}

/** "path: message" for the first problem zod found. */
export function issueMessage(error: z.ZodError): string {
    const issue = error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    return `${where}${issue?.message ?? "Invalid request"}`;
}

export async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
    let raw: unknown;
    try {
        raw = await c.req.json();
    } catch {
        throw new ApiError(400, "invalid-json", "The request body isn't valid JSON.");
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new ApiError(400, "invalid-request", issueMessage(parsed.error));
    return parsed.data;
}

type Level = "info" | "warn" | "error";

/** One JSON line per entry, to stdout, or stderr for warnings and errors. */
export function log(level: Level, message: string, extra: Record<string, unknown> = {}): void {
    if (process.env.LOG_SILENT === "1" && level !== "error") return;
    const line = JSON.stringify({ level, message, time: new Date().toISOString(), ...extra });
    (level === "info" ? process.stdout : process.stderr).write(`${line}\n`);
}

export function errorDetail(error: unknown): string {
    if (!(error instanceof Error)) return String(error);
    // Storage and network errors often have an empty message; their name, code and cause say
    // what happened ("TimeoutError: ECONNREFUSED: connect ECONNREFUSED 127.0.0.1:8165").
    const code = "code" in error && typeof error.code === "string" ? error.code : null;
    const cause = error.cause instanceof Error ? error.cause.message : null;
    return [error.name, code, error.message, cause].filter((part) => part).join(": ");
}

/** "n***@example.org", for logs. */
export function maskEmail(email: string): string {
    const [local = "", domain = ""] = email.split("@");
    return `${local.slice(0, 1)}***@${domain}`;
}

export const isProduction = process.env.NODE_ENV === "production";

const DEFAULT_SECRET = "local-development-only";

/**
 * Accounts that sign in with a fixed code and get no email: App Review's login and the test
 * accounts. `REVIEW_ACCOUNTS` is `email:code` pairs separated by commas; a pair whose code isn't
 * six digits is left out, and production refuses to start with one.
 */
export function reviewAccounts(env = process.env): Map<string, string> {
    const found = new Map<string, string>();
    for (const pair of (env.REVIEW_ACCOUNTS ?? "").split(",")) {
        const [email = "", code = ""] = pair.trim().split(":");
        const address = email.trim().toLowerCase();
        if (address && /^\d{6}$/.test(code.trim())) found.set(address, code.trim());
    }
    return found;
}

function malformedReviewAccounts(env: NodeJS.ProcessEnv): boolean {
    const pairs = (env.REVIEW_ACCOUNTS ?? "").split(",").filter((pair) => pair.trim() !== "");
    return pairs.length !== reviewAccounts(env).size;
}

/** Settings production can't run without; each would otherwise fall back to a local default. */
export function productionProblems(env = process.env): string[] {
    const problems: string[] = [];
    if (!env.SESSION_SECRET || env.SESSION_SECRET === DEFAULT_SECRET) {
        problems.push("SESSION_SECRET");
    }
    for (const key of ["S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "SMTP_URL"]) {
        if (!env[key]) problems.push(key);
    }
    if (env.S3_SECRET_ACCESS_KEY === "oncesaid-local") problems.push("S3_SECRET_ACCESS_KEY");
    // A malformed pair would send real codes to the reviewer instead of taking the fixed one.
    if (malformedReviewAccounts(env)) problems.push("REVIEW_ACCOUNTS");
    return problems;
}

export const sessionSecret = process.env.SESSION_SECRET || DEFAULT_SECRET;

/**
 * The caller's address. Behind Render's proxy (TRUST_PROXY=1) that is the last entry the proxy
 * appended to X-Forwarded-For; otherwise the socket's address.
 */
export function clientIp(c: Context): string {
    if (process.env.TRUST_PROXY === "1") {
        const forwarded = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
        if (forwarded) return forwarded;
    }
    try {
        return getConnInfo(c).remote.address ?? "local";
    } catch {
        return "local";
    }
}

const hits = new Map<string, number[]>();

function recent(key: string, windowMs: number, now: number): number[] {
    const kept = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.size > 50_000) {
        for (const [k, times] of hits) if (now - (times.at(-1) ?? 0) > 86_400_000) hits.delete(k);
    }
    hits.set(key, kept);
    return kept;
}

/**
 * A sliding-window counter in memory, enough for one API instance. `take` refuses once `max`
 * hits are in the window, and records one otherwise.
 */
export function limiter(name: string, max: number, windowMs: number) {
    return {
        take(id: string): void {
            const now = Date.now();
            const times = recent(`${name}:${id}`, windowMs, now);
            if (times.length >= max) {
                throw new ApiError(
                    429,
                    "too-many",
                    "That's a lot of tries. Wait a few minutes and try again.",
                );
            }
            times.push(now);
        },
    };
}
