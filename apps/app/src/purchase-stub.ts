import type { PlusPlan, PlusStatus, PurchaseLayer } from "./purchase.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Stands in for the App Store until RevenueCat has a key. Buying and restoring succeed after a
 * short delay and are remembered in the settings table.
 */

// Placeholder prices. The real ones come from App Store Connect through RevenueCat.
const PLANS: PlusPlan[] = [
    { id: "oncesaid_plus_monthly", period: "month", price: "$4.99", placeholder: true },
    { id: "oncesaid_plus_yearly", period: "year", price: "$39.99", placeholder: true },
];

const DAY = 86_400_000;
const listeners = new Set<(status: PlusStatus) => void>();

function current(): PlusStatus {
    const stored = getSetting("stubPlus");
    if (stored === null || stored.expiresAt <= Date.now()) {
        return { active: false, productId: null, expiresAt: null, willRenew: false };
    }
    return {
        active: true,
        productId: stored.productId,
        expiresAt: stored.expiresAt,
        willRenew: true,
    };
}

function pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function announce(): Promise<PlusStatus> {
    const status = current();
    for (const listener of listeners) listener(status);
    return status;
}

export const stubPurchases: PurchaseLayer = {
    kind: "stub",
    async configure() {},
    async status() {
        return current();
    },
    async plans() {
        return PLANS;
    },
    async buy(planId) {
        const plan = PLANS.find((item) => item.id === planId);
        if (plan === undefined) throw new Error("That plan isn't available.");
        await pause(600);
        const length = plan.period === "month" ? 30 * DAY : 365 * DAY;
        await setSetting("stubPlus", { productId: plan.id, expiresAt: Date.now() + length });
        return announce();
    },
    async restore() {
        await pause(600);
        return announce();
    },
    onChange(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
};

/** Development builds: forget the stub's subscription. */
export async function resetStubPurchases(): Promise<void> {
    await setSetting("stubPlus", null);
    await announce();
}
