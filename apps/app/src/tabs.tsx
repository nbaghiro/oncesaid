import { Tabs } from "expo-router/tabs";

import { PAPER } from "./paper.ts";
import { TabBar } from "./tab-bar.tsx";

/** Record, Days and Ask, with the paper tab bar fixed over the bottom of each screen. */
export function TabsLayout() {
    return (
        <Tabs
            tabBar={(props) => <TabBar {...props} />}
            screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: PAPER.sheet } }}
        >
            <Tabs.Screen name="index" options={{ title: "Record" }} />
            <Tabs.Screen name="days" options={{ title: "Days" }} />
            <Tabs.Screen name="ask" options={{ title: "Ask" }} />
        </Tabs>
    );
}
