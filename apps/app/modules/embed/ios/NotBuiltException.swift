import ExpoModulesCore

final class NotBuiltException: Exception, @unchecked Sendable {
    override var reason: String {
        "Embeddings aren't built yet."
    }
}
