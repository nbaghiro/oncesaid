import ExpoModulesCore
import OncesaidRecord

public class TranscribeModule: Module {
    private var live: LiveTranscription?

    public func definition() -> ModuleDefinition {
        Name("OncesaidTranscribe")

        Events("volatile", "final", "installProgress", "fileProgress")

        AsyncFunction("getPermission") { () -> String in
            "undetermined"
        }

        AsyncFunction("requestPermission") { () -> String in
            throw NotBuiltException()
        }

        AsyncFunction("localeStatus") { (locale: String) -> [String: Any] in
            ["requested": locale, "supported": false, "installed": false]
        }

        AsyncFunction("installLocale") { (_: String) in
            throw NotBuiltException()
        }

        AsyncFunction("startLive") { (_: [String: Any]) in
            throw NotBuiltException()
        }

        AsyncFunction("finishLive") { () -> [String: Any] in
            throw NotBuiltException()
        }

        AsyncFunction("cancelLive") {
            if let live = self.live {
                LiveAudioTap.detach(live)
                self.live = nil
            }
        }

        AsyncFunction("transcribeFile") { (_: [String: Any]) -> [String: Any] in
            throw NotBuiltException()
        }
    }
}
