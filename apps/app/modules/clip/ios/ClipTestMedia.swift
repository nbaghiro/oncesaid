#if DEBUG
import AVFoundation
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Development builds only: a tone track and numbered cards, so the clip harness runs on a
/// simulator without recordings or rendered share cards.
enum ClipTestMedia {
    static func make(directory: String, seconds: Double, cards: Int) throws -> (String, [String]) {
        let folder = ClipFiles.url(directory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

        let audio = folder.appendingPathComponent("tones.m4a")
        try? FileManager.default.removeItem(at: audio)
        try writeTones(to: audio, seconds: seconds)

        var images: [String] = []
        for index in 0..<max(1, cards) {
            let url = folder.appendingPathComponent(String(format: "card-%02d.png", index))
            try writeCard(to: url, number: index + 1)
            images.append(url.path)
        }
        return (audio.path, images)
    }

    /// A different pitch every second, so a trimmed range can be checked by ear.
    private static func writeTones(to url: URL, seconds: Double) throws {
        let rate = 44_100.0
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else {
            throw ClipError.failed(nil)
        }
        let file = try AVAudioFile(
            forWriting: url,
            settings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: rate,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 64_000,
            ]
        )
        let chunk: AVAudioFrameCount = 4410
        let total = AVAudioFramePosition(seconds * rate)
        var position: AVAudioFramePosition = 0
        while position < total {
            let count = AVAudioFrameCount(min(AVAudioFramePosition(chunk), total - position))
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count),
                  let samples = buffer.floatChannelData?[0]
            else {
                throw ClipError.failed(nil)
            }
            buffer.frameLength = count
            for i in 0..<Int(count) {
                let t = Double(position + AVAudioFramePosition(i)) / rate
                let pitch = 220.0 * pow(2.0, Double(Int(t) % 12) / 12.0)
                samples[i] = Float(0.3 * sin(2 * Double.pi * pitch * t))
            }
            try file.write(from: buffer)
            position += AVAudioFramePosition(count)
        }
    }

    private static func writeCard(to url: URL, number: Int) throws {
        let width = VideoClipWriter.width
        let height = VideoClipWriter.height
        guard let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else {
            throw ClipError.failed(nil)
        }
        context.setFillColor(red: 0xFB / 255, green: 0xFA / 255, blue: 0xF6 / 255, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.setStrokeColor(red: 0x23 / 255, green: 0x26 / 255, blue: 0x2D / 255, alpha: 1)
        context.setLineWidth(12)
        context.stroke(CGRect(x: 90, y: 360, width: width - 180, height: height - 720))

        let font = CTFontCreateWithName("Helvetica-Bold" as CFString, 220, nil)
        let text = NSAttributedString(
            string: "Card \(number)",
            attributes: [
                NSAttributedString.Key(kCTFontAttributeName as String): font,
                NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(
                    red: 0xC4 / 255, green: 0x3D / 255, blue: 0x22 / 255, alpha: 1
                ),
            ]
        )
        let line = CTLineCreateWithAttributedString(text)
        let bounds = CTLineGetBoundsWithOptions(line, [])
        context.textPosition = CGPoint(
            x: (CGFloat(width) - bounds.width) / 2,
            y: (CGFloat(height) - bounds.height) / 2
        )
        CTLineDraw(line, context)

        guard let image = context.makeImage(),
              let destination = CGImageDestinationCreateWithURL(
                  url as CFURL,
                  UTType.png.identifier as CFString,
                  1,
                  nil
              )
        else {
            throw ClipError.failed(nil)
        }
        CGImageDestinationAddImage(destination, image, nil)
        guard CGImageDestinationFinalize(destination) else {
            throw ClipError.failed(nil)
        }
    }
}
#endif
