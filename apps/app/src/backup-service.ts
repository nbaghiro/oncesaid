import type { AccountService, Session } from "@oncesaid/core/account";
import {
    BACKUP_OFF,
    type BackupService,
    type BackupState,
    type Opened,
} from "@oncesaid/core/backup";
import {
    MAX_DOWNLOADS,
    type BackupSummary,
    type DownloadUrls,
    type StoredEntry,
    type UploadRequest,
    type UploadUrls,
} from "@oncesaid/core/backup-api";
import {
    audioContext,
    decodeRecord,
    encodeRecord,
    recordContext,
    recordFingerprint,
} from "@oncesaid/core/backup-record";
import { newRecoveryCode, unwrapKey, wrapKey } from "@oncesaid/core/recovery-code";
import { keyId, newJournalKey, open, seal } from "@oncesaid/core/sealed";
import { problemCode, ServiceProblem } from "@oncesaid/core/service-problem";
import { getRandomBytes } from "expo-crypto";
import { AppState } from "react-native";

import { callApi, getFile, putFile } from "./api-client.ts";
import { audioOf, recordOf, writeRestored } from "./backup-entry.ts";
import {
    clearBackupTables,
    localEntries,
    queued,
    queueMissing,
    readCopies,
    removeCopies,
    saveCopy,
    unqueue,
    type Copy,
    type Queued,
} from "./backup-outbox.ts";
import { getEntry, onJournalChange } from "./journal.ts";
import { deleteJournalKey, readJournalKey, saveJournalKey } from "./journal-key.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * The encrypted backup. Each sync lists what the account holds, brings onto the phone any entry
 * it doesn't have (that's how a restore fills a new phone), then sends the outbox, oldest entry
 * first. Everything is sealed with the journal key before it leaves the phone. A sync runs on
 * launch, when the app comes back, a moment after the journal changes, and again 30 seconds
 * after a failure.
 */

const RETRY = 30_000;
const AFTER_CHANGE = 1500;

const random = (length: number) => getRandomBytes(length);

