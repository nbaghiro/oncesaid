import { NativeModule, requireNativeModule } from "expo";

/**
 * Sentence embeddings on the phone, for search by meaning: NLContextualEmbedding token vectors,
 * mean-pooled into one vector a passage. iOS only. The contract is in `.docs/plan-v1.md`.
 */

export type EmbedInfo = {
    /** A BCP 47 language code such as "en". */
    language: string;
    /** False when there is no model for the language or its assets aren't on the phone yet. */
    available: boolean;
    /** Changes whenever vectors from an older model can't be compared with new ones. */
    model: string;
    dimension: number;
};

export type Embeddings = {
    model: string;
    dimension: number;
    /** `texts.length * dimension` values: vector `i` starts at `i * dimension`. */
    vectors: Float32Array;
};

declare class EmbedNative extends NativeModule {
    info(language: string): Promise<EmbedInfo>;
    /** Requests the language's assets if they are missing, then loads the model. */
    prepare(language: string): Promise<void>;
    embed(texts: string[], language: string): Promise<Embeddings>;
}

export const Embedder = requireNativeModule<EmbedNative>("OncesaidEmbed");
