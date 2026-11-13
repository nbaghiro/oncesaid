import AVFoundation
import CoreGraphics
import CoreVideo
import Foundation
import ImageIO

struct ClipFrameInput {
    let image: String
    let start: Double
}

/// Writes a 1080 by 1920 H.264 video of still caption cards over a range of the entry's audio.
/// Each card is drawn once into a pixel buffer and appended for every 1/30 s tick it covers, so
/// the file has a steady frame rate that Messages and Photos play without trouble.
final class VideoClipWriter {
    static let width = 1080
    static let height = 1920
    static let fps: Int32 = 30

    private let frames: [ClipFrameInput]
    private let progress: (Double) -> Void
    private let lock = NSLock()
    private var firstError: Error?

    private init(frames: [ClipFrameInput], progress: @escaping (Double) -> Void) {
        self.frames = frames
        self.progress = progress
    }

    static func write(
        audioFile: String,
        start: Double,
        end: Double,
        frames: [ClipFrameInput],
        output: String,
        progress: @escaping (Double) -> Void
    ) async throws -> (URL, Double) {
        guard !frames.isEmpty else {
            throw ClipError.noFrames
        }
        for (index, frame) in frames.enumerated() {
            let url = ClipFiles.url(frame.image)
            guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                  CGImageSourceGetCount(source) > 0
            else {
                throw ClipError.unreadableFrame(index)
            }
        }
        let sorted = frames.sorted { $0.start < $1.start }
        let (asset, range) = try await ClipFiles.source(audioFile, start: start, end: end)
        let url = try ClipFiles.prepareOutput(output, neededBytes: 40_000_000)

        let writer = VideoClipWriter(frames: sorted, progress: progress)
        do {
            try await writer.run(asset: asset, range: range, url: url)
        } catch {
            ClipFiles.removeQuietly(url)
            throw ClipError.from(error)
        }
        progress(1)
        return (url, await ClipFiles.duration(of: url))
    }

    private func record(_ error: Error?) {
        lock.withLock {
            if firstError == nil {
                firstError = error ?? ClipError.failed(nil)
            }
        }
    }

    private var hasFailed: Bool {
        lock.withLock { firstError != nil }
    }

    private func run(asset: AVURLAsset, range: CMTimeRange, url: URL) async throws {
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else {
            throw ClipError.unreadableAudio
        }

        let reader = try AVAssetReader(asset: asset)
        reader.timeRange = range
        let audioOutput = AVAssetReaderTrackOutput(
            track: track,
            outputSettings: [
                AVFormatIDKey: kAudioFormatLinearPCM,
                AVSampleRateKey: 44_100,
                AVNumberOfChannelsKey: 1,
                AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false,
                AVLinearPCMIsBigEndianKey: false,
                AVLinearPCMIsNonInterleaved: false,
            ]
        )
        audioOutput.alwaysCopiesSampleData = false
        guard reader.canAdd(audioOutput) else {
            throw ClipError.unreadableAudio
        }
        reader.add(audioOutput)

        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        writer.shouldOptimizeForNetworkUse = true

        let videoInput = AVAssetWriterInput(
            mediaType: .video,
            outputSettings: [
                AVVideoCodecKey: AVVideoCodecType.h264,
                AVVideoWidthKey: Self.width,
                AVVideoHeightKey: Self.height,
                AVVideoCompressionPropertiesKey: [
                    AVVideoAverageBitRateKey: 4_000_000,
                    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                    AVVideoExpectedSourceFrameRateKey: Int(Self.fps),
                    AVVideoMaxKeyFrameIntervalKey: Int(Self.fps),
                ],
            ]
        )
        videoInput.expectsMediaDataInRealTime = false
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(
            assetWriterInput: videoInput,
            sourcePixelBufferAttributes: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                kCVPixelBufferWidthKey as String: Self.width,
                kCVPixelBufferHeightKey as String: Self.height,
            ]
        )

