/**
 * The one error the account and backup services reject with, real or fake. Screens choose their
 * words from `code`, so a service never writes copy.
 */

export type ProblemCode =
    /** No connection, or the service didn't answer in time. Worth trying again. */
    | "network"
    | "invalid_email"
    | "wrong_code"
    | "expired_code"
    | "too_many_tries"
    /** A code was asked for too soon after the last one. `retryAfter` says how long to wait. */
    | "too_soon"
    /** The person closed the Apple or Google sheet. Not shown as a problem. */
    | "cancelled"
    /** This build has no account service. */
    | "unavailable"
    | "unknown";

export class ServiceProblem extends Error {
    readonly code: ProblemCode;
    /** Seconds to wait before trying again, for `too_soon`. */
    readonly retryAfter: number | null;

    constructor(code: ProblemCode, retryAfter: number | null = null) {
        super(code);
        this.name = "ServiceProblem";
        this.code = code;
        this.retryAfter = retryAfter;
    }
}

export function problemCode(error: unknown): ProblemCode {
    return error instanceof ServiceProblem ? error.code : "unknown";
}
