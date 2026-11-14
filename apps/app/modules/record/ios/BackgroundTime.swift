import UIKit

/// Asks iOS for time to finish saving after the microphone stops. The audio background mode keeps
/// the app running only while it records, so a join that starts with the screen locked (as at the
/// 30 minute cap) could otherwise be suspended partway through.
final class BackgroundTime: @unchecked Sendable {
    private let lock = NSLock()
    private var identifier = UIBackgroundTaskIdentifier.invalid

    /// `beginBackgroundTask` is safe to call from any thread.
    init(_ name: String) {
        let id = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
            self?.end()
        }
        lock.withLock { identifier = id }
    }

    func end() {
        let id = lock.withLock {
            let id = identifier
            identifier = .invalid
            return id
        }
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
    }
}
