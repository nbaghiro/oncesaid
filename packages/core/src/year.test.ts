import { describe, expect, it } from "vitest";
import { countByDay, dayKey, dayLevel, recentDays } from "./year.ts";

describe("dayKey", () => {
    it("uses the given time zone", () => {
        const time = Date.parse("2026-11-14T03:00:00Z");
        expect(dayKey(time, "UTC")).toBe("2026-11-14");
        expect(dayKey(time, "America/Vancouver")).toBe("2026-11-13");
    });
});

describe("countByDay", () => {
    it("counts entries per local day, splitting at local midnight", () => {
        const counts = countByDay(
            [
                Date.parse("2026-11-13T23:59:00-08:00"),
                Date.parse("2026-11-14T00:01:00-08:00"),
                Date.parse("2026-11-14T09:00:00-08:00"),
                Date.parse("2026-11-14T23:30:00-08:00"),
            ],
            "America/Vancouver",
        );
        expect(counts).toEqual(
            new Map([
                ["2026-11-13", 1],
                ["2026-11-14", 3],
            ]),
        );
    });

    it("puts the same instants on other days in another time zone", () => {
        const counts = countByDay(
            [Date.parse("2026-11-14T07:30:00Z"), Date.parse("2026-11-14T08:30:00Z")],
            "America/Vancouver",
        );
        expect(counts).toEqual(
            new Map([
                ["2026-11-13", 1],
                ["2026-11-14", 1],
            ]),
        );
    });
});

describe("dayLevel", () => {
    it("steps from empty to full ink at four entries", () => {
        expect([0, 1, 2, 3, 4, 5, 12].map(dayLevel)).toEqual([0, 1, 2, 3, 4, 4, 4]);
    });

    it("treats a negative count as empty", () => {
        expect(dayLevel(-1)).toBe(0);
    });
});

describe("recentDays", () => {
    it("lists days oldest first, ending today, across a month", () => {
        const days = recentDays(
            new Map([
                ["2026-10-31", 1],
                ["2026-11-01", 3],
            ]),
            "2026-11-02",
            4,
        );
        expect(days).toEqual([
            { date: "2026-10-30", count: 0, level: 0, today: false },
            { date: "2026-10-31", count: 1, level: 1, today: false },
            { date: "2026-11-01", count: 3, level: 3, today: false },
            { date: "2026-11-02", count: 0, level: 0, today: true },
        ]);
    });

    it("keeps today's count and level", () => {
        const days = recentDays(new Map([["2026-11-14", 6]]), "2026-11-14", 1);
        expect(days).toEqual([{ date: "2026-11-14", count: 6, level: 4, today: true }]);
    });

    it("shows 70 days by default", () => {
        expect(recentDays(new Map(), "2026-11-13")).toHaveLength(70);
    });
});
