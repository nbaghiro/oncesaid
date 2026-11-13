import Foundation
import NaturalLanguage

struct EmbedInfo {
    let language: String
    let available: Bool
    let model: String
    let dimension: Int
    let reason: String?
}

struct EmbedBatch {
    let model: String
    let dimension: Int
    /// Float32 values, native byte order, every text's vector back to back.
    let vectors: Data
}

enum EmbedError: LocalizedError {
    case unsupported(String)
    case assetsMissing
    case assetsUnavailable
    case assetsFailed(Error?)
    case loadFailed(String)
    case embedFailed(Error)

    var errorDescription: String? {
        switch self {
        case .unsupported(let language):
            return "Search by meaning isn't available for \(language) yet. Keyword search still works."
        case .assetsMissing:
            return "The search model for this language isn't on this iPhone yet. Keyword search still works until it arrives."
        case .assetsUnavailable:
            return "The search model for this language can't be downloaded right now. Keyword search still works."
        case .assetsFailed(let error):
            let detail = error.map { " (\($0.localizedDescription))" } ?? ""
            return "The search model couldn't be downloaded\(detail). Please try again later."
        case .loadFailed(let detail):
            return "The search model couldn't be loaded (\(detail)). Keyword search still works."
        case .embedFailed(let error):
            return "A passage couldn't be prepared for search (\(error.localizedDescription))."
        }
    }
}

/// NLContextualEmbedding token vectors, mean-pooled into one vector a text. One embedding object
/// a language, kept loaded once used, and calls serialised because the model isn't thread safe.
actor ContextualEmbedder {
    static let shared = ContextualEmbedder()

    private var embeddings: [String: NLContextualEmbedding] = [:]
    private var loaded: Set<String> = []
    /// Why a language's model wouldn't load, kept so `info` and `embed` don't retry every call.
    /// `prepare` clears it and tries again.
    private var loadFailures: [String: String] = [:]

    /// `available` means the model loads, not only that its assets are present: on the iOS 26.5
    /// simulator the assets report present but the model never loads.
    func info(_ tag: String) -> EmbedInfo {
        guard let (code, embedding) = resolve(tag) else {
            return EmbedInfo(
                language: tag,
                available: false,
                model: "",
                dimension: 0,
                reason: EmbedError.unsupported(tag).errorDescription
            )
        }
        var reason: String?
        if !embedding.hasAvailableAssets {
            reason = EmbedError.assetsMissing.errorDescription
        } else {
            do {
                try load(code, embedding)
            } catch {
                reason = error.localizedDescription
            }
        }
        return EmbedInfo(
            language: code,
            available: reason == nil,
            model: Self.modelName(embedding),
            dimension: embedding.dimension,
            reason: reason
        )
    }

    func prepare(_ tag: String) async throws {
        guard let (code, embedding) = resolve(tag) else {
            throw EmbedError.unsupported(tag)
        }
        if !embedding.hasAvailableAssets {
            let result: NLContextualEmbedding.AssetsResult
            do {
                result = try await embedding.requestAssets()
            } catch {
                throw EmbedError.assetsFailed(error)
            }
            switch result {
            case .available:
                break
            case .notAvailable:
                throw EmbedError.assetsUnavailable
            case .error:
                throw EmbedError.assetsFailed(nil)
            @unknown default:
                throw EmbedError.assetsFailed(nil)
            }
        }
        try await loadRequestingAssets(code, embedding)
    }

    func embed(_ texts: [String], _ tag: String) throws -> EmbedBatch {
        guard let (code, embedding) = resolve(tag) else {
            throw EmbedError.unsupported(tag)
        }
        guard embedding.hasAvailableAssets else {
            throw EmbedError.assetsMissing
        }
        try load(code, embedding)

        let dimension = embedding.dimension
        let language = NLLanguage(rawValue: code)
        var values = [Float](repeating: 0, count: texts.count * dimension)
        var sum = [Double](repeating: 0, count: dimension)

        for (index, text) in texts.enumerated() {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            // An empty text has no tokens, so it keeps a zero vector rather than failing the batch.
            if trimmed.isEmpty {
                continue
            }
            let result: NLContextualEmbeddingResult
            do {
                result = try embedding.embeddingResult(for: trimmed, language: language)
            } catch {
                throw EmbedError.embedFailed(error)
            }
            for j in 0..<dimension {
                sum[j] = 0
            }
            var tokens = 0
            result.enumerateTokenVectors(in: trimmed.startIndex..<trimmed.endIndex) { vector, _ in
                let count = min(dimension, vector.count)
                for j in 0..<count {
                    sum[j] += vector[j]
                }
                tokens += 1
                return true
            }
            if tokens == 0 {
                continue
            }
            let base = index * dimension
            for j in 0..<dimension {
                values[base + j] = Float(sum[j] / Double(tokens))
            }
        }

        let data = values.withUnsafeBufferPointer { Data(buffer: $0) }
        return EmbedBatch(model: Self.modelName(embedding), dimension: dimension, vectors: data)
    }

    private func load(_ code: String, _ embedding: NLContextualEmbedding) throws {
        if loaded.contains(code) {
            return
        }
        if let failure = loadFailures[code] {
            throw EmbedError.loadFailed(failure)
        }
        do {
            try embedding.load()
        } catch {
            loadFailures[code] = error.localizedDescription
            throw EmbedError.loadFailed(error.localizedDescription)
        }
        loaded.insert(code)
    }

    /// Loads the model, and if that fails asks for its assets once more and tries again. On the
    /// iOS 26.5 simulator the assets report present but `load` fails until they are requested.
    private func loadRequestingAssets(_ code: String, _ embedding: NLContextualEmbedding) async throws {
        loadFailures[code] = nil
        do {
            try load(code, embedding)
        } catch {
            _ = try? await embedding.requestAssets()
            loadFailures[code] = nil
            try load(code, embedding)
        }
    }

    /// Tries the whole tag, then drops subtags from the end: "zh-Hans-CN", "zh-Hans", "zh".
    private func resolve(_ tag: String) -> (String, NLContextualEmbedding)? {
        var parts = tag.replacingOccurrences(of: "_", with: "-")
            .split(separator: "-")
            .map(String.init)
        if let first = parts.first {
            parts[0] = first.lowercased()
        }
        while !parts.isEmpty {
            let code = parts.joined(separator: "-")
            if let cached = embeddings[code] {
                return (code, cached)
            }
            if let embedding = NLContextualEmbedding(language: NLLanguage(rawValue: code)) {
                embeddings[code] = embedding
                return (code, embedding)
            }
            parts.removeLast()
        }
        return nil
    }

    static func modelName(_ embedding: NLContextualEmbedding) -> String {
        "apple.nlcontextual/\(embedding.modelIdentifier)/mean"
    }
}
