import { NativeModule, requireNativeModule } from "expo";

/**
 * Sentence embeddings on the phone, for search by meaning: NLContextualEmbedding token vectors,
 * mean-pooled into one vector a passage. iOS only. The contract is in `.docs/plan-v1.md`.
 */

export type EmbedInfo = {
    /** The language code the model was found for, such as "en" for "en-US". */
    language: string;
    /**
     * True only when the model loads and can embed. False when there is no model for the
     * language, its assets aren't on the phone yet, or it won't load (as on the simulator).
     */
    available: boolean;
    /** Changes whenever vectors from an older model can't be compared with new ones. */
    model: string;
    dimension: number;
    /** Why it isn't available, in words a person could read. Absent when available. */
    reason?: string;
};

export type Embeddings = {
    model: string;
    dimension: number;
    /**
     * `texts.length * dimension` values: vector `i` starts at `i * dimension`. An empty text gets
     * a vector of zeros.
     */
    vectors: Float32Array;
};

type NativeEmbeddings = {
    model: string;
    dimension: number;
    /** Float32 values in the phone's byte order (little endian). */
    vectors: Uint8Array;
};

declare class EmbedNative extends NativeModule {
    info(language: string): Promise<EmbedInfo>;
    prepare(language: string): Promise<void>;
    embed(texts: string[], language: string): Promise<NativeEmbeddings>;
}

const native = requireNativeModule<EmbedNative>("OncesaidEmbed");

function asFloats(bytes: Uint8Array): Float32Array {
    const aligned = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice();
    return new Float32Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 4);
}

export const Embedder = {
    info(language: string): Promise<EmbedInfo> {
        return native.info(language);
    },
    /** Requests the language's assets if they are missing, then loads the model. */
    prepare(language: string): Promise<void> {
        return native.prepare(language);
    },
    async embed(texts: string[], language: string): Promise<Embeddings> {
        if (texts.length === 0) {
            const { model, dimension } = await native.info(language);
            return { model, dimension, vectors: new Float32Array(0) };
        }
        const result = await native.embed(texts, language);
        return {
            model: result.model,
            dimension: result.dimension,
            vectors: asFloats(result.vectors),
        };
    },
};
