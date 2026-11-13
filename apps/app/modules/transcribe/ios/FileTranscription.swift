import AVFoundation
import Speech

/// Transcribes a whole audio file, for an entry whose live transcript is missing or failed, or
/// to transcribe an entry again.
enum FileTranscription {
    static func run(
        path: String,
        locale: Locale,
        progress report: @escaping (Double) -> Void
    ) async throws -> [SpokenWord] {
        guard FileManager.default.fileExists(atPath: path) else {
            throw TranscribeError.noFile()
        }
        let file: AVAudioFile
        do {
            file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        } catch {
            throw TranscribeError.unreadableFile()
        }
        let duration = Double(file.length) / file.processingFormat.sampleRate
        guard file.length > 0, duration.isFinite else {
            report(1)
            return []
        }

        let transcriber = TranscriberLocale.makeTranscriber(locale, volatile: false)
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let results = Task { () throws -> [SpokenWord] in
            var words: [SpokenWord] = []
            for try await result in transcriber.results where result.isFinal {
                TranscriptWords.append(TranscriptWords.words(from: result.text), to: &words)
                report(min(1, max(0, result.range.end.seconds / duration)))
            }
            return words
        }

        do {
            if let last = try await analyzer.analyzeSequence(from: file) {
                try await analyzer.finalizeAndFinish(through: last)
            } else {
                await analyzer.cancelAndFinishNow()
            }
            let words = try await results.value
            report(1)
            return words
        } catch {
            results.cancel()
            await analyzer.cancelAndFinishNow()
            throw TranscribeError.failed(error)
        }
    }
}
