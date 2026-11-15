import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Encryption for the backup: XChaCha20-Poly1305 from @noble/ciphers, audited and dependency free.
 * A sealed blob is a format byte, a random 24-byte nonce, then the ciphertext and its tag. The
 * context (which entry, which part) is bound in as associated data, so a blob can't be moved to
 * another entry or part without failing to open.
 */

export type RandomBytes = (length: number) => Uint8Array;

export const KEY_BYTES = 32;
const NONCE_BYTES = 24;
const FORMAT = 1;
const HEADER = 1 + NONCE_BYTES;

/** A new 256-bit journal key. */
export function newJournalKey(random: RandomBytes): Uint8Array {
    const key = random(KEY_BYTES);
    if (key.length !== KEY_BYTES) throw new Error("The random source gave the wrong length");
    return key;
}

export function seal(
    key: Uint8Array,
    plain: Uint8Array,
    context: string,
    random: RandomBytes,
): Uint8Array<ArrayBuffer> {
    const nonce = random(NONCE_BYTES);
    const sealed = xchacha20poly1305(key, nonce, utf8ToBytes(context)).encrypt(plain);
    const out = new Uint8Array(HEADER + sealed.length);
    out[0] = FORMAT;
    out.set(nonce, 1);
    out.set(sealed, HEADER);
    return out;
}

/** The plain bytes, or null when the key, the context or the blob is wrong. */
export function open(key: Uint8Array, sealed: Uint8Array, context: string): Uint8Array | null {
    if (sealed.length < HEADER + 16 || sealed[0] !== FORMAT) return null;
    try {
        return xchacha20poly1305(key, sealed.subarray(1, HEADER), utf8ToBytes(context)).decrypt(
            sealed.subarray(HEADER),
        );
    } catch {
        return null;
    }
}

/** How many bytes sealing `plainLength` bytes makes. */
export function sealedLength(plainLength: number): number {
    return HEADER + plainLength + 16;
}

/**
 * A public name for a journal key: a hash, so it says nothing about the key. The server uses it
 * to refuse a recovery code that wraps a different key from the one the backup was made with.
 */
export function keyId(key: Uint8Array): string {
    const hash = sha256(new Uint8Array([...utf8ToBytes("oncesaid key id "), ...key]));
    return bytesToHex(hash.subarray(0, 16));
}
