import AVFoundation
import Foundation

/// Copies a range of the entry's AAC audio into an `.m4a` without re-encoding.
enum AudioTrimmer {
    static func trim(
        audioFile: String,
        start: Double,
        end: Double,
        output: String,
        progress: @escaping @Sendable (Double) -> Void
    ) async throws -> (URL, Double) {
        let (asset, range) = try await ClipFiles.source(audioFile, start: start, end: end)
        // 64 kbps AAC is 8 KB a second; a generous margin covers the container.
        let url = try ClipFiles.prepareOutput(output, neededBytes: 2_000_000)

        guard let session = AVAssetExportSession(
            asset: asset,
            presetName: AVAssetExportPresetPassthrough
        ) else {
            throw ClipError.unreadableAudio
        }
        session.timeRange = range

        let watcher = Task {
            for await state in session.states(updateInterval: 0.25) {
                if case .exporting(let exportProgress) = state {
                    progress(exportProgress.fractionCompleted)
                }
            }
        }
        defer { watcher.cancel() }

        do {
            try await session.export(to: url, as: .m4a)
        } catch {
            ClipFiles.removeQuietly(url)
            throw ClipError.from(error)
        }
        progress(1)
        return (url, await ClipFiles.duration(of: url))
    }
}
