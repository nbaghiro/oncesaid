import CoreMedia
import Foundation
import Speech

/// One word as spoken, in seconds from the start of the entry's audio.
struct SpokenWord: Equatable {
    var text: String
    var start: Double
    var end: Double

    var record: [String: Any] {
        ["text": text, "start": start, "end": end]
    }
}

/// A run of transcribed text and the stretch of audio it came from, when the model gave one.
struct TimedPiece {
    var text: String
    var start: Double?
    var end: Double?
}

/// Turns SpeechTranscriber results into words, and keeps a list of words in order with no
/// overlaps. Kept free of the Expo bridge so it can be checked on a Mac (see `tests/`).
enum TranscriptWords {
    static func pieces(from text: AttributedString) -> [TimedPiece] {
        text.runs.map { run in
            let piece = String(text[run.range].characters)
            guard let range = run.audioTimeRange, range.isValid, !range.start.seconds.isNaN else {
                return TimedPiece(text: piece, start: nil, end: nil)
            }
            return TimedPiece(text: piece, start: range.start.seconds, end: range.end.seconds)
        }
    }

    static func words(from text: AttributedString) -> [SpokenWord] {
        words(from: pieces(from: text))
    }

    /// Each timed piece becomes one word. A timed piece holding several words shares its time
    /// between them by length. Untimed text joins the previous word when it follows straight on
    /// (punctuation), and otherwise becomes a word with no length at the previous word's end.
    static func words(from pieces: [TimedPiece]) -> [SpokenWord] {
        var words: [SpokenWord] = []
        var prefix = ""

        for piece in pieces {
            let tokens = piece.text.split(whereSeparator: \.isWhitespace).map(String.init)
            if tokens.isEmpty {
                continue
            }

            guard let start = piece.start, let end = piece.end else {
                let followsOn = !(piece.text.first?.isWhitespace ?? true)
                for (index, token) in tokens.enumerated() {
                    if index == 0, followsOn, let last = words.indices.last {
                        words[last].text += token
                    } else if let last = words.last {
                        words.append(SpokenWord(text: token, start: last.end, end: last.end))
                    } else {
                        prefix += token
                    }
                }
                continue
            }

            var texts = tokens
            texts[0] = prefix + texts[0]
            prefix = ""
            words.append(contentsOf: share(texts, start: start, end: max(start, end)))
        }

        if !prefix.isEmpty {
            words.append(SpokenWord(text: prefix, start: 0, end: 0))
        }
        return tidy(words)
    }

    /// Appends `incoming` and keeps the whole list sorted, clipped and rounded.
    static func append(_ incoming: [SpokenWord], to words: inout [SpokenWord]) {
        let next = tidy(incoming)
        guard let first = next.first else {
            return
        }
        guard let last = words.last else {
            words = next
            return
        }
        if first.start < last.start {
            words = tidy(words + next)
            return
        }
        words[words.count - 1].end = min(last.end, first.start)
        words.append(contentsOf: next)
    }

    /// Sorted by start, never overlapping (an end past the next start is clipped to it), no
    /// empty text, times rounded to the millisecond.
    static func tidy(_ words: [SpokenWord]) -> [SpokenWord] {
        let sorted = words
            .filter { !$0.text.isEmpty && $0.start.isFinite && $0.end.isFinite }
            .enumerated()
            .sorted { ($0.element.start, $0.offset) < ($1.element.start, $1.offset) }
            .map { word -> SpokenWord in
                var copy = word.element
                copy.start = round(max(0, copy.start))
                copy.end = round(max(copy.start, copy.end))
                return copy
            }
        var result = sorted
        for index in result.indices.dropLast() where result[index].end > result[index + 1].start {
            result[index].end = result[index + 1].start
        }
        return result
    }

    private static func share(_ texts: [String], start: Double, end: Double) -> [SpokenWord] {
        if texts.count == 1 {
            return [SpokenWord(text: texts[0], start: start, end: end)]
        }
        let total = Double(texts.reduce(0) { $0 + $1.count })
        var cursor = start
        return texts.map { text in
            let length = (end - start) * Double(text.count) / total
            defer { cursor += length }
            return SpokenWord(text: text, start: cursor, end: cursor + length)
        }
    }

    private static func round(_ seconds: Double) -> Double {
        (seconds * 1000).rounded() / 1000
    }
}
