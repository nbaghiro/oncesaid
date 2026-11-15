import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

import { fromBase64, toBase64 } from "./base64.ts";
import { keyId, open, seal, type RandomBytes } from "./sealed.ts";

/**
 * The recovery sheet's code, which wraps the journal key so a new phone can open the backup.
 * It's 24 characters of Crockford base32 (120 random bits), shown in six groups of four. The
 * server keeps only the wrapped key. Because the code is random and long, it's turned into a
 * wrapping key with HKDF-SHA256 rather than a slow password hash: there's nothing to guess.
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const RECOVERY_CODE_LENGTH = 24;
const GROUP = 4;
const RANDOM_BYTES = 15;
const SALT_BYTES = 16;
const INFO = utf8ToBytes("oncesaid recovery code");
const CONTEXT = "oncesaid journal key";

/** The wrapped journal key, as the server stores it. */
export type WrappedKey = {
    wrappedKey: string;
    salt: string;
    kdf: "hkdf-sha256";
    /** `keyId` of the key inside. */
    keyId: string;
};

export function newRecoveryCode(random: RandomBytes): string {
    const bytes = random(RANDOM_BYTES);
    let bits = 0;
    let value = 0;
    let code = "";
    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            bits -= 5;
            code += ALPHABET[(value >> bits) & 31];
        }
    }
    return code;
}

/** "7KQH-2M9D-XR4P-...", for the sheet. */
export function formatRecoveryCode(code: string): string {
    const groups: string[] = [];
    for (let index = 0; index < code.length; index += GROUP) {
        groups.push(code.slice(index, index + GROUP));
    }
    return groups.join("-");
}

/**
 * What was typed, as the code: case, spaces and dashes don't matter, and O, I and L read as
 * 0, 1 and 1. Null until it's 24 valid characters.
 */
export function normalizeRecoveryCode(input: string): string | null {
    const code = input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    if (code.length !== RECOVERY_CODE_LENGTH) return null;
    return [...code].every((char) => ALPHABET.includes(char)) ? code : null;
}

function wrappingKey(code: string, salt: Uint8Array): Uint8Array {
    return hkdf(sha256, utf8ToBytes(code), salt, INFO, 32);
}

export function wrapKey(key: Uint8Array, code: string, random: RandomBytes): WrappedKey {
    const normal = normalizeRecoveryCode(code);
    if (normal === null) throw new Error("Not a recovery code");
    const salt = random(SALT_BYTES);
    return {
        wrappedKey: toBase64(seal(wrappingKey(normal, salt), key, CONTEXT, random)),
        salt: toBase64(salt),
        kdf: "hkdf-sha256",
        keyId: keyId(key),
    };
}

/** The journal key, or null when the code doesn't open it. */
export function unwrapKey(wrapped: WrappedKey, code: string): Uint8Array | null {
    const normal = normalizeRecoveryCode(code);
    if (normal === null) return null;
    try {
        return open(
            wrappingKey(normal, fromBase64(wrapped.salt)),
            fromBase64(wrapped.wrappedKey),
            CONTEXT,
        );
    } catch {
        return null;
    }
}
