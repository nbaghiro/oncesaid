import { dayKey, recentDays, type DayCell } from "./year.ts";

/** What backup needs to know about an entry. */
export type BackupEntry = { id: string; createdAt: number };

/** A day's square, `copied` once every entry recorded that day is stored. */
export type BackupDay = DayCell & { copied: boolean };

/** The order entries are copied in: oldest first, so the year fills from January. */
export function copyOrder(entries: readonly BackupEntry[]): string[] {
    return [...entries]
        .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
        .map((entry) => entry.id);
}

/** The next entry to copy, or null when everything is stored. */
export function nextToCopy(
    entries: readonly BackupEntry[],
    copied: ReadonlySet<string>,
): string | null {
    return copyOrder(entries).find((id) => !copied.has(id)) ?? null;
}

/** How many of the journal's entries are stored. Ids of deleted entries don't count. */
export function copiedCount(
    entries: readonly BackupEntry[],
    copied: ReadonlySet<string>,
): { copied: number; total: number } {
    return {
        copied: entries.filter((entry) => copied.has(entry.id)).length,
        total: entries.length,
    };
}

/** The last `count` days ending with `today`, each marked copied once all its entries are. */
export function backupDays(
    entries: readonly BackupEntry[],
    copied: ReadonlySet<string>,
    today: string,
    count: number,
    timeZone?: string,
): BackupDay[] {
    const total = new Map<string, number>();
    const waiting = new Set<string>();
    for (const entry of entries) {
        const key = dayKey(entry.createdAt, timeZone);
        total.set(key, (total.get(key) ?? 0) + 1);
        if (!copied.has(entry.id)) waiting.add(key);
    }
    return recentDays(total, today, count).map((cell) => ({
        ...cell,
        copied: cell.count > 0 && !waiting.has(cell.date),
    }));
}

/**
 * The year while a backup is restored: days whose entries are still in the backup are hatched,
 * and turn to the usual ink once all of them are on this phone.
 */
export function restoreDays(
    onPhone: readonly BackupEntry[],
    waiting: readonly BackupEntry[],
    today: string,
    count: number,
    timeZone?: string,
): BackupDay[] {
    const total = new Map<string, number>();
    const sealed = new Set<string>();
    for (const entry of [...onPhone, ...waiting]) {
        const key = dayKey(entry.createdAt, timeZone);
        total.set(key, (total.get(key) ?? 0) + 1);
    }
    for (const entry of waiting) sealed.add(dayKey(entry.createdAt, timeZone));
    return recentDays(total, today, count).map((cell) => ({
        ...cell,
        copied: sealed.has(cell.date),
    }));
}

const ULID_TIME = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * When an entry was recorded, from its ULID, whose first ten characters are the time. The
 * backup's list has only ids, so this is how the year is drawn before an entry is opened.
 */
export function idTime(id: string): number | null {
    if (id.length < 10) return null;
    let time = 0;
    for (const char of id.slice(0, 10).toUpperCase()) {
        const value = ULID_TIME.indexOf(char);
        if (value < 0) return null;
        time = time * 32 + value;
    }
    return time;
}
