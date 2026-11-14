import { Directory, File, Paths } from "expo-file-system";

/**
 * The only place that builds journal paths. The database stores paths relative to Documents
 * (`entries/<id>/audio.m4a`), so a backup restored into a new app container still resolves.
 */

export function pathOf(uri: string): string {
    return decodeURI(uri.replace(/^file:\/\//, "")).replace(/\/+$/, "");
}

export function documentsPath(): string {
    return pathOf(Paths.document.uri);
}

export function entriesPath(): string {
    return `${documentsPath()}/entries`;
}

export function entryFolder(id: string): string {
    return `entries/${id}`;
}

export function audioPath(id: string): string {
    return `${entryFolder(id)}/audio.m4a`;
}

export function peaksPath(id: string): string {
    return `${entryFolder(id)}/peaks.bin`;
}

/** An absolute path for native modules, from a path relative to Documents. */
export function absolute(relative: string): string {
    return `${documentsPath()}/${relative}`;
}

/** A `file://` URI for playback and sharing, from a path relative to Documents. */
export function journalFile(relative: string): File {
    return new File(Paths.document, relative);
}

/** Seconds of audio the recorder wrote to the entry's manifest, or 0 when it can't be read. */
export async function manifestSeconds(id: string): Promise<number> {
    const manifest = new File(Paths.document, `${entryFolder(id)}/manifest.json`);
    if (!manifest.exists) return 0;
    try {
        const parsed: unknown = JSON.parse(await manifest.text());
        const seconds =
            typeof parsed === "object" && parsed !== null && "seconds" in parsed
                ? parsed.seconds
                : 0;
        return typeof seconds === "number" && Number.isFinite(seconds) ? seconds : 0;
    } catch {
        return 0;
    }
}

export function entryDirectory(id: string): Directory {
    return new Directory(Paths.document, entryFolder(id));
}

export function deleteEntryFiles(id: string): void {
    const folder = entryDirectory(id);
    if (folder.exists) folder.delete();
}

export function deleteAllEntryFiles(): void {
    const root = new Directory(Paths.document, "entries");
    if (root.exists) root.delete();
}

function cacheFolder(name: string): Directory {
    const folder = new Directory(Paths.cache, name);
    if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
    return folder;
}

export function exportsDirectory(): Directory {
    return cacheFolder("exports");
}

export function clipsDirectory(): Directory {
    return cacheFolder("clips");
}
