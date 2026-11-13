/** Cosine similarity, or 0 when either vector is all zeros. */
export function cosine(a: Float32Array, b: Float32Array): number {
    const length = Math.min(a.length, b.length);
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let index = 0; index < length; index++) {
        const x = a[index] ?? 0;
        const y = b[index] ?? 0;
        dot += x * y;
        normA += x * x;
        normB += y * y;
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / Math.sqrt(normA * normB);
}

/** The average of a set of vectors, value by value. All zeros for no rows. */
export function mean(rows: readonly Float32Array[], dimension: number): Float32Array {
    const sum = new Float32Array(dimension);
    if (rows.length === 0) return sum;
    for (const row of rows) {
        for (let index = 0; index < dimension; index++)
            sum[index] = (sum[index] ?? 0) + (row[index] ?? 0);
    }
    for (let index = 0; index < dimension; index++) sum[index] = (sum[index] ?? 0) / rows.length;
    return sum;
}

/**
 * The vector minus the journal's mean, scaled to length 1. Centring removes what every passage
 * shares, which is most of a mean-pooled embedding. A vector equal to the mean becomes zeros.
 */
export function centre(vector: Float32Array, mean: Float32Array): Float32Array {
    const out = new Float32Array(vector.length);
    let norm = 0;
    for (let index = 0; index < vector.length; index++) {
        const value = (vector[index] ?? 0) - (mean[index] ?? 0);
        out[index] = value;
        norm += value * value;
    }
    if (norm === 0) return out;
    const scale = 1 / Math.sqrt(norm);
    for (let index = 0; index < out.length; index++) out[index] = (out[index] ?? 0) * scale;
    return out;
}

/** Float32 values as little-endian bytes, the way the database stores a vector. */
export function toBytes(vector: Float32Array): Uint8Array {
    const bytes = new Uint8Array(vector.length * 4);
    const view = new DataView(bytes.buffer);
    vector.forEach((value, index) => view.setFloat32(index * 4, value, true));
    return bytes;
}

/** Reads `dimension` little-endian Float32 values. Throws when the bytes are too short. */
export function fromBytes(bytes: Uint8Array, dimension: number): Float32Array {
    if (bytes.byteLength < dimension * 4) {
        throw new Error(`A vector of ${dimension} values needs ${dimension * 4} bytes.`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, dimension * 4);
    const vector = new Float32Array(dimension);
    for (let index = 0; index < dimension; index++)
        vector[index] = view.getFloat32(index * 4, true);
    return vector;
}
