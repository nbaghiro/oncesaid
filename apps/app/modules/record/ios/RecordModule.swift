import ExpoModulesCore

public class RecordModule: Module {
    public func definition() -> ModuleDefinition {
        Name("OncesaidRecord")

        Events("level", "elapsed", "state", "interrupted", "segmentWritten", "limit", "route", "stopped")

        AsyncFunction("getPermission") { () -> String in
            "undetermined"
        }

        AsyncFunction("requestPermission") { () -> String in
            throw NotBuiltException()
        }

        AsyncFunction("start") { (_: [String: Any]) in
            throw NotBuiltException()
        }

        AsyncFunction("pause") {
            throw NotBuiltException()
        }

        AsyncFunction("resume") {
            throw NotBuiltException()
        }

        AsyncFunction("stop") { () -> [String: Any] in
            throw NotBuiltException()
        }

        AsyncFunction("discard") {
            throw NotBuiltException()
        }

        Function("getStatus") { () -> [String: Any] in
            ["state": "idle", "elapsed": 0]
        }

        AsyncFunction("findUnfinished") { (_: String) -> [[String: Any]] in
            []
        }

        AsyncFunction("finishUnfinished") { (_: String) -> [String: Any] in
            throw NotBuiltException()
        }
    }
}
