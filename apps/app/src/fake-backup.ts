import { BACKUP_OFF, type BackupService, type BackupState } from "@oncesaid/core/backup";
import { copyOrder, nextToCopy, type BackupEntry } from "@oncesaid/core/backup-progress";

import { database } from "./database.ts";
import { getSetting, setSetting } from "./settings.ts";

/**
 * Development builds only, until the backup service exists. Nothing is encrypted or sent: it
 * marks the journal's entries copied one at a time, oldest first, so the progress screen can be
 * built and tested with the sample journal. It pauses while the dev tools say there's no
 * connection, and the dev tools can hold it at a given count for screenshots.
 */

const STEP = 50;
const IDLE = 2000;

let timer: ReturnType<typeof setTimeout> | null = null;
let hold: number | null = null;
const listeners = new Set<(state: BackupState) => void>();

// The same object until the stored value changes, as `useSyncExternalStore` needs.
let last: { stored: unknown; state: BackupState } = { stored: null, state: BACKUP_OFF };

function current(): BackupState {
    const stored = getSetting("devBackup");
    if (stored !== last.stored) {
        last = {
            stored,
            state: stored
                ? { on: true, copied: stored.copied, audioWaitsForWifi: false }
                : BACKUP_OFF,
        };
    }
    return last.state;
}

async function save(copied: string[] | null): Promise<void> {
    await setSetting("devBackup", copied === null ? null : { copied });
    const state = current();
    for (const listener of listeners) listener(state);
}

async function journalEntries(): Promise<BackupEntry[]> {
    const db = await database();
    const rows = await db.getAllAsync<{ id: string; created_at: number }>(
        "SELECT id, created_at FROM entries WHERE deleted_at IS NULL AND status != 'recording'",
    );
    return rows.map((row) => ({ id: row.id, createdAt: row.created_at }));
}

function schedule(ms: number): void {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
        timer = null;
        copyNext().catch(() => schedule(IDLE));
    }, ms);
}

async function copyNext(): Promise<void> {
    const state = current();
    if (!state.on) return;
    if (getSetting("devOffline") || (hold !== null && state.copied.length >= hold)) {
        schedule(IDLE);
        return;
    }
    const next = nextToCopy(await journalEntries(), new Set(state.copied));
    if (next === null) {
        schedule(IDLE);
        return;
    }
    await save([...state.copied, next]);
    schedule(STEP);
}

export const fakeBackup: BackupService = {
    async start() {
        if (!current().on) await save([]);
        schedule(STEP);
    },
    async stop() {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        await save(null);
    },
    resume() {
        if (current().on) schedule(STEP);
    },
    state: current,
    onChange(listener) {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
};

/** Dev tools: copy exactly the first `count` entries and stop there, or carry on with null. */
export async function holdFakeBackup(count: number | null): Promise<{ hold: number | null }> {
    hold = count;
    if (count !== null && current().on) {
        await save(copyOrder(await journalEntries()).slice(0, count));
    }
    fakeBackup.resume();
    return { hold };
}
