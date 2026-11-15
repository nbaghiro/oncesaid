import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { applyPlusStatus, currentAccess, useAccess, usePlusStatus } from "./access.ts";
import { ask } from "./ask-index.ts";
import { backend, useBackupState, useSession } from "./backend.ts";
import { holdFakeBackup } from "./fake-backup.ts";
import { clearExports, writeExport } from "./archive.ts";
import { recorderState, startRecording, stopRecording } from "./recorder.ts";
import { reindex, retranscribe } from "./ingest.ts";
import {
    clearJournal,
    deleteEntry,
    getEntry,
    keepMoment,
    listAllEntries,
    listKept,
    useEntries,
    useJournalVersion,
    type Entry,
} from "./journal.ts";
import { deleteAllEntryFiles } from "./journal-files.ts";
import { ModuleChecks, saveReport } from "./module-checks.tsx";
import { FONT, PAPER } from "./paper.ts";
import { stopIfPlaying } from "./player.ts";
import { purchases } from "./purchase.ts";
import { resetStubPurchases } from "./purchase-stub.ts";
import { clearSettings, getSetting, setSetting, useSetting, type DevAccess } from "./settings.ts";

/**
 * Development builds only. Every action can also run from a link, which writes its report to
 * `Documents/module-checks/<name>.json`: `oncesaid://dev?run=sample`, `?run=ask&q=garden`,
 * `?run=entries`, `?run=clear`, `?run=reindex`, `?run=access&state=expired`, `?run=delete&id=`,
 * `?run=keep&id=` (keeps the entry's first words) and `?run=export&keep=1` (writes the zip and
 * leaves it in Caches/exports instead of opening the share sheet), `?run=buy&state=year` and
 * `?run=unbuy` (the purchase stub), `?run=trial&state=15` (trial started 15 days ago), `?run=record&state=4` (records 4
 * seconds through the recorder and ingest), and for the backup fakes `?run=backup-reset` (signed
 * out, backup off, online), `?run=offline&state=1` (every call fails as if there were no
 * connection) and `?run=backup-hold&state=84` (copy 84 entries and wait there; `state=go` carries on).
 */

const DAY = 86_400_000;
const STATES: DevAccess[] = ["real", "trial", "plus", "expired"];

let sampleLoading: Promise<unknown> | null = null;

async function importSample() {
    // Inside `if (__DEV__)` so the production bundle drops the import and the fixtures with it.
    if (__DEV__) {
        const { loadSampleJournal } = await import("./sample-journal.ts");
        const report = await loadSampleJournal();
        return { ok: true, ...report, entries: await entriesReport() };
    }
    return { ok: false };
}

async function loadSample() {
    if (sampleLoading) return sampleLoading;
    sampleLoading = importSample();
    try {
        return await sampleLoading;
    } finally {
        sampleLoading = null;
    }
}

/** A link can reach the screen twice (mount and URL event), so the same link runs once. */
let lastLink: { key: string; at: number } | null = null;

async function clearAll() {
    await clearJournal();
    deleteAllEntryFiles();
    // Clears the journal and the purchase stub, not the setup: onboarding and the trial stay.
    await clearSettings(["devAccess", "onboarded", "trialStartedAt", "locale"]);
    await resetStubPurchases();
    return { ok: true };
}

async function entriesReport() {
    const entries = await listAllEntries();
    return entries.map((entry: Entry) => ({
        id: entry.id,
        createdAt: new Date(entry.createdAt).toISOString(),
        deleted: entry.deletedAt !== null,
        duration: entry.duration,
        status: entry.status,
        statusDetail: entry.statusDetail,
        transcriber: entry.transcriber,
        words: entry.words.length,
        transcript: entry.transcript.slice(0, 80),
    }));
}

async function backupReset() {
    await holdFakeBackup(null);
    await backend?.backup.stop();
    await backend?.account.signOut();
    await setSetting("devOffline", false);
    return backupReport();
}

function backupReport() {
    const state = backend?.backup.state();
    return {
        on: state?.on ?? false,
        copied: state?.copied.length ?? 0,
        signedInAs: backend?.account.session()?.email ?? null,
        offline: getSetting("devOffline"),
    };
}

