import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, G, LinearGradient, Mask, Rect, Stop } from "react-native-svg";

import { Icon, type IconName } from "./icons.tsx";
import { FONT, PAPER } from "./paper.ts";
import { GridLines } from "./grid-lines.tsx";

const FADE = 22;
const BAR = 10 + 44 + 5 + 14 + 6;

const TABS: Record<string, { label: string; icon: IconName; testID: string }> = {
    index: { label: "Record", icon: "record", testID: "tab-record" },
    days: { label: "Days", icon: "days", testID: "tab-days" },
    ask: { label: "Ask", icon: "ask", testID: "tab-ask" },
};

/** How much room a tab screen leaves at the bottom so its last line clears the bar. */
export function useTabBarSpace(): number {
    const insets = useSafeAreaInsets();
    return BAR + Math.max(insets.bottom - 10, 8) + FADE;
}

/** The bar's paper: content fades out over 22 pt while the grid carries on over it. */
function Fade({ height }: { height: number }) {
    const window = useWindowDimensions();
    return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg style={StyleSheet.absoluteFill}>
                <Defs>
                    <LinearGradient
                        id="tabFade"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2={FADE}
                        gradientUnits="userSpaceOnUse"
                    >
                        <Stop offset="0" stopColor="#fff" stopOpacity={0} />
                        <Stop offset="1" stopColor="#fff" stopOpacity={1} />
                    </LinearGradient>
                    <Mask id="tabMask">
                        <Rect width="100%" height="100%" fill="url(#tabFade)" />
                    </Mask>
                </Defs>
                <G mask="url(#tabMask)">
                    <Rect width="100%" height="100%" fill={PAPER.sheet} />
                </G>
            </Svg>
            <GridLines top={window.height - height} />
        </View>
    );
}

/** Record, Days and Ask as round ink buttons. The open tab is filled. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
    const bottom = Math.max(insets.bottom - 10, 8);
    const height = FADE + BAR + bottom;
    return (
        <View style={[styles.bar, { height }]}>
            <Fade height={height} />
            <View style={[styles.row, { paddingBottom: bottom }]}>
                {state.routes.map((route, index) => {
                    const tab = TABS[route.name];
                    if (!tab) return null;
                    const focused = index === state.index;
                    return (
                        <Pressable
                            key={route.key}
                            testID={tab.testID}
                            accessibilityRole="tab"
                            accessibilityLabel={tab.label}
                            accessibilityState={{ selected: focused }}
                            style={styles.tab}
                            onPress={() => {
                                const event = emitter.emit({
                                    type: "tabPress",
                                    target: route.key,
                                    canPreventDefault: true,
                                });
                                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                            }}
                        >
                            <View style={[styles.button, focused && styles.buttonOn]}>
                                <Icon name={tab.icon} color={focused ? PAPER.sheet : PAPER.ink} />
                            </View>
                            <Text style={[styles.label, focused && styles.labelOn]}>
                                {tab.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { position: "absolute", left: 0, right: 0, bottom: 0 },
    row: {
        marginTop: FADE,
        flexDirection: "row",
        justifyContent: "space-around",
        alignItems: "flex-start",
        paddingTop: 10,
        paddingHorizontal: 6,
    },
    tab: { alignItems: "center", gap: 5, minWidth: 64 },
    button: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
    },
    buttonOn: { backgroundColor: PAPER.ink },
    label: { fontFamily: FONT.labelMedium, fontSize: 11, lineHeight: 14, color: PAPER.soft },
    labelOn: { fontFamily: FONT.labelSemiBold, color: PAPER.ink },
});
