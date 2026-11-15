import type { DayCell, DayLevel } from "@oncesaid/core/year";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Hatch } from "./hatch.tsx";
import { PAPER, SCALE, TYPE } from "./paper.ts";

type SquaresProps = {
    /** `copied` days are hatched, on the backup status page. */
    cells: readonly (DayCell & { copied?: boolean })[];
    columns?: number;
    onPress?: () => void;
    accessibilityLabel?: string;
    testID?: string;
};

/** The ink at each level, as alpha on `PAPER.ink`: one entry is a light wash, four is full ink. */
const FILL: Record<DayLevel, string | undefined> = {
    0: undefined,
    1: `${PAPER.ink}40`,
    2: `${PAPER.ink}80`,
    3: `${PAPER.ink}bf`,
    4: PAPER.ink,
};

/** Days as squares, darker the more entries a day has, today in red, copied days hatched. */
export function Squares({
    cells,
    columns = 14,
    onPress,
    accessibilityLabel,
    testID,
}: SquaresProps) {
    const rows: (DayCell & { copied?: boolean })[][] = [];
    for (let index = 0; index < cells.length; index += columns) {
        rows.push(cells.slice(index, index + columns));
    }
    return (
        <Pressable
            testID={testID}
            accessibilityRole={onPress ? "button" : undefined}
            accessibilityLabel={accessibilityLabel}
            disabled={!onPress}
            onPress={onPress}
            style={styles.grid}
        >
            {rows.map((row) => (
                <View key={row[0]?.date} style={styles.row}>
                    {Array.from({ length: columns }, (_, column) => {
                        const cell = row[column];
                        if (!cell) return <View key={column} style={styles.empty} />;
                        return (
                            <View
                                key={cell.date}
                                style={[
                                    styles.cell,
                                    { backgroundColor: FILL[cell.level] },
                                    cell.today && styles.today,
                                    cell.copied && styles.copied,
                                ]}
                            >
                                {cell.copied ? <Hatch pitch={3.4} thickness={1.1} /> : null}
                            </View>
                        );
                    })}
                </View>
            ))}
        </Pressable>
    );
}

const LEVELS: readonly DayLevel[] = [0, 1, 2, 3, 4];

/** "Fewer" to "More" under the year, so the shades read as a count. */
export function SquaresKey() {
    return (
        <View
            style={styles.key}
            accessible
            accessibilityLabel="Darker squares are days with more entries."
            testID="days-squares-key"
        >
            <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                Fewer
            </Text>
            {LEVELS.map((level) => (
                <View
                    key={level}
                    style={[styles.cell, styles.keyCell, { backgroundColor: FILL[level] }]}
                />
            ))}
            <Text maxFontSizeMultiplier={SCALE.label} style={TYPE.label}>
                More
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    grid: { gap: 4 },
    row: { flexDirection: "row", gap: 4 },
    cell: {
        flex: 1,
        aspectRatio: 1,
        borderWidth: 1.2,
        borderColor: PAPER.ink,
        borderRadius: 2,
    },
    empty: { flex: 1, aspectRatio: 1 },
    today: { backgroundColor: PAPER.signal, borderColor: PAPER.signal },
    copied: { backgroundColor: PAPER.sheet, overflow: "hidden" },
    key: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 4,
        marginTop: 8,
    },
    keyCell: { flex: 0, width: 11, height: 11 },
});