export function createBackupService(account: AccountService): BackupService {
    let state: BackupState = BACKUP_OFF;
    let copies = new Map<string, Copy>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running: Promise<void> | null = null;
    let again = false;
    let watching = false;
    const listeners = new Set<(state: BackupState) => void>();

    function emit(next: Partial<BackupState>): void {
        state = { ...state, ...next };
        for (const listener of listeners) listener(state);
    }

    function copiedNow(): Partial<BackupState> {
        return { copied: [...copies.keys()] };
    }

    const isOn = () => getSetting("backupAccount") !== null;

    function token(): string {
        const session = account.session();
        if (session === null) throw new ServiceProblem("signed_out");
        return session.token;
    }

    function schedule(ms: number): void {
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => {
            timer = null;
            sync();
        }, ms);
    }

    function watch(): void {
        if (watching) return;
        watching = true;
        onJournalChange(() => {
            if (isOn()) schedule(AFTER_CHANGE);
        });
        AppState.addEventListener("change", (next) => {
            if (next === "active" && isOn()) schedule(0);
        });
    }

    function sync(): void {
        if (running) {
            again = true;
            return;
        }
        running = syncOnce()
            .catch(async (error: unknown) => {
                const code = problemCode(error);
                if (code === "signed_out") {
                    await turnOff();
                    await account.signOut();
                }
                emit({ problem: code, restore: null });
                if (isOn()) schedule(RETRY);
            })
            .finally(() => {
                running = null;
                if (again && isOn()) {
                    again = false;
                    sync();
                }
            });
    }

    async function syncOnce(): Promise<void> {
        if (!isOn()) return;
        const stored = readJournalKey();
        const accountId = getSetting("backupAccount");
        if (stored === null || stored.accountId !== accountId) {
            await turnOff();
            return;
        }
        const summary = await callApi<BackupSummary>("GET", "/v1/backup", { token: token() });
        if (summary.key === null || summary.key.keyId !== keyId(stored.key)) {
            // The backup was deleted, or replaced from another phone: this key opens nothing.
            await turnOff();
            emit({ problem: "unknown" });
            return;
        }
        const server = new Map(summary.entries.map((entry) => [entry.id, entry]));
        await pull(stored.key, summary.entries);
        await push(stored.key, server);
        emit({ problem: null });
    }

    /** Stored entries the phone has never had, oldest first. */
    async function missingFrom(entries: readonly StoredEntry[]): Promise<StoredEntry[]> {
        const here = await localEntries();
        return entries
            .filter((entry) => !entry.deleted && !here.has(entry.id))
            .sort((a, b) => (a.id < b.id ? -1 : 1));
    }

    /** Brings onto the phone every stored entry it doesn't have, oldest first. */
    async function pull(key: Uint8Array, entries: readonly StoredEntry[]): Promise<void> {
        const missing = await missingFrom(entries);
        if (missing.length === 0) {
            if (state.restore !== null) emit({ restore: null });
            return;
        }
        const waiting = new Set(missing.map((entry) => entry.id));
        let done = 0;
        const progress = () =>
            emit({
                restore: { done, total: missing.length, waiting: [...waiting] },
                ...copiedNow(),
            });
        progress();
        for (let start = 0; start < missing.length; start += MAX_DOWNLOADS) {
            const batch = missing.slice(start, start + MAX_DOWNLOADS);
            const { urls } = await callApi<DownloadUrls>("POST", "/v1/backup/downloads", {
                token: token(),
                json: { ids: batch.map((entry) => entry.id) },
            });
            for (const entry of batch) {
                if (!isOn()) return;
                const signed = urls[entry.id];
                if (signed) {
                    const opened = open(key, await getFile(signed.record), recordContext(entry.id));
                    const record = opened === null ? null : decodeRecord(opened);
                    if (record !== null && record.id === entry.id) {
                        const audio = signed.audio
                            ? open(key, await getFile(signed.audio), audioContext(entry.id))
                            : null;
                        // The copy is noted first: if writing the entry fails, it isn't on the
                        // phone, so the next sync downloads it again rather than uploading it.
                        const copy = {
                            fingerprint: recordFingerprint(record),
                            version: entry.version,
                        };
                        await saveCopy(entry.id, copy);
                        copies.set(entry.id, copy);
                        await writeRestored(record, audio);
                    }
                }
                waiting.delete(entry.id);
                done += 1;
                progress();
            }
        }
        emit({ restore: null });
    }

    /** Sends the outbox: new and changed entries sealed, and deletes. */
    async function push(key: Uint8Array, server: Map<string, StoredEntry>): Promise<void> {
        const gone = [...copies.keys()].filter((id) => server.get(id)?.deleted !== false);
        await removeCopies(gone);
        for (const id of gone) copies.delete(id);
        const here = await localEntries();
        const deleted = [...server.values()]
            .filter((entry) => !entry.deleted && here.get(entry.id) === true)
            .map((entry) => entry.id);
        await queueMissing(deleted);
        emit(copiedNow());
        for (const item of await queued()) {
            if (!isOn()) return;
            await copyOne(key, item, server);
        }
    }

    async function copyOne(
        key: Uint8Array,
        item: Queued,
        server: Map<string, StoredEntry>,
    ): Promise<void> {
        const id = item.entryId;
        const stored = server.get(id);
        const entry = await getEntry(id);
        if (entry === null || entry.deletedAt !== null) {
            if (stored && !stored.deleted) {
                await callApi("DELETE", `/v1/backup/entries/${id}`, { token: token() });
                server.set(id, { ...stored, deleted: true });
            }
            await removeCopies([id]);
            copies.delete(id);
            await unqueue(item);
            emit(copiedNow());
            return;
        }
        if (entry.status !== "ready" && entry.status !== "failed") {
            await unqueue(item);
            return;
        }
        const record = await recordOf(entry);
        const fingerprint = recordFingerprint(record);
        if (copies.get(id)?.fingerprint === fingerprint && stored && !stored.deleted) {
            await unqueue(item);
            return;
        }
        const sealedRecord = seal(key, encodeRecord(record), recordContext(id), random);
        const audioStored = stored !== undefined && !stored.deleted && stored.audioSize !== null;
        const audio = audioStored ? null : await audioOf(entry);
        const sealedAudio = audio === null ? null : seal(key, audio, audioContext(id), random);
        const request: UploadRequest = {
            version: Math.max(Date.now(), (stored?.version ?? 0) + 1),
            recordSize: sealedRecord.length,
            audioSize: sealedAudio?.length ?? null,
        };
        const urls = await callApi<UploadUrls>("POST", `/v1/backup/entries/${id}/upload`, {
            token: token(),
            json: request,
        });
        await putFile(urls.recordUrl, sealedRecord);
        if (sealedAudio !== null && urls.audioUrl !== null)
            await putFile(urls.audioUrl, sealedAudio);
        const { entry: saved } = await callApi<{ entry: StoredEntry }>(
            "POST",
            `/v1/backup/entries/${id}/done`,
            { token: token(), json: request },
        );
        server.set(id, saved);
        const copy = { fingerprint, version: request.version };
        await saveCopy(id, copy);
        copies.set(id, copy);
        await unqueue(item);
        emit(copiedNow());
    }

    async function turnOn(accountId: string): Promise<void> {
        if (getSetting("copiesAccount") !== accountId) {
            await clearBackupTables();
            await setSetting("copiesAccount", accountId);
        }
        copies = await readCopies();
        await setSetting("backupAccount", accountId);
        watch();
        emit({ on: true, problem: null, restore: null, ...copiedNow() });
        schedule(0);
    }

    async function turnOff(): Promise<void> {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        await setSetting("backupAccount", null);
        emit(BACKUP_OFF);
    }

    async function summaryFor(session: Session): Promise<BackupSummary> {
        return callApi<BackupSummary>("GET", "/v1/backup", { token: session.token });
    }

    return {
        async open(session): Promise<Opened> {
            const summary = await summaryFor(session);
            if (summary.key === null) {
                const key = newJournalKey(random);
                const recoveryCode = newRecoveryCode(random);
                await callApi("PUT", "/v1/backup/key", {
                    token: session.token,
                    json: wrapKey(key, recoveryCode, random),
                });
                await saveJournalKey({ accountId: session.accountId, key });
                await turnOn(session.accountId);
                return { kind: "new", recoveryCode };
            }
            const stored = readJournalKey();
            if (
                stored?.accountId === session.accountId &&
                keyId(stored.key) === summary.key.keyId
            ) {
                await turnOn(session.accountId);
                return { kind: "on" };
            }
            return {
                kind: "locked",
                entries: summary.entries.filter((entry) => !entry.deleted).map((entry) => entry.id),
            };
        },
        async unlock(session, recoveryCode) {
            const summary = await summaryFor(session);
            const key = summary.key === null ? null : unwrapKey(summary.key, recoveryCode);
            if (key === null) throw new ServiceProblem("wrong_recovery_code");
            await saveJournalKey({ accountId: session.accountId, key });
            const missing = await missingFrom(summary.entries);
            await turnOn(session.accountId);
            if (missing.length > 0) {
                emit({
                    restore: {
                        done: 0,
                        total: missing.length,
                        waiting: missing.map((entry) => entry.id),
                    },
                });
            }
        },
        async newRecoveryCode() {
            const stored = readJournalKey();
            if (stored === null) throw new ServiceProblem("unknown");
            const recoveryCode = newRecoveryCode(random);
            await callApi("PUT", "/v1/backup/key", {
                token: token(),
                json: wrapKey(stored.key, recoveryCode, random),
            });
            return recoveryCode;
        },
        stop: turnOff,
        async forget(accountId) {
            await turnOff();
            if (readJournalKey()?.accountId === accountId) await deleteJournalKey();
            await clearBackupTables();
            copies = new Map();
            await setSetting("copiesAccount", null);
        },
        resume() {
            const accountId = getSetting("backupAccount");
            if (accountId === null) return;
            if (state.on) schedule(0);
            else turnOn(accountId).catch(() => undefined);
        },
        state: () => state,
        onChange(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}
