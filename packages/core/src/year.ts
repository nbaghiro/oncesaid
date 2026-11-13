export type DayCell = { date: string; hasEntry: boolean; today: boolean };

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

/** The last `count` days ending with `today`, oldest first, for the squares on Days. */
export function recentDays(entryDays: ReadonlySet<string>, today: string, count = 70): DayCell[] {
    const cells: DayCell[] = [];
    for (let back = count - 1; back >= 0; back--) {
        const date = shift(today, -back);
        cells.push({ date, hasEntry: entryDays.has(date), today: back === 0 });
    }
    return cells;
}
