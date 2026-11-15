import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { FONT, PAPER, SCALE } from "./paper.ts";

export type SignInChoice = "apple" | "google" | "email";

type SignInButtonsProps = {
    /** The ways in this build offers, in the order they're drawn. */
    choices: readonly SignInChoice[];
    onPress: (choice: SignInChoice) => void;
    /** The choice being signed in with, which shows a spinner; the others are disabled. */
    busy: SignInChoice | null;
};

function AppleLogo() {
    return (
        <Svg width={19} height={19} viewBox="0 0 24 24">
            <Path
                fill="#fff"
                d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.21 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.35-3.55zM14.18 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.23z"
            />
        </Svg>
    );
}

/** Google's G keeps its own colours, as Google's brand rules ask. */
function GoogleLogo() {
    return (
        <Svg width={18} height={18} viewBox="0 0 48 48">
            <Path
                fill="#FFC107"
                d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"
            />
            <Path
                fill="#FF3D00"
                d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
            />
            <Path
                fill="#4CAF50"
                d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
            />
            <Path
                fill="#1976D2"
                d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
            />
        </Svg>
    );
}

function MailIcon() {
    return (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Rect
                x={3}
                y={5}
                width={18}
                height={14}
                rx={2.5}
                stroke={PAPER.ink}
                strokeWidth={1.8}
            />
            <Path
                d="M4 7l8 6 8-6"
                stroke={PAPER.ink}
                strokeWidth={1.8}
                strokeLinejoin="round"
                strokeLinecap="round"
            />
        </Svg>
    );
}

const CHOICES: { choice: SignInChoice; label: string }[] = [
    { choice: "apple", label: "Continue with Apple" },
    { choice: "google", label: "Continue with Google" },
    { choice: "email", label: "Continue with email" },
];

/** Apple first and black, as Apple asks when other sign-in options sit beside it. */
export function SignInButtons({ choices, onPress, busy }: SignInButtonsProps) {
    return (
        <View style={styles.stack}>
            {CHOICES.filter((item) => choices.includes(item.choice)).map(({ choice, label }) => {
                const apple = choice === "apple";
                return (
                    <Pressable
                        key={choice}
                        testID={`backup-${choice}`}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ disabled: busy !== null, busy: busy === choice }}
                        disabled={busy !== null}
                        onPress={() => onPress(choice)}
                        style={({ pressed }) => [
                            styles.button,
                            apple ? styles.apple : styles.line,
                            pressed && styles.pressed,
                            busy !== null && busy !== choice && styles.disabled,
                        ]}
                    >
                        {busy === choice ? (
                            <ActivityIndicator color={apple ? "#fff" : PAPER.ink} />
                        ) : (
                            <>
                                {choice === "apple" ? <AppleLogo /> : null}
                                {choice === "google" ? <GoogleLogo /> : null}
                                {choice === "email" ? <MailIcon /> : null}
                                <Text
                                    maxFontSizeMultiplier={SCALE.label}
                                    style={apple ? styles.appleText : styles.lineText}
                                >
                                    {label}
                                </Text>
                            </>
                        )}
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    stack: { gap: 10 },
    button: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 9,
        height: 50,
        borderRadius: 14,
        borderWidth: 1.5,
    },
    apple: { backgroundColor: "#000", borderColor: "#000" },
    line: { backgroundColor: PAPER.sheet, borderColor: PAPER.ink },
    appleText: { fontSize: 17, fontWeight: "600", color: "#fff" },
    lineText: { fontFamily: FONT.labelSemiBold, fontSize: 16, color: PAPER.ink },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
});
