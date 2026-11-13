import ExpoModulesCore

final class NotBuiltException: Exception, @unchecked Sendable {
    override var reason: String {
        "Transcription isn't built yet."
    }
}
