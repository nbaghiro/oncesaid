import { describe, expect, it } from "vitest";
import { dayKey, recentDays } from "./year.ts";

describe("dayKey", () => {
    it("uses the given time zone", () => {
        const time = Date.parse("2026-11-14T03:00:00Z");
        expect(dayKey(time, "UTC")).toBe("2026-11-14");
        expect(dayKey(time, "America/Vancouver")).toBe("2026-11-13");
    });
});

describe("recentDays", () => {
    it("lists days oldest first, ending today, across a month", () => {
        const days = recentDays(new Set(["2026-10-31"]), "2026-11-02", 4);
        expect(days).toEqual([
            { date: "2026-10-30", hasEntry: false, today: false },
            { date: "2026-10-31", hasEntry: true, today: false },
            { date: "2026-11-01", hasEntry: false, today: false },
            { date: "2026-11-02", hasEntry: false, today: true },
        ]);
    });

    it("shows 70 days by default", () => {
        expect(recentDays(new Set(), "2026-11-13")).toHaveLength(70);
    });
});
