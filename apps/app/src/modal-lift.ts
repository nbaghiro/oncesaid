import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * A page-sheet modal starts below the status bar, but `Sheet` still pads its top by the screen's
 * safe area. Modal screens pull their first row up by this much so they open like the design.
 */
export function useModalLift(): number {
    const insets = useSafeAreaInsets();
    return -Math.max(0, insets.top - 8);
}
