import { decodePeaks } from "@oncesaid/core/peaks";
import { useEffect, useState } from "react";

import { journalFile } from "./journal-files.ts";

/** An entry's `peaks.bin` as loudness values, read once per file and kept in memory. */

const loaded = new Map<string, number[]>();

export async function readPeaks(relative: string): Promise<number[]> {
    const cached = loaded.get(relative);
    if (cached) return cached;
    const file = journalFile(relative);
    if (!file.exists) return [];
    const handle = file.open();
    try {
        const bytes = await handle.readBytes(handle.size ?? file.size);
        const peaks = decodePeaks(bytes);
        loaded.set(relative, peaks);
        return peaks;
    } finally {
        handle.close();
    }
}

/** Undefined while reading; an empty list when the file is missing. */
export function useEntryPeaks(relative: string | undefined): number[] | undefined {
    const [state, setState] = useState<{ path: string; peaks: number[] } | undefined>();
    useEffect(() => {
        if (relative === undefined) return;
        let live = true;
        readPeaks(relative)
            .then((peaks) => {
                if (live) setState({ path: relative, peaks });
            })
            .catch(() => {
                if (live) setState({ path: relative, peaks: [] });
            });
        return () => {
            live = false;
        };
    }, [relative]);
    return state && state.path === relative ? state.peaks : undefined;
}
