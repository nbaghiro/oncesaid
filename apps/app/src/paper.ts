/**
 * The Squared paper palette, from `.scratchpad/directions.html` (direction A). One ink and one
 * red: the red is only ever the voice (the pen line, the record dot, a matched phrase).
 */
export const PAPER = {
    sheet: "#fbfaf6",
    grid: "#dbe3ea",
    ink: "#23262d",
    soft: "#5d6370",
    faint: "#9aa1ad",
    signal: "#c43d22",
    wash: "#fbe3dc",
} as const;

/** One square of the grid, in points. */
export const SQUARE = 20;

/**
 * The bundled faces, by PostScript name (how iOS finds fonts embedded by the expo-font plugin).
 * Kalam is for what you said and titles; Schibsted Grotesk is for labels and times.
 */
export const FONT = {
    saidLight: "Kalam-Light",
    said: "Kalam-Regular",
    saidBold: "Kalam-Bold",
    label: "SchibstedGrotesk-Regular",
    labelMedium: "SchibstedGrotesk-Medium",
    labelSemiBold: "SchibstedGrotesk-SemiBold",
    labelBold: "SchibstedGrotesk-Bold",
} as const;

/**
 * Where the grid lines fall, measured from the top left of the screen: a vertical line every
 * square from x = 19 and a horizontal one from y = 9, as `background-position: -1px 9px` puts them
 * in the design.
 */
export const GRID_ORIGIN = { x: 19, y: 9 } as const;

/** Page margins from the design: 22 pt at the sides, 10 pt under the status bar. */
export const PAGE = { side: 22, top: 10 } as const;

/**
 * The most each kind of text grows with the person's text size (`maxFontSizeMultiplier`). Without
 * a cap the largest accessibility sizes push the record button and tab labels off the screen.
 */
export const SCALE = { title: 1.35, label: 1.35, text: 1.6 } as const;

/** Text styles from the design, for `StyleSheet` spreads. */
export const TYPE = {
    kicker: {
        fontFamily: FONT.labelMedium,
        fontSize: 12,
        letterSpacing: 0.24,
        color: PAPER.soft,
    },
    title: { fontFamily: FONT.saidBold, fontSize: 30, lineHeight: 40, color: PAPER.ink },
    live: { fontFamily: FONT.said, fontSize: 21, lineHeight: 30, color: PAPER.ink },
    said: { fontFamily: FONT.said, fontSize: 17, lineHeight: 22, color: PAPER.ink },
    hint: { fontFamily: FONT.said, fontSize: 15, lineHeight: 21, color: PAPER.soft },
    label: { fontFamily: FONT.labelMedium, fontSize: 12, color: PAPER.soft },
    body: { fontFamily: FONT.label, fontSize: 15, lineHeight: 21, color: PAPER.soft },
    timer: {
        fontFamily: FONT.labelSemiBold,
        fontSize: 15,
        color: PAPER.signal,
        fontVariant: ["tabular-nums" as const],
    },
} as const;
