import { revenueCatPurchases } from "./purchase-revenuecat.ts";
import { stubPurchases } from "./purchase-stub.ts";

/**
 * Oncesaid Plus. RevenueCat handles the App Store when `EXPO_PUBLIC_REVENUECAT_IOS_KEY` is set;
 * without a key, a local stub stands in so every screen can be built and tested.
 */

export type PlusPlan = {
    id: string;
    period: "month" | "year";
    /** Localised, as the store gives it ("$4.99"). */
    price: string;
    /** True for the stub's made-up prices, which the paywall must not present as final. */
    placeholder: boolean;
};

export type PlusStatus = {
    active: boolean;
    productId: string | null;
    expiresAt: number | null;
    willRenew: boolean;
};

export type PurchaseLayer = {
    /** "revenuecat" or "stub", for the dev tools. */
    kind: "revenuecat" | "stub";
    configure(): Promise<void>;
    status(): Promise<PlusStatus>;
    plans(): Promise<PlusPlan[]>;
    /** Resolves with the new status. A purchase the person cancels resolves, unchanged. */
    buy(planId: string): Promise<PlusStatus>;
    restore(): Promise<PlusStatus>;
    onChange(listener: (status: PlusStatus) => void): () => void;
};

export const NO_PLUS: PlusStatus = {
    active: false,
    productId: null,
    expiresAt: null,
    willRenew: false,
};

const key = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;

export const purchases: PurchaseLayer = key ? revenueCatPurchases(key) : stubPurchases;
