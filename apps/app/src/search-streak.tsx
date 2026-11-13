import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import { GRID_ORIGIN, PAPER, SQUARE } from "./paper.ts";

const LENGTH = 70;

/** Where the streaks run, in squares from the grid's origin on the screen. */
const ROW = 12;
const COLUMN = 12;

const STEPS = 14;

/** A line fading in towards its leading end, drawn as short steps of rising opacity. */
function Line({ vertical }: { vertical: boolean }) {
    const step = LENGTH / STEPS;
    return (
        <View style={vertical ? styles.down : styles.across}>
            {Array.from({ length: STEPS }, (_, index) => (
                <View
                    key={index}
                    style={[
                        styles.step,
                        vertical ? { width: 2, height: step } : { width: step, height: 2 },
                        { opacity: (index + 1) / STEPS },
                    ]}
                />
            ))}
        </View>
    );
}

/**
 * A red streak running along a grid line while search works, one across and one down. `origin`
 * is where this view's top left sits on the screen, so the streaks land on the page's lines.
 */
export function SearchStreak({ origin }: { origin: { x: number; y: number } }) {
    const window = useWindowDimensions();
    const [across] = useState(() => new Animated.Value(0));
    const [down] = useState(() => new Animated.Value(0));
    useEffect(() => {
        const run = (value: Animated.Value, duration: number) =>
            Animated.loop(
                Animated.timing(value, {
                    toValue: 1,
                    duration,
                    easing: Easing.linear,
                    useNativeDriver: true,
                }),
            );
        const loops = [run(across, 1600), run(down, 2000)];
        for (const loop of loops) loop.start();
        return () => {
            for (const loop of loops) loop.stop();
        };
    }, [across, down]);

    const rowY = GRID_ORIGIN.y + ROW * SQUARE - origin.y;
    const columnX = GRID_ORIGIN.x + COLUMN * SQUARE - origin.x;
    const translateX = across.interpolate({
        inputRange: [0, 1],
        outputRange: [-origin.x - LENGTH - 10, window.width - origin.x + 10],
    });
    const translateY = down.interpolate({
        inputRange: [0, 1],
        outputRange: [-origin.y - LENGTH - 10, window.height - origin.y + 10],
    });
    return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="ask-streak">
            <Animated.View
                style={[styles.line, { top: rowY, left: 0, transform: [{ translateX }] }]}
            >
                <Line vertical={false} />
            </Animated.View>
            <Animated.View
                style={[styles.line, { left: columnX, top: 0, transform: [{ translateY }] }]}
            >
                <Line vertical />
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    line: { position: "absolute" },
    across: { flexDirection: "row" },
    down: { flexDirection: "column" },
    step: { backgroundColor: PAPER.signal },
});
