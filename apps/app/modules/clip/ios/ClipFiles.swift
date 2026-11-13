import AVFoundation
import Foundation

enum ClipFiles {
    /// Clips are a moment, never a whole entry. `clipRange` in core keeps them to 30 seconds;
    /// the small allowance covers rounding to word boundaries.
    static let maxSeconds = 30.0
    static let tolerance = 0.05

    /// The contract passes absolute paths, but a `file://` URI is accepted too.
    static func url(_ path: String) -> URL {
        if path.hasPrefix("file://"), let url = URL(string: path) {
            return url
        }
        return URL(fileURLWithPath: path)
    }

    /// Opens the source and clamps the range to its duration.
    static func source(_ path: String, start: Double, end: Double) async throws -> (
        AVURLAsset, CMTimeRange
    ) {
        let url = url(path)
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw ClipError.missingAudio
        }
        let asset = AVURLAsset(url: url)
        let duration: CMTime
        let tracks: [AVAssetTrack]
        do {
            duration = try await asset.load(.duration)
            tracks = try await asset.loadTracks(withMediaType: .audio)
        } catch {
            throw ClipError.unreadableAudio
        }
        guard !tracks.isEmpty, duration.isNumeric else {
            throw ClipError.unreadableAudio
        }
        let total = duration.seconds
        let from = max(0, start)
        let to = min(end, total)
        guard start.isFinite, end.isFinite, from < total, to - from > 0.01 else {
            throw ClipError.badRange
        }
        guard to - from <= maxSeconds + tolerance else {
            throw ClipError.tooLong(maxSeconds)
        }
        let range = CMTimeRange(
            start: CMTime(seconds: from, preferredTimescale: 44_100),
            end: CMTime(seconds: to, preferredTimescale: 44_100)
        )
        return (asset, range)
    }

    /// Makes the folder, removes an older file at the same path and checks there's room.
    static func prepareOutput(_ path: String, neededBytes: Int64) throws -> URL {
        let url = url(path)
        let manager = FileManager.default
        do {
            try manager.createDirectory(
                at: url.deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
            if manager.fileExists(atPath: url.path) {
                try manager.removeItem(at: url)
            }
        } catch {
            throw ClipError.from(error)
        }
        let values = try? url.deletingLastPathComponent()
            .resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        if let free = values?.volumeAvailableCapacityForImportantUsage, free < neededBytes {
            throw ClipError.noSpace
        }
        return url
    }

    static func removeQuietly(_ url: URL) {
        try? FileManager.default.removeItem(at: url)
    }

    static func duration(of url: URL) async -> Double {
        let duration = try? await AVURLAsset(url: url).load(.duration)
        return duration?.seconds ?? 0
    }
}
