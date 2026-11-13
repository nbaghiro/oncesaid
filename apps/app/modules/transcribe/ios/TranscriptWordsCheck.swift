// Checks TranscriptWords on a Mac, without the app. Left out of the pod by the podspec.
// Run: apps/app/modules/transcribe/check-words.sh
import CoreMedia
import Foundation
import Speech

@main
struct TranscriptWordsCheck {
    static var failures = 0

    static func expect(_ actual: [SpokenWord], _ expected: [SpokenWord], _ name: String) {
        if actual == expected {
            print("ok   \(name)")
        } else {
            failures += 1
            print("FAIL \(name)\n  got      \(actual)\n  expected \(expected)")
        }
    }

    static func word(_ text: String, _ start: Double, _ end: Double) -> SpokenWord {
        SpokenWord(text: text, start: start, end: end)
    }

    static func timed(_ text: String, _ start: Double, _ end: Double) -> AttributedString {
        var piece = AttributedString(text)
        piece.audioTimeRange = CMTimeRange(
            start: CMTime(seconds: start, preferredTimescale: 1000),
            end: CMTime(seconds: end, preferredTimescale: 1000))
        return piece
    }

    static func main() {
        expect(
            TranscriptWords.words(from: timed("My", 0, 0.3) + timed(" mom", 0.3, 0.42)
                + timed(" rain.", 0.42, 0.9)),
            [word("My", 0, 0.3), word("mom", 0.3, 0.42), word("rain.", 0.42, 0.9)],
            "one word per timed run, spaces trimmed, punctuation kept"
        )

        expect(
            TranscriptWords.words(from: timed(" lake", 1, 1.5) + AttributedString(".")),
            [word("lake.", 1, 1.5)],
            "untimed punctuation joins the previous word"
        )

        expect(
            TranscriptWords.words(from: timed("we", 0, 0.5) + AttributedString(" then")),
            [word("we", 0, 0.5), word("then", 0.5, 0.5)],
            "an untimed word after a space stands alone with no length"
        )

        expect(
            TranscriptWords.words(from: AttributedString("\"") + timed("Hello", 2, 2.4)),
            [word("\"Hello", 2, 2.4)],
            "untimed text before the first word is a prefix"
        )

        expect(
            TranscriptWords.words(from: timed(" New York", 1, 2)),
            [word("New", 1, 1.429), word("York", 1.429, 2)],
            "a timed run of two words shares its time by length"
        )

        expect(
            TranscriptWords.words(from: timed(" ", 0, 0.2) + timed("ok", 0.2, 0.4)),
            [word("ok", 0.2, 0.4)],
            "a timed run of only whitespace is skipped"
        )

        expect(
            TranscriptWords.tidy([word("b", 1, 2.5), word("a", 0, 1.2), word("c", 2, 1.5)]),
            [word("a", 0, 1), word("b", 1, 2), word("c", 2, 2)],
            "tidy sorts, clips overlaps and never ends before it starts"
        )

        var list = [word("one", 0, 0.5), word("two", 0.5, 1.2)]
        TranscriptWords.append([word("three", 1.0, 1.4)], to: &list)
        expect(
            list,
            [word("one", 0, 0.5), word("two", 0.5, 1.0), word("three", 1.0, 1.4)],
            "append clips the last word to the next start"
        )

        var late = [word("one", 0.5, 1.0), word("two", 1.0, 1.4)]
        TranscriptWords.append([word("zero", 0.1, 0.7)], to: &late)
        expect(
            late,
            [word("zero", 0.1, 0.5), word("one", 0.5, 1.0), word("two", 1.0, 1.4)],
            "append of an earlier word sorts the whole list"
        )

        var empty: [SpokenWord] = []
        TranscriptWords.append([], to: &empty)
        expect(empty, [], "appending nothing to nothing")

        if failures > 0 {
            print("\(failures) failed")
            exit(1)
        }
        print("all passed")
    }
}
