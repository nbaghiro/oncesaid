import { describe, expect, it } from "vitest";
import {
    backupDays,
    copiedCount,
    copyOrder,
    idTime,
    nextToCopy,
    restoreDays,
} from "./backup-progress.ts";

const ZONE = "America/Vancouver";
const at = (local: string) => Date.parse(`${local}-08:00`);

const entries = [
    { id: "c", createdAt: at("2026-11-14T09:00:00") },
    { id: "a", createdAt: at("2026-11-12T07:15:00") },
    { id: "b", createdAt: at("2026-11-12T22:40:00") },
    { id: "d", createdAt: at("2026-11-14T23:30:00") },
];

describe("copyOrder", () => {
    it("copies the oldest entry first", () => {
        expect(copyOrder(entries)).toEqual(["a", "b", "c", "d"]);
        expect(nextToCopy(entries, new Set())).toBe("a");
        expect(nextToCopy(entries, new Set(["a", "b"]))).toBe("c");
        expect(nextToCopy(entries, new Set(["a", "b", "c", "d"]))).toBeNull();
    });
});

describe("copiedCount", () => {
    it("counts only entries still in the journal", () => {
        expect(copiedCount(entries, new Set(["a", "gone"]))).toEqual({ copied: 1, total: 4 });
        expect(copiedCount([], new Set())).toEqual({ copied: 0, total: 0 });
    });
});

describe("backupDays", () => {
    it("marks a day copied once every entry recorded that day is stored", () => {
        const days = (copied: string[]) =>
            backupDays(entries, new Set(copied), "2026-11-15", 4, ZONE).map((day) => [
                day.date,
                day.count,
                day.copied,
            ]);
        expect(days([])).toEqual([
            ["2026-11-12", 2, false],
            ["2026-11-13", 0, false],
            ["2026-11-14", 2, false],
            ["2026-11-15", 0, false],
        ]);
        expect(days(["a"])[0]).toEqual(["2026-11-12", 2, false]);
        expect(days(["a", "b", "c"])).toEqual([
            ["2026-11-12", 2, true],
            ["2026-11-13", 0, false],
            ["2026-11-14", 2, false],
            ["2026-11-15", 0, false],
        ]);
        expect(days(["a", "b", "c", "d"])[2]).toEqual(["2026-11-14", 2, true]);
    });

    it("keeps the shade and today from the squares on Days", () => {
        const [last] = backupDays(entries, new Set(), "2026-11-14", 1, ZONE);
        expect(last).toEqual({
            date: "2026-11-14",
            count: 2,
            level: 2,
            today: true,
            copied: false,
        });
    });
});

describe("restoring", () => {
    const at = (date: string) => Date.parse(`${date}T12:00:00Z`);

    it("hatches a day until every one of its entries is on the phone", () => {
        const days = restoreDays(
            [{ id: "a", createdAt: at("2026-11-10") }],
            [
                { id: "b", createdAt: at("2026-11-10") },
                { id: "c", createdAt: at("2026-11-12") },
            ],
            "2026-11-13",
            5,
            "UTC",
        );
        expect(days.map((day) => [day.date, day.count, day.copied])).toEqual([
            ["2026-11-09", 0, false],
            ["2026-11-10", 2, true],
            ["2026-11-11", 0, false],
            ["2026-11-12", 1, true],
            ["2026-11-13", 0, false],
        ]);
    });

    it("reads an entry's time from its id", () => {
        expect(idTime("01ARZ3NDEKTSV4RRFFQ69G5FAV")).toBe(1469922850259);
        expect(idTime("01arz3ndek")).toBe(1469922850259);
        expect(idTime("01ARZ3NDEU")).toBe(null);
        expect(idTime("short")).toBe(null);
    });
});
