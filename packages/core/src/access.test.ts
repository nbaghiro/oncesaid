import { describe, expect, it } from "vitest";
import { access, TRIAL_DAYS } from "./access.ts";

const DAY = 86_400_000;
const start = Date.parse("2026-11-01T00:00:00Z");

describe("access", () => {
    it("allows everything during the trial", () => {
        const now = start + 13 * DAY;
        expect(access({ now, trialStartedAt: start, plusActive: false })).toEqual({
            state: "trial",
            trialEndsAt: start + TRIAL_DAYS * DAY,
            canRecord: true,
            canAsk: true,
        });
    });

    it("locks recording and Ask once the trial ends without Plus", () => {
        const result = access({ now: start + 14 * DAY, trialStartedAt: start, plusActive: false });
        expect(result).toMatchObject({ state: "expired", canRecord: false, canAsk: false });
    });

    it("allows everything with Plus, during or after the trial", () => {
        const result = access({ now: start + 40 * DAY, trialStartedAt: start, plusActive: true });
        expect(result).toMatchObject({ state: "plus", canRecord: true, canAsk: true });
    });

    it("treats a trial that hasn't started as starting now", () => {
        const now = start;
        expect(access({ now, trialStartedAt: 0, plusActive: false })).toMatchObject({
            state: "trial",
            trialEndsAt: now + 14 * DAY,
        });
    });
});
