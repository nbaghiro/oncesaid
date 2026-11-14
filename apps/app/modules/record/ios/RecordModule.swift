import ExpoModulesCore

struct StartOptions: Record {
    @Field var entryId: String = ""
    @Field var directory: String = ""
    @Field var startedAt: Double = 0
    @Field var maxSeconds: Double = 1800
    @Field var noticeSeconds: Double = 1500
}

public class RecordModule: Module {
    private let recorder = Recorder()

    public func definition() -> ModuleDefinition {
        Name("OncesaidRecord")

        Events(
            "level", "elapsed", "state", "interrupted", "segmentWritten", "limit", "route", "stopped",
            "stopFailed"
        )

        OnCreate {
            self.recorder.emit = { [weak self] name, body in
                self?.sendEvent(name, body)
            }
        }

        AsyncFunction("getPermission") { () -> String in
            Recorder.permission()
        }

        AsyncFunction("requestPermission") { () async -> String in
            await Recorder.requestPermission()
        }

        AsyncFunction("start") { (options: StartOptions) in
            guard !options.entryId.isEmpty, !options.directory.isEmpty else {
                throw Self.exception(RecordFailure("A recording needs an entry id and a folder."))
            }
            try Self.readable {
                try self.recorder.start(
                    Recorder.StartRequest(
                        entryId: options.entryId,
                        directory: Self.path(options.directory),
                        startedAt: Int64(options.startedAt),
                        maxSeconds: options.maxSeconds,
                        noticeSeconds: options.noticeSeconds
                    )
                )
            }
        }

        AsyncFunction("pause") {
            try Self.readable { try self.recorder.pause() }
        }

        AsyncFunction("resume") {
            try Self.readable { try self.recorder.resume() }
        }

        AsyncFunction("stop") { () async throws -> [String: Any] in
            do {
                return try await self.recorder.stop()
            } catch {
                throw Self.exception(error)
            }
        }

        AsyncFunction("discard") {
            try Self.readable { try self.recorder.discard() }
        }

        Function("getStatus") { () -> [String: Any] in
            self.recorder.status()
        }

        AsyncFunction("findUnfinished") { (root: String) -> [[String: Any]] in
            self.recorder.findUnfinished(root: Self.path(root))
        }

        AsyncFunction("finishUnfinished") { (directory: String) async throws -> [String: Any] in
            do {
                return try await self.recorder.finishUnfinished(directory: Self.path(directory))
            } catch {
                throw Self.exception(error)
            }
        }
    }

    /// The contract asks for plain paths; a `file://` URI is accepted too rather than failing.
    private static func path(_ value: String) -> String {
        guard value.hasPrefix("file://"), let url = URL(string: value) else { return value }
        return url.path
    }

    private static func readable(_ body: () throws -> Void) throws {
        do {
            try body()
        } catch {
            throw exception(error)
        }
    }

    /// `ERR_EMPTY` means nothing in the entry could be read, so it won't be tried again.
    private static func exception(_ error: Error) -> Exception {
        let failure = error as? RecordFailure
        let message = failure?.message
            ?? "Something went wrong with the recording. Please try again."
        let code = failure == RecordFailure.nothingSaved ? "ERR_EMPTY" : "ERR_RECORD"
        return Exception(name: "RecordError", description: message, code: code)
    }
}
