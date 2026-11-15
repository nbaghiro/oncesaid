import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";

import { documentsPath } from "./journal-files.ts";

/**
 * The journal database, `Documents/journal.db`. Migrations are applied in order and tracked
 * with `PRAGMA user_version`; add new ones to the end and never edit one that has shipped.
 */

const MIGRATIONS: string[] = [
    `
    CREATE TABLE entries (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        duration REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        status_detail TEXT,
        title TEXT,
        locale TEXT NOT NULL,
        transcriber TEXT,
        words TEXT NOT NULL DEFAULT '[]',
        transcript TEXT NOT NULL DEFAULT '',
        audio_path TEXT NOT NULL,
        peaks_path TEXT NOT NULL
    );
    CREATE INDEX entries_by_day ON entries (deleted_at, created_at DESC);

    CREATE TABLE moments (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        first_word INTEGER NOT NULL,
        last_word INTEGER NOT NULL,
        start REAL NOT NULL,
        end REAL NOT NULL,
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX moments_by_entry ON moments (entry_id, position);

    -- External content keyed by the moments' rowid. VACUUM can renumber the rowids of a table
    -- without an INTEGER PRIMARY KEY, so the journal is never vacuumed.
    CREATE VIRTUAL TABLE moments_search USING fts5 (
        text,
        content = 'moments',
        content_rowid = 'rowid',
        tokenize = 'porter unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER moments_insert AFTER INSERT ON moments BEGIN
        INSERT INTO moments_search (rowid, text) VALUES (new.rowid, new.text);
    END;
    CREATE TRIGGER moments_delete AFTER DELETE ON moments BEGIN
        INSERT INTO moments_search (moments_search, rowid, text)
        VALUES ('delete', old.rowid, old.text);
    END;
    CREATE TRIGGER moments_update AFTER UPDATE ON moments BEGIN
        INSERT INTO moments_search (moments_search, rowid, text)
        VALUES ('delete', old.rowid, old.text);
        INSERT INTO moments_search (rowid, text) VALUES (new.rowid, new.text);
    END;

    CREATE TABLE embeddings (
        moment_id TEXT PRIMARY KEY REFERENCES moments (id) ON DELETE CASCADE,
        model TEXT NOT NULL,
        dimension INTEGER NOT NULL,
        vector BLOB NOT NULL
    );

    CREATE TABLE kept_moments (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        entry_id TEXT NOT NULL REFERENCES entries (id),
        first_word INTEGER NOT NULL,
        last_word INTEGER NOT NULL,
        start REAL NOT NULL,
        end REAL NOT NULL,
        text TEXT NOT NULL
    );
    CREATE INDEX kept_by_entry ON kept_moments (entry_id, first_word);

    CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    );
    `,
    // Deleted entries and kept moments once kept their words, and moments deleted inside a
    // transaction kept their embeddings because that connection had foreign keys off.
    `
    DELETE FROM moments WHERE entry_id IN (SELECT id FROM entries WHERE deleted_at IS NOT NULL);
    DELETE FROM embeddings WHERE moment_id NOT IN (SELECT id FROM moments);
    UPDATE entries SET words = '[]', transcript = '' WHERE deleted_at IS NOT NULL;
    UPDATE kept_moments SET text = '' WHERE deleted_at IS NOT NULL;
    `,
    // Deleted moments' words stayed in the search index's segments until a merge. Secure delete
    // removes them at once; the rebuild drops what earlier deletes left behind.
    `
    INSERT INTO moments_search (moments_search, rank) VALUES ('secure-delete', 1);
    INSERT INTO moments_search (moments_search) VALUES ('rebuild');
    `,
    // The backup's outbox: an entry is queued in the same write that finishes, changes or deletes
    // it, or changes one of its kept moments. `backup_copies` says what was last stored for each
    // entry, by the fingerprint of its record, so an unchanged entry is never sent twice.
    `
    CREATE TABLE backup_outbox (
        entry_id TEXT PRIMARY KEY,
        queued_at INTEGER NOT NULL
    );
    CREATE TABLE backup_copies (
        entry_id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        version INTEGER NOT NULL
    );
    CREATE TRIGGER entries_outbox AFTER UPDATE ON entries
    WHEN new.status IN ('ready', 'failed') OR new.deleted_at IS NOT NULL BEGIN
        INSERT OR REPLACE INTO backup_outbox (entry_id, queued_at)
        VALUES (new.id, CAST((julianday('now') - 2440587.5) * 86400000000 AS INTEGER));
    END;
    CREATE TRIGGER kept_outbox_insert AFTER INSERT ON kept_moments BEGIN
        INSERT OR REPLACE INTO backup_outbox (entry_id, queued_at)
        VALUES (new.entry_id, CAST((julianday('now') - 2440587.5) * 86400000000 AS INTEGER));
    END;
    CREATE TRIGGER kept_outbox_update AFTER UPDATE ON kept_moments BEGIN
        INSERT OR REPLACE INTO backup_outbox (entry_id, queued_at)
        VALUES (new.entry_id, CAST((julianday('now') - 2440587.5) * 86400000000 AS INTEGER));
    END;
    `,
];

/**
 * Set on every connection: these pragmas are per connection, and SQLite's defaults are off.
 * Secure delete zeroes what a delete frees, so deleted words don't linger in the file.
 */
const CONNECTION_PRAGMAS =
    "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;";

/** True when this launch made the journal from nothing: a new install, or after the app was deleted. */
let created = false;

export function journalWasCreated(): boolean {
    return created;
}

async function migrate(db: SQLiteDatabase): Promise<void> {
    await db.execAsync(`PRAGMA journal_mode = WAL; ${CONNECTION_PRAGMAS}`);
    const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    const version = row?.user_version ?? 0;
    created = version === 0;
    for (let index = version; index < MIGRATIONS.length; index++) {
        const migration = MIGRATIONS[index] ?? "";
        await writeTransaction(async (txn) => {
            await txn.execAsync(migration);
            await txn.execAsync(`PRAGMA user_version = ${index + 1}`);
        });
    }
}

/**
 * Runs `task` in a transaction on its own connection, so nothing else on the shared connection
 * slips into it. Unlike `withExclusiveTransactionAsync`, the connection gets foreign keys (so
 * cascades fire) and a busy timeout (so writes on the shared connection wait, not fail).
 */
export async function writeTransaction(
    task: (txn: SQLiteDatabase) => Promise<void>,
): Promise<void> {
    const txn = await openDatabaseAsync("journal.db", { useNewConnection: true }, documentsPath());
    try {
        await txn.execAsync(CONNECTION_PRAGMAS);
        await txn.execAsync("BEGIN IMMEDIATE");
        try {
            await task(txn);
            await txn.execAsync("COMMIT");
        } catch (error) {
            await txn.execAsync("ROLLBACK").catch(() => undefined);
            throw error;
        }
    } finally {
        await txn.closeAsync();
    }
}

/** Copies the write-ahead log into the file and empties it, so old page images go with it. */
export async function checkpoint(): Promise<void> {
    const db = await database();
    await db.execAsync("PRAGMA wal_checkpoint(TRUNCATE);");
}

let opening: Promise<SQLiteDatabase> | null = null;

/** The open, migrated journal. Opened once and shared. */
export function database(): Promise<SQLiteDatabase> {
    if (opening === null) {
        opening = openDatabaseAsync("journal.db", undefined, documentsPath()).then(async (db) => {
            await migrate(db);
            return db;
        });
        opening.catch(() => {
            opening = null;
        });
    }
    return opening;
}
