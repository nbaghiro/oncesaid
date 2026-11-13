import { access, type Access } from "@oncesaid/core/access";
import { useEffect, useState, useSyncExternalStore } from "react";

import { NO_PLUS, purchases, type PlusStatus } from "./purchase.ts";
import { getSetting, useSetting, type DevAccess } from "./settings.ts";

/**
 * What the person can do right now: the app's own 14-day trial from the end of onboarding, the
 * Plus entitlement, and in development builds the dev tools' override. Without Plus after the
 * trial, recording and Ask open the paywall; existing entries are never locked.
 */

const DAY = 86_400_000;

let plus: PlusStatus = NO_PLUS;
const listeners = new Set<() => void>();

function setPlus(status: PlusStatus): void {
    plus = status;
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

let started = false;

/** Configures the purchase layer and keeps the Plus status current. Called once at startup. */
export async function startPurchases(): Promise<void> {
    if (started) return;
    started = true;
    await purchases.configure();
    purchases.onChange(setPlus);
    setPlus(await purchases.status());
}

/** After a purchase or restore, so access changes straight away. */
export function applyPlusStatus(status: PlusStatus): void {
    setPlus(status);
}

export function usePlusStatus(): PlusStatus {
    return useSyncExternalStore(subscribe, () => plus);
}

function resolveAccess(
    now: number,
    trialStartedAt: number,
    plusActive: boolean,
    override: DevAccess,
): Access {
    if (__DEV__ && override !== "real") {
        if (override === "plus") return access({ now, trialStartedAt, plusActive: true });
        if (override === "trial") return access({ now, trialStartedAt: now, plusActive: false });
        return access({ now, trialStartedAt: now - 15 * DAY, plusActive: false });
    }
    return access({ now, trialStartedAt, plusActive });
}

/** Access now, outside React (the recorder checks it before starting). */
export function currentAccess(): Access {
    return resolveAccess(
        Date.now(),
        getSetting("trialStartedAt"),
        plus.active,
        getSetting("devAccess"),
    );
}

export function useAccess(): Access {
    const status = usePlusStatus();
    const trialStartedAt = useSetting("trialStartedAt");
    const override = useSetting("devAccess");
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000);
        return () => clearInterval(timer);
    }, []);
    return resolveAccess(now, trialStartedAt, status.active, override);
}
