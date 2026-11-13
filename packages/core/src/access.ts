export const TRIAL_DAYS = 14;

const DAY = 86_400_000;

export type Access = {
    state: "trial" | "plus" | "expired";
    trialEndsAt: number;
    canRecord: boolean;
    canAsk: boolean;
};

/**
 * What the person can do now. Plus and the trial allow everything. Once the trial ends without
 * Plus, recording and Ask need Plus; existing entries always stay playable, shareable and
 * exportable, so nothing here gates them. A trial that hasn't started yet (before onboarding
 * ends) counts as a full trial from now.
 */
export function access(input: {
    now: number;
    trialStartedAt: number;
    plusActive: boolean;
}): Access {
    const started =
        Number.isFinite(input.trialStartedAt) && input.trialStartedAt > 0
            ? input.trialStartedAt
            : input.now;
    const trialEndsAt = started + TRIAL_DAYS * DAY;
    const state = input.plusActive ? "plus" : input.now < trialEndsAt ? "trial" : "expired";
    const open = state !== "expired";
    return { state, trialEndsAt, canRecord: open, canAsk: open };
}
