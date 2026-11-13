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
