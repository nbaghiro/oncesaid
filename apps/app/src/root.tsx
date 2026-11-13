import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { PAPER } from "./paper.ts";
import { useStartup } from "./startup.ts";

const sheet = { backgroundColor: PAPER.sheet };

export function Root() {
    const { ready, onboarded } = useStartup();
    if (!ready) return <View style={[{ flex: 1 }, sheet]} />;
    return (
        <>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false, contentStyle: sheet }}>
                <Stack.Protected guard={onboarded}>
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="entry/[id]" />
                    <Stack.Screen name="share" options={{ presentation: "modal" }} />
                    <Stack.Screen name="kept" />
                    <Stack.Screen name="settings" />
                    <Stack.Screen name="export" options={{ presentation: "modal" }} />
                    <Stack.Screen name="paywall" options={{ presentation: "modal" }} />
                    <Stack.Protected guard={__DEV__}>
                        <Stack.Screen name="dev" />
                    </Stack.Protected>
                </Stack.Protected>
                <Stack.Protected guard={!onboarded}>
                    <Stack.Screen name="onboarding" />
                </Stack.Protected>
            </Stack>
        </>
    );
}