async function askReport(query: string) {
    const outcome = await ask(query);
    return {
        query,
        terms: outcome.terms,
        meaning: outcome.meaning,
        results: outcome.results.map((result) => ({
            entryId: result.entryId,
            score: Number(result.score.toFixed(3)),
            keyword: Number(result.keyword.toFixed(3)),
            meaning: Number(result.meaning.toFixed(3)),
            playFrom: result.playFrom,
            start: result.start,
            quote: result.quote
                .map((word) => (word.marked ? `[${word.text}]` : word.text))
                .join(" "),
        })),
    };
}

async function runAction(
    name: string,
    params: Record<string, string | undefined>,
): Promise<unknown> {
    switch (name) {
        case "sample":
            return loadSample();
        case "clear":
            return clearAll();
        case "entries":
            return entriesReport();
        case "ask":
            return askReport(params.q ?? "");
        case "reindex":
            return { embedded: await reindex() };
        case "delete":
            stopIfPlaying(params.id ?? "");
            await deleteEntry(params.id ?? "");
            return { deleted: params.id, entries: await entriesReport() };
        case "keep": {
            const entry = await getEntry(params.id ?? "");
            if (entry === null || entry.words.length === 0) return { ok: false };
            const last = Math.min(entry.words.length - 1, 15);
            const kept = await keepMoment({
                entryId: entry.id,
                firstWord: 0,
                lastWord: last,
                start: entry.words[0]?.start ?? 0,
                end: entry.words[last]?.end ?? 0,
                text: entry.words
                    .slice(0, last + 1)
                    .map((word) => word.text)
                    .join(" "),
            });
            return { kept, all: await listKept() };
        }
        case "export": {
            const file = await writeExport();
            const report = { file: file.uri, bytes: file.size };
            if (params.keep !== "1") clearExports();
            return report;
        }
        case "buy": {
            const plans = await purchases.plans();
            const plan = plans.find((item) => item.period === params.state) ?? plans[0];
            if (plan === undefined) return { ok: false, plans };
            const status = await purchases.buy(plan.id);
            applyPlusStatus(status);
            return { plans, status, access: currentAccess() };
        }
        case "trial": {
            const days = Number(params.state ?? "0");
            await setSetting("trialStartedAt", Date.now() - days * DAY);
            return { trialDaysAgo: days, access: currentAccess() };
        }
        case "record": {
            const started = await startRecording();
            if (started !== "started") return { started, recorder: recorderState() };
            await new Promise((resolve) => setTimeout(resolve, Number(params.state ?? "4") * 1000));
            const during = recorderState();
            await stopRecording();
            await new Promise((resolve) => setTimeout(resolve, 3000));
            const entry = during.entryId ? await getEntry(during.entryId) : null;
            return {
                started,
                during: { ...during, peaks: during.peaks.length },
                entry: entry && { ...entry, words: entry.words.length },
            };
        }
        case "backup-reset":
            return backupReset();
        case "offline":
            await setSetting("devOffline", params.state === "1");
            return backupReport();
        case "backup-hold": {
            const held = await holdFakeBackup(params.state === "go" ? null : Number(params.state));
            return { ...held, ...backupReport() };
        }
        case "unbuy":
            await resetStubPurchases();
            return { status: await purchases.status(), access: currentAccess() };
        case "access": {
            const state = STATES.find((item) => item === params.state) ?? "real";
            await setSetting("devAccess", state);
            return { devAccess: state, access: currentAccess() };
        }
        default:
            return { ok: false, error: `No action called ${name}.` };
    }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <View style={styles.section}>
            <Text style={styles.heading}>{title}</Text>
            {children}
        </View>
    );
}

function Chip(props: {
    label: string;
    testID: string;
    on?: boolean;
    disabled?: boolean;
    onPress: () => void;
}) {
    return (
        <Pressable
            testID={props.testID}
            accessibilityRole="button"
            accessibilityLabel={props.label}
            disabled={props.disabled}
            onPress={props.onPress}
            style={[styles.chip, props.on && styles.chipOn, props.disabled && styles.chipDisabled]}
        >
            <Text style={[styles.chipText, props.on && styles.chipTextOn]}>{props.label}</Text>
        </Pressable>
    );
}

