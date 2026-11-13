import type { ExpoConfig } from "expo/config";
import { PAPER } from "./src/paper.ts";

const MICROPHONE =
    "Oncesaid records your journal entries. The recordings stay on your phone unless you turn on backup.";
const SPEECH =
    "Oncesaid turns your recordings into text on your phone so you can search what you said.";

const config: ExpoConfig = {
    name: "Oncesaid",
    slug: "oncesaid",
    scheme: "oncesaid",
    version: "0.1.0",
    platforms: ["ios", "android"],
    orientation: "portrait",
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
    plugins: ["expo-router"],
    experiments: { typedRoutes: true },
};

export default config;
