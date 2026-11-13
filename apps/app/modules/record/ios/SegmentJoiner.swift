import AVFoundation

/// Joins closed `.m4a` segments into one `.m4a`.
///
/// Several segments are decoded in order and encoded once more as one AAC stream. A passthrough
/// join keeps each segment's encoder priming behind an edit list: AVPlayer honours it, but
/// `AVAudioFile` doesn't, and reads about 67 ms of silence at every join, so word times from
/// a file transcription would drift by seconds over a long entry. A single segment is copied.
enum SegmentJoiner {
    /// The joined file must match the segments it was made from to within this many seconds.
    static let tolerance = 0.1

    private static let pcmSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: Take.sampleRate,
        AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 32,
        AVLinearPCMIsFloatKey: true,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false,
    ]

    /// Segments that can't be read (the one open when the app was killed has no index yet) are
    /// skipped. Returns the joined duration in seconds.
    static func join(_ segments: [URL], into output: URL) async throws -> Double {
        var readable: [(url: URL, asset: AVURLAsset, track: AVAssetTrack, duration: CMTime)] = []
        for url in segments {
            if let found = await read(url) {
                readable.append((url, found.asset, found.track, found.duration))
            }
        }
        let total = readable.reduce(CMTime.zero) { CMTimeAdd($0, $1.duration) }
        guard total.seconds > 0 else { throw RecordFailure.empty }

        let fileManager = FileManager.default
        try? fileManager.removeItem(at: output)
        if readable.count == 1 {
            try fileManager.copyItem(at: readable[0].url, to: output)
        } else {
            let composition = AVMutableComposition()
            guard
                let track = composition.addMutableTrack(
                    withMediaType: .audio,
                    preferredTrackID: kCMPersistentTrackID_Invalid
                )
            else {
                throw RecordFailure("This entry couldn't be put together.")
            }
            var cursor = CMTime.zero
            for segment in readable {
                try track.insertTimeRange(
                    CMTimeRange(start: .zero, duration: segment.duration),
                    of: segment.track,
                    at: cursor
                )
                cursor = CMTimeAdd(cursor, segment.duration)
            }
            // The composition refers to the segment assets without retaining them.
            defer { withExtendedLifetime(readable) {} }
            do {
                try await encode(composition, track: track, to: output)
            } catch {
                try? fileManager.removeItem(at: output)
                throw error
            }
        }

        let joined = try await AVURLAsset(url: output).load(.duration).seconds
        guard abs(joined - total.seconds) <= tolerance else {
            try? fileManager.removeItem(at: output)
            throw RecordFailure("The saved audio came out the wrong length.")
        }
        return joined
    }

    private static func read(_ url: URL) async -> (asset: AVURLAsset, track: AVAssetTrack, duration: CMTime)? {
        let asset = AVURLAsset(url: url)
        guard
            let (isReadable, duration) = try? await asset.load(.isReadable, .duration),
            isReadable,
            duration.isNumeric,
            duration.seconds > 0,
            let track = try? await asset.loadTracks(withMediaType: .audio).first
        else {
            return nil
        }
        return (asset, track, duration)
    }

    private static func encode(_ asset: AVAsset, track: AVAssetTrack, to output: URL) async throws {
        let failed = RecordFailure("This entry couldn't be put together.")
        let reader = try AVAssetReader(asset: asset)
        let source = AVAssetReaderAudioMixOutput(audioTracks: [track], audioSettings: pcmSettings)
        source.alwaysCopiesSampleData = false
        guard reader.canAdd(source) else { throw failed }
        reader.add(source)

        let writer = try AVAssetWriter(outputURL: output, fileType: .m4a)
        let input = AVAssetWriterInput(
            mediaType: .audio,
            outputSettings: Take.aacSettings(sampleRate: Take.sampleRate)
        )
        input.expectsMediaDataInRealTime = false
        guard writer.canAdd(input) else { throw failed }
        writer.add(input)

        guard reader.startReading(), writer.startWriting() else {
            reader.cancelReading()
            writer.cancelWriting()
            throw failed
        }
        writer.startSession(atSourceTime: .zero)

        let queue = DispatchQueue(label: "app.oncesaid.record.join")
        // Touched only on `queue` from here until the continuation resumes.
        nonisolated(unsafe) let pump = (reader: reader, source: source, input: input)
        let copied: Bool = await withCheckedContinuation { continuation in
            var done = false
            pump.input.requestMediaDataWhenReady(on: queue) {
                while !done, pump.input.isReadyForMoreMediaData {
                    if let sample = pump.source.copyNextSampleBuffer() {
                        if !pump.input.append(sample) {
                            done = true
                            pump.reader.cancelReading()
                            continuation.resume(returning: false)
                        }
                    } else {
                        done = true
                        pump.input.markAsFinished()
                        continuation.resume(returning: pump.reader.status == .completed)
                    }
                }
            }
        }
        guard copied else {
            writer.cancelWriting()
            throw failed
        }
        await writer.finishWriting()
        guard writer.status == .completed else { throw failed }
    }
}
