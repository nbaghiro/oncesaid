interface ImportMetaEnv {
    /** The App Store listing. Until it's set, every App Store link goes to /get/. */
    readonly PUBLIC_APP_STORE_URL?: string;
    /** The Google Play listing. Until it's set, every Google Play link goes to /get/. */
    readonly PUBLIC_PLAY_STORE_URL?: string;
    /** Where /get/ posts `{ email, source, platform }` as JSON. See .docs/website.md. */
    readonly PUBLIC_WAITLIST_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
