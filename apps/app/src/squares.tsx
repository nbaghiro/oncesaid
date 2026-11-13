import type { DayCell } from "@oncesaid/core/year";
import { Pressable, StyleSheet, View } from "react-native";

import { PAPER } from "./paper.ts";

type SquaresProps = {
    cells: readonly DayCell[];
    columns?: number;
    onPress?: () => void;
    accessibilityLabel?: string;
    testID?: string;
};

/** Days as squares: filled ink for a day with an entry, today in red. */
export function Squares({
    cells,
    columns = 14,
    onPress,
    accessibilityLabel,
    testID,
}: SquaresProps) {
    const rows: DayCell[][] = [];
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
                                    cell.hasEntry && styles.on,
                                    cell.today && styles.today,
                                ]}
                            />
                        );
                    })}
                </View>
            ))}
        </Pressable>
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
    on: { backgroundColor: PAPER.ink },
    today: { backgroundColor: PAPER.signal, borderColor: PAPER.signal },
});
