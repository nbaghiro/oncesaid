/**
 * A language's name in English from a locale tag ("en-CA" is "English"). Hermes has no
 * `Intl.DisplayNames`, so common languages are listed here and others show their tag.
 */
const NAMES: Record<string, string> = {
    ar: "Arabic",
    az: "Azerbaijani",
    da: "Danish",
    de: "German",
    en: "English",
    es: "Spanish",
    fi: "Finnish",
    fr: "French",
    he: "Hebrew",
    hi: "Hindi",
    it: "Italian",
    ja: "Japanese",
    ko: "Korean",
    nb: "Norwegian",
    nl: "Dutch",
    pl: "Polish",
    pt: "Portuguese",
    ru: "Russian",
    sv: "Swedish",
    th: "Thai",
    tr: "Turkish",
    uk: "Ukrainian",
    vi: "Vietnamese",
    zh: "Chinese",
};

export function languageName(locale: string): string {
    try {
        const names = new Intl.DisplayNames(["en"], { type: "language" });
        const name = names.of(locale.split(/[-_]/)[0] ?? locale);
        if (name) return name;
    } catch {
        // Hermes: fall through to the list.
    }
    return NAMES[(locale.split(/[-_]/)[0] ?? "").toLowerCase()] ?? locale;
}
