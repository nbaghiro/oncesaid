import { TRIAL_DAYS } from "@oncesaid/core/access";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { applyPlusStatus, useAccess, usePlusStatus } from "./access.ts";
import { IconButton } from "./icon-button.tsx";
import { InkButton } from "./ink-button.tsx";
import { openPage, PRIVACY_URL, TERMS_URL } from "./legal-links.ts";
import { FONT, PAPER, SCALE, TYPE } from "./paper.ts";
import { purchases, type PlusPlan } from "./purchase.ts";
import { Sheet } from "./sheet.tsx";
import { fullDate } from "./entry-dates.ts";

const DAY = 86_400_000;

const INCLUDED = [
    "Record as many entries as you like, up to 30 minutes each.",
    "Ask your journal and hear the answers in your own voice.",
    "Your recordings and their words stay on your phone, as they do now.",
];

function perPeriod(plan: PlusPlan): string {
    return `${plan.price} a ${plan.period}`;
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

type Plans = { kind: "loading" } | { kind: "ready"; plans: PlusPlan[] } | { kind: "failed" };

function PlanOption({
    plan,
    selected,
    onSelect,
}: {
    plan: PlusPlan;
    selected: boolean;
    onSelect: () => void;
}) {
    const yearly = plan.period === "year";
    return (
        <Pressable
            testID={`paywall-plan-${plan.period}`}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${yearly ? "Yearly" : "Monthly"}, ${perPeriod(plan)}`}
            onPress={onSelect}
            style={styles.optionBox}
        >
            {selected ? <View style={styles.optionShadow} /> : null}
            <View style={[styles.option, selected && styles.optionOn]}>
                <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={styles.optionWords}>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.optionName}>
                        {yearly ? "Yearly" : "Monthly"}
                    </Text>
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.optionPrice}>
                        {perPeriod(plan)}
                    </Text>
                </View>
            </View>
        </Pressable>
    );
}

/** Oncesaid Plus: price and period for each plan, the trial terms, restore, terms and privacy. */
export function Paywall() {
    const access = useAccess();
    const status = usePlusStatus();
    const [plans, setPlans] = useState<Plans>({ kind: "loading" });
    const [chosen, setChosen] = useState<string | null>(null);
    const [busy, setBusy] = useState<"buy" | "restore" | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let live = true;
        purchases
            .plans()
            .then((found) => {
                if (!live) return;
                setPlans(found.length > 0 ? { kind: "ready", plans: found } : { kind: "failed" });
                const yearly = found.find((plan) => plan.period === "year") ?? found[0];
                setChosen((current) => current ?? yearly?.id ?? null);
            })
            .catch(() => {
                if (live) setPlans({ kind: "failed" });
            });
        return () => {
            live = false;
        };
    }, [attempt]);

    const list =
        plans.kind === "ready"
            ? [...plans.plans].sort((a, b) =>
                  a.period === b.period ? 0 : a.period === "year" ? -1 : 1,
              )
            : [];
    const plan = list.find((item) => item.id === chosen);
    const [now] = useState(() => Date.now());
    const daysLeft = Math.max(0, Math.ceil((access.trialEndsAt - now) / DAY));

    async function buy(selected: PlusPlan) {
        setBusy("buy");
        setMessage(null);
        try {
            const next = await purchases.buy(selected.id);
            applyPlusStatus(next);
            if (next.active) router.back();
        } catch (error) {
            setMessage(`The purchase didn't go through. ${errorText(error)}`);
        } finally {
            setBusy(null);
        }
    }

    async function restore() {
        setBusy("restore");
        setMessage(null);
        try {
            const next = await purchases.restore();
            applyPlusStatus(next);
            setMessage(
                next.active
                    ? "Oncesaid Plus is active again."
                    : "No Oncesaid Plus subscription was found for this Apple Account.",
            );
        } catch (error) {
            setMessage(`Purchases couldn't be restored. ${errorText(error)}`);
        } finally {
            setBusy(null);
        }
    }

    const kicker =
        access.state === "plus"
            ? "You have Oncesaid Plus"
            : access.state === "trial"
              ? daysLeft === 1
                  ? "Free trial, 1 day left"
                  : `Free trial, ${daysLeft} days left`
              : "Your free trial has ended";

    return (
        <Sheet modal scroll testID="paywall-screen">
            <View style={styles.top}>
                <Text
                    maxFontSizeMultiplier={SCALE.text}
                    style={styles.kicker}
                    testID="paywall-kicker"
                >
                    {kicker}
                </Text>
                <IconButton
                    icon="close"
                    label="Close"
                    testID="paywall-close"
                    size={36}
                    onPress={() => router.back()}
                />
            </View>
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={styles.title}
                accessibilityRole="header"
            >
                Oncesaid Plus
            </Text>

            {access.state === "expired" ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                    Recording and Ask need Plus now. Every entry you&apos;ve made stays here to
                    play, share and export, with or without it.
                </Text>
            ) : access.state === "plus" ? (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                    {status.expiresAt
                        ? `${status.willRenew ? "Renews" : "Ends"} on ${fullDate(status.expiresAt)}. `
                        : ""}
                    Thank you for supporting Oncesaid.
                </Text>
            ) : (
                <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                    Your free trial ends on {fullDate(access.trialEndsAt)}. After that, recording
                    and Ask need Plus. Your entries stay playable, shareable and exportable either
                    way.
                </Text>
            )}

            <View style={styles.included}>
                {INCLUDED.map((line) => (
                    <View key={line} style={styles.includedRow}>
                        <View style={styles.tick} />
                        <Text maxFontSizeMultiplier={SCALE.text} style={styles.includedText}>
                            {line}
                        </Text>
                    </View>
                ))}
            </View>

            {access.state === "plus" ? null : (
                <>
                    {plans.kind === "loading" ? (
                        <ActivityIndicator color={PAPER.ink} style={styles.loading} />
                    ) : null}
                    {plans.kind === "failed" ? (
                        <View style={styles.failed}>
                            <Text maxFontSizeMultiplier={SCALE.text} style={styles.body}>
                                Prices couldn&apos;t be loaded. Please check your connection and try
                                again.
                            </Text>
                            <InkButton
                                label="Try again"
                                variant="ghost"
                                testID="paywall-retry"
                                onPress={() => {
                                    setPlans({ kind: "loading" });
                                    setAttempt((count) => count + 1);
                                }}
                            />
                        </View>
                    ) : null}
                    <View style={styles.options}>
                        {list.map((item) => (
                            <PlanOption
                                key={item.id}
                                plan={item}
                                selected={item.id === chosen}
                                onSelect={() => setChosen(item.id)}
                            />
                        ))}
                    </View>
                    {list.some((item) => item.placeholder) ? (
                        <Text
                            maxFontSizeMultiplier={SCALE.text}
                            style={styles.small}
                            testID="paywall-placeholder"
                        >
                            These prices are placeholders for testing. The App Store will show the
                            real ones.
                        </Text>
                    ) : null}
                    {plan ? (
                        <InkButton
                            label={
                                busy === "buy"
                                    ? "Waiting for the App Store"
                                    : `Subscribe for ${perPeriod(plan)}`
                            }
                            accessibilityLabel={`Subscribe for ${perPeriod(plan)}`}
                            testID="paywall-subscribe"
                            disabled={busy !== null}
                            style={styles.subscribe}
                            onPress={() => {
                                buy(plan).catch(() => setBusy(null));
                            }}
                        />
                    ) : null}
                    {plan ? (
                        <Text
                            maxFontSizeMultiplier={SCALE.text}
                            style={styles.terms}
                            testID="paywall-terms"
                        >
                            {`Oncesaid Plus is ${perPeriod(plan)}. ${access.state === "trial" ? `Your ${TRIAL_DAYS}-day free trial runs from when you set up the app and needs no payment details. Subscribing during it starts Plus, and its payment, straight away. ` : ""}Payment is charged to your Apple Account when you confirm. The subscription renews automatically at the same price each ${plan.period} unless you cancel it at least 24 hours before the current period ends. You can manage or cancel it in your Apple Account settings.`}
                        </Text>
                    ) : null}
                </>
            )}

            {message ? (
                <Text
                    maxFontSizeMultiplier={SCALE.text}
                    style={styles.message}
                    testID="paywall-message"
                >
                    {message}
                </Text>
            ) : null}

            <View style={styles.links}>
                <Pressable
                    testID="paywall-restore"
                    accessibilityRole="button"
                    accessibilityLabel="Restore purchases"
                    disabled={busy !== null}
                    onPress={() => {
                        restore().catch(() => setBusy(null));
                    }}
                    hitSlop={8}
                >
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.link}>
                        {busy === "restore" ? "Restoring" : "Restore purchases"}
                    </Text>
                </Pressable>
                <Pressable
                    testID="paywall-terms-link"
                    accessibilityRole="link"
                    accessibilityLabel="Terms of Use"
                    onPress={() => openPage(TERMS_URL)}
                    hitSlop={8}
                >
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.link}>
                        Terms of Use
                    </Text>
                </Pressable>
                <Pressable
                    testID="paywall-privacy-link"
                    accessibilityRole="link"
                    accessibilityLabel="Privacy Policy"
                    onPress={() => openPage(PRIVACY_URL)}
                    hitSlop={8}
                >
                    <Text maxFontSizeMultiplier={SCALE.text} style={styles.link}>
                        Privacy Policy
                    </Text>
                </Pressable>
            </View>
        </Sheet>
    );
}

