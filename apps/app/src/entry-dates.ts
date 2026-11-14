/** How entries' dates, times and lengths read, in the phone's own date order. */

/** "Thu 13 Nov · 10:42 pm" for an entry row. */
export function entryWhen(time: number): string {
    const date = new Date(time);
    const day = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
    }).format(date);
    return `${day.replace(/,/g, "")} · ${clockOfDay(date)}`;
}

/** "Monday 10 November · 9:58 pm" above a moment. */
export function momentWhen(time: number): string {
    const date = new Date(time);
    const day = new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
    }).format(date);
    return `${day.replace(/,/g, "")} · ${clockOfDay(date)}`;
}

/** "Friday evening", a short name for an entry that has no title of its own. */
export function partOfDay(time: number): string {
    const date = new Date(time);
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(date);
    const hour = date.getHours();
    const part =
        hour < 5
            ? "night"
            : hour < 12
              ? "morning"
              : hour < 17
                ? "afternoon"
                : hour < 22
                  ? "evening"
                  : "night";
    return `${weekday} ${part}`;
}

function clockOfDay(date: Date): string {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
        .format(date)
        .replace(/\s?([AP])\.?M\.?/i, (_, half: string) => ` ${half.toLowerCase()}m`);
}

/** "12 sec" under a minute, then whole minutes: "4 min". */
export function entryLength(seconds: number): string {
    if (seconds < 59.5) return `${Math.max(1, Math.round(seconds))} sec`;
    return `${Math.round(seconds / 60)} min`;
}

/** The same length for a screen reader: "12 seconds", "4 minutes". */
export function entryLengthSpoken(seconds: number): string {
    if (seconds < 59.5) {
        const whole = Math.max(1, Math.round(seconds));
        return `${whole} ${whole === 1 ? "second" : "seconds"}`;
    }
    const minutes = Math.round(seconds / 60);
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

/** The Days kicker: "38 entries since September", with the year when it isn't this year. */
export function journalSince(count: number, firstAt: number | null): string {
    if (count === 0 || firstAt === null) return "A new journal";
    const first = new Date(firstAt);
    const month = new Intl.DateTimeFormat(undefined, {
        month: "long",
        ...(first.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
    }).format(first);
    return `${count} ${count === 1 ? "entry" : "entries"} since ${month}`;
}

/** "Mon 10 Nov". */
export function shortDay(time: number): string {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
    })
        .format(new Date(time))
        .replace(/,/g, "");
}

/** "10 November". */
export function dayAndMonth(time: number): string {
    return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" }).format(
        new Date(time),
    );
}

/** "13 December 2026". */
export function fullDate(time: number): string {
    return new Intl.DateTimeFormat(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
    }).format(new Date(time));
}
