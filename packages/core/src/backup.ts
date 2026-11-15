import type { Session } from "./account.ts";
import type { ProblemCode } from "./service-problem.ts";

/**
 * The encrypted copy of the journal. Each entry is sealed on the phone with the journal key and
 * sent from an outbox; the phone's journal stays the source of truth and nothing waits on the
 * copy. `backup-progress.ts` turns the state into the squares and the count.
 */

export type BackupState = {
    on: boolean;
    /** Ids of the entries whose words and audio are both stored. */
    copied: readonly string[];
    /** While entries from the backup are being brought onto this phone; `waiting` are their ids. */
    restore: { done: number; total: number; waiting: readonly string[] } | null;
    /** Why the last attempt to copy stopped. Copying tries again on its own. */
    problem: ProblemCode | null;
};

/**
 * What signing in found. `new`: there was no backup, so a key was made and copying started;
 * the recovery code is shown once and isn't kept. `on`: this phone already holds the key.
 * `locked`: the account has a backup this phone can't open until the recovery code is entered;
 * `entries` are the ids stored in it.
 */
export type Opened =
    | { kind: "new"; recoveryCode: string }
    | { kind: "on" }
    | { kind: "locked"; entries: readonly string[] };

export interface BackupService {
    /** Turns backup on for the signed-in account, or says the recovery code is needed. */
    open(session: Session): Promise<Opened>;
    /** Opens a locked backup with its recovery code, then restores its entries and copies. */
    unlock(session: Session, recoveryCode: string): Promise<void>;
    /** Wraps the key with a new recovery code, which replaces the old one. */
    newRecoveryCode(): Promise<string>;
    /** Stops copying. What's already stored stays until the account is deleted. */
    stop(): Promise<void>;
    /** After the account is deleted: forgets the key and what was copied. */
    forget(accountId: string): Promise<void>;
    /** Picks up copying after the app opens or comes back, when backup is on. */
    resume(): void;
    state(): BackupState;
    onChange(listener: (state: BackupState) => void): () => void;
}

export const BACKUP_OFF: BackupState = { on: false, copied: [], restore: null, problem: null };
