import type { CodeRequest, Session } from "@oncesaid/core/account";
import { CODE_LENGTH, secondsUntil } from "@oncesaid/core/sign-in-code";
import { problemCode, ServiceProblem, type ProblemCode } from "@oncesaid/core/service-problem";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { backend, devCode } from "./backend.ts";
import { backupProblemText } from "./backup-problem.ts";
import { CodeSquares } from "./code-squares.tsx";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { ProblemNote } from "./problem-note.tsx";

type EmailSignInProps = {
    onSignedIn: (session: Session) => void;
    onBack: () => void;
};

type Problem = { code: ProblemCode; retryAfter: number | null };

function toProblem(error: unknown): Problem {
    return {
        code: problemCode(error),
        retryAfter: error instanceof ServiceProblem ? error.retryAfter : null,
    };
}

/** A code that can't be used any more, so the only way on is a new one. */
const DEAD_CODE: readonly ProblemCode[] = ["expired_code", "too_many_tries"];

function useNow(running: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [running]);
    return now;
}

function MailIcon() {
    return (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Rect
                x={3}
                y={5}
                width={18}
                height={14}
                rx={2.5}
                stroke={PAPER.soft}
                strokeWidth={1.8}
            />
            <Path d="M4 7l8 6 8-6" stroke={PAPER.soft} strokeWidth={1.8} strokeLinejoin="round" />
        </Svg>
    );
}

function Problem({ problem, testID }: { problem: Problem; testID: string }) {
    const text = backupProblemText(problem.code, problem.retryAfter);
    return <ProblemNote title={text.title} detail={text.detail} testID={testID} />;
}

/** Sign-in with an email code: the address, then the six digits on the grid. */
export function EmailSignIn({ onSignedIn, onBack }: EmailSignInProps) {
    const [email, setEmail] = useState("");
    const [request, setRequest] = useState<CodeRequest | null>(null);
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<Problem | null>(null);
    const now = useNow(request !== null);

    async function sendCode() {
        if (!backend) return;
        setBusy(true);
        setProblem(null);
        try {
            const sent = await backend.account.requestCode(email);
            setRequest(sent);
            setCode("");
        } catch (error) {
            setProblem(toProblem(error));
        } finally {
            setBusy(false);
        }
    }

    async function verify(typed: string) {
        if (!backend || request === null) return;
        setBusy(true);
        setProblem(null);
        try {
            const session = await backend.account.verifyCode(request.email, typed);
            onSignedIn(session);
        } catch (error) {
            setProblem(toProblem(error));
            setBusy(false);
        }
    }

    if (request === null) {
        return (
            <View style={styles.page}>
                <PageHeader
                    kicker="Sign in with email"
                    title="Your email address"
                    leading={
                        <IconButton
                            icon="back"
                            label="Back"
                            testID="backup-email-back"
                            onPress={onBack}
                        />
                    }
                />
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                    We&apos;ll email you a 6-digit code. There&apos;s no password to remember.
                </Text>
                <View style={styles.field}>
                    <MailIcon />
                    <TextInput
                        testID="backup-email-input"
                        accessibilityLabel="Email address"
                        value={email}
                        onChangeText={(text) => {
                            setEmail(text);
                            setProblem(null);
                        }}
                        onSubmitEditing={() => {
                            if (!busy) sendCode().catch(() => setBusy(false));
                        }}
                        placeholder="you@example.com"
                        placeholderTextColor={PAPER.faint}
                        keyboardType="email-address"
                        textContentType="emailAddress"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoFocus
                        returnKeyType="send"
                        selectionColor={PAPER.ink}
                        maxFontSizeMultiplier={SCALE.text}
                        style={styles.input}
                    />
                </View>
                {problem ? (
                    <View style={styles.problem}>
                        <Problem problem={problem} testID="backup-email-problem" />
                    </View>
                ) : null}
                <InkButton
                    label={busy ? "Sending" : "Send code"}
                    testID="backup-send-code"
                    disabled={busy || email.trim() === ""}
                    onPress={() => {
                        sendCode().catch(() => setBusy(false));
                    }}
                    style={styles.send}
                />
            </View>
        );
    }

    const wait = secondsUntil(request.resendAt, now);
    const dead = problem !== null && DEAD_CODE.includes(problem.code);
    const wrong = problem?.code === "wrong_code";

    return (
        <View style={styles.page}>
            <PageHeader
                kicker="Sign in with email"
                title="Check your email"
                leading={
                    <IconButton
                        icon="back"
                        label="Back"
                        testID="backup-code-back"
                        onPress={() => {
                            setRequest(null);
                            setProblem(null);
                        }}
                    />
                }
            />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead} testID="backup-code-sent">
                We sent a 6-digit code to <Text style={styles.address}>{request.email}</Text>. It
                works for 10 minutes.
            </Text>
            <CodeSquares
                key={request.resendAt}
                value={dead ? "" : code}
                state={dead ? "off" : wrong ? "wrong" : "ready"}
                testID="backup-code-input"
                onChange={(typed) => {
                    setCode(typed);
                    if (wrong && typed.length < CODE_LENGTH) setProblem(null);
                    if (typed.length === CODE_LENGTH && !busy) {
                        verify(typed).catch(() => setBusy(false));
                    }
                }}
            />
            {problem ? <Problem problem={problem} testID="backup-code-problem" /> : null}
            {dead ? (
                <InkButton
                    label="Send a new code"
                    testID="backup-new-code"
                    disabled={busy || wait > 0}
                    onPress={() => {
                        sendCode().catch(() => setBusy(false));
                    }}
                    style={styles.send}
                />
            ) : (
                <View style={[styles.under, problem !== null && styles.underProblem]}>
                    {busy ? (
                        <ActivityIndicator color={PAPER.ink} />
                    ) : wait > 0 ? (
                        <Text
                            maxFontSizeMultiplier={SCALE.label}
                            style={styles.wait}
                            testID="backup-resend-wait"
                        >
                            Send a new code in {wait}s
                        </Text>
                    ) : (
                        <InkButton
                            label="Send a new code"
                            variant="ghost"
                            testID="backup-resend"
                            onPress={() => {
                                sendCode().catch(() => setBusy(false));
                            }}
                        />
                    )}
                    <Pressable
                        testID="backup-change-email"
                        accessibilityRole="button"
                        hitSlop={10}
                        onPress={() => {
                            setRequest(null);
                            setProblem(null);
                        }}
                    >
                        <Text maxFontSizeMultiplier={SCALE.label} style={styles.link}>
                            Use a different email
                        </Text>
                    </Pressable>
                </View>
            )}
            {devCode ? (
                <Text
                    maxFontSizeMultiplier={SCALE.label}
                    style={styles.dev}
                    testID="backup-dev-code"
                >
                    Development build: no email is sent, and the code is {devCode}.
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flexGrow: 1 },
    lead: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 8 },
    address: { fontFamily: FONT.labelSemiBold },
    field: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        height: 50,
        marginTop: 20,
        paddingHorizontal: 14,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
    },
    input: { flex: 1, fontFamily: FONT.label, fontSize: 16, color: PAPER.ink, height: 48 },
    problem: { marginTop: 14 },
    send: { marginTop: 16 },
    under: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        minHeight: 32,
        marginTop: 4,
    },
    underProblem: { marginTop: 16 },
    wait: { fontFamily: FONT.labelMedium, fontSize: 13.5, color: PAPER.soft },
    link: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 14,
        color: PAPER.ink,
        textDecorationLine: "underline",
    },
    dev: { ...TYPE.label, fontSize: 13, lineHeight: 18, marginTop: 22 },
});
