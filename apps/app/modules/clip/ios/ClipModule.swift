import ExpoModulesCore

public class ClipModule: Module {
    public func definition() -> ModuleDefinition {
        Name("OncesaidClip")

        Events("progress")

        AsyncFunction("exportVideo") { (_: [String: Any]) -> [String: Any] in
            throw NotBuiltException()
        }

        AsyncFunction("trimAudio") { (_: [String: Any]) -> [String: Any] in
            throw NotBuiltException()
        }
    }
}