export function DevTools() {
    const params = useLocalSearchParams<{
        run?: string;
        q?: string;
        state?: string;
        id?: string;
        keep?: string;
    }>();
    const devAccess = useSetting("devAccess");
    const trialStartedAt = useSetting("trialStartedAt");
    const offline = useSetting("devOffline");
    const session = useSession();
    const backup = useBackupState();
    const access = useAccess();
    const plus = usePlusStatus();
    const entries = useEntries();
    const changes = useJournalVersion();
    const [busy, setBusy] = useState<string | null>(null);
    const [report, setReport] = useState("");
    const [query, setQuery] = useState("");
    const [all, setAll] = useState<Awaited<ReturnType<typeof entriesReport>>>([]);
    const started = useRef<string | undefined>(undefined);

    async function run(name: string, extra: Record<string, string | undefined> = {}) {
        setBusy(name);
        let result: unknown;
        try {
            result = await runAction(name, extra);
        } catch (error) {
            result = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        saveReport(
            name === "ask" ? `ask-${(extra.q ?? "").replace(/[^a-z0-9]+/gi, "-")}` : name,
            result,
        );
        setReport(JSON.stringify(result, null, 2));
        setBusy(null);
    }

    useEffect(() => {
        const key = params.run
            ? `${params.run}:${params.q ?? ""}:${params.state ?? ""}:${params.id ?? ""}:${params.keep ?? ""}`
            : undefined;
        const repeat = lastLink?.key === key && Date.now() - (lastLink?.at ?? 0) < 10_000;
        if (key && started.current !== key && params.run && !repeat) {
            started.current = key;
            lastLink = { key, at: Date.now() };
            run(params.run, {
                q: params.q,
                state: params.state,
                id: params.id,
                keep: params.keep,
            }).catch(() => setBusy(null));
        }
    }, [params.run, params.q, params.state, params.id, params.keep]);

    useEffect(() => {
        entriesReport()
            .then(setAll)
            .catch(() => setAll([]));
    }, [changes]);

    const trialDays =
        trialStartedAt > 0 ? new Date(trialStartedAt).toLocaleString() : "not started";

    return (
        <SafeAreaView style={styles.page}>
            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.header}>
                    <Text style={styles.title}>Dev tools</Text>
                    <Chip label="Close" testID="dev-close" onPress={() => router.back()} />
                </View>

                <Section title="Plus state">
                    <View style={styles.row}>
                        {STATES.map((state) => (
                            <Chip
                                key={state}
                                label={state[0]?.toUpperCase() + state.slice(1)}
                                testID={`dev-access-${state}`}
                                on={devAccess === state}
                                onPress={() => {
                                    setSetting("devAccess", state).catch(() => undefined);
                                }}
                            />
                        ))}
                    </View>
                    <Text style={styles.note} testID="dev-access-now">
                        Now: {access.state}, record {access.canRecord ? "yes" : "no"}, ask{" "}
                        {access.canAsk ? "yes" : "no"}. Purchases: {purchases.kind}, Plus{" "}
                        {plus.active ? `active (${plus.productId})` : "inactive"}.
                    </Text>
                </Section>

                <Section title="Trial started">
                    <View style={styles.row}>
                        {[
                            ["Now", 0],
                            ["13 days ago", 13],
                            ["15 days ago", 15],
                        ].map(([label, days]) => (
                            <Chip
                                key={label}
                                label={String(label)}
                                testID={`dev-trial-${days}`}
                                onPress={() => {
                                    setSetting(
                                        "trialStartedAt",
                                        Date.now() - Number(days) * DAY,
                                    ).catch(() => undefined);
                                }}
                            />
                        ))}
                    </View>
                    <Text style={styles.note}>Trial started: {trialDays}.</Text>
                </Section>

                <Section title="Journal">
                    <View style={styles.row}>
                        <Chip
                            label={busy === "sample" ? "Loading..." : "Load sample journal"}
                            testID="dev-load-sample"
                            disabled={busy !== null}
                            onPress={() => {
                                run("sample").catch(() => setBusy(null));
                            }}
                        />
                        <Chip
                            label="Clear journal"
                            testID="dev-clear"
                            disabled={busy !== null}
                            onPress={() => {
                                run("clear").catch(() => setBusy(null));
                            }}
                        />
                        <Chip
                            label="Embed missing"
                            testID="dev-reindex"
                            disabled={busy !== null}
                            onPress={() => {
                                run("reindex").catch(() => setBusy(null));
                            }}
                        />
                        <Chip
                            label="Reset onboarding"
                            testID="dev-reset-onboarding"
                            onPress={() => {
                                setSetting("onboarded", false).catch(() => undefined);
                            }}
                        />
                        <Chip
                            label="Export everything"
                            testID="dev-export"
                            onPress={() => router.push("/export")}
                        />
                    </View>
                    <Text style={styles.note}>{entries?.length ?? 0} live entries.</Text>
                </Section>

                <Section title="Backup">
                    <View style={styles.row}>
                        <Chip
                            label="No connection"
                            testID="dev-offline"
                            on={offline}
                            onPress={() => {
                                setSetting("devOffline", !offline).catch(() => undefined);
                            }}
                        />
                        <Chip
                            label="Sign out and turn off"
                            testID="dev-backup-reset"
                            disabled={busy !== null}
                            onPress={() => {
                                run("backup-reset").catch(() => setBusy(null));
                            }}
                        />
                    </View>
                    <Text style={styles.note}>
                        {session ? `Signed in as ${session.email}` : "Signed out"}, backup{" "}
                        {backup.on ? `on, ${backup.copied.length} copied` : "off"}. The fakes accept
                        the code 000000.
                    </Text>
                </Section>

                <Section title="Ask">
                    <View style={styles.row}>
                        <TextInput
                            testID="dev-ask-input"
                            accessibilityLabel="Search query"
                            value={query}
                            onChangeText={setQuery}
                            onSubmitEditing={() => {
                                run("ask", { q: query }).catch(() => setBusy(null));
                            }}
                            placeholder="What did Mum say about the garden?"
                            placeholderTextColor={PAPER.faint}
                            style={styles.input}
                            returnKeyType="search"
                        />
                    </View>
                </Section>

                {report ? (
                    <Section title="Last report">
                        {/* Capped so the report fits on screen, where flows can read it. */}
                        <Text style={styles.report} numberOfLines={30} testID="dev-report">
                            {report}
                        </Text>
                    </Section>
                ) : null}

                <Section title="Entries">
                    {all.map((entry) => (
                        <Pressable
                            key={entry.id}
                            testID={`dev-entry-${entry.id}`}
                            accessibilityLabel={`Transcribe ${entry.id} again`}
                            onLongPress={() => {
                                retranscribe(entry.id).catch(() => undefined);
                            }}
                            style={styles.entry}
                        >
                            <Text style={styles.entryLine}>
                                {entry.createdAt.slice(0, 16)} {entry.duration.toFixed(1)}s{" "}
                                {entry.status}
                                {entry.deleted ? " deleted" : ""} {entry.transcriber ?? ""}{" "}
                                {entry.words}w
                            </Text>
                            {entry.statusDetail ? (
                                <Text style={styles.note}>{entry.statusDetail}</Text>
                            ) : null}
                        </Pressable>
                    ))}
                    <Text style={styles.note}>Long-press an entry to transcribe it again.</Text>
                </Section>

                <ModuleChecks />
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: PAPER.sheet },
    content: { padding: 20, gap: 24, paddingBottom: 60 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    title: { fontFamily: FONT.saidBold, fontSize: 30, color: PAPER.ink },
    section: { gap: 10 },
    heading: { fontFamily: FONT.labelSemiBold, fontSize: 13, color: PAPER.soft },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 18,
        paddingHorizontal: 14,
        paddingVertical: 7,
    },
    chipOn: { backgroundColor: PAPER.ink },
    chipDisabled: { opacity: 0.4 },
    chipText: { fontFamily: FONT.labelMedium, fontSize: 14, color: PAPER.ink },
    chipTextOn: { color: PAPER.sheet },
    note: { fontFamily: FONT.label, fontSize: 13, color: PAPER.soft },
    input: {
        flex: 1,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        paddingHorizontal: 14,
        height: 44,
        fontFamily: FONT.label,
        fontSize: 15,
        color: PAPER.ink,
    },
    report: { fontFamily: "Menlo", fontSize: 11, color: PAPER.soft },
    entry: { gap: 2 },
    entryLine: { fontFamily: "Menlo", fontSize: 11, color: PAPER.ink },
});
