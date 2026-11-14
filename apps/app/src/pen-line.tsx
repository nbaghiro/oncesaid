import { lineHeights, penLine, penPoints, playedPoints } from "@oncesaid/core/peaks";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { PAPER } from "./paper.ts";

type PenLineProps = {
    /** Stored peaks, 50 a second on the recorder's scale, for the stretch being drawn. */
    peaks: readonly number[];
    height: number;
    /** Leave out to fill the parent's width. */
    width?: number;
    /** How much has played, 0 to 1. That part is drawn in red, the rest faint. */
    played?: number;
    testID?: string;
};

/**
 * The voice as a pen line on the page, as `wave()` draws it in the design: one turn every few
 * points, as tall as the voice is loud, and straight through a pause.
 */
export function PenLine({ peaks, height, width, played = 0, testID }: PenLineProps) {
    const [measured, setMeasured] = useState(0);
    const w = width ?? measured;
    const count = penPoints(w);
    const values = lineHeights(peaks, count);
    const cut = playedPoints(count, played);
    const step = w / (count - 1);
    return (
        <View
            testID={testID}
            style={{ width: width ?? "100%", height }}
            onLayout={
                width === undefined
                    ? (event) => setMeasured(Math.floor(event.nativeEvent.layout.width))
                    : undefined
            }
        >
            {w > 0 ? (
                <Svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} fill="none">
                    <Path
                        d={penLine(values, w, height)}
                        stroke={PAPER.faint}
                        strokeWidth={1.3}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                    {cut > 0 ? (
                        <Path
                            d={penLine(values.slice(0, cut + 1), step * cut, height)}
                            stroke={PAPER.signal}
                            strokeWidth={1.5}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                        />
                    ) : null}
                </Svg>
            ) : null}
        </View>
    );
}
