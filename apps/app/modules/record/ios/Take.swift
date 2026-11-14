import AVFoundation

/// The entry being recorded: writes audio into 30 second segments, keeps the manifest current
/// after each closed segment, and feeds the peaks. Used only on the recorder's queue.
///
/// Segments are 16-bit PCM in `.caf`. Core Audio writes a CAF's data chunk with an open length
/// until the file is closed, so a segment cut off by a kill or a dead battery still reads up to
/// its last write. An open AAC `.m4a` has no index until it's closed and can't be read at all.
final class Take {
    static let segmentSeconds = 30.0
    static let sampleRate = 44_100.0

    struct ClosedSegment {
        let index: Int
        let file: String
        let seconds: Double
    }

    let entryId: String
    let folder: EntryFolder
    let startedAt: Int64
    let format: AVAudioFormat
    let maxFrames: AVAudioFramePosition
    let noticeFrames: AVAudioFramePosition
    var noticed = false
    var smoothedLevel: Float = 0

    private(set) var totalFrames: AVAudioFramePosition = 0
    private var manifest: Manifest
    private var file: AVAudioFile?
    private var segmentFrames: AVAudioFramePosition = 0
    private let peaks: PeakMeter
    private let segmentLimit: AVAudioFramePosition

    init(
        entryId: String,
        folder: EntryFolder,
        startedAt: Int64,
        format: AVAudioFormat,
        maxSeconds: Double,
        noticeSeconds: Double
    ) throws {
        self.entryId = entryId
        self.folder = folder
        self.startedAt = startedAt
        self.format = format
        maxFrames = AVAudioFramePosition(maxSeconds * format.sampleRate)
        noticeFrames = AVAudioFramePosition(noticeSeconds * format.sampleRate)
        segmentLimit = AVAudioFramePosition(Self.segmentSeconds * format.sampleRate)

        try folder.create()
        manifest = Manifest(
            entryId: entryId,
            startedAt: startedAt,
            state: "recording",
            segments: [],
            seconds: 0
        )
        try folder.writeManifest(manifest)
        peaks = try PeakMeter(file: folder.peaksURL, sampleRate: format.sampleRate)
    }

    var seconds: Double {
        Double(totalFrames) / format.sampleRate
    }

    var remainingFrames: AVAudioFramePosition {
        max(maxFrames - totalFrames, 0)
    }

    /// Writes one converted buffer, opening a segment if none is open and closing it once it
    /// holds 30 seconds. Returns the segment it closed, if any.
    func write(_ buffer: AVAudioPCMBuffer) throws -> ClosedSegment? {
        if file == nil {
            file = try AVAudioFile(
                forWriting: folder.segmentURL(manifest.segments.count),
                settings: Self.segmentSettings(sampleRate: format.sampleRate),
                commonFormat: .pcmFormatFloat32,
                interleaved: false
            )
            segmentFrames = 0
        }
        try file?.write(from: buffer)
        segmentFrames += AVAudioFramePosition(buffer.frameLength)
        totalFrames += AVAudioFramePosition(buffer.frameLength)
        try peaks.add(buffer)
        return segmentFrames >= segmentLimit ? try closeSegment() : nil
    }

    /// Releasing the `AVAudioFile` writes the segment's final length.
    func closeSegment() throws -> ClosedSegment? {
        guard file != nil else { return nil }
        file = nil
        let index = manifest.segments.count
        let seconds = Double(segmentFrames) / format.sampleRate
        let name = EntryFolder.segmentName(index)
        segmentFrames = 0
        guard seconds > 0 else {
            try? FileManager.default.removeItem(at: folder.segmentURL(index))
            return nil
        }
        manifest.segments.append(Manifest.Segment(file: name, seconds: seconds))
        manifest.seconds += seconds
        try folder.writeManifest(manifest)
        return ClosedSegment(index: index, file: name, seconds: seconds)
    }

    func setState(_ state: String) {
        manifest.state = state
        try? folder.writeManifest(manifest)
    }

    func drainPeaks() -> [Float] {
        peaks.drain()
    }

    func finishPeaks() throws {
        try peaks.flush()
        peaks.close()
    }

    /// Drops everything without closing the segment cleanly, for `discard`.
    func abandon() {
        file = nil
        peaks.close()
        try? FileManager.default.removeItem(at: folder.directory)
    }

    static func segmentSettings(sampleRate: Double) -> [String: Any] {
        [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ]
    }

    static func aacSettings(sampleRate: Double) -> [String: Any] {
        [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 1,
            AVEncoderBitRateKey: 64_000,
        ]
    }
}
