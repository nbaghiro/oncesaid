import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { toBase64 } from "@oncesaid/core/base64";
import {
    audioContext,
    encodeRecord,
    recordContext,
    type BackupRecord,
} from "@oncesaid/core/backup-record";
import { unwrapKey, wrapKey } from "@oncesaid/core/recovery-code";
import { newJournalKey, seal } from "@oncesaid/core/sealed";
import { joinWords, type Word } from "@oncesaid/core/words";
import { and, eq, isNull } from "drizzle-orm";
import { ulid } from "ulid";

import { findOrCreateAccount, type Account } from "./accounts.ts";
import { backupEntries, backupKeys, db, migrate, sql } from "./db.ts";
import { log, reviewAccounts } from "./http.ts";
import { keys, put, removePrefix } from "./storage.ts";

/**
 * Regular accounts for trying Oncesaid end to end. One has a backup of a year of entries, sealed
 * here with a key wrapped by its recovery code, exactly as a phone would have made it; the other
 * has no backup. Their sign-in codes come from REVIEW_ACCOUNTS, which is server config.
 *
 * Running it again changes nothing once the accounts are as described. `--fresh` rebuilds the
 * backup so its entries are dated from today. The emails, codes and recovery code are in
 * `.docs/test-accounts.md`.
 */

export const SEED_ACCOUNTS = [
    {
        email: "nora.kemp@example.org",
        journal: "full",
        recoveryCode: "XZPT-0ZPW-8ENY-WK26-1KE8-F2FE",
    },
    { email: "theo.marsh@example.org", journal: "empty", recoveryCode: null },
] as const;

type SampleEntry = { name: string; daysAgo: number; time: string };
type Transcript = { locale: string; model: string; words: Word[] };

const DAY = 86_400_000;
const PEAKS_PER_SECOND = 50;
const folder = new URL("../seed/", import.meta.url);
const random = (length: number) => new Uint8Array(randomBytes(length));

/** The sample's day and time, counted back from today on this computer's clock. */
function recordedAt(daysAgo: number, time: string, now: number): number {
    const [hours, minutes] = time.split(":").map(Number);
    const day = new Date(now - daysAgo * DAY);
    day.setHours(hours ?? 12, minutes ?? 0, 0, 0);
    return day.getTime();
}

async function sampleEntries(): Promise<SampleEntry[]> {
    const text = await readFile(new URL("sample-journal.json", folder), "utf8");
    return (JSON.parse(text) as { entries: SampleEntry[] }).entries;
}

async function wipeBackup(account: Account): Promise<void> {
    await removePrefix(keys.account(account.id));
    await db.delete(backupEntries).where(eq(backupEntries.accountId, account.id));
    await db.delete(backupKeys).where(eq(backupKeys.accountId, account.id));
}

async function isSeeded(account: Account, recoveryCode: string, count: number): Promise<boolean> {
    const [key] = await db.select().from(backupKeys).where(eq(backupKeys.accountId, account.id));
    if (!key || unwrapKey(key, recoveryCode) === null) return false;
    const live = await db
        .select({ id: backupEntries.entryId })
        .from(backupEntries)
        .where(and(eq(backupEntries.accountId, account.id), isNull(backupEntries.deletedAt)));
    return live.length === count;
}

/** Seals each sample entry with a new journal key and stores it as the phone would. */
async function fillBackup(account: Account, recoveryCode: string, now: number): Promise<number> {
    const journalKey = newJournalKey(random);
    await db
        .insert(backupKeys)
        .values({ accountId: account.id, ...wrapKey(journalKey, recoveryCode, random) });
    const entries = await sampleEntries();
    for (const entry of entries) {
        const createdAt = recordedAt(entry.daysAgo, entry.time, now);
        const id = ulid(createdAt);
        const transcript = JSON.parse(
            await readFile(new URL(`transcripts/${entry.name}.json`, folder), "utf8"),
        ) as Transcript;
        const peaks = await readFile(new URL(`peaks/${entry.name}.bin`, folder));
        const audio = await readFile(new URL(`audio/${entry.name}.m4a`, folder));
        const words = transcript.words.map((word) => ({
            text: word.text,
            start: word.start,
            end: word.end,
        }));
        const record: BackupRecord = {
            id,
            createdAt,
            duration: peaks.length / PEAKS_PER_SECOND,
            locale: transcript.locale,
            title: null,
            transcriber: transcript.model,
            words,
            transcript: joinWords(words),
            peaks: toBase64(peaks),
            kept: [],
        };
        const sealedRecord = seal(journalKey, encodeRecord(record), recordContext(id), random);
        const sealedAudio = seal(journalKey, audio, audioContext(id), random);
        await put(keys.part(account.id, id, "record"), sealedRecord);
        await put(keys.part(account.id, id, "audio"), sealedAudio);
        await db.insert(backupEntries).values({
            accountId: account.id,
            entryId: id,
            version: now,
            recordSize: sealedRecord.length,
            audioSize: sealedAudio.length,
        });
    }
    return entries.length;
}

export async function seed(options: { fresh?: boolean; now?: number } = {}): Promise<void> {
    const now = options.now ?? Date.now();
    const count = (await sampleEntries()).length;
    for (const seeded of SEED_ACCOUNTS) {
        const account = await findOrCreateAccount(seeded.email);
        if (seeded.recoveryCode === null) {
            await wipeBackup(account);
            log("info", "seeded an account with no backup", { email: seeded.email });
            continue;
        }
        if (!options.fresh && (await isSeeded(account, seeded.recoveryCode, count))) {
            log("info", "account already seeded", { email: seeded.email });
            continue;
        }
        await wipeBackup(account);
        const stored = await fillBackup(account, seeded.recoveryCode, now);
        log("info", "seeded an account with a backup", { email: seeded.email, entries: stored });
    }
    const codes = reviewAccounts();
    const missing = SEED_ACCOUNTS.filter((seeded) => !codes.has(seeded.email));
    if (missing.length > 0) {
        log("warn", "these accounts have no fixed code in REVIEW_ACCOUNTS", {
            emails: missing.map((seeded) => seeded.email),
        });
    }
}

if (import.meta.main) {
    await migrate();
    await seed({ fresh: process.argv.includes("--fresh") });
    await sql.end({ timeout: 5 });
}
