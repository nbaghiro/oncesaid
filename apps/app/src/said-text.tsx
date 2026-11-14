import {
    StyleSheet,
    Text,
    type StyleProp,
    type TextLayoutEvent,
    type TextStyle,
} from "react-native";

import { PAPER, SCALE } from "./paper.ts";

type SaidTextProps = {
    words: readonly { text: string }[];
    /** Indexes into `words` to draw with the red wash and underline (matched words). */
    marks?: readonly number[];
    /**
     * The word playing now, for karaoke: words before it are ink, it has the red wash, words
     * after it are faint. Leave out for plain text.
     */
    current?: number;
    style?: StyleProp<TextStyle>;
    numberOfLines?: number;
    testID?: string;
    onTextLayout?: (event: TextLayoutEvent) => void;
};

type Run = { text: string; kind: "plain" | "mark" | "said" | "now" | "toCome" };

function kindOf(index: number, marked: ReadonlySet<number>, current?: number): Run["kind"] {
    if (current !== undefined) {
        if (index < current) return "said";
        if (index === current) return "now";
        return "toCome";
    }
    return marked.has(index) ? "mark" : "plain";
}

/** Words as one paragraph, with matched words marked or the playing word lit. */
export function SaidText({
    words,
    marks = [],
    current,
    style,
    numberOfLines,
    testID,
    onTextLayout,
}: SaidTextProps) {
    const marked = new Set(marks);
    const runs: Run[] = [];
    words.forEach((word, index) => {
        const kind = kindOf(index, marked, current);
        const last = runs[runs.length - 1];
        const space = index > 0 ? " " : "";
        if (last && last.kind === kind) {
            last.text += space + word.text;
        } else if (last && (kind === "mark" || kind === "now")) {
            last.text += space;
            runs.push({ text: word.text, kind });
        } else {
            runs.push({ text: space + word.text, kind });
        }
    });
    return (
        <Text
            maxFontSizeMultiplier={SCALE.text}
            style={style}
            numberOfLines={numberOfLines}
            testID={testID}
            {...(onTextLayout ? { onTextLayout } : {})}
        >
            {runs.map((run, index) => (
                <Text maxFontSizeMultiplier={SCALE.text} key={index} style={styles[run.kind]}>
                    {run.text}
                </Text>
            ))}
        </Text>
    );
}

const lit = {
    backgroundColor: PAPER.wash,
    textDecorationLine: "underline" as const,
    textDecorationColor: PAPER.signal,
};

const styles = StyleSheet.create({
    plain: {},
    mark: lit,
    said: { color: PAPER.ink },
    now: { ...lit, color: PAPER.ink },
    toCome: { color: PAPER.faint },
});
