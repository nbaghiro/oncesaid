import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";

import { Icon, type IconName } from "./icons.tsx";
import { FONT, PAPER, SCALE } from "./paper.ts";

type InkButtonProps = {
    label: string;
    testID: string;
    onPress: () => void;
    /**
     * `solid` is the main action (Send clip); `outline` is a second action the same size beside
     * it (Not now); `ghost` is an outlined pill (Full, Keep).
     */
    variant?: "solid" | "outline" | "ghost";
    icon?: IconName;
    disabled?: boolean;
    accessibilityLabel?: string;
    style?: StyleProp<ViewStyle>;
};

/** A ghost pill is drawn about 31 pt tall; this brings its touch area to 44 pt. */
const GHOST_SLOP = { top: 7, bottom: 7, left: 4, right: 4 } as const;

export function InkButton({
    label,
    testID,
    onPress,
    variant = "solid",
    icon,
    disabled = false,
    accessibilityLabel,
    style,
}: InkButtonProps) {
    const solid = variant === "solid";
    const ghost = variant === "ghost";
    return (
        <Pressable
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            {...(ghost ? { hitSlop: GHOST_SLOP } : {})}
            style={({ pressed }) => [
                ghost ? styles.ghost : styles.solid,
                variant === "outline" && styles.outline,
                pressed && styles.pressed,
                disabled && styles.disabled,
                style,
            ]}
        >
            {icon ? <Icon name={icon} size={15} color={solid ? PAPER.sheet : PAPER.ink} /> : null}
            <Text
                maxFontSizeMultiplier={SCALE.text}
                style={solid ? styles.solidText : ghost ? styles.ghostText : styles.outlineText}
            >
                {label}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    solid: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: PAPER.ink,
        borderRadius: 14,
        paddingVertical: 13,
        paddingHorizontal: 18,
    },
    solidText: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.sheet },
    outline: {
        backgroundColor: PAPER.sheet,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        paddingVertical: 11.5,
    },
    outlineText: { fontFamily: FONT.labelSemiBold, fontSize: 15, color: PAPER.ink },
    ghost: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minWidth: 88,
        borderWidth: 1.5,
        borderColor: PAPER.ink,
        borderRadius: 999,
        paddingVertical: 7,
        paddingHorizontal: 12,
        backgroundColor: PAPER.sheet,
    },
    ghostText: { fontFamily: FONT.labelSemiBold, fontSize: 13, color: PAPER.ink },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
});
