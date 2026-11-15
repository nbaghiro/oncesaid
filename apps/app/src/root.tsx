import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { backend } from "./backend.ts";
import { Launch } from "./launch.tsx";
import { PAPER } from "./paper.ts";
import { useStartup } from "./startup.ts";

const sheet = { backgroundColor: PAPER.sheet };

export function Root() {
    const { ready, onboarded } = useStartup();
    return (
        <View style={[{ flex: 1 }, sheet]}>
            <StatusBar style="dark" />
            {ready && <Screens onboarded={onboarded} />}
            <Launch ready={ready} />
        </View>
    );
}

function Screens({ onboarded }: { onboarded: boolean }) {
    return (
        <Stack screenOptions={{ headerShown: false, contentStyle: sheet }}>
            <Stack.Protected guard={onboarded}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="entry/[id]" />
                <Stack.Screen name="share" options={{ presentation: "modal" }} />
                <Stack.Screen name="kept" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="export" options={{ presentation: "modal" }} />
                <Stack.Screen name="paywall" options={{ presentation: "modal" }} />
                <Stack.Protected guard={backend !== null}>
                    <Stack.Screen name="backup" />
                    <Stack.Screen name="backup-stored" />
                    <Stack.Screen name="backup-recovery" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="backup-restore" />
                    <Stack.Screen name="backup-status" />
                </Stack.Protected>
                <Stack.Protected guard={__DEV__}>
                    <Stack.Screen name="dev" />
                </Stack.Protected>
            </Stack.Protected>
            <Stack.Protected guard={!onboarded}>
                <Stack.Screen name="onboarding" />
            </Stack.Protected>
        </Stack>
    );
}
