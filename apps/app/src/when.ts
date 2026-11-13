/** Dates and lengths as the share, kept and settings screens print them, in the phone's own order. */

/** "Mon 10 Nov". */
export function shortDay(time: number): string {
    return new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
    }).format(new Date(time));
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

/** "3:12" for a time into an entry or the length of a clip. */
export function minutesAndSeconds(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