const SHADOW = 4;

const styles = StyleSheet.create({
    top: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: 36,
    },
    kicker: TYPE.kicker,
    title: { ...TYPE.title, marginTop: -1, marginBottom: 5 },
    lead: { ...TYPE.hint, fontSize: 17, lineHeight: 24, color: PAPER.ink },
    body: TYPE.body,
    included: { marginTop: 16, gap: 10 },
    includedRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    tick: {
        width: 12,
        height: 12,
        marginTop: 5,
        borderRadius: 2,
        backgroundColor: PAPER.ink,
    },
    includedText: { ...TYPE.body, flex: 1, color: PAPER.ink },
    loading: { marginTop: 24 },
    failed: { marginTop: 20, gap: 12, alignItems: "flex-start" },
    options: { marginTop: 20, gap: 12 },
    optionBox: { paddingRight: SHADOW, paddingBottom: SHADOW },
    optionShadow: {
        position: "absolute",
        top: SHADOW,
        left: SHADOW,
        right: 0,
        bottom: 0,
        borderRadius: 14,
        backgroundColor: PAPER.ink,
    },
    option: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
        paddingVertical: 12,
        paddingHorizontal: 14,
    },
    optionOn: { borderWidth: 2 },
    radio: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        alignItems: "center",
        justifyContent: "center",
    },
    radioOn: { borderWidth: 2 },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PAPER.ink },
    optionWords: { flex: 1 },
    optionName: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.ink },
    optionPrice: { ...TYPE.label, marginTop: 2 },
    small: { ...TYPE.label, marginTop: 10 },
    subscribe: { marginTop: 18 },
    terms: { ...TYPE.label, fontFamily: FONT.label, lineHeight: 17, marginTop: 12 },
    message: { ...TYPE.body, color: PAPER.ink, marginTop: 14 },
    links: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 20,
    },
    link: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 13,
        color: PAPER.ink,
        textDecorationLine: "underline",
    },
});
