import type { ComponentRef } from "react";
import { findNodeHandle, TurboModuleRegistry, type TurboModule, type View } from "react-native";

/**
 * Captures a view as a PNG through react-native-view-shot's native module. Its JavaScript entry
 * is published as TypeScript source under the `react-native` export condition, which fails this
 * repo's strict type check, so the screen calls the native module directly.
 */

type ViewShot = TurboModule & {
    captureRef(
        target: number,
        options: {
            format: "png";
            quality: number;
            result: "tmpfile";
            width: number;
            height: number;
        },
    ): Promise<string>;
};

/** Resolves with the PNG's `file://` URI in the app's temporary folder. */
export async function captureCard(
    view: ComponentRef<typeof View> | null,
    size: { width: number; height: number },
): Promise<string> {
    const shot = TurboModuleRegistry.get<ViewShot>("RNViewShot");
    if (shot === null || shot === undefined) throw new Error("This build can't draw clip cards.");
    const node = view === null ? null : findNodeHandle(view);
    if (node === null || node === undefined) throw new Error("The clip's cards couldn't be drawn.");
    return shot.captureRef(node, { format: "png", quality: 1, result: "tmpfile", ...size });
}
