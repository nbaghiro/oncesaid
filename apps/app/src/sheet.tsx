import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GridLines } from "./grid-lines.tsx";
import { PAGE, PAPER } from "./paper.ts";
import { useTabBarSpace } from "./tab-bar.tsx";

type SheetProps = {
    children: ReactNode;
    /** Scrolls the content over the fixed grid. */
    scroll?: boolean;
    /** The screen sits in a tab, so its content keeps clear of the tab bar. */
    tabs?: boolean;
    /** A page-sheet modal, which already opens below the status bar. */
    modal?: boolean;
    style?: StyleProp<ViewStyle>;
    testID?: string;
};

/** A page of squared paper with the design's margins. */
export function Sheet({
    children,
    scroll = false,
    tabs = false,
    modal = false,
    style,
    testID,
}: SheetProps) {
    const insets = useSafeAreaInsets();
    const tabSpace = useTabBarSpace();
    const bottom = tabs ? tabSpace : insets.bottom + 16;
    // Scrolled content stops at the status bar instead of passing under the clock.
    const clear = modal ? MODAL_TOP : insets.top;
    const padding = {
        paddingTop: (scroll ? 0 : clear) + PAGE.top,
        paddingHorizontal: PAGE.side,
        paddingBottom: bottom,
    };
    return (
        <View style={styles.page} testID={testID}>
            <GridLines />
            {scroll ? (
                <ScrollView
                    style={[styles.fill, { marginTop: clear }]}
                    contentContainerStyle={[padding, style]}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    automaticallyAdjustKeyboardInsets
                >
                    {children}
                </ScrollView>
            ) : (
                <View style={[styles.fill, padding, style]}>{children}</View>
            )}
        </View>
    );
}

const MODAL_TOP = 8;

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: PAPER.sheet },
    fill: { flex: 1 },
});
