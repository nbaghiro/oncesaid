import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { PAPER } from "./paper.ts";

type HatchProps = {
    /** The space between lines, in points. Smaller squares use a slightly finer line. */
    pitch?: number;
    thickness?: number;
    style?: StyleProp<ViewStyle>;
};

/** Covers the largest hatched square, the 44 point one in the backup drawing. */
const SIZE = 48;

/** Rising diagonal lines over a `SIZE` square, `pitch` apart measured across them. */
function lines(pitch: number): string {
    const step = pitch * Math.SQRT2;
    const parts: string[] = [];
    for (let x = -SIZE; x <= SIZE; x += step) {
        parts.push(`M${x.toFixed(2)} ${SIZE}L${(x + SIZE).toFixed(2)} 0`);
    }
    return parts.join("");
}

/**
 * Ink hatching on paper, filling its parent: the mark for an entry that's encrypted and copied.
 * The parent clips it to its own corners with `overflow: "hidden"`.
 */
export function Hatch({ pitch = 3.4, thickness = 1.3, style }: HatchProps) {
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.paper, style]}>
            <Svg width={SIZE} height={SIZE}>
                <Path d={lines(pitch)} stroke={PAPER.ink} strokeWidth={thickness} />
            </Svg>
        </View>
    );
}

const styles = StyleSheet.create({ paper: { backgroundColor: PAPER.sheet } });
