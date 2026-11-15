import type { AccountService, Session } from "@oncesaid/core/account";
import { BACKUP_OFF, type BackupService, type BackupState } from "@oncesaid/core/backup";
import { useSyncExternalStore } from "react";

import { accountService } from "./account-service.ts";
import { API_URL } from "./api-client.ts";
import { createBackupService } from "./backup-service.ts";

/**
 * The account and the encrypted backup, chosen in one place. They exist only when the build
 * knows the API's address (`EXPO_PUBLIC_API_URL`); without it Days and Settings don't offer
 * backup at all and the backup screens can't be reached.
 */
export type Backend = { account: AccountService; backup: BackupService };

export const backend: Backend | null =
    API_URL === null
        ? null
        : { account: accountService, backup: createBackupService(accountService) };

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
