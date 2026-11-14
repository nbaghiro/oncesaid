/** How full a day's square is: 0 for no entries, then 1, 2, 3 and 4 for four or more. */
export type DayLevel = 0 | 1 | 2 | 3 | 4;

export type DayCell = { date: string; count: number; level: DayLevel; today: boolean };

const DAY = 86_400_000;

/** The calendar day of a time, as "2026-11-13", in the given time zone or the phone's own. */
export function dayKey(time: number, timeZone?: string): string {
    const parts = new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...(timeZone ? { timeZone } : {}),
    }).formatToParts(new Date(time));
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
}

function shift(date: string, days: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** How many entries were recorded on each local day, keyed by `dayKey`. */
export function countByDay(times: Iterable<number>, timeZone?: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const time of times) {
        const key = dayKey(time, timeZone);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}

export function dayLevel(count: number): DayLevel {
    if (count <= 0) return 0;
    if (count >= 4) return 4;
    return count as DayLevel;
}

/** The last `count` days ending with `today`, oldest first, for the squares on Days. */
export function recentDays(
    entryCounts: ReadonlyMap<string, number>,
    today: string,
    count = 70,
): DayCell[] {
    const cells: DayCell[] = [];
    for (let back = count - 1; back >= 0; back--) {
        const date = shift(today, -back);
        const entries = entryCounts.get(date) ?? 0;
        cells.push({ date, count: entries, level: dayLevel(entries), today: back === 0 });
    }
    return cells;
}
