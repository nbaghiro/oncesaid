/** Addresses the site links to from more than one page. */

/** Empty values count as unset, so a blank variable in the host's settings can't break links. */
function setting(value: string | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
}

export const APP_STORE_LISTING = setting(import.meta.env.PUBLIC_APP_STORE_URL);
export const PLAY_STORE_LISTING = setting(import.meta.env.PUBLIC_PLAY_STORE_URL);
export const APP_STORE_URL = APP_STORE_LISTING ?? "/get/";
export const PLAY_STORE_URL = PLAY_STORE_LISTING ?? "/get/";
export const WAITLIST_URL = setting(import.meta.env.PUBLIC_WAITLIST_URL);
export const SUPPORT_EMAIL = "support@oncesaid.app";
