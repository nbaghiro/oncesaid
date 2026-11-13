import ExpoModulesCore
import OncesaidRecord

struct LiveOptions: Record {
    @Field var entryId: String = ""
    @Field var locale: String = ""
}

struct FileOptions: Record {
    @Field var file: String = ""
    @Field var locale: String = ""
}

struct SpeakOptions: Record {
    @Field var text: String = ""
    @Field var output: String = ""
}

struct FeedOptions: Record {
    @Field var file: String = ""
    @Field var speed: Double = 1
}

public class TranscribeModule: Module {
    private let liveLock = NSLock()
    private var live: LiveTranscription?

    public func definition() -> ModuleDefinition {
        Name("OncesaidTranscribe")

        Events("volatile", "final", "installProgress", "fileProgress")

        AsyncFunction("getPermission") { () -> String in
            SpeechPermission.current()
        }

        AsyncFunction("requestPermission") { () async -> String in
            await SpeechPermission.request()
        }

        AsyncFunction("localeStatus") { (locale: String) async -> [String: Any] in
            await TranscriberLocale.status(locale)
        }

        AsyncFunction("installLocale") { (locale: String) async throws in
            try await TranscriberLocale.install(locale) { [weak self] fraction in
                self?.sendEvent("installProgress", ["locale": locale, "fraction": fraction])
            }
        }

        AsyncFunction("startLive") { (options: LiveOptions) async throws in
            if let previous = self.swapLive(nil) {
                await previous.cancel()
            }
            let locale = try await TranscriberLocale.ready(options.locale)
            let started = try await LiveTranscription.start(
                locale: locale,
                onVolatile: { [weak self] text in
                    self?.sendEvent("volatile", ["text": text])
                },
                onFinal: { [weak self] words in
                    self?.sendEvent("final", ["words": words.map(\.record)])
                }
            )
            if let raced = self.swapLive(started) {
                await raced.cancel()
            }
        }

        AsyncFunction("finishLive") { () async throws -> [String: Any] in
            guard let current = self.swapLive(nil) else {
                throw TranscribeError.noLive()
            }
            let words = try await current.finish()
            return Self.transcript(words, current.locale)
        }

        AsyncFunction("cancelLive") { () async in
            await self.swapLive(nil)?.cancel()
        }

        AsyncFunction("transcribeFile") { (options: FileOptions) async throws -> [String: Any] in
            let locale = try await TranscriberLocale.ready(options.locale)
            let file = options.file
            let words = try await FileTranscription.run(path: file, locale: locale) {
                [weak self] fraction in
                self?.sendEvent("fileProgress", ["file": file, "fraction": fraction])
            }
            return Self.transcript(words, locale)
        }

        AsyncFunction("devSpeakToFile") { (options: SpeakOptions) async throws -> Double in
            #if DEBUG
                return try await DevSpeech.speak(text: options.text, output: options.output)
            #else
                throw Self.devOnly()
            #endif
        }

        AsyncFunction("devFeedLive") { (options: FeedOptions) async throws in
            #if DEBUG
                guard let current = self.currentLive() else {
                    throw TranscribeError.noLive()
                }
                try await DevSpeech.feed(path: options.file, into: current, speed: options.speed)
            #else
                throw Self.devOnly()
            #endif
        }
    }

    private func swapLive(_ next: LiveTranscription?) -> LiveTranscription? {
        liveLock.withLock {
            let previous = live
            live = next
            return previous
        }
    }

    private func currentLive() -> LiveTranscription? {
        liveLock.withLock { live }
    }

    private static func transcript(_ words: [SpokenWord], _ locale: Locale) -> [String: Any] {
        [
            "words": words.map(\.record),
            "locale": TranscriberLocale.tag(locale),
            "model": TranscriberLocale.model(locale),
        ]
    }

    private static func devOnly() -> Exception {
        Exception(
            name: "TranscribeError",
            description: "This is only available in development builds.",
            code: "ERR_DEV_ONLY"
        )
    }
}
