import AVFoundation
import Foundation
import Speech

/// Transcribes every `.m4a` in a folder with SpeechTranscriber (en-US) and writes
/// `<name>.json` beside the others: `{ "locale", "model", "words": [{ text, start, end }] }`.
/// Compiled with `TranscriptWords.swift` by `make-fixtures.sh`.
@main
struct TranscribeFixtures {
    static func main() async throws {
        let arguments = CommandLine.arguments
        guard arguments.count == 3 else {
            print("usage: transcribe <audio folder> <transcripts folder>")
            exit(2)
        }
        let input = URL(fileURLWithPath: arguments[1])
        let output = URL(fileURLWithPath: arguments[2])
        guard let locale = await SpeechTranscriber.supportedLocale(
            equivalentTo: Locale(identifier: "en-US")
        ) else {
            print("SpeechTranscriber doesn't support en-US here.")
            exit(1)
        }
        let tag = locale.identifier(.bcp47)
        let files = try FileManager.default.contentsOfDirectory(at: input, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "m4a" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        for file in files {
            let words = try await transcribe(file, locale: locale)
            let record: [String: Any] = [
                "locale": tag,
                "model": "apple.speechtranscriber/\(tag)",
                "words": words.map(\.record),
            ]
            let data = try JSONSerialization.data(withJSONObject: record, options: [.sortedKeys])
            let name = file.deletingPathExtension().lastPathComponent
            try data.write(to: output.appendingPathComponent("\(name).json"))
            print("\(name): \(words.count) words")
        }
    }

    static func transcribe(_ url: URL, locale: Locale) async throws -> [SpokenWord] {
        let transcriber = SpeechTranscriber(
            locale: locale,
            transcriptionOptions: [],
            reportingOptions: [],
            attributeOptions: [.audioTimeRange]
        )
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let results = Task { () throws -> [SpokenWord] in
            var words: [SpokenWord] = []
            for try await result in transcriber.results where result.isFinal {
                TranscriptWords.append(TranscriptWords.words(from: result.text), to: &words)
            }
            return words
        }
        let file = try AVAudioFile(forReading: url)
        if let last = try await analyzer.analyzeSequence(from: file) {
            try await analyzer.finalizeAndFinish(through: last)
        } else {
            await analyzer.cancelAndFinishNow()
        }
        return try await results.value
    }
}
