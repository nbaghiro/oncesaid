import type { Session } from "@oncesaid/core/account";
import { useSyncExternalStore } from "react";

import { database } from "./database.ts";

/**
 * Small values kept in the `settings` table as JSON. They're loaded once at startup, so screens
 * read them synchronously, and every write goes to the database straight away.
 */

export type DevAccess = "real" | "trial" | "plus" | "expired";

export type StubPlus = { productId: string; expiresAt: number };

export type Settings = {
    onboarded: boolean;
    /** When the app's own 14-day trial started (end of onboarding), ms since 1970. 0 if unset. */
    trialStartedAt: number;
    /** The locale used for transcription and embeddings. Empty means the phone's own. */
    locale: string;
    /** Read only in development builds. */
    devAccess: DevAccess;
    /** The purchase stub's subscription, used only without a RevenueCat key. */
    stubPlus: StubPlus | null;
    /** The fake account's session, in development builds until the account service exists. */
    devSession: Session | null;
    /** The fake backup: which entries it has marked copied. Null while backup is off. */
    devBackup: { copied: string[] } | null;
    /** Development builds: the fake account and backup act as if there's no connection. */
    devOffline: boolean;
};

const DEFAULTS: Settings = {
    onboarded: false,
    trialStartedAt: 0,
    locale: "",
    devAccess: "real",
    stubPlus: null,
    devSession: null,
    devBackup: null,
    devOffline: false,
};

let values: Settings = { ...DEFAULTS };
const listeners = new Set<() => void>();

function emit(): void {
    for (const listener of listeners) listener();
}

function isKey(key: string): key is keyof Settings {
    return key in DEFAULTS;
}

export async function loadSettings(): Promise<void> {
    const db = await database();
    const rows = await db.getAllAsync<{ key: string; value: string }>(
        "SELECT key, value FROM settings",
    );
    const next: Settings = { ...DEFAULTS };
    for (const row of rows) {
        if (!isKey(row.key)) continue;
        try {
            Object.assign(next, { [row.key]: JSON.parse(row.value) });
        } catch {
            // A value that doesn't parse falls back to its default.
        }
    }
    values = next;
    emit();
}

export function getSetting<K extends keyof Settings>(key: K): Settings[K] {
    return values[key];
}

export async function setSetting<K extends keyof Settings>(
    key: K,
    value: Settings[K],
): Promise<void> {
    values = { ...values, [key]: value };
    emit();
    const db = await database();
    await db.runAsync(
        "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) " +
            "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        key,
        JSON.stringify(value),
        Date.now(),
    );
}

/** Deletes every setting except the ones named, and returns the rest to their defaults. */
export async function clearSettings(keep: readonly (keyof Settings)[] = []): Promise<void> {
    const db = await database();
    const placeholders = keep.map(() => "?").join(", ");
    await db.runAsync(
        keep.length > 0
            ? `DELETE FROM settings WHERE key NOT IN (${placeholders})`
            : "DELETE FROM settings",
        ...keep,
    );
    const next: Settings = { ...DEFAULTS };
    for (const key of keep) Object.assign(next, { [key]: values[key] });
    values = next;
    emit();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function useSetting<K extends keyof Settings>(key: K): Settings[K] {
    return useSyncExternalStore(subscribe, () => values[key]);
}

/** The locale to transcribe in: the chosen one, or the phone's, falling back to en-US. */
export function journalLocale(): string {
    const chosen = values.locale;
    if (chosen) return chosen;
    try {
        return Intl.DateTimeFormat().resolvedOptions().locale || "en-US";
    } catch {
        return "en-US";
    }
}

/** The end of onboarding, which also starts the 14-day trial if it hasn't started before. */
export async function finishOnboarding(): Promise<void> {
    if (values.trialStartedAt <= 0) await setSetting("trialStartedAt", Date.now());
    await setSetting("onboarded", true);
}
