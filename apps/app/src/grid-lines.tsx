import { useId } from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, Path, Pattern, Rect } from "react-native-svg";

import { GRID_ORIGIN, PAPER, SQUARE } from "./paper.ts";

function modulo(value: number, by: number): number {
    return ((value % by) + by) % by;
}

/**
 * The squared grid. `top` and `left` are where this view sits on the screen, so its lines meet
 * the page's lines wherever it's drawn.
 */
export function GridLines({
    top = 0,
    left = 0,
    square = SQUARE,
}: {
    top?: number;
    left?: number;
    square?: number;
}) {
    const id = `grid${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const x = modulo(GRID_ORIGIN.x - left, square);
    const y = modulo(GRID_ORIGIN.y - top, square);
    return (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
                <Pattern
                    id={id}
                    x={x}
                    y={y}
                    width={square}
                    height={square}
                    patternUnits="userSpaceOnUse"
                >
                    <Path
                        d={`M0 0.5H${square}M0.5 0V${square}`}
                        stroke={PAPER.grid}
                        strokeWidth={1}
                    />
                </Pattern>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
    );
}
