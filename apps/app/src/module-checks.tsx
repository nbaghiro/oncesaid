import { Directory, File, Paths } from "expo-file-system";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { runClipHarness } from "../modules/clip/clip-harness.ts";
import { runEmbedHarness } from "../modules/embed/embed-harness.ts";
import {
    clearRecordHarness,
    recoverRecordHarness,
    runRecordHarness,
    startCrashRecording,
} from "../modules/record/record-harness.ts";
import { runTranscribeHarness } from "../modules/transcribe/transcribe-harness.ts";
import { FONT, PAPER } from "./paper.ts";

/**
 * Development builds only. Runs the native module harnesses from the dev tools, or straight from
 * `oncesaid://dev?check=<name>`, shows each report and writes it to
 * `Documents/module-checks/<name>.json` so it can be read from the simulator's container.
 */

const CHECKS = {
    record: () => runRecordHarness(),
    recordLong: () => runRecordHarness({ long: true }),
    crash: () => startCrashRecording(),
    recover: () => recoverRecordHarness(),
    transcribe: () => runTranscribeHarness(),
    embed: () => runEmbedHarness(),
    clip: () => runClipHarness(),
    clipRecording: async () => {
        const audio = latestRecording();
        return audio
            ? { source: audio, ...(await runClipHarness(audio)) }
            : "Record something first.";
    },
    clear: async () => {
        clearRecordHarness();
        return "cleared";
    },
} satisfies Record<string, () => Promise<unknown>>;

type CheckName = keyof typeof CHECKS;

function isCheck(name: unknown): name is CheckName {
    return typeof name === "string" && name in CHECKS;
}

/** The longest finished harness recording, so the clip check cuts audio the recorder made. */
function latestRecording(): string | null {
    const root = new Directory(Paths.document, "record-harness");
    if (!root.exists) {
        return null;
    }
    const files = root
        .list()
        .filter((item) => item instanceof Directory)
        .map((folder) => new File(folder, "audio.m4a"))
        .filter((file) => file.exists)
        .sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
    const best = files[0];
    return best ? decodeURI(best.uri.replace(/^file:\/\//, "")) : null;
}

function saveReport(name: CheckName, report: unknown): void {
    const folder = new Directory(Paths.document, "module-checks");
    if (!folder.exists) {
        folder.create({ intermediates: true });
    }
    const file = new File(folder, `${name}.json`);
    if (file.exists) {
        file.delete();
    }
    file.create();
    file.write(JSON.stringify(report, null, 2));
}

export function ModuleChecks() {
    const { check } = useLocalSearchParams<{ check?: string }>();
    const [running, setRunning] = useState<CheckName | null>(null);
    const [output, setOutput] = useState("");
    const started = useRef<string | undefined>(undefined);

    async function run(name: CheckName) {
        setRunning(name);
        setOutput("");
        let report: unknown;
        try {
            report = await CHECKS[name]();
        } catch (error) {
            report = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        saveReport(name, report);
        setOutput(JSON.stringify(report, null, 2));
        setRunning(null);
    }

    useEffect(() => {
        if (isCheck(check) && started.current !== check) {
            started.current = check;
            run(check).catch(() => setRunning(null));
        }
    }, [check]);

    return (
        <SafeAreaView style={styles.section}>
            <Text style={styles.heading}>Module checks</Text>
            <View style={styles.buttons}>
                {(Object.keys(CHECKS) as CheckName[]).map((name) => (
                    <Pressable
                        key={name}
                        disabled={running !== null}
                        onPress={() => {
                            run(name).catch(() => setRunning(null));
                        }}
                        style={[styles.button, running === name && styles.buttonRunning]}
                    >
                        <Text style={[styles.label, running === name && styles.labelRunning]}>
                            {name}
                        </Text>
                    </Pressable>
                ))}
            </View>
            <ScrollView style={styles.output}>
                <Text style={styles.report}>{running ? `Running ${running}...` : output}</Text>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    section: { flex: 1, padding: 20, gap: 12, backgroundColor: PAPER.sheet },
    heading: { fontFamily: FONT.saidBold, fontSize: 26, color: PAPER.ink },
    buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    button: {
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 18,
        paddingHorizontal: 14,
        paddingVertical: 7,
    },
    buttonRunning: { backgroundColor: PAPER.ink },
    label: { fontFamily: FONT.labelMedium, fontSize: 14, color: PAPER.ink },
    labelRunning: { color: PAPER.sheet },
    output: { flex: 1 },
    report: { fontFamily: "Menlo", fontSize: 11, color: PAPER.soft },
});
