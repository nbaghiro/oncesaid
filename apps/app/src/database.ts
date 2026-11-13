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
];

async function migrate(db: SQLiteDatabase): Promise<void> {
    await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    const version = row?.user_version ?? 0;
    for (let index = version; index < MIGRATIONS.length; index++) {
        const migration = MIGRATIONS[index] ?? "";
        await db.withExclusiveTransactionAsync(async (txn) => {
            await txn.execAsync(migration);
            await txn.execAsync(`PRAGMA user_version = ${index + 1}`);
        });
    }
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
