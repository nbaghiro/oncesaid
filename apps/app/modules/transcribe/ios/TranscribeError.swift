import ExpoModulesCore
import Foundation

/// Rejections with a message a person could read, since the screen may show it.
enum TranscribeError {
    static func unavailable() -> Exception {
        make("ERR_UNAVAILABLE", "This phone can't turn speech into text on the device.")
    }

    static func unsupported(_ requested: String) -> Exception {
        make("ERR_UNSUPPORTED", "Oncesaid can't transcribe \(name(requested)) on this phone yet.")
    }

    static func notInstalled(_ locale: Locale) -> Exception {
        make(
            "ERR_NOT_INSTALLED",
            "The speech model for \(name(locale)) isn't on this phone yet. Download it and try again."
        )
    }

    static func installFailed(_ locale: Locale, _ error: Error) -> Exception {
        if isOutOfSpace(error) {
            return make(
                "ERR_NO_SPACE",
                "There isn't enough free space for the speech model for \(name(locale)). Free up some space and try again."
            )
        }
        return make(
            "ERR_INSTALL",
            "The speech model for \(name(locale)) couldn't download. Check your connection and try again."
        )
    }

    static func noFile() -> Exception {
        make("ERR_NO_FILE", "This recording's audio file isn't on the phone.")
    }

    static func unreadableFile() -> Exception {
        make("ERR_UNREADABLE", "This recording's audio file couldn't be read.")
    }

    static func noLive() -> Exception {
        make("ERR_NO_LIVE", "There's no live transcription to finish.")
    }

    static func noAudioFormat() -> Exception {
        make("ERR_FORMAT", "Transcription couldn't start because no audio format suits the speech model.")
    }

    static func failed(_ error: Error) -> Exception {
        if let exception = error as? Exception {
            return exception
        }
        if isOutOfSpace(error) {
            return make("ERR_NO_SPACE", "Transcription stopped because the phone is out of space.")
        }
        return make(
            "ERR_TRANSCRIBE",
            "Transcription stopped before it finished. The recording is kept and can be transcribed again."
        )
    }

    private static func make(_ code: String, _ message: String) -> Exception {
        Exception(name: "TranscribeError", description: message, code: code)
    }

    private static func name(_ identifier: String) -> String {
        Locale.current.localizedString(forIdentifier: identifier) ?? identifier
    }

    private static func name(_ locale: Locale) -> String {
        name(locale.identifier)
    }

    private static func isOutOfSpace(_ error: Error) -> Bool {
        let nsError = error as NSError
        if nsError.domain == NSCocoaErrorDomain, nsError.code == NSFileWriteOutOfSpaceError {
            return true
        }
        if nsError.domain == NSPOSIXErrorDomain, nsError.code == Int(ENOSPC) {
            return true
        }
        if let underlying = nsError.userInfo[NSUnderlyingErrorKey] as? Error {
            return isOutOfSpace(underlying)
        }
        return false
    }
}
