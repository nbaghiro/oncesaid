import ExpoModulesCore

public class EmbedModule: Module {
    public func definition() -> ModuleDefinition {
        Name("OncesaidEmbed")

        AsyncFunction("info") { (language: String) -> [String: Any] in
            ["language": language, "available": false, "model": "", "dimension": 0]
        }

        AsyncFunction("prepare") { (_: String) in
            throw NotBuiltException()
        }

        AsyncFunction("embed") { (_: [String], _: String) -> [String: Any] in
            throw NotBuiltException()
        }
    }
}
