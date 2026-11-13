import { useEffect, useState } from "react";

import { Recorder } from "../modules/record/record.ts";
import { startPurchases } from "./access.ts";
import { database } from "./database.ts";
import { ingest, reindex } from "./ingest.ts";
import { getEntry, insertEntry, unfinishedEntries, updateEntry } from "./journal.ts";
import { entriesPath } from "./journal-files.ts";
import { journalLocale, loadSettings, useSetting } from "./settings.ts";

/** What the app needs before its first screen: the journal open and onboarding known. */
export type Startup = {
    ready: boolean;
    onboarded: boolean;
    /** Set when the journal couldn't be opened, which leaves the app on a blank sheet. */
    error: string | null;
};

/**
 * Finishes recordings the app was killed during, then resumes every entry the ingest pipeline
 * hadn't finished, oldest first, then fills in missing embeddings. Runs after the first screen.
 */
export async function recoverJournal(): Promise<void> {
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
            } else {
                await updateEntry(recording.entryId, {
                    duration: recording.duration,
                    status: "transcribing",
                });
            }
        } catch {
            if (await getEntry(folder.entryId)) {
                await updateEntry(folder.entryId, {
                    status: "failed",
                    statusDetail: "Nothing in this recording could be read.",
                });
            }
        }
    }
    for (const entry of await unfinishedEntries()) {
        await ingest(entry.id);
    }
    await reindex();
}

let opened: Promise<void> | null = null;

function open(): Promise<void> {
    if (opened === null) {
        opened = (async () => {
            await database();
            await loadSettings();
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
            .then(() => {
                setReady(true);
                startPurchases().catch(() => undefined);
                recoverJournal().catch(() => undefined);
            })
            .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : String(reason));
            });
    }, []);

    return { ready, onboarded, error };
}
