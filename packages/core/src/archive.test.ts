import { describe, expect, it } from "vitest";
import { audioName, exportManifest, type ExportEntryRow } from "./archive.ts";

const entry = (id: string, extra: Partial<ExportEntryRow> = {}): ExportEntryRow => ({
    id,
    createdAt: Date.parse("2026-11-13T22:42:00Z"),
    updatedAt: Date.parse("2026-11-13T22:50:00Z"),
    deletedAt: null,
    duration: 12.5,
    title: null,
    locale: "en-US",
    transcriber: "apple.speechtranscriber/en-US",
    transcript: "Long day.",
    words: [{ text: "Long", start: 0, end: 0.3 }],
    ...extra,
});

describe("audioName", () => {
    it("names the file by local date and time, then id", () => {
        const name = audioName({
            id: "01JC",
            createdAt: Date.parse("2026-11-13T22:42:00Z"),
            timeZone: "UTC",
        });
        expect(name).toBe("2026-11-13_2242_01JC.m4a");
    });

    it("uses the 24 hour clock at midnight", () => {
        const name = audioName({
            id: "x",
            createdAt: Date.parse("2026-01-02T00:05:00Z"),
            timeZone: "UTC",
        });
        expect(name).toBe("2026-01-02_0005_x.m4a");
    });
});

describe("exportManifest", () => {
    const manifest = exportManifest({
        exportedAt: Date.parse("2026-11-14T00:00:00Z"),
        app: "0.1.0",
        timeZone: "UTC",
        entries: [
            entry("b", { createdAt: Date.parse("2026-11-14T08:00:00Z") }),
            entry("a"),
            entry("gone", { deletedAt: 5 }),
        ],
        kept: [
            { id: "k1", entryId: "a", deletedAt: null, start: 1, end: 4, text: "Long day." },
            { id: "k2", entryId: "gone", deletedAt: null, start: 1, end: 4, text: "x" },
            { id: "k3", entryId: "a", deletedAt: 9, start: 1, end: 4, text: "y" },
        ],
    });

    it("lists live entries oldest first with their audio path", () => {
        expect(manifest.entries.map((item) => item.id)).toEqual(["a", "b"]);
        expect(manifest.entries[0]).toMatchObject({
            createdAt: "2026-11-13T22:42:00.000Z",
            audio: "audio/2026-11-13_2242_a.m4a",
            words: [{ text: "Long", start: 0, end: 0.3 }],
        });
        expect(manifest).toMatchObject({ format: "oncesaid-export", version: 1, app: "0.1.0" });
    });

    it("keeps only kept moments of live entries", () => {
        expect(manifest.kept).toEqual([
            { id: "k1", entryId: "a", start: 1, end: 4, text: "Long day." },
        ]);
    });
});
