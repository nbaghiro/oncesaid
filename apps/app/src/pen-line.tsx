import { lineHeights, penLine } from "@oncesaid/core/peaks";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { PAPER } from "./paper.ts";

type PenLineProps = {
    /** Loudness from 0 to 1, any number of values; they're resampled to `points`. */
    peaks: readonly number[];
    height: number;
    /** Leave out to fill the parent's width. */
    width?: number;
    /** How much has played, 0 to 1. That part is drawn in red, the rest faint. */
    played?: number;
    points?: number;
    testID?: string;
};

/** The voice as a pen line on the page, as `wave()` draws it in the design. */
export function PenLine({ peaks, height, width, played = 0, points = 56, testID }: PenLineProps) {
    const [measured, setMeasured] = useState(0);
    const w = width ?? measured;
    const values = peaks.length === points ? [...peaks] : lineHeights(peaks, points);
    const cut = Math.round((points - 1) * Math.min(1, Math.max(0, played)));
    const step = points > 1 ? w / (points - 1) : 0;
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
                        strokeWidth={1.4}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                    {cut > 0 ? (
                        <Path
                            d={penLine(values.slice(0, cut + 1), step * cut, height)}
                            stroke={PAPER.signal}
                            strokeWidth={1.8}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                        />
                    ) : null}
                </Svg>
            ) : null}
        </View>
    );
}
