import Constants from "expo-constants";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { copiedCount } from "@oncesaid/core/backup-progress";

import { applyPlusStatus, useAccess, usePlusStatus } from "./access.ts";
import { backend, useBackupState, useSession } from "./backend.ts";
import { IconButton } from "./icon-button.tsx";
import { useEntries, useEntryStats } from "./journal.ts";
import { openPage, PRIVACY_URL, SUBSCRIPTIONS_URL, TERMS_URL } from "./legal-links.ts";
import { languageName } from "./language-name.ts";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { purchases } from "./purchase.ts";
import { purchaseProblemText } from "./purchase-problem.ts";
import { journalLocale } from "./settings.ts";
import { Sheet } from "./sheet.tsx";
import { fullDate } from "./entry-dates.ts";

const DAY = 86_400_000;

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <View style={styles.section}>
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.sectionTitle}>
                {title}
            </Text>
            <View style={styles.rows}>{children}</View>
        </View>
    );
}

function Row({
    label,
    detail,
    testID,
    onPress,
    last = false,
}: {
    label: string;
    detail?: string;
    testID: string;
    onPress?: () => void;
    last?: boolean;
}) {
    const content = (
        <>
            <View style={styles.rowWords}>
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.rowLabel}>
                    {label}
                </Text>
                {detail ? (
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.rowDetail}>
                        {detail}
                    </Text>
                ) : null}
            </View>
            {onPress ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.chevron}>
                    ›
                </Text>
            ) : null}
        </>
    );
    const style = [styles.row, last && styles.rowLast];
    if (!onPress) {
        return (
            <View style={style} testID={testID}>
                {content}
            </View>
        );
    }
    return (
        <Pressable
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={detail ? `${label}. ${detail}` : label}
            onPress={onPress}
            style={({ pressed }) => [...style, pressed && styles.pressed]}
        >
            {content}
        </Pressable>
    );
}