        let audioInput = AVAssetWriterInput(
            mediaType: .audio,
            outputSettings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: 44_100,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 96_000,
            ]
        )
        audioInput.expectsMediaDataInRealTime = false

        guard writer.canAdd(videoInput), writer.canAdd(audioInput) else {
            throw ClipError.failed(writer.error)
        }
        writer.add(videoInput)
        writer.add(audioInput)

        guard reader.startReading() else {
            throw ClipError.from(reader.error ?? ClipError.unreadableAudio)
        }
        guard writer.startWriting() else {
            reader.cancelReading()
            throw ClipError.from(writer.error)
        }
        writer.startSession(atSourceTime: .zero)

        let duration = range.duration
        let totalFrames = max(1, Int64((duration.seconds * Double(Self.fps)).rounded(.up)))

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            let group = DispatchGroup()
            group.enter()
            group.enter()
            writeVideo(input: videoInput, adaptor: adaptor, totalFrames: totalFrames) {
                group.leave()
            }
            writeAudio(input: audioInput, output: audioOutput, reader: reader, offset: range.start) {
                group.leave()
            }
            group.notify(queue: .global(qos: .userInitiated)) {
                continuation.resume()
            }
        }

        if let error = lock.withLock({ firstError }) {
            reader.cancelReading()
            writer.cancelWriting()
            throw error
        }

        writer.endSession(atSourceTime: duration)
        await writer.finishWriting()
        guard writer.status == .completed else {
            throw ClipError.from(writer.error)
        }
    }

    private func writeVideo(
        input: AVAssetWriterInput,
        adaptor: AVAssetWriterInputPixelBufferAdaptor,
        totalFrames: Int64,
        done: @escaping () -> Void
    ) {
        let queue = DispatchQueue(label: "app.oncesaid.clip.video")
        var tick: Int64 = 0
        var still = -1
        var buffer: CVPixelBuffer?
        var reported = 0.0
        var finished = false

        func finish() {
            if !finished {
                finished = true
                input.markAsFinished()
                done()
            }
        }

        input.requestMediaDataWhenReady(on: queue) { [self] in
            while input.isReadyForMoreMediaData && !finished {
                if tick >= totalFrames || hasFailed {
                    finish()
                    return
                }
                let time = Double(tick) / Double(Self.fps)
                var next = max(still, 0)
                while next + 1 < frames.count && frames[next + 1].start <= time {
                    next += 1
                }
                if next != still || buffer == nil {
                    do {
                        buffer = try render(frames[next].image, index: next, pool: adaptor.pixelBufferPool)
                    } catch {
                        record(error)
                        finish()
                        return
                    }
                    still = next
                }
                guard let current = buffer,
                      adaptor.append(current, withPresentationTime: CMTime(value: tick, timescale: Self.fps))
                else {
                    record(ClipError.failed(nil))
                    finish()
                    return
                }
                tick += 1
                let fraction = Double(tick) / Double(totalFrames)
                if fraction - reported >= 0.02 {
                    reported = fraction
                    progress(min(fraction, 0.99))
                }
            }
        }
    }

    private func writeAudio(
        input: AVAssetWriterInput,
        output: AVAssetReaderTrackOutput,
        reader: AVAssetReader,
        offset: CMTime,
        done: @escaping () -> Void
    ) {
        let queue = DispatchQueue(label: "app.oncesaid.clip.audio")
        var finished = false

        func finish() {
            if !finished {
                finished = true
                input.markAsFinished()
                done()
            }
        }

        input.requestMediaDataWhenReady(on: queue) { [self] in
            while input.isReadyForMoreMediaData && !finished {
                if hasFailed {
                    finish()
                    return
                }
                guard let sample = output.copyNextSampleBuffer() else {
                    if reader.status == .failed {
                        record(reader.error ?? ClipError.unreadableAudio)
                    }
                    finish()
                    return
                }
                guard let shifted = Self.shift(sample, by: offset), input.append(shifted) else {
                    record(ClipError.failed(nil))
                    finish()
                    return
                }
            }
        }
    }

    /// Moves a sample buffer so the clip's audio starts at zero alongside the video.
    private static func shift(_ sample: CMSampleBuffer, by offset: CMTime) -> CMSampleBuffer? {
        var count: CMItemCount = 0
        CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count)
        var timings = [CMSampleTimingInfo](repeating: CMSampleTimingInfo(), count: count)
        CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: count, arrayToFill: &timings, entriesNeededOut: &count)
        for i in 0..<timings.count {
            timings[i].presentationTimeStamp = CMTimeSubtract(timings[i].presentationTimeStamp, offset)
            if timings[i].decodeTimeStamp.isValid {
                timings[i].decodeTimeStamp = CMTimeSubtract(timings[i].decodeTimeStamp, offset)
            }
        }
        var shifted: CMSampleBuffer?
        let status = CMSampleBufferCreateCopyWithNewTiming(
            allocator: kCFAllocatorDefault,
            sampleBuffer: sample,
            sampleTimingEntryCount: count,
            sampleTimingArray: &timings,
            sampleBufferOut: &shifted
        )
        return status == noErr ? shifted : nil
    }

    /// Draws a card into a fresh buffer, fitted inside the frame on the sheet colour in case the
    /// app rendered it at a different size.
    private func render(_ path: String, index: Int, pool: CVPixelBufferPool?) throws -> CVPixelBuffer {
        guard let source = CGImageSourceCreateWithURL(ClipFiles.url(path) as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else {
            throw ClipError.unreadableFrame(index)
        }
        var made: CVPixelBuffer?
        if let pool {
            CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &made)
        }
        if made == nil {
            CVPixelBufferCreate(
                kCFAllocatorDefault,
                Self.width,
                Self.height,
                kCVPixelFormatType_32BGRA,
                nil,
                &made
            )
        }
        guard let buffer = made else {
            throw ClipError.noSpace
        }

        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer),
            width: Self.width,
            height: Self.height,
            bitsPerComponent: 8,
            bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
            space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
                | CGBitmapInfo.byteOrder32Little.rawValue
        ) else {
            throw ClipError.failed(nil)
        }

        let frame = CGRect(x: 0, y: 0, width: Self.width, height: Self.height)
        context.setFillColor(red: 0xFB / 255, green: 0xFA / 255, blue: 0xF6 / 255, alpha: 1)
        context.fill(frame)
        let scale = min(frame.width / CGFloat(image.width), frame.height / CGFloat(image.height))
        let size = CGSize(width: CGFloat(image.width) * scale, height: CGFloat(image.height) * scale)
        context.interpolationQuality = .high
        context.draw(
            image,
            in: CGRect(
                x: (frame.width - size.width) / 2,
                y: (frame.height - size.height) / 2,
                width: size.width,
                height: size.height
            )
        )
        return buffer
    }
}
