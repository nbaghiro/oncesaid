import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Hatch } from "./hatch.tsx";
import { IconButton } from "./icon-button.tsx";
import { PageHeader } from "./page-header.tsx";
import { FONT, PAPER, SCALE } from "./paper.ts";
import { Sheet } from "./sheet.tsx";

type Group = { title: string; mark: "plain" | "hatched" | "dashed"; items: string[] };

/** What the backup service keeps. It's a promise, so it changes whenever the service does. */
const GROUPS: Group[] = [
    {
        title: "Stored, and readable by us",
        mark: "plain",
        items: [
            "Your email address",
            "How many entries you have, their sizes, and when each was recorded",
        ],
    },
    {
        title: "Stored, encrypted with your key",
        mark: "hatched",
        items: [
            "Recordings, transcripts and kept moments",
            "The key, locked with your recovery code",
        ],
    },
    {
        title: "Never sent",
        mark: "dashed",
        items: [
            "The key itself, and your recovery code",
            "The search index, which each phone builds again",
            "Your settings",
        ],
    },
];

/** The answer to what the server keeps, behind the link on the sign-in page. */
export function BackupStored() {
    return (
        <Sheet scroll testID="backup-stored-screen">
            <PageHeader
                kicker="Encrypted backup"
                title="What's stored"
                leading={
                    <IconButton
                        icon="back"
                        label="Back"
                        testID="backup-stored-back"
                        onPress={() => router.back()}
                    />
                }
            />
            <Text maxFontSizeMultiplier={SCALE.text} style={styles.lead}>
                Each entry is encrypted on this phone before it&apos;s copied, with a key that only
                this phone and your recovery sheet hold.
            </Text>
            <View style={styles.ledger}>
                {GROUPS.map((group, index) => (
                    <View
                        key={group.title}
                        style={[styles.group, index === GROUPS.length - 1 && styles.last]}
                        accessible
                        accessibilityLabel={`${group.title}: ${group.items.join(", ")}.`}
                    >
                        <View style={styles.titleRow}>
                            <View style={[styles.mark, group.mark === "dashed" && styles.dashed]}>
                                {group.mark === "hatched" ? (
                                    <Hatch pitch={3} thickness={1} />
                                ) : null}
                            </View>
                            <Text maxFontSizeMultiplier={SCALE.text} style={styles.title}>
                                {group.title}
                            </Text>
                        </View>
                        {group.items.map((item) => (
                            <Text key={item} maxFontSizeMultiplier={SCALE.text} style={styles.item}>
                                {item}
                            </Text>
                        ))}
                    </View>
                ))}
            </View>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    lead: { fontFamily: FONT.label, fontSize: 16, lineHeight: 23, color: PAPER.ink, marginTop: 8 },
    ledger: {
        marginTop: 16,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 14,
        backgroundColor: PAPER.sheet,
        paddingHorizontal: 14,
    },
    group: {
        paddingTop: 11,
        paddingBottom: 12,
        borderBottomWidth: 1.5,
        borderBottomColor: PAPER.ink,
    },
    last: { borderBottomWidth: 0 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    mark: {
        width: 14,
        height: 14,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 3,
        overflow: "hidden",
    },
    dashed: { borderStyle: "dashed" },
    title: { fontFamily: FONT.labelSemiBold, fontSize: 14.5, lineHeight: 19, color: PAPER.ink },
    item: {
        fontFamily: FONT.label,
        fontSize: 13.5,
        lineHeight: 19,
        color: PAPER.soft,
        paddingLeft: 22,
        marginTop: 4,
    },
});
