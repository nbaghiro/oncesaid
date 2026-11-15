import { useEffect, useState } from "react";

import { Recorder } from "../modules/record/record.ts";
import { startPurchases } from "./access.ts";
import { backend } from "./backend.ts";
import { resetSessionCache } from "./account-service.ts";
import { database, journalWasCreated } from "./database.ts";
import { ingest, reindex } from "./ingest.ts";
import { getEntry, insertEntry, unfinishedEntries, updateEntry } from "./journal.ts";
import { entriesPath } from "./journal-files.ts";
import { forgetKeychainItems } from "./journal-key.ts";
import { journalLocale, loadSettings, useSetting } from "./settings.ts";

/** What the app needs before its first screen: the journal open and onboarding known. */
export type Startup = {
    ready: boolean;
    onboarded: boolean;
    /** Set when the journal couldn't be opened, which leaves the app on a blank sheet. */
    error: string | null;
};

/** Code the recorder gives when nothing in an entry could be read, so it won't be tried again. */
function nothingSaved(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code: unknown }).code === "ERR_EMPTY"
    );
}

/**
 * Finishes recordings the app was killed during, then resumes every entry the ingest pipeline
 * hadn't finished, oldest first, then fills in missing embeddings. Runs after the first screen.
 *
 * `pending` is read before the first screen, while nothing can be recording, so an entry the
 * person starts during recovery is never mistaken for one that was cut off.
 */
export async function recoverJournal(pending: string[]): Promise<void> {
    const queue = [...pending];
    const waiting = new Set<string>();
    const unfinished = await Recorder.findUnfinished(entriesPath()).catch(() => []);
    for (const folder of unfinished) {
        try {
            const recording = await Recorder.finishUnfinished(folder.directory);
            const existing = await getEntry(recording.entryId);
            if (existing === null) {
                await insertEntry({
                    id: recording.entryId,
                    createdAt: recording.startedAt,
                    locale: journalLocale(),
                    status: "transcribing",
                    duration: recording.duration,
                });
                queue.push(recording.entryId);
            } else {
                await updateEntry(recording.entryId, {
                    duration: recording.duration,
                    status: "transcribing",
                    statusDetail: null,
                });
            }
        } catch (error) {
            if ((await getEntry(folder.entryId)) === null) continue;
            if (nothingSaved(error)) {
                await updateEntry(folder.entryId, {
                    status: "failed",
                    statusDetail: "This recording couldn't be saved.",
                });
            } else {
                waiting.add(folder.entryId);
                await updateEntry(folder.entryId, {
                    statusDetail: "Oncesaid will finish saving this the next time it opens.",
                });
            }
        }
    }
    for (const id of new Set(queue)) {
        if (!waiting.has(id)) await ingest(id);
    }
    await reindex();
}

let opened: Promise<string[]> | null = null;

/** Opens the journal and returns the entries ingest hadn't finished when the app last stopped. */
function open(): Promise<string[]> {
    if (opened === null) {
        opened = (async () => {
            await database();
            if (journalWasCreated()) {
                await forgetKeychainItems().catch(() => undefined);
                resetSessionCache();
            }
            await loadSettings();
            return (await unfinishedEntries()).map((entry) => entry.id);
        })();
    }
    return opened;
}

export function useStartup(): Startup {
    const [ready, setReady] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const onboarded = useSetting("onboarded");

    useEffect(() => {
        open()
            .then((pending) => {
                setReady(true);
                startPurchases().catch(() => undefined);
                backend?.backup.resume();
                recoverJournal(pending).catch(() => undefined);
            })
            .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : String(reason));
            });
    }, []);

    return { ready, onboarded, error };
}
