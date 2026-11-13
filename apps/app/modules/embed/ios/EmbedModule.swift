import ExpoModulesCore

public class EmbedModule: Module {
    public func definition() -> ModuleDefinition {
        Name("OncesaidEmbed")

        AsyncFunction("info") { (language: String) async -> [String: Any] in
            let info = await ContextualEmbedder.shared.info(language)
            var result: [String: Any] = [
                "language": info.language,
                "available": info.available,
                "model": info.model,
                "dimension": info.dimension,
            ]
            if let reason = info.reason {
                result["reason"] = reason
            }
            return result
        }

        AsyncFunction("prepare") { (language: String) async throws in
            try await ContextualEmbedder.shared.prepare(language)
        }

        // `vectors` crosses as a Uint8Array of Float32 bytes; embed.ts views it as a Float32Array.
        AsyncFunction("embed") { (texts: [String], language: String) async throws -> [String: Any] in
            let batch = try await ContextualEmbedder.shared.embed(texts, language)
            return [
                "model": batch.model,
                "dimension": batch.dimension,
                "vectors": batch.vectors,
            ]
        }
    }
}
