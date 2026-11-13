import AVFoundation
import Foundation

enum ClipError: LocalizedError {
    case missingAudio
    case unreadableAudio
    case badRange
    case tooLong(Double)
    case noFrames
    case unreadableFrame(Int)
    case noSpace
    case interrupted
    case failed(Error?)

    var errorDescription: String? {
        switch self {
        case .missingAudio:
            return "This entry's audio file couldn't be found, so the clip wasn't made."
        case .unreadableAudio:
            return "This entry's audio couldn't be read, so the clip wasn't made."
        case .badRange:
            return "The moment's start and end don't fit inside this entry's audio."
        case .tooLong(let limit):
            return "A clip can be at most \(Int(limit)) seconds long. Please choose a shorter moment."
        case .noFrames:
            return "The clip has no caption cards to show."
        case .unreadableFrame(let index):
            return "Caption card \(index + 1) couldn't be read, so the clip wasn't made."
        case .noSpace:
            return "There isn't enough free space on this iPhone to make the clip. Free up some space and try again."
        case .interrupted:
            return "The clip stopped because Oncesaid left the screen. Please try again with the app open."
        case .failed(let error):
            let detail = error.map { " (\($0.localizedDescription))" } ?? ""
            return "The clip couldn't be made\(detail). Please try again."
        }
    }

    /// Turns a writer or export failure into one of the cases a person can act on.
    static func from(_ error: Error?) -> ClipError {
        if let clip = error as? ClipError {
            return clip
        }
        guard let ns = error as NSError? else {
            return .failed(nil)
        }
        if ns.domain == NSCocoaErrorDomain && ns.code == NSFileWriteOutOfSpaceError {
            return .noSpace
        }
        if ns.domain == NSPOSIXErrorDomain && ns.code == Int(ENOSPC) {
            return .noSpace
        }
        if ns.domain == AVFoundationErrorDomain {
            if ns.code == AVError.Code.diskFull.rawValue || ns.code == AVError.Code.outOfMemory.rawValue {
                return .noSpace
            }
            // operationInterrupted, sessionWasInterrupted and mediaServicesWereReset, which the
            // encoder reports when the app goes to the background mid-export.
            if [-11847, -11818, -11819].contains(ns.code) {
                return .interrupted
            }
        }
        if let underlying = ns.userInfo[NSUnderlyingErrorKey] as? NSError {
            let inner = from(underlying)
            if case .failed = inner {
                return .failed(ns)
            }
            return inner
        }
        return .failed(ns)
    }
}
