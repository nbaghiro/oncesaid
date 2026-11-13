import { Directory, File, Paths } from "expo-file-system";
import { Recorder, recordErrorMessage, type Recording } from "./record";

/**
 * Exercises the recorder on a simulator or phone, for development builds only. Recordings go in
 * `Documents/record-harness/`, outside the journal, and nothing here touches the database.
 * Documented in `.docs/plan-v1.md` under "Builder notes".
 */

export type HarnessStep = { name: string; ok: boolean; detail: string };
export type HarnessReport = { ok: boolean; steps: HarnessStep[] };

const ROOT = new Directory(Paths.document, "record-harness");

function rootPath(): string {
    return plainPath(ROOT.uri);
}

function plainPath(uri: string): string {
    return decodeURIComponent(uri.replace(/^file:\/\//, "")).replace(/\/$/, "");
}

function folderFor(name: string): string {
    return `${rootPath()}/${name}`;
}

function newName(label: string): string {
    return `${label}-${Date.now().toString(36)}`;
}

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function fileSize(path: string): number {
    const file = new File(`file://${path}`);
    return file.exists ? (file.size ?? 0) : -1;
}

async function rejects(run: () => Promise<unknown>): Promise<string | null> {
    try {
        await run();
        return null;
    } catch (error) {
        return recordErrorMessage(error);
    }
}

function checkRecording(recording: Recording, expected: number, endedBy: string): HarnessStep {
    const peaks = fileSize(recording.peaksFile);
    const audio = fileSize(recording.audioFile);
    const wantPeaks = Math.ceil(recording.duration * 50);
    const ok =
        Math.abs(recording.duration - expected) < 0.75 &&
        audio > 0 &&
        peaks === wantPeaks &&
        recording.endedBy === endedBy;
    return {
        name: `recording ended by ${endedBy}`,
        ok,
        detail:
            `duration ${recording.duration.toFixed(2)} s (expected about ${expected}), ` +
            `audio ${audio} bytes, peaks ${peaks} bytes (expected ${wantPeaks})`,
    };
}

/**
 * Records a few seconds with a pause, checks the joined audio and peaks, checks the errors a
 * misuse should give, discards an entry, and runs the 30 minute cap scaled down to 6 seconds.
 * With `long`, it records 65 seconds so segments roll over (expect three segments).
 */
export async function runRecordHarness(options: { long?: boolean } = {}): Promise<HarnessReport> {
    const steps: HarnessStep[] = [];
    const step = (name: string, ok: boolean, detail = "") => steps.push({ name, ok, detail });
    ROOT.create({ idempotent: true, intermediates: true });

    let permission = await Recorder.getPermission();
    if (permission === "undetermined") {
        permission = await Recorder.requestPermission();
    }
    step("microphone permission", permission === "granted", permission);
    if (permission !== "granted") {
        return { ok: false, steps };
    }

    const counts = { level: 0, segments: 0, notice: 0, reached: 0, stopped: 0 };
    const states: string[] = [];
    const subscriptions = [
        Recorder.addListener("level", () => {
            counts.level += 1;
        }),
        Recorder.addListener("segmentWritten", () => {
            counts.segments += 1;
        }),
        Recorder.addListener("state", (event) => {
            states.push(event.state);
        }),
        Recorder.addListener("limit", (event) => {
            counts[event.kind === "notice" ? "notice" : "reached"] += 1;
        }),
        Recorder.addListener("stopped", () => {
            counts.stopped += 1;
        }),
    ];

    try {
        const first = newName("basic");
        const firstSeconds = options.long ? 65 : 4;
        await Recorder.start({
            entryId: first,
            directory: folderFor(first),
            startedAt: Date.now(),
            maxSeconds: 1800,
            noticeSeconds: 1500,
        });
        step(
            "start",
            Recorder.getStatus().state === "recording",
            JSON.stringify(Recorder.getStatus()),
        );

        const twice = await rejects(() =>
            Recorder.start({
                entryId: "second",
                directory: folderFor("second"),
                startedAt: Date.now(),
                maxSeconds: 1800,
                noticeSeconds: 1500,
            }),
        );
        step("second start is refused", twice !== null, twice ?? "it started");

        await wait(firstSeconds * 1000);
        await Recorder.pause();
        step("pause", Recorder.getStatus().state === "paused");
        await wait(1000);
        await Recorder.resume();
        step("resume", Recorder.getStatus().state === "recording");
        await wait(2000);
        const recording = await Recorder.stop();
        steps.push(checkRecording(recording, firstSeconds + 2, "user"));
        step("level events", counts.level > 0, `${counts.level} events`);
        step(
            "segments",
            counts.segments >= (options.long ? 3 : 2),
            `${counts.segments} written (a pause closes one)`,
        );
        step("stopped event", counts.stopped === 1, `${counts.stopped}`);
        step(
            "states",
            states.join(",").includes("recording,paused,recording,stopping,idle"),
            states.join(","),
        );

        const idleStop = await rejects(() => Recorder.stop());
        step("stop while idle is refused", idleStop !== null, idleStop ?? "it resolved");

        const reused = await rejects(() =>
            Recorder.start({
                entryId: first,
                directory: folderFor(first),
                startedAt: Date.now(),
                maxSeconds: 1800,
                noticeSeconds: 1500,
            }),
        );
        step("a finished folder is never recorded over", reused !== null, reused ?? "it started");

        const discarded = newName("discard");
        await Recorder.start({
            entryId: discarded,
            directory: folderFor(discarded),
            startedAt: Date.now(),
            maxSeconds: 1800,
            noticeSeconds: 1500,
        });
        await wait(1500);
        await Recorder.discard();
        step(
            "discard deletes the folder",
            !new Directory(`file://${folderFor(discarded)}`).exists &&
                Recorder.getStatus().state === "idle",
        );

        const capped = newName("cap");
        counts.stopped = 0;
        const stoppedByCap = new Promise<Recording>((resolve) => {
            const subscription = Recorder.addListener("stopped", (event) => {
                subscription.remove();
                resolve(event);
            });
        });
        await Recorder.start({
            entryId: capped,
            directory: folderFor(capped),
            startedAt: Date.now(),
            maxSeconds: 6,
            noticeSeconds: 3,
        });
        const capRecording = await Promise.race([stoppedByCap, wait(15000).then(() => null)]);
        if (capRecording) {
            steps.push(checkRecording(capRecording, 6, "limit"));
        } else {
            step("the cap stops the recording", false, "no stopped event within 15 s");
        }
        step(
            "cap notice and reached",
            counts.notice === 1 && counts.reached === 1,
            JSON.stringify(counts),
        );

        const unfinished = await Recorder.findUnfinished(rootPath());
        step("nothing left unfinished", unfinished.length === 0, `${unfinished.length} found`);
    } catch (error) {
        step("unexpected error", false, recordErrorMessage(error));
        if (Recorder.getStatus().state !== "idle") {
            await rejects(() => Recorder.discard());
        }
    } finally {
        subscriptions.forEach((subscription) => subscription.remove());
    }

    return { ok: steps.every((each) => each.ok), steps };
}

/**
 * Starts a recording and leaves it going. Kill the app after at least 35 seconds
 * (`xcrun simctl terminate booted app.oncesaid`), relaunch, then call `recoverRecordHarness`.
 */
export async function startCrashRecording(): Promise<string> {
    ROOT.create({ idempotent: true, intermediates: true });
    const name = newName("crash");
    await Recorder.start({
        entryId: name,
        directory: folderFor(name),
        startedAt: Date.now(),
        maxSeconds: 1800,
        noticeSeconds: 1500,
    });
    return name;
}

/** Finds unfinished harness recordings and finishes each, as startup does for the journal. */
export async function recoverRecordHarness(): Promise<HarnessReport> {
    const steps: HarnessStep[] = [];
    const unfinished = await Recorder.findUnfinished(rootPath());
    steps.push({
        name: "unfinished found",
        ok: unfinished.length > 0,
        detail: `${unfinished.length}`,
    });
    for (const entry of unfinished) {
        try {
            const recording = await Recorder.finishUnfinished(entry.directory);
            const peaks = fileSize(recording.peaksFile);
            steps.push({
                name: `recovered ${entry.entryId}`,
                ok: recording.endedBy === "recovered" && recording.duration >= entry.duration - 0.1,
                detail:
                    `${entry.segments} closed segments, ${entry.duration.toFixed(1)} s in the manifest, ` +
                    `${recording.duration.toFixed(1)} s joined, peaks ${peaks} bytes`,
            });
        } catch (error) {
            steps.push({
                name: `recovered ${entry.entryId}`,
                ok: false,
                detail: recordErrorMessage(error),
            });
        }
    }
    const again = await Recorder.findUnfinished(rootPath());
    steps.push({
        name: "nothing left unfinished",
        ok: again.length === 0,
        detail: `${again.length}`,
    });
    return { ok: steps.every((each) => each.ok), steps };
}

/** Deletes every harness recording. */
export function clearRecordHarness(): void {
    if (ROOT.exists) {
        ROOT.delete();
    }
}
