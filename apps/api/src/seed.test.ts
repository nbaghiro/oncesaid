import { decodeRecord, recordContext } from "@oncesaid/core/backup-record";
import { unwrapKey } from "@oncesaid/core/recovery-code";
import { open } from "@oncesaid/core/sealed";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";

import { accounts, backupEntries, backupKeys, db } from "./db.ts";
import { seed, SEED_ACCOUNTS } from "./seed.ts";
import { get, keys } from "./storage.ts";

const [full, empty] = SEED_ACCOUNTS;

async function accountId(email: string): Promise<string> {
    const [row] = await db.select().from(accounts).where(eq(accounts.email, email));
    if (!row) throw new Error(`No account ${email}`);
    return row.id;
}

describe("the seed", () => {
    test("makes a backup the recovery code opens, and leaves it alone the second time", async () => {
        await seed();
        const id = await accountId(full.email);
        const rows = await db.select().from(backupEntries).where(eq(backupEntries.accountId, id));
        expect(rows).toHaveLength(136);
        const [wrapped] = await db.select().from(backupKeys).where(eq(backupKeys.accountId, id));
        const key = wrapped ? unwrapKey(wrapped, full.recoveryCode) : null;
        expect(key).not.toBe(null);

        const first = rows[0];
        if (!first || !key) throw new Error("Nothing was seeded");
        const sealed = await get(keys.part(id, first.entryId, "record"));
        const record = decodeRecord(
            open(key, sealed, recordContext(first.entryId)) ?? new Uint8Array(),
        );
        expect(record?.id).toBe(first.entryId);
        expect(record?.words.length).toBeGreaterThan(10);
        expect(record?.transcript).toContain(" ");

        await seed();
        const again = await db.select().from(backupEntries).where(eq(backupEntries.accountId, id));
        expect(again.map((row) => row.entryId)).toEqual(rows.map((row) => row.entryId));
    });

    test("gives the other account no backup, even after it made one", async () => {
        await seed();
        const id = await accountId(empty.email);
        await db.insert(backupKeys).values({
            accountId: id,
            wrappedKey: "AAAA",
            salt: "AAAA",
            kdf: "hkdf-sha256",
            keyId: "0".repeat(32),
        });
        await seed();
        expect(await db.select().from(backupKeys).where(eq(backupKeys.accountId, id))).toEqual([]);
    });
});
