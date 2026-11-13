import Foundation
import Speech

/// Which locale SpeechTranscriber will use for a requested one, and whether its model is on the
/// phone.
enum TranscriberLocale {
    static func makeTranscriber(_ locale: Locale, volatile: Bool) -> SpeechTranscriber {
        SpeechTranscriber(
            locale: locale,
            transcriptionOptions: [],
            reportingOptions: volatile ? [.volatileResults] : [],
            attributeOptions: [.audioTimeRange]
        )
    }

    static func tag(_ locale: Locale) -> String {
        locale.identifier(.bcp47)
    }

    static func model(_ locale: Locale) -> String {
        "apple.speechtranscriber/\(tag(locale))"
    }

    static func resolve(_ requested: String) async -> Locale? {
        let wanted = requested.isEmpty ? Locale.current : Locale(identifier: requested)
        return await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
    }

    /// Uses `installedLocales`: on macOS 26.3, `AssetInventory.status` reported an installed
    /// en-US model as only `supported`, while transcription with it worked.
    static func isInstalled(_ locale: Locale) async -> Bool {
        let wanted = tag(locale)
        return await SpeechTranscriber.installedLocales.contains { tag($0) == wanted }
    }

    static func status(_ requested: String) async -> [String: Any] {
        guard SpeechTranscriber.isAvailable, let locale = await resolve(requested) else {
            return ["requested": requested, "supported": false, "installed": false]
        }
        return [
            "requested": requested,
            "resolved": tag(locale),
            "supported": true,
            "installed": await isInstalled(locale),
        ]
    }

    /// The resolved locale, or a readable rejection when it can't be used right now.
    static func ready(_ requested: String) async throws -> Locale {
        guard SpeechTranscriber.isAvailable else {
            throw TranscribeError.unavailable()
        }
        guard let locale = await resolve(requested) else {
            throw TranscribeError.unsupported(requested)
        }
        guard await isInstalled(locale) else {
            throw TranscribeError.notInstalled(locale)
        }
        return locale
    }

    /// Downloads the locale's model, reporting progress about four times a second.
    static func install(_ requested: String, progress report: @escaping (Double) -> Void) async throws {
        guard SpeechTranscriber.isAvailable else {
            throw TranscribeError.unavailable()
        }
        guard let locale = await resolve(requested) else {
            throw TranscribeError.unsupported(requested)
        }
        let modules: [any SpeechModule] = [makeTranscriber(locale, volatile: false)]
        let request: AssetInstallationRequest?
        do {
            request = try await AssetInventory.assetInstallationRequest(supporting: modules)
        } catch {
            throw TranscribeError.installFailed(locale, error)
        }
        guard let request else {
            report(1)
            return
        }

        let progress = request.progress
        let reporter = Task {
            while !Task.isCancelled {
                report(progress.fractionCompleted)
                try? await Task.sleep(for: .milliseconds(250))
            }
        }
        defer { reporter.cancel() }

        do {
            try await request.downloadAndInstall()
        } catch {
            throw TranscribeError.installFailed(locale, error)
        }
        guard await isInstalled(locale) else {
            throw TranscribeError.notInstalled(locale)
        }
        report(1)
    }
}
