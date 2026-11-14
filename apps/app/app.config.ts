import type { ExpoConfig } from "expo/config";
import { PAPER } from "./src/paper.ts";

const MICROPHONE = "Oncesaid records your journal entries and keeps the recordings on your phone.";
const SPEECH =
    "Oncesaid turns your recordings into text on your phone so you can search what you said.";

// A store build without the RevenueCat key would offer nothing to buy, so it fails here instead.
const profile = process.env.EAS_BUILD_PROFILE;
if (
    (profile === "production" || profile === "preview") &&
    !process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
) {
    throw new Error(`EXPO_PUBLIC_REVENUECAT_IOS_KEY must be set for the ${profile} build.`);
}

const config: ExpoConfig = {
    name: "Oncesaid",
    slug: "oncesaid",
    scheme: "oncesaid",
    version: "0.1.0",
    // iPhone only for now. Android comes later behind the same module interfaces.
    platforms: ["ios"],
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    backgroundColor: PAPER.sheet,
    runtimeVersion: { policy: "fingerprint" },
    ios: {
        bundleIdentifier: "app.oncesaid",
        ...(process.env.APPLE_TEAM_ID ? { appleTeamId: process.env.APPLE_TEAM_ID } : {}),
        supportsTablet: false,
        config: { usesNonExemptEncryption: false },
        infoPlist: {
            NSMicrophoneUsageDescription: MICROPHONE,
            NSSpeechRecognitionUsageDescription: SPEECH,
            // Recording carries on with the screen locked.
            UIBackgroundModes: ["audio"],
        },
    },
    android: {
        package: "app.oncesaid",
        permissions: ["android.permission.RECORD_AUDIO"],
    },
    plugins: [
        "expo-router",
        ["expo-build-properties", { ios: { deploymentTarget: "26.0" } }],
        ["expo-sqlite", { enableFTS: true }],
        ["expo-audio", { microphonePermission: MICROPHONE }],
        [
            "expo-font",
            {
                fonts: [
                    "./assets/fonts/Kalam_300Light.ttf",
                    "./assets/fonts/Kalam_400Regular.ttf",
                    "./assets/fonts/Kalam_700Bold.ttf",
                    "./assets/fonts/SchibstedGrotesk_400Regular.ttf",
                    "./assets/fonts/SchibstedGrotesk_500Medium.ttf",
                    "./assets/fonts/SchibstedGrotesk_600SemiBold.ttf",
                    "./assets/fonts/SchibstedGrotesk_700Bold.ttf",
                ],
            },
        ],
        ["expo-splash-screen", { backgroundColor: PAPER.sheet }],
        "expo-sharing",
        "expo-web-browser",
        "expo-asset",
    ],
    experiments: { typedRoutes: true },
};

export default config;
