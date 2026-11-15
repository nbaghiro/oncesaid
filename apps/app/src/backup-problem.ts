import type { ProblemCode } from "@oncesaid/core/service-problem";

/** What to say when signing in or backing up goes wrong: what happened, then what to do. */
export function backupProblemText(
    code: ProblemCode,
    retryAfter: number | null = null,
): { title: string; detail: string } {
    switch (code) {
        case "network":
            return {
                title: "Oncesaid couldn't reach the backup service.",
                detail: "Your journal is unchanged and still on this phone. Try again when you're online.",
            };
        case "invalid_email":
            return {
                title: "Please enter a valid email address.",
                detail: "It should look like name@example.com.",
            };
        case "wrong_code":
            return {
                title: "That code doesn't match.",
                detail: "Check the email and try again. The newest code is the one that works.",
            };
        case "expired_code":
            return {
                title: "That code has expired.",
                detail: "Codes work for 10 minutes. Send a new one and it will arrive in the same inbox.",
            };
        case "too_many_tries":
            return {
                title: "Too many tries.",
                detail: "This code can't be used any more. Send a new one, and the newest code is the one that works.",
            };
        case "too_soon":
            return {
                title: "A code was sent a moment ago.",
                detail:
                    retryAfter === null
                        ? "Please wait a little before sending another."
                        : `You can send another in ${retryAfter} seconds.`,
            };
        case "wrong_recovery_code":
            return {
                title: "That recovery code doesn't open this backup.",
                detail: "Check it against your recovery sheet. Letters and numbers both count, but dashes and spaces don't.",
            };
        case "signed_out":
            return {
                title: "You've been signed out of the backup.",
                detail: "Your journal is unchanged and still on this phone. Sign in again to carry on copying.",
            };
        case "unavailable":
            return {
                title: "Backup isn't available in this version yet.",
                detail: "Your journal is still on this phone, and you can export it from Settings.",
            };
        case "cancelled":
        case "unknown":
            return {
                title: "Something went wrong.",
                detail: "Your journal is unchanged and still on this phone. Please try again.",
            };
    }
}
