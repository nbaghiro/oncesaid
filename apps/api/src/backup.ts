import {
    AUDIO_MAX_BYTES,
    MAX_DOWNLOADS,
    RECORD_MAX_BYTES,
    type BackupSummary,
    type DownloadUrls,
    type StoredEntry,
    type UploadUrls,
} from "@oncesaid/core/backup-api";
import type { WrappedKey } from "@oncesaid/core/recovery-code";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { requireAccount } from "./accounts.ts";
import { backupEntries, backupKeys, db } from "./db.ts";
import { ApiError, body } from "./http.ts";
import { downloadUrl, keys, objectSize, remove, uploadUrl } from "./storage.ts";

/**
 * The encrypted backup. The server keeps the wrapped journal key and a list of entries with
 * their versions and sizes; the sealed files go to object storage through signed URLs. Nothing
 * here can open them.
 */

type EntryRow = typeof backupEntries.$inferSelect;

function entryJson(row: EntryRow): StoredEntry {
    return {
        id: row.entryId,
        version: row.version,
        recordSize: row.recordSize,
        audioSize: row.audioSize,
        deleted: row.deletedAt !== null,
    };
}

function keyJson(row: typeof backupKeys.$inferSelect): WrappedKey {
    return { wrappedKey: row.wrappedKey, salt: row.salt, kdf: row.kdf, keyId: row.keyId };
}

/** Entry ids are the phone's ULIDs. */
const EntryId = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/);

function entryIdOf(raw: string): string {
    const parsed = EntryId.safeParse(raw);
    if (!parsed.success) throw new ApiError(404, "not-found", "No such entry.");
    return parsed.data;
}

const Base64 = z
    .string()
    .regex(/^[A-Za-z0-9+/]+=*$/)
    .max(512);

const Upload = z.object({
    version: z.number().int().positive(),
    recordSize: z.number().int().positive().max(RECORD_MAX_BYTES),
    audioSize: z.number().int().positive().max(AUDIO_MAX_BYTES).nullable(),
});

async function keyOf(accountId: string) {
    const [row] = await db.select().from(backupKeys).where(eq(backupKeys.accountId, accountId));
    return row ?? null;
}

async function entryOf(accountId: string, entryId: string): Promise<EntryRow | null> {
    const [row] = await db
        .select()
        .from(backupEntries)
        .where(and(eq(backupEntries.accountId, accountId), eq(backupEntries.entryId, entryId)));
    return row ?? null;
}

export const backupRoutes = new Hono();

backupRoutes.get("/v1/backup", async (c) => {
    const account = await requireAccount(c);
    const key = await keyOf(account.id);
    const rows = await db
        .select()
        .from(backupEntries)
        .where(eq(backupEntries.accountId, account.id))
        .orderBy(backupEntries.entryId);
    const summary: BackupSummary = {
        key: key ? keyJson(key) : null,
        entries: rows.map(entryJson),
    };
    return c.json(summary);
});

/**
 * Stores the wrapped key. A new recovery code may replace the wrapping, but only for the same
 * key: a different key would leave every stored entry unreadable.
 */
backupRoutes.put("/v1/backup/key", async (c) => {
    const account = await requireAccount(c);
    const input = await body(
        c,
        z.object({
            wrappedKey: Base64,
            salt: Base64,
            kdf: z.literal("hkdf-sha256"),
            keyId: z.string().regex(/^[0-9a-f]{32}$/),
        }),
    );
    const existing = await keyOf(account.id);
    if (existing && existing.keyId !== input.keyId) {
        const [live] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(backupEntries)
            .where(and(eq(backupEntries.accountId, account.id), isNull(backupEntries.deletedAt)));
        if ((live?.count ?? 0) > 0) {
            throw new ApiError(409, "key-mismatch", "This backup was made with another key.");
        }
    }
    const values = { ...input, updatedAt: new Date() };
    const [row] = await db
        .insert(backupKeys)
        .values({ accountId: account.id, ...values })
        .onConflictDoUpdate({ target: backupKeys.accountId, set: values })
        .returning();
    if (!row) throw new Error("The key wasn't stored");
    return c.json({ key: keyJson(row) });
});

