import type { Session } from "./account.ts";

/**
 * The encrypted copy of the journal. Each entry is encrypted on the phone and sent from an
 * outbox; the phone's journal stays the source of truth and nothing waits on the copy.
 * `backup-progress.ts` turns the state into the squares and the count.
 */

export type BackupState = {
    on: boolean;
    /** Ids of the entries whose words and audio are both stored. */
    copied: readonly string[];
    /** True while audio is held back until the phone is on Wi-Fi. */
    audioWaitsForWifi: boolean;
};

export interface BackupService {
    /** Turns backup on for the signed-in account and starts copying. */
    start(session: Session): Promise<void>;
    /** Stops copying. What's already stored stays until the account is deleted. */
    stop(): Promise<void>;
    /** Picks up copying after the app opens, when backup is on. */
    resume(): void;
    state(): BackupState;
    onChange(listener: (state: BackupState) => void): () => void;
}

export const BACKUP_OFF: BackupState = { on: false, copied: [], audioWaitsForWifi: false };
