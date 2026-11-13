import Speech

/// Speech recognition authorization, as onboarding asks for it.
enum SpeechPermission {
    static func current() -> String {
        name(SFSpeechRecognizer.authorizationStatus())
    }

    static func request() async -> String {
        let status = SFSpeechRecognizer.authorizationStatus()
        if status != .notDetermined {
            return name(status)
        }
        let answer = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        return name(answer)
    }

    private static func name(_ status: SFSpeechRecognizerAuthorizationStatus) -> String {
        switch status {
        case .authorized: "granted"
        case .denied: "denied"
        case .restricted: "restricted"
        case .notDetermined: "undetermined"
        @unknown default: "undetermined"
        }
    }
}
