/** What the app needs before its first screen: the journal open and onboarding known. */
export type Startup = {
    ready: boolean;
    onboarded: boolean;
};

export function useStartup(): Startup {
    return { ready: true, onboarded: true };
}
