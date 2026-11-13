import type { Word } from "./words.ts";

export type ExportEntryRow = {
    id: string;
    createdAt: number;
    updatedAt: number;
    deletedAt: number | null;
    duration: number;
    title: string | null;
    locale: string;
    transcriber: string | null;
    transcript: string;
    words: readonly Word[];
};

export type ExportKeptRow = {
    id: string;
    entryId: string;
    deletedAt: number | null;
    start: number;
    end: number;
    text: string;
};

export type ExportInput = {
    exportedAt: number;
    app: string;
    entries: readonly ExportEntryRow[];
    kept: readonly ExportKeptRow[];
    timeZone?: string;
};

export type ExportEntry = {
    id: string;
    createdAt: string;
    updatedAt: string;
    duration: number;
    title: string | null;
    locale: string;
    transcriber: string | null;
    audio: string;
    transcript: string;
    words: Word[];
};

export type ExportManifest = {
    format: "oncesaid-export";
    version: 1;
    exportedAt: string;
    app: string;
    entries: ExportEntry[];
    kept: { id: string; entryId: string; start: number; end: number; text: string }[];
};

/** `journal.json` for Export everything: every entry and kept moment that isn't deleted. */
export function exportManifest(input: ExportInput): ExportManifest {
    const entries = input.entries
        .filter((entry) => entry.deletedAt === null)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const ids = new Set(entries.map((entry) => entry.id));
    return {
        format: "oncesaid-export",
        version: 1,
        exportedAt: new Date(input.exportedAt).toISOString(),
        app: input.app,
        entries: entries.map((entry) => ({
            id: entry.id,
            createdAt: new Date(entry.createdAt).toISOString(),
            updatedAt: new Date(entry.updatedAt).toISOString(),
            duration: entry.duration,
            title: entry.title,
            locale: entry.locale,
            transcriber: entry.transcriber,
            audio: `audio/${audioName({ ...entry, ...(input.timeZone ? { timeZone: input.timeZone } : {}) })}`,
            transcript: entry.transcript,
            words: entry.words.map((word) => ({
                text: word.text,
                start: word.start,
                end: word.end,
            })),
        })),
        kept: input.kept
            .filter((kept) => kept.deletedAt === null && ids.has(kept.entryId))
            .map((kept) => ({
                id: kept.id,
                entryId: kept.entryId,
                start: kept.start,
                end: kept.end,
                text: kept.text,
            })),
    };
}

/** An entry's audio file name in the export: "2026-11-13_2242_<id>.m4a", local time. */
export function audioName(entry: { id: string; createdAt: number; timeZone?: string }): string {
    const parts = new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        ...(entry.timeZone ? { timeZone: entry.timeZone } : {}),
    }).formatToParts(new Date(entry.createdAt));
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
    return `${part("year")}-${part("month")}-${part("day")}_${part("hour")}${part("minute")}_${entry.id}.m4a`;
}
