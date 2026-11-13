import ExpoModulesCore

final class NotBuiltException: Exception, @unchecked Sendable {
    override var reason: String {
        "Recording isn't built yet."
    }
}
