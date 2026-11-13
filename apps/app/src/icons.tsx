import Svg, { Circle, Path, Rect } from "react-native-svg";

import { PAPER } from "./paper.ts";

/** The line icons from the design, drawn on a 24 pt box. */
export type IconName =
    | "record"
    | "days"
    | "ask"
    | "play"
    | "pause"
    | "mic"
    | "full"
    | "keep"
    | "kept"
    | "share"
    | "back"
    | "close"
    | "settings";

type IconProps = { name: IconName; size?: number; color?: string };

export function Icon({ name, size = 21, color = PAPER.ink }: IconProps) {
    const line = {
        stroke: color,
        strokeWidth: 1.8,
        strokeLinecap: "round" as const,
        strokeLinejoin: "round" as const,
        fill: "none",
    };
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            {name === "record" ? (
                <>
                    <Circle cx={12} cy={12} r={8} {...line} />
                    <Circle cx={12} cy={12} r={4.2} fill={PAPER.signal} />
                </>
            ) : null}
            {name === "days" ? (
                <>
                    <Rect x={4} y={5} width={16} height={15} rx={2.5} {...line} />
                    <Path d="M4 10h16M9 3.5v3M15 3.5v3" {...line} />
                    <Path d="M8 14h2M14 14h2M8 17h2" {...line} />
                </>
            ) : null}
            {name === "ask" ? (
                <>
                    <Circle cx={10.5} cy={10.5} r={6} {...line} />
                    <Path d="M15 15l5 5" {...line} />
                    <Path d="M7.8 10.5l1.2-2 1.4 4 1.4-3 1 1" {...line} strokeWidth={1.5} />
                </>
            ) : null}
            {name === "play" ? <Path d="M8 5.5v13l10.5-6.5z" fill={color} /> : null}
            {name === "pause" ? (
                <>
                    <Rect x={7} y={5.5} width={3.6} height={13} rx={1} fill={color} />
                    <Rect x={13.4} y={5.5} width={3.6} height={13} rx={1} fill={color} />
                </>
            ) : null}
            {name === "mic" ? (
                <>
                    <Rect x={9} y={3} width={6} height={11} rx={3} {...line} />
                    <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" {...line} />
                </>
            ) : null}
            {name === "full" ? (
                <Path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10" {...line} strokeWidth={2} />
            ) : null}
            {name === "keep" ? <Path d="M7 4h10v16l-5-4-5 4z" {...line} strokeWidth={2} /> : null}
            {name === "kept" ? (
                <Path d="M7 4h10v16l-5-4-5 4z" {...line} strokeWidth={2} fill={color} />
            ) : null}
            {name === "share" ? (
                <Path d="M12 15V4M8 7.5L12 4l4 3.5M6 11v8.5h12V11" {...line} />
            ) : null}
            {name === "back" ? <Path d="M14.5 5.5L8 12l6.5 6.5" {...line} strokeWidth={2} /> : null}
            {name === "close" ? <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...line} /> : null}
            {name === "settings" ? (
                <>
                    <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" {...line} />
                    <Circle cx={15} cy={7} r={2.2} {...line} />
                    <Circle cx={9} cy={17} r={2.2} {...line} />
                </>
            ) : null}
        </Svg>
    );
}
