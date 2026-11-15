import type { WrappedKey } from "./recovery-code.ts";
import { ServiceProblem, type ProblemCode } from "./service-problem.ts";

/**
 * The account and backup API as the phone and the server both see it: paths, bodies and what
 * an error turns into. Errors are `{ code, message }` JSON, with `retryAfter` in seconds when a
 * code was asked for too soon.
 */

export type AccountJson = { id: string; email: string; createdAt: string };

/** POST /v1/auth/email/start `{ email }`. Times are milliseconds since 1970. */
export type CodeSent = { email: string; expiresAt: number; resendAt: number };

/** POST /v1/auth/email/verify `{ email, code }`. */
export type SignedIn = { token: string; account: AccountJson };

/** One entry in the backup. Only ids, versions and sizes: the content is sealed. */
export type StoredEntry = {
    id: string;
    version: number;
    recordSize: number;
    audioSize: number | null;
    deleted: boolean;
};

/** GET /v1/backup. `key` is null until backup is first turned on. */
export type BackupSummary = { key: WrappedKey | null; entries: StoredEntry[] };

/** POST /v1/backup/entries/:id/upload, then the same body to .../done once the files are sent. */
export type UploadRequest = { version: number; recordSize: number; audioSize: number | null };

/** Signed PUT URLs. `audioUrl` is null when no audio was asked for. */
export type UploadUrls = { recordUrl: string; audioUrl: string | null };

/** POST /v1/backup/downloads `{ ids }`, at most `MAX_DOWNLOADS` at a time. */
export type DownloadUrls = { urls: Record<string, { record: string; audio: string | null }> };

export const MAX_DOWNLOADS = 50;
export const RECORD_MAX_BYTES = 4 * 1024 * 1024;
export const AUDIO_MAX_BYTES = 64 * 1024 * 1024;

const PROBLEMS: Record<string, ProblemCode> = {
    "invalid-email": "invalid_email",
    "wrong-code": "wrong_code",
    "code-expired": "expired_code",
    "code-locked": "too_many_tries",
    "too-soon": "too_soon",
    "too-many": "too_soon",
    "signed-out": "signed_out",
};

/** The problem an error reply means, for the screens to put into words. */
export function problemFromReply(status: number, body: unknown): ServiceProblem {
    const fields = typeof body === "object" && body !== null ? body : {};
    const code = "code" in fields && typeof fields.code === "string" ? fields.code : "";
    const retryAfter =
        "retryAfter" in fields && typeof fields.retryAfter === "number" ? fields.retryAfter : null;
    const problem = PROBLEMS[code] ?? (status === 401 ? "signed_out" : "unknown");
    return new ServiceProblem(problem, problem === "too_soon" ? retryAfter : null);
}
