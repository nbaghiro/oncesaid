import ExpoModulesCore

final class NotBuiltException: Exception, @unchecked Sendable {
    override var reason: String {
        "Clip export isn't built yet."
    }
}
