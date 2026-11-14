import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SCALE, TYPE } from "./paper.ts";

type PageHeaderProps = {
    kicker: string;
    title: string;
    /** Round icon buttons, such as Kept and Settings on Days. */
    actions?: ReactNode;
    /** A back or close button above the kicker. */
    leading?: ReactNode;
};

/** The small label and handwritten title every screen opens with. */
export function PageHeader({ kicker, title, actions, leading }: PageHeaderProps) {
    return (
        <View style={styles.header}>
            {leading ? <View style={styles.leading}>{leading}</View> : null}
            <View style={styles.row}>
                <View style={styles.words}>
                    <Text
                        maxFontSizeMultiplier={SCALE.label}
                        style={styles.kicker}
                        testID="page-kicker"
                    >
                        {kicker}
                    </Text>
                    <Text
                        maxFontSizeMultiplier={SCALE.title}
                        style={styles.title}
                        accessibilityRole="header"
                    >
                        {title}
                    </Text>
                </View>
                {actions ? <View style={styles.actions}>{actions}</View> : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    header: { marginBottom: 8 },
    leading: { flexDirection: "row", marginBottom: 10 },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    words: { flex: 1 },
    kicker: TYPE.kicker,
    title: { ...TYPE.title, marginTop: -1, marginBottom: -3 },
    actions: { flexDirection: "row", gap: 8, paddingTop: 2 },
});
