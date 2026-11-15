import type { AccountService, Session } from "@oncesaid/core/account";
import { BACKUP_OFF, type BackupService, type BackupState } from "@oncesaid/core/backup";
import { useSyncExternalStore } from "react";

import { DEV_CODE, fakeAccount } from "./fake-account.ts";
import { fakeBackup } from "./fake-backup.ts";

/**
 * The account and the encrypted backup, chosen in one place so a real service replaces the fakes
 * here with no screen changes. There's no service yet: development builds use the fakes, and any
 * other build has no backend, so Days and Settings don't offer backup at all.
 */
export type Backend = { account: AccountService; backup: BackupService };

export const backend: Backend | null = __DEV__
    ? { account: fakeAccount, backup: fakeBackup }
    : null;

/** The code the fake accepts, shown on the code step. Null once the account service is real. */
export const devCode: string | null = __DEV__ && backend?.account === fakeAccount ? DEV_CODE : null;

const noSubscription = () => () => undefined;

export function useSession(): Session | null {
    return useSyncExternalStore(
        backend ? backend.account.onChange : noSubscription,
        () => backend?.account.session() ?? null,
    );
}

export function useBackupState(): BackupState {
    return useSyncExternalStore(
        backend ? backend.backup.onChange : noSubscription,
        () => backend?.backup.state() ?? BACKUP_OFF,
    );
}
