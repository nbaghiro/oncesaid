import ExpoModulesCore

struct ClipFrameRecord: Record {
    @Field var image: String = ""
    @Field var start: Double = 0
}

struct VideoOptionsRecord: Record {
    @Field var audioFile: String = ""
    @Field var start: Double = 0
    @Field var end: Double = 0
    @Field var frames: [ClipFrameRecord] = []
    @Field var output: String = ""
}

struct AudioOptionsRecord: Record {
    @Field var audioFile: String = ""
    @Field var start: Double = 0
    @Field var end: Double = 0
    @Field var output: String = ""
}

public class ClipModule: Module {
    public func definition() -> ModuleDefinition {
        Name("OncesaidClip")

        Events("progress")

        AsyncFunction("exportVideo") { (options: VideoOptionsRecord) async throws -> [String: Any] in
            let output = options.output
            let (url, duration) = try await VideoClipWriter.write(
                audioFile: options.audioFile,
                start: options.start,
                end: options.end,
                frames: options.frames.map { ClipFrameInput(image: $0.image, start: $0.start) },
                output: output,
                progress: { [weak self] fraction in
                    self?.sendEvent("progress", ["output": output, "fraction": fraction])
                }
            )
            return ["file": url.path, "duration": duration]
        }

        AsyncFunction("trimAudio") { (options: AudioOptionsRecord) async throws -> [String: Any] in
            let output = options.output
            let (url, duration) = try await AudioTrimmer.trim(
                audioFile: options.audioFile,
                start: options.start,
                end: options.end,
                output: output,
                progress: { [weak self] fraction in
                    self?.sendEvent("progress", ["output": output, "fraction": fraction])
                }
            )
            return ["file": url.path, "duration": duration]
        }

        AsyncFunction("makeTestMedia") { (directory: String, seconds: Double, cards: Int) throws -> [String: Any] in
            #if DEBUG
            let (audio, frames) = try ClipTestMedia.make(directory: directory, seconds: seconds, cards: cards)
            return ["audioFile": audio, "frames": frames]
            #else
            throw ClipError.failed(nil)
            #endif
        }
    }
}
