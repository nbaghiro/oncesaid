/**
 * Why a purchase or restore didn't finish. The purchase layers throw this instead of the store's
 * own messages, which are written for developers, so screens can say what happened plainly.
 */

export type PurchaseProblemKind = "pending" | "offline" | "notAllowed" | "unavailable" | "other";

export class PurchaseProblem extends Error {
    readonly kind: PurchaseProblemKind;

    constructor(kind: PurchaseProblemKind) {
        super(kind);
        this.name = "PurchaseProblem";
        this.kind = kind;
    }
}

/** A sentence for the screen, with a next step, for any error from `buy` or `restore`. */
export function purchaseProblemText(action: "buy" | "restore", error: unknown): string {
    const kind = error instanceof PurchaseProblem ? error.kind : "other";
    switch (kind) {
        case "pending":
            return "Your purchase is waiting for approval. Plus starts as soon as it's approved.";
        case "offline":
            return "The App Store couldn't be reached. Please check your connection and try again.";
        case "notAllowed":
            return "Purchases aren't allowed on this iPhone. They can be turned on in Screen Time, in the Settings app.";
        case "unavailable":
            return "Oncesaid Plus isn't available in this build.";
        case "other":
            return action === "buy"
                ? "The purchase didn't go through. Please try again."
                : "Purchases couldn't be restored. Please try again.";
    }
}
