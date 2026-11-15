import { database } from "./database.ts";

/**
 * The backup's two tables. `backup_outbox` holds the entries waiting to be copied; triggers add
 * to it in the same write that changes an entry (see `database.ts`). `backup_copies` holds the
 * fingerprint and version last stored for each entry.
 */

export type Copy = { fingerprint: string; version: number };
export type Queued = { entryId: string; queuedAt: number };

export async function readCopies(): Promise<Map<string, Copy>> {
    const db = await database();
    const rows = await db.getAllAsync<{ entry_id: string; fingerprint: string; version: number }>(
        "SELECT entry_id, fingerprint, version FROM backup_copies",
    );
    return new Map(
        rows.map((row) => [row.entry_id, { fingerprint: row.fingerprint, version: row.version }]),
    );
}

export async function saveCopy(entryId: string, copy: Copy): Promise<void> {
    const db = await database();
    await db.runAsync(
        "INSERT OR REPLACE INTO backup_copies (entry_id, fingerprint, version) VALUES (?, ?, ?)",
        entryId,
        copy.fingerprint,
        copy.version,
    );
}

export async function removeCopies(entryIds: readonly string[]): Promise<void> {
    const db = await database();
    for (const id of entryIds) {
        await db.runAsync("DELETE FROM backup_copies WHERE entry_id = ?", id);
    }
}

/** Forgets every copy and everything queued, when backup moves to another account. */
export async function clearBackupTables(): Promise<void> {
    const db = await database();
    await db.execAsync("DELETE FROM backup_copies; DELETE FROM backup_outbox;");
}

/**
 * Every entry on the phone, deleted ones too (marked true), so a deleted entry is never brought
 * back from the backup and its delete can be sent.
 */
export async function localEntries(): Promise<Map<string, boolean>> {
    const db = await database();
    const rows = await db.getAllAsync<{ id: string; deleted: number }>(
        "SELECT id, deleted_at IS NOT NULL AS deleted FROM entries",
    );
    return new Map(rows.map((row) => [row.id, row.deleted === 1]));
}

/**
 * Queues every finished entry with no stored copy, and the deleted entries in `deleted`, which
 * the backup still holds. Entries already queued keep their place.
 */
export async function queueMissing(deleted: readonly string[]): Promise<void> {
    const db = await database();
    const now = Date.now() * 1000;
    await db.runAsync(
        `INSERT OR IGNORE INTO backup_outbox (entry_id, queued_at)
         SELECT id, ? FROM entries
         WHERE deleted_at IS NULL AND status IN ('ready', 'failed')
         AND id NOT IN (SELECT entry_id FROM backup_copies)`,
        now,
    );
    for (const id of deleted) {
        await db.runAsync(
            "INSERT OR IGNORE INTO backup_outbox (entry_id, queued_at) VALUES (?, ?)",
            id,
            now,
        );
    }
}

/** What's waiting, oldest entry first, so the year fills from January. */
export async function queued(): Promise<Queued[]> {
    const db = await database();
    const rows = await db.getAllAsync<{ entry_id: string; queued_at: number }>(
        `SELECT o.entry_id, o.queued_at FROM backup_outbox o
         LEFT JOIN entries e ON e.id = o.entry_id
         ORDER BY coalesce(e.created_at, 0), o.entry_id`,
    );
    return rows.map((row) => ({ entryId: row.entry_id, queuedAt: row.queued_at }));
}

/** Takes an entry off the queue, unless it changed again while it was being copied. */
export async function unqueue(item: Queued): Promise<void> {
    const db = await database();
    await db.runAsync(
        "DELETE FROM backup_outbox WHERE entry_id = ? AND queued_at = ?",
        item.entryId,
        item.queuedAt,
    );
}
