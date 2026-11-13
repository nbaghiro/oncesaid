import { Pressable, StyleSheet, View } from "react-native";

import { Icon, type IconName } from "./icons.tsx";
import { PAPER } from "./paper.ts";

type IconButtonProps = {
    icon: IconName;
    label: string;
    testID: string;
    onPress: () => void;
    /** Filled ink with the icon in the sheet colour, like play and the open tab. */
    filled?: boolean;
    size?: number;
    disabled?: boolean;
};

/** A round ink button holding one icon. */
export function IconButton({
    icon,
    label,
    testID,
    onPress,
    filled = false,
    size = 40,
    disabled = false,
}: IconButtonProps) {
    const iconSize = icon === "play" || icon === "pause" ? Math.round(size * 0.44) : 20;
    return (
        <Pressable
            testID={testID}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            hitSlop={6}
            style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
        >
            <View
                style={[
                    styles.round,
                    { width: size, height: size, borderRadius: size / 2 },
                    filled ? styles.filled : styles.outline,
                ]}
            >
                <Icon name={icon} size={iconSize} color={filled ? PAPER.sheet : PAPER.ink} />
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    round: { alignItems: "center", justifyContent: "center" },
    outline: { borderWidth: 1.5, borderColor: PAPER.ink, backgroundColor: PAPER.sheet },
    filled: { backgroundColor: PAPER.ink },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
});
