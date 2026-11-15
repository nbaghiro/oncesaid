import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet } from "react-native";
import Svg, { Rect } from "react-native-svg";

import { PAPER } from "./paper.ts";

// The mark from brand/render.mjs: 1 is a recorded day, 0 an empty one, 2 today.
const DAYS = [1, 0, 1, 1, 1, 0, 0, 1, 2] as const;
const SIDE = 18;
const PITCH = 25;
const STROKE = 3.5;
const RADIUS = 3.5;
const OUTER = SIDE + STROKE;
const SPAN = 2 * PITCH + OUTER;
// The width the native splash gives the mark (`imageWidth` in app.config.ts).
const LAUNCH_MARK = 100;
const UNIT = LAUNCH_MARK / SPAN;

const FILL = 180;
const STAGGER = 70;
const TODAY_PAUSE = 80;
const LEAVE = 280;
const LEAVE_REDUCED = 200;
// The first screen arrives with the stack's push from the onboarding guard, about 350 ms, which
// should finish under the sheet.
const SETTLE = 400;

/** The squares that fill, in reading order. */
const FILLED = DAYS.flatMap((day, index) =>
    day === 0
        ? []
        : [
              {
                  left: (index % 3) * PITCH * UNIT,
                  top: Math.floor(index / 3) * PITCH * UNIT,
                  today: day === 2,
              },
          ],
);

/**
 * Carries on from the native splash, which shows the nine squares empty. The recorded days fill
 * in reading order, today fills red, and the sheet fades once the journal is open. With Reduce
 * Motion on the mark appears filled and only the fade runs.
 */
export function Launch({ ready }: { ready: boolean }) {
    const [fills] = useState(() =>
        FILLED.map((square) => ({ ...square, value: new Animated.Value(0) })),
    );
    const [leave] = useState(() => new Animated.Value(0));
    const [reduced, setReduced] = useState<boolean | null>(null);
    const [filled, setFilled] = useState(false);
    const [settled, setSettled] = useState(false);
    const [gone, setGone] = useState(false);

    useEffect(() => {
        const run = Animated.parallel(
            fills.map((square, step) =>
                Animated.timing(square.value, {
                    toValue: 1,
                    duration: FILL,
                    delay: step * STAGGER + (square.today ? TODAY_PAUSE : 0),
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: true,
                }),
            ),
        );
        let stopped = false;
        AccessibilityInfo.isReduceMotionEnabled()
            .catch(() => false)
            .then((isReduced) => {
                if (stopped) return;
                setReduced(isReduced);
                if (isReduced) {
                    for (const square of fills) square.value.setValue(1);
                    setFilled(true);
                } else {
                    run.start(() => setFilled(true));
                }
            });
        return () => {
            stopped = true;
            run.stop();
        };
    }, [fills]);

    useEffect(() => {
        if (!ready) return;
        const timer = setTimeout(() => setSettled(true), SETTLE);
        return () => clearTimeout(timer);
    }, [ready]);

    useEffect(() => {
        if (!filled || !settled) return;
        const run = Animated.timing(leave, {
            toValue: 1,
            duration: reduced ? LEAVE_REDUCED : LEAVE,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
        });
        run.start(({ finished }) => {
            if (finished) setGone(true);
        });
        return () => run.stop();
    }, [filled, settled, reduced, leave]);

    if (gone) return null;

    // The mark is gone before the sheet, so it never sits over the first screen's text. With
    // Reduce Motion the sheet and mark fade together and nothing moves.
    const opacity = leave.interpolate({
        inputRange: reduced ? [0, 1] : [0, 0.3, 1],
        outputRange: reduced ? [1, 0] : [1, 1, 0],
    });
    const markOpacity = reduced
        ? 1
        : leave.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0] });
    const scale = reduced ? 1 : leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] });
    return (
        <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.sheet, { opacity }]}
        >
            <Animated.View style={[styles.mark, { opacity: markOpacity, transform: [{ scale }] }]}>
                <Svg width={LAUNCH_MARK} height={LAUNCH_MARK} viewBox={`0 0 ${SPAN} ${SPAN}`}>
                    {DAYS.map((_, index) => (
                        <Rect
                            key={index}
                            x={(index % 3) * PITCH + STROKE / 2}
                            y={Math.floor(index / 3) * PITCH + STROKE / 2}
                            width={SIDE}
                            height={SIDE}
                            rx={RADIUS}
                            fill="none"
                            stroke={PAPER.ink}
                            strokeWidth={STROKE}
                        />
                    ))}
                </Svg>
                {fills.map((square) => (
                    <Animated.View
                        key={`${square.left} ${square.top}`}
                        style={[
                            styles.square,
                            square.today && styles.today,
                            {
                                left: square.left,
                                top: square.top,
                                opacity: square.value.interpolate({
                                    inputRange: [0, 0.4, 1],
                                    outputRange: [0, 1, 1],
                                }),
                                transform: [
                                    {
                                        scale: square.value.interpolate({
                                            inputRange: [0, 1],
                                            outputRange: [0.6, 1],
                                        }),
                                    },
                                ],
                            },
                        ]}
                    />
                ))}
            </Animated.View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    sheet: {
        ...StyleSheet.absoluteFill,
        backgroundColor: PAPER.sheet,
        alignItems: "center",
        justifyContent: "center",
    },
    mark: { width: LAUNCH_MARK, height: LAUNCH_MARK },
    square: {
        position: "absolute",
        width: OUTER * UNIT,
        height: OUTER * UNIT,
        borderRadius: (RADIUS + STROKE / 2) * UNIT,
        backgroundColor: PAPER.ink,
    },
    today: { backgroundColor: PAPER.signal },
});
