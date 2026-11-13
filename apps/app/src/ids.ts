import { getRandomValues } from "expo-crypto";
import { monotonicFactory, ulid } from "ulid";

function random(): number {
    const bytes = new Uint8Array(1);
    getRandomValues(bytes);
    return (bytes[0] ?? 0) / 256;
}

const next = monotonicFactory(random);

/**
 * A new ULID, made on the phone so two devices never make the same id. Ids made now are
 * monotonic; an id for a time in the past (the sample journal) carries that time instead.
 */
export function newId(time?: number): string {
    return time === undefined ? next() : ulid(time, random);
}
