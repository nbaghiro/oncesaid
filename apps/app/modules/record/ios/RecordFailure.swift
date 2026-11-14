import Foundation

/// An error whose message a person could read, since the Record screen may show it.
struct RecordFailure: LocalizedError, Equatable {
    let message: String

    init(_ message: String) {
        self.message = message
    }

    var errorDescription: String? { message }

    static let notAllowed = RecordFailure(
        "Oncesaid needs the microphone to record. You can allow it in Settings."
    )
    static let busy = RecordFailure("A recording is already going.")
    static let notRecording = RecordFailure("Nothing is being recorded right now.")
    static let notPaused = RecordFailure("The recording isn't paused.")
    static let stopping = RecordFailure("This entry is already being saved.")
    static let noMicrophone = RecordFailure("No microphone is available right now.")
    static let micInUse = RecordFailure(
        "The microphone is being used by something else. Try again in a moment."
    )
    static let lowSpace = RecordFailure(
        "Your iPhone is nearly out of space. Free some up and try again."
    )
    static let empty = RecordFailure("No audio was saved in this entry.")
    static let exists = RecordFailure("This entry already has a recording.")
    static let nothingSaved = RecordFailure("Nothing from this recording could be saved.")
    static let lowSpaceToFinish = RecordFailure(
        "Your iPhone is nearly out of space, so this entry couldn't be saved yet. It's kept, and Oncesaid will finish it once there's more room."
    )
    static let notSaved = RecordFailure(
        "This entry couldn't be saved just now. It's kept, and Oncesaid will finish it next time it opens."
    )
}
