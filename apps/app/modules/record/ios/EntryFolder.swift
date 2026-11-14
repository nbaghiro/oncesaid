import Foundation

/// What `manifest.json` holds. Only native code writes it, and recovery reads it directly.
struct Manifest: Codable {
    struct Segment: Codable {
        var file: String
        var seconds: Double
    }

    /// `recording`, `paused`, `finished`, or `failed` when nothing in the folder could be read.
    var entryId: String
    var startedAt: Int64
    var state: String
    var segments: [Segment]
    var seconds: Double

    var isUnfinished: Bool {
        state == "recording" || state == "paused"
    }
}

/// One entry's folder on disk: the manifest, the segments while recording, the joined audio and
/// the peaks.
struct EntryFolder {
    static let peaksPerSecond = 50.0

    let directory: URL

    init(path: String) {
        directory = URL(fileURLWithPath: path, isDirectory: true)
    }

    init(directory: URL) {
        self.directory = directory
    }

    var manifestURL: URL { directory.appendingPathComponent("manifest.json") }
    var segmentsURL: URL { directory.appendingPathComponent("segments", isDirectory: true) }
    var audioURL: URL { directory.appendingPathComponent("audio.m4a") }
    var peaksURL: URL { directory.appendingPathComponent("peaks.bin") }
    private var joiningURL: URL { directory.appendingPathComponent("audio.joining.m4a") }

    static func segmentName(_ index: Int) -> String {
        String(format: "segments/%04d.caf", index)
    }

    func segmentURL(_ index: Int) -> URL {
        directory.appendingPathComponent(Self.segmentName(index))
    }

    /// Creates the folder and its `segments/` with protection that still allows writing while the
    /// phone is locked.
    func create() throws {
        let attributes: [FileAttributeKey: Any] = [
            .protectionKey: FileProtectionType.completeUntilFirstUserAuthentication,
        ]
        try FileManager.default.createDirectory(
            at: segmentsURL,
            withIntermediateDirectories: true,
            attributes: attributes
        )
        try? FileManager.default.setAttributes(attributes, ofItemAtPath: directory.path)
    }

    func readManifest() -> Manifest? {
        guard let data = try? Data(contentsOf: manifestURL) else { return nil }
        return try? JSONDecoder().decode(Manifest.self, from: data)
    }

    func writeManifest(_ manifest: Manifest) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        let data = try encoder.encode(manifest)
        try data.write(
            to: manifestURL,
            options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
        )
    }

    /// Every segment file present, in order, including one that was open when the app stopped.
    /// Earlier builds wrote `.m4a` segments, which are still joined.
    func segmentFilesOnDisk() -> [URL] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: segmentsURL.path)) ?? []
        return names
            .filter { $0.hasSuffix(".caf") || $0.hasSuffix(".m4a") }
            .sorted()
            .map { segmentsURL.appendingPathComponent($0) }
    }

    /// Joins the segments into `audio.m4a`, sizes the peaks to match, marks the manifest finished
    /// and only then deletes the segments. Returns the joined duration in seconds.
    func finish() async throws -> Double {
        let segments = segmentFilesOnDisk()
        try? FileManager.default.removeItem(at: joiningURL)
        guard Self.freeBytes(near: directory) >= Self.joinBytes(seconds: readManifest()?.seconds ?? 0) else {
            throw RecordFailure.lowSpace
        }
        let duration = try await SegmentJoiner.join(segments, into: joiningURL)

        let fileManager = FileManager.default
        if fileManager.fileExists(atPath: audioURL.path) {
            try fileManager.removeItem(at: audioURL)
        }
        try fileManager.moveItem(at: joiningURL, to: audioURL)
        try fitPeaks(to: duration)

        var manifest = readManifest()
            ?? Manifest(entryId: directory.lastPathComponent, startedAt: 0, state: "", segments: [], seconds: 0)
        manifest.state = "finished"
        manifest.seconds = duration
        try writeManifest(manifest)
        try? fileManager.removeItem(at: segmentsURL)
        return duration
    }

    /// Room the joined AAC needs (64 kbit/s) with a margin, beside the segments it's made from.
    static func joinBytes(seconds: Double) -> Int64 {
        Int64(seconds * 8_000) + 10_000_000
    }

    static func freeBytes(near directory: URL) -> Int64 {
        var url = directory
        while !FileManager.default.fileExists(atPath: url.path), url.pathComponents.count > 1 {
            url = url.deletingLastPathComponent()
        }
        let values = try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        return values?.volumeAvailableCapacityForImportantUsage ?? Int64.max
    }

    func markFailed() {
        guard var manifest = readManifest() else { return }
        manifest.state = "failed"
        try? writeManifest(manifest)
    }

    /// Makes `peaks.bin` exactly one byte for each 20 ms of the joined audio, so the pen line and
    /// the audio always agree even when a truncated last segment was dropped.
    func fitPeaks(to duration: Double) throws {
        let count = UInt64((duration * Self.peaksPerSecond).rounded(.up))
        let fileManager = FileManager.default
        if !fileManager.fileExists(atPath: peaksURL.path) {
            fileManager.createFile(atPath: peaksURL.path, contents: nil)
        }
        let handle = try FileHandle(forWritingTo: peaksURL)
        defer { try? handle.close() }
        let size = try handle.seekToEnd()
        if size > count {
            try handle.truncate(atOffset: count)
        } else if size < count {
            try handle.write(contentsOf: Data(count: Int(count - size)))
        }
    }
}
