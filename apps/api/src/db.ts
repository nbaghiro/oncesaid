import { drizzle } from "drizzle-orm/postgres-js";
import { migrate as runMigrations } from "drizzle-orm/postgres-js/migrator";
import {
    bigint,
    index,
    integer,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uuid,
} from "drizzle-orm/pg-core";
import { sql as raw } from "drizzle-orm";
import postgres from "postgres";

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const now = (name: string) => time(name).notNull().defaultNow();

/** An account exists only for the backup. It holds an email address and nothing else. */
export const accounts = pgTable("accounts", {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    createdAt: now("created_at"),
});

export const emailCodes = pgTable("email_codes", {
    email: text("email").primaryKey(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: time("expires_at").notNull(),
    /** When this code was sent; another can't be asked for until 30 seconds later. */
    sentAt: now("sent_at"),
});

export const sessions = pgTable(
    "sessions",
    {
        tokenHash: text("token_hash").primaryKey(),
        accountId: uuid("account_id")
            .notNull()
            .references(() => accounts.id, { onDelete: "cascade" }),
        method: text("method").$type<"email" | "apple" | "google">().notNull(),
        createdAt: now("created_at"),
        /** Pushed forward each time the session is used; expired sessions are refused and swept. */
        expiresAt: time("expires_at")
            .notNull()
            .default(raw`now() + interval '180 days'`),
    },
    (t) => [index("sessions_account_idx").on(t.accountId)],
);

/** The journal key, wrapped with the recovery code on the phone. The server can't unwrap it. */
export const backupKeys = pgTable("backup_keys", {
    accountId: uuid("account_id")
        .primaryKey()
        .references(() => accounts.id, { onDelete: "cascade" }),
    wrappedKey: text("wrapped_key").notNull(),
    salt: text("salt").notNull(),
    kdf: text("kdf").$type<"hkdf-sha256">().notNull(),
    keyId: text("key_id").notNull(),
    updatedAt: now("updated_at"),
});

/**
 * One row per backed up entry: its id, version and the sizes of its sealed files, which live in
 * object storage. A deleted entry keeps its row with `deleted_at`, so it doesn't come back.
 */
export const backupEntries = pgTable(
    "backup_entries",
    {
        accountId: uuid("account_id")
            .notNull()
            .references(() => accounts.id, { onDelete: "cascade" }),
        entryId: text("entry_id").notNull(),
        version: bigint("version", { mode: "number" }).notNull(),
        recordSize: integer("record_size").notNull(),
        audioSize: integer("audio_size"),
        deletedAt: time("deleted_at"),
        updatedAt: now("updated_at"),
    },
    (t) => [primaryKey({ columns: [t.accountId, t.entryId] })],
);

/**
 * People waiting for Oncesaid on a phone whose store listing isn't live. Each address is kept until
 * the one message saying it's available has been sent, as the privacy policy says.
 */
export const waitlist = pgTable("waitlist", {
    email: text("email").primaryKey(),
    platform: text("platform").$type<"iphone" | "android">(),
    source: text("source").notNull(),
    createdAt: now("created_at"),
});

const schema = { accounts, emailCodes, sessions, backupKeys, backupEntries, waitlist };

/**
 * Neon's connection strings carry channel_binding=require. postgres.js would send it to the server
 * as a setting, which Postgres refuses, so it's dropped; sslmode=require still keeps TLS on.
 */
export function connectionUrl(url: string): string {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("channel_binding")) return url;
    parsed.searchParams.delete("channel_binding");
    return parsed.toString();
}

export const databaseUrl = connectionUrl(
    process.env.DATABASE_URL ?? "postgres://oncesaid:oncesaid@localhost:8164/oncesaid",
);

// Idle connections close after a minute, so a quiet API lets Neon's compute suspend.
export const sql = postgres(databaseUrl, { max: 10, idle_timeout: 60, onnotice: () => {} });
export const db = drizzle(sql, { schema });

export async function migrate(): Promise<void> {
    await runMigrations(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
}

// Not top-level await: drizzle-kit loads this file as CommonJS to read the schema.
if (import.meta.main) {
    migrate()
        .then(() => sql.end())
        .catch((error: unknown) => {
            process.stderr.write(`${String(error)}\n`);
            process.exit(1);
        });
}
