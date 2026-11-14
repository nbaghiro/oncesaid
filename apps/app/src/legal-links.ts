import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";

/**
 * Terms of Use is Apple's standard licence agreement until Oncesaid publishes its own. The privacy
 * page is `apps/site/src/pages/privacy.astro`; it resolves once oncesaid.app is registered and the
 * site deployed, which must happen before submission.
 */
export const TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
export const PRIVACY_URL = "https://oncesaid.app/privacy/";
export const SUBSCRIPTIONS_URL = "https://apps.apple.com/account/subscriptions";

export function openPage(url: string): void {
    WebBrowser.openBrowserAsync(url, { dismissButtonStyle: "close" }).catch(() => {
        Linking.openURL(url).catch(() => undefined);
    });
}
