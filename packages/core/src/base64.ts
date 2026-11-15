/** Standard base64 with padding, for bytes inside JSON (keys, salts, a record's peaks). */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const LOOKUP = new Map([...ALPHABET].map((char, index) => [char, index]));

export function toBase64(bytes: Uint8Array): string {
    let out = "";
    for (let index = 0; index < bytes.length; index += 3) {
        const a = bytes[index] ?? 0;
        const b = bytes[index + 1] ?? 0;
        const c = bytes[index + 2] ?? 0;
        const triple = (a << 16) | (b << 8) | c;
        out += ALPHABET[(triple >> 18) & 63];
        out += ALPHABET[(triple >> 12) & 63];
        out += index + 1 < bytes.length ? ALPHABET[(triple >> 6) & 63] : "=";
        out += index + 2 < bytes.length ? ALPHABET[triple & 63] : "=";
    }
    return out;
}

/** Throws on anything that isn't base64. */
export function fromBase64(text: string): Uint8Array {
    const clean = text.replace(/=+$/, "");
    if (clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) throw new Error("Not base64");
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let bits = 0;
    let value = 0;
    let position = 0;
    for (const char of clean) {
        value = ((value << 6) | (LOOKUP.get(char) ?? 0)) & 0xffffff;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out[position++] = (value >> bits) & 255;
        }
    }
    return out;
}
