import { decodePeaks } from "@oncesaid/core/peaks";
import { useEffect, useState } from "react";

import { journalFile } from "./journal-files.ts";

/** An entry's `peaks.bin` as loudness values, read once and kept for the most recent entries. */

const KEEP = 32;
const cache = new Map<string, Promise<number[]>>();

export function loadPeaks(path: string): Promise<number[]> {
    let found = cache.get(path);
    if (found === undefined) {
        found = journalFile(path)
            .bytes()
            .then((bytes) => decodePeaks(bytes))
            .catch(() => []);
        cache.set(path, found);
        if (cache.size > KEEP) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
        }
    }
    return found;
}

/** Undefined while loading; an empty list when the file is missing. */
export function usePeaks(path: string | null | undefined): number[] | undefined {
    const [loaded, setLoaded] = useState<{ path: string; peaks: number[] } | undefined>();
    useEffect(() => {
        if (!path) return;
        let live = true;
        loadPeaks(path)
            .then((peaks) => {
                if (live) setLoaded({ path, peaks });
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [path]);
    return loaded !== undefined && loaded.path === path ? loaded.peaks : undefined;
}