/** Plus, the journal's export, privacy, terms and the app's version. */
export function Settings() {
    const access = useAccess();
    const plus = usePlusStatus();
    const stats = useEntryStats();
    const entries = useEntries();
    const session = useSession();
    const backup = useBackupState();
    const [restoring, setRestoring] = useState(false);
    const [restoreNote, setRestoreNote] = useState<string | null>(null);

    const [now] = useState(() => Date.now());
    const daysLeft = Math.max(0, Math.ceil((access.trialEndsAt - now) / DAY));
    const plusDetail =
        access.state === "plus"
            ? plus.expiresAt
                ? `${plus.willRenew ? "Renews" : "Ends"} on ${fullDate(plus.expiresAt)}.`
                : "Active."
            : access.state === "trial"
              ? `Free trial, ${daysLeft === 1 ? "1 day" : `${daysLeft} days`} left. It ends on ${fullDate(access.trialEndsAt)}.`
              : "Your free trial has ended. Recording and Ask need Plus. Every entry stays playable, shareable and exportable.";

    async function restore() {
        setRestoring(true);
        setRestoreNote(null);
        try {
            const next = await purchases.restore();
            applyPlusStatus(next);
            setRestoreNote(
                next.active
                    ? "Oncesaid Plus is active again."
                    : "No Oncesaid Plus subscription was found for this Apple Account.",
            );
        } catch (error) {
            setRestoreNote(purchaseProblemText("restore", error));
        } finally {
            setRestoring(false);
        }
    }

    const count = stats?.count ?? 0;
    const backupOn = session !== null && backup.on;
    const copied = copiedCount(entries ?? [], new Set(backup.copied));
    const version = Constants.expoConfig?.version ?? "";

    return (
        <Sheet scroll testID="settings-screen">
            <PageHeader
                kicker="Oncesaid"
                title="Settings"
                leading={
                    <IconButton
                        icon="back"
                        label="Back"
                        testID="settings-back"
                        onPress={() => router.back()}
                    />
                }
            />

            {backend ? (
                <Section title="Backup">
                    <Row
                        label={backupOn ? "Encrypted backup" : "Back up your journal"}
                        detail={
                            backupOn
                                ? `On, signed in as ${session.email}. ${copied.copied} of ${copied.total} entries copied.`
                                : "Off. Your journal is only on this phone."
                        }
                        testID="settings-backup"
                        last
                        onPress={() => router.push(backupOn ? "/backup-status" : "/backup")}
                    />
                </Section>
            ) : null}

            <Section title="Oncesaid Plus">
                <Row
                    label={access.state === "plus" ? "Oncesaid Plus" : "See Oncesaid Plus"}
                    detail={plusDetail}
                    testID="settings-plus"
                    onPress={() => router.push("/paywall")}
                />
                {access.state === "plus" && plus.active ? (
                    <Row
                        label="Manage subscription"
                        detail="Change or cancel it in your Apple Account settings."
                        testID="settings-manage"
                        onPress={() => {
                            Linking.openURL(SUBSCRIPTIONS_URL).catch(() => undefined);
                        }}
                    />
                ) : null}
                <Row
                    label={restoring ? "Restoring" : "Restore purchases"}
                    {...(restoreNote ? { detail: restoreNote } : {})}
                    testID="settings-restore"
                    last
                    onPress={() => {
                        if (!restoring) restore().catch(() => setRestoring(false));
                    }}
                />
            </Section>

            <Section title="Your journal">
                <Row
                    label="Export everything"
                    detail={
                        count === 1
                            ? "1 entry as audio files with their transcripts, in one zip."
                            : `${count} entries as audio files with their transcripts, in one zip.`
                    }
                    testID="settings-export"
                    onPress={() => router.push("/export")}
                />
                <Row
                    label="Transcription language"
                    detail={`${languageName(journalLocale())}, the same as your phone.`}
                    testID="settings-language"
                    last
                />
            </Section>

            <Section title="Privacy">
                <Row
                    label="Your journal is kept on this phone"
                    detail={
                        backend
                            ? "Recording and Ask never need an account. Your recordings and their words leave the phone only when you send a clip or an export, in your iPhone's own iCloud backup if it's turned on, or encrypted on this phone first if you turn on Oncesaid's backup. Purchases go through the App Store and RevenueCat."
                            : "There's no account, and Oncesaid never sends your recordings or their words to a server. They leave the phone only when you send a clip or an export, or in your iPhone's own iCloud backup if it's turned on. Purchases go through the App Store and RevenueCat."
                    }
                    testID="settings-privacy-note"
                />
                <Row
                    label="Privacy Policy"
                    testID="settings-privacy"
                    onPress={() => openPage(PRIVACY_URL)}
                />
                <Row
                    label="Terms of Use"
                    testID="settings-terms"
                    last
                    onPress={() => openPage(TERMS_URL)}
                />
            </Section>

            <Section title="About">
                <Row
                    label={`Oncesaid ${version}`}
                    detail="A voice journal by GalleoApp, Inc. Transcription runs on the phone with Apple's speech recognition."
                    testID="settings-about"
                    last={!__DEV__}
                />
                {__DEV__ ? (
                    <Row
                        label="Development tools"
                        detail="Plus state, the journal and module checks."
                        testID="settings-dev"
                        last
                        onPress={() => router.push("/dev")}
                    />
                ) : null}
            </Section>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    section: { marginTop: 22 },
    sectionTitle: { ...TYPE.kicker, marginBottom: 6 },
    rows: {
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
        paddingHorizontal: 14,
    },
    row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 12,
        borderBottomWidth: 1.5,
        borderBottomColor: PAPER.ink,
    },
    rowLast: { borderBottomWidth: 0 },
    pressed: { opacity: 0.6 },
    rowWords: { flex: 1, gap: 2 },
    rowLabel: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.ink },
    rowDetail: { ...TYPE.label, fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
    chevron: { fontFamily: FONT.label, fontSize: 22, color: PAPER.soft, marginTop: -2 },
});
