import Purchases, { type CustomerInfo, type PurchasesPackage } from "react-native-purchases";

import type { PlusPlan, PlusStatus, PurchaseLayer } from "./purchase.ts";

/** Oncesaid Plus through RevenueCat. No user id is set: the anonymous id is enough without accounts. */

const ENTITLEMENT = "plus";

function statusOf(info: CustomerInfo): PlusStatus {
    const plus = info.entitlements.active[ENTITLEMENT];
    if (plus === undefined) {
        return { active: false, productId: null, expiresAt: null, willRenew: false };
    }
    return {
        active: true,
        productId: plus.productIdentifier,
        expiresAt: plus.expirationDateMillis,
        willRenew: plus.willRenew,
    };
}

function cancelled(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "userCancelled" in error &&
        (error as { userCancelled: unknown }).userCancelled === true
    );
}

async function packages(): Promise<{ plan: PlusPlan; pack: PurchasesPackage }[]> {
    const offerings = await Purchases.getOfferings();
    const current = offerings.current;
    if (current === null) return [];
    const found: { plan: PlusPlan; pack: PurchasesPackage }[] = [];
    if (current.monthly) {
        found.push({
            pack: current.monthly,
            plan: {
                id: current.monthly.product.identifier,
                period: "month",
                price: current.monthly.product.priceString,
                placeholder: false,
            },
        });
    }
    if (current.annual) {
        found.push({
            pack: current.annual,
            plan: {
                id: current.annual.product.identifier,
                period: "year",
                price: current.annual.product.priceString,
                placeholder: false,
            },
        });
    }
    return found;
}

export function revenueCatPurchases(apiKey: string): PurchaseLayer {
    let configured = false;
    const ensure = () => {
        if (!configured) {
            Purchases.configure({ apiKey });
            configured = true;
        }
    };
    return {
        kind: "revenuecat",
        async configure() {
            ensure();
        },
        async status() {
            ensure();
            return statusOf(await Purchases.getCustomerInfo());
        },
        async plans() {
            ensure();
            return (await packages()).map((item) => item.plan);
        },
        async buy(planId) {
            ensure();
            const found = (await packages()).find((item) => item.plan.id === planId);
            if (found === undefined) throw new Error("That plan isn't available right now.");
            try {
                const result = await Purchases.purchasePackage(found.pack);
                return statusOf(result.customerInfo);
            } catch (error) {
                if (cancelled(error)) return statusOf(await Purchases.getCustomerInfo());
                throw error;
            }
        },
        async restore() {
            ensure();
            return statusOf(await Purchases.restorePurchases());
        },
        onChange(listener) {
            ensure();
            const handler = (info: CustomerInfo) => listener(statusOf(info));
            Purchases.addCustomerInfoUpdateListener(handler);
            return () => {
                Purchases.removeCustomerInfoUpdateListener(handler);
            };
        },
    };
}
