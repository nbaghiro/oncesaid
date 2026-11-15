import { fromBase64, toBase64 } from "@oncesaid/core/base64";
import * as SecureStore from "expo-secure-store";

/**
 * The journal key and the session token, in the iOS Keychain through expo-secure-store. Items
 * are readable after the phone's first unlock, so copying can run in the background, and move
 * with an encrypted iPhone backup. expo-secure-store can't mark an item for iCloud Keychain, so
 * the key doesn't reach a new phone on its own: the recovery code is how it gets there.
 */

const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const KEY_ITEM = "oncesaid.journal-key";
const SESSION_ITEM = "oncesaid.session";

/** The journal key and the account it belongs to. One account's key is kept at a time. */
export type StoredKey = { accountId: string; key: Uint8Array };

export function readJournalKey(): StoredKey | null {
    try {
        const raw = SecureStore.getItem(KEY_ITEM, OPTIONS);
        if (raw === null) return null;
        const parsed = JSON.parse(raw) as { accountId: string; key: string };
        return { accountId: parsed.accountId, key: fromBase64(parsed.key) };
    } catch {
        return null;
    }
}

export async function saveJournalKey(stored: StoredKey): Promise<void> {
    await SecureStore.setItemAsync(
        KEY_ITEM,
        JSON.stringify({ accountId: stored.accountId, key: toBase64(stored.key) }),
        OPTIONS,
    );
}

export async function deleteJournalKey(): Promise<void> {
    await SecureStore.deleteItemAsync(KEY_ITEM, OPTIONS);
}

export function readSessionItem(): string | null {
    try {
        return SecureStore.getItem(SESSION_ITEM, OPTIONS);
    } catch {
        return null;
    }
}

export async function saveSessionItem(value: string | null): Promise<void> {
    if (value === null) await SecureStore.deleteItemAsync(SESSION_ITEM, OPTIONS);
    else await SecureStore.setItemAsync(SESSION_ITEM, value, OPTIONS);
}

/**
 * The Keychain keeps items after the app is deleted. A journal made from nothing starts signed
 * out and without a key, so a reinstall never finds an old account it doesn't know about.
 */
export async function forgetKeychainItems(): Promise<void> {
    await deleteJournalKey();
    await saveSessionItem(null);
}
