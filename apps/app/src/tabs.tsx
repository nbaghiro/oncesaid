import { Tabs } from "expo-router/tabs";
import { PAPER } from "./paper.ts";

/** Record, Days and Ask. The Squared paper tab bar replaces the default one. */
export function TabsLayout() {
    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                sceneStyle: { backgroundColor: PAPER.sheet },
                tabBarActiveTintColor: PAPER.ink,
                tabBarInactiveTintColor: PAPER.faint,
            }}
        >
            <Tabs.Screen name="index" options={{ title: "Record" }} />
            <Tabs.Screen name="days" options={{ title: "Days" }} />
            <Tabs.Screen name="ask" options={{ title: "Ask" }} />
        </Tabs>
    );
}
