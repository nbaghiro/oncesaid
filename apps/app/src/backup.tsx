import type { Session } from "@oncesaid/core/account";
import { problemCode, type ProblemCode } from "@oncesaid/core/service-problem";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { backend } from "./backend.ts";
import { BackupDrawing } from "./backup-drawing.tsx";
import { backupProblemText } from "./backup-problem.ts";
import { EmailSignIn } from "./email-sign-in.tsx";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { ProblemNote } from "./problem-note.tsx";
import { Sheet } from "./sheet.tsx";
import { showRestore } from "./backup-restore.tsx";
import { SignInButtons, type SignInChoice } from "./sign-in-buttons.tsx";

type Failure = { code: ProblemCode; retry: () => void };

/**
 * Turning on the encrypted backup, or bringing one onto a new phone: the one place Oncesaid asks
 * for an account. The drawing shows what happens to an entry, then the ways to sign in. After
 * signing in, an account with no backup gets a new key and its recovery sheet; an account whose
 * backup this phone can't open yet goes on to the recovery code.
 */
export function Backup() {
    const { restore } = useLocalSearchParams<{ restore?: string }>();
    const restoring = restore === "1";
    const [busy, setBusy] = useState<SignInChoice | null>(null);
    const [failure, setFailure] = useState<Failure | null>(null);
    const [withEmail, setWithEmail] = useState(false);

    async function begin(session: Session) {
        if (!backend) return;
        try {
            const opened = await backend.backup.open(session);
            if (opened.kind === "new") {
                router.replace({
                    pathname: "/backup-recovery",
                    params: { code: opened.recoveryCode },
                });
            } else if (opened.kind === "on") {
                router.replace("/backup-status");
            } else {
                showRestore(opened.entries);
            }
        } catch (error) {
            setWithEmail(false);
            setBusy(null);
            setFailure({
                code: problemCode(error),
                retry: () => {
                    setFailure(null);
                    begin(session).catch(() => undefined);
                },
            });
        }
    }

    async function signIn(choice: "apple" | "google") {
        if (!backend) return;
        setBusy(choice);
        setFailure(null);
        try {
            const session =
                choice === "apple"
                    ? await backend.account.signInWithApple()
                    : await backend.account.signInWithGoogle();
            await begin(session);
        } catch (error) {
            const code = problemCode(error);
            if (code !== "cancelled") {
                setFailure({
                    code,
                    retry: () => {
                        signIn(choice).catch(() => setBusy(null));
                    },
                });
            }
            setBusy(null);
        }
    }

    if (withEmail) {
        return (
            <Sheet scroll testID="backup-email-screen" style={styles.grow}>
                <EmailSignIn
                    onBack={() => setWithEmail(false)}
                    onSignedIn={(session) => {
                        begin(session).catch(() => setWithEmail(false));
                    }}
                />
            </Sheet>
        );
    }

    const unavailable = backend === null;
    const problem = unavailable
        ? backupProblemText("unavailable")
        : failure
          ? backupProblemText(failure.code)
          : null;

    return (
        <Sheet scroll testID="backup-screen" style={styles.grow}>
            <PageHeader
                kicker="Encrypted backup"
                title={restoring ? "Restore your journal" : "Back up your journal"}
                leading={
                    <IconButton
                        icon="back"
                        label="Back"
                        testID="backup-back"
                        onPress={() => router.back()}
                    />
                }
            />
            <BackupDrawing failed={problem !== null} />
            {problem ? (
                <View style={styles.problem}>
                    <ProblemNote
                        title={problem.title}
                        detail={problem.detail}
                        testID="backup-problem"
                    />
                </View>
            ) : (
                <>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                        {restoring
                            ? "Sign in to the account your backup is in. Then enter the code from your recovery sheet, and your entries come back to this phone."
                            : "We keep the encrypted copy and your email address. We can't read your words or play your voice."}
                    </Text>
                    <Pressable
                        testID="backup-stored-link"
                        accessibilityRole="link"
                        hitSlop={10}
                        onPress={() => router.push("/backup-stored")}
                        style={styles.linkRow}
                    >
                        <Text maxFontSizeMultiplier={SCALE.label} style={styles.link}>
                            What&apos;s stored and what isn&apos;t
                        </Text>
                    </Pressable>
                </>
            )}
            <View style={styles.spacer} />
            {problem ? (
                <View style={styles.buttons}>
                    {failure ? (
                        <InkButton
                            label="Try again"
                            testID="backup-try-again"
                            onPress={failure.retry}
                        />
                    ) : null}
                    <InkButton
                        label="Not now"
                        variant="outline"
                        testID="backup-not-now"
                        onPress={() => router.back()}
                    />
                </View>
            ) : (
                <>
                    <SignInButtons
                        choices={backend?.account.methods ?? []}
                        busy={busy}
                        onPress={(choice) => {
                            if (choice === "email") setWithEmail(true);
                            else signIn(choice).catch(() => setBusy(null));
                        }}
                    />
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.small}>
                        Recording and Ask never need an account.
                    </Text>
                </>
            )}
        </Sheet>
    );
}

const styles = StyleSheet.create({
    grow: { flexGrow: 1 },
    lead: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 14 },
    linkRow: { alignSelf: "flex-start", marginTop: 10 },
    link: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 14,
        color: PAPER.ink,
        textDecorationLine: "underline",
    },
    problem: { marginTop: 18 },
    spacer: { flexGrow: 1, minHeight: 24 },
    buttons: { gap: 10 },
    small: { ...TYPE.label, fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 14 },
});