backupRoutes.post("/v1/backup/entries/:id/upload", async (c) => {
    const account = await requireAccount(c);
    const entryId = entryIdOf(c.req.param("id"));
    const input = await body(c, Upload);
    if (!(await keyOf(account.id))) {
        throw new ApiError(409, "no-key", "Store the wrapped key before any entry.");
    }
    const urls: UploadUrls = {
        recordUrl: await uploadUrl(keys.part(account.id, entryId, "record"), input.recordSize),
        audioUrl:
            input.audioSize === null
                ? null
                : await uploadUrl(keys.part(account.id, entryId, "audio"), input.audioSize),
    };
    return c.json(urls);
});

/** Confirms an upload once the files are in storage, checking they're the sizes promised. */
backupRoutes.post("/v1/backup/entries/:id/done", async (c) => {
    const account = await requireAccount(c);
    const entryId = entryIdOf(c.req.param("id"));
    const input = await body(c, Upload);
    const existing = await entryOf(account.id, entryId);
    if (existing && existing.version > input.version) {
        throw new ApiError(409, "stale", "A newer version of this entry is already stored.");
    }
    const recordSize = await objectSize(keys.part(account.id, entryId, "record"));
    if (recordSize !== input.recordSize) {
        throw new ApiError(409, "not-uploaded", "The entry's record hasn't arrived.");
    }
    let audioSize = existing?.deletedAt === null ? existing.audioSize : null;
    if (input.audioSize !== null) {
        const stored = await objectSize(keys.part(account.id, entryId, "audio"));
        if (stored !== input.audioSize) {
            throw new ApiError(409, "not-uploaded", "The entry's audio hasn't arrived.");
        }
        audioSize = stored;
    }
    const values = {
        version: input.version,
        recordSize,
        audioSize,
        deletedAt: null,
        updatedAt: new Date(),
    };
    const [row] = await db
        .insert(backupEntries)
        .values({ accountId: account.id, entryId, ...values })
        .onConflictDoUpdate({
            target: [backupEntries.accountId, backupEntries.entryId],
            set: values,
        })
        .returning();
    if (!row) throw new Error("The entry wasn't stored");
    return c.json({ entry: entryJson(row) });
});

/** Removes an entry's files and leaves a marker, so another phone doesn't bring it back. */
backupRoutes.delete("/v1/backup/entries/:id", async (c) => {
    const account = await requireAccount(c);
    const entryId = entryIdOf(c.req.param("id"));
    await remove(keys.part(account.id, entryId, "record"));
    await remove(keys.part(account.id, entryId, "audio"));
    const values = {
        version: Date.now(),
        recordSize: 0,
        audioSize: null,
        deletedAt: new Date(),
        updatedAt: new Date(),
    };
    await db
        .insert(backupEntries)
        .values({ accountId: account.id, entryId, ...values })
        .onConflictDoUpdate({
            target: [backupEntries.accountId, backupEntries.entryId],
            set: values,
        });
    return c.body(null, 204);
});

backupRoutes.post("/v1/backup/downloads", async (c) => {
    const account = await requireAccount(c);
    const { ids } = await body(c, z.object({ ids: z.array(EntryId).min(1).max(MAX_DOWNLOADS) }));
    const rows = await db
        .select()
        .from(backupEntries)
        .where(
            and(
                eq(backupEntries.accountId, account.id),
                inArray(backupEntries.entryId, ids),
                isNull(backupEntries.deletedAt),
            ),
        );
    const urls: DownloadUrls["urls"] = {};
    for (const row of rows) {
        urls[row.entryId] = {
            record: await downloadUrl(keys.part(account.id, row.entryId, "record")),
            audio:
                row.audioSize === null
                    ? null
                    : await downloadUrl(keys.part(account.id, row.entryId, "audio")),
        };
    }
    const reply: DownloadUrls = { urls };
    return c.json(reply);
});
