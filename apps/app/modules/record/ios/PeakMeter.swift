import AVFoundation

/// Turns audio into the pen line's peaks: the loudest sample in each 20 ms, mapped from -50 dBFS
/// to 0 dBFS onto 0 to 1, appended to `peaks.bin` as one byte each as soon as it is made.
final class PeakMeter {
    static let floorDecibels: Float = -50

    private let windowFrames: Int
    private let handle: FileHandle
    private var windowPeak: Float = 0
    private var windowFilled = 0
    private var pending: [Float] = []

    init(file: URL, sampleRate: Double) throws {
        windowFrames = Int(sampleRate / EntryFolder.peaksPerSecond)
        if !FileManager.default.fileExists(atPath: file.path) {
            FileManager.default.createFile(atPath: file.path, contents: nil)
        }
        handle = try FileHandle(forWritingTo: file)
        try handle.seekToEnd()
    }

    static func value(ofPeak peak: Float) -> Float {
        guard peak > 0 else { return 0 }
        let decibels = 20 * log10(peak)
        return min(max((decibels - floorDecibels) / -floorDecibels, 0), 1)
    }

    /// Reads the first channel of a float buffer.
    func add(_ buffer: AVAudioPCMBuffer) throws {
        guard let samples = buffer.floatChannelData?[0] else { return }
        var bytes: [UInt8] = []
        for index in 0..<Int(buffer.frameLength) {
            windowPeak = max(windowPeak, abs(samples[index]))
            windowFilled += 1
            if windowFilled == windowFrames {
                bytes.append(emitWindow())
            }
        }
        if !bytes.isEmpty {
            try handle.write(contentsOf: bytes)
        }
    }

    /// Writes the last partial window, so a stop between windows still has a peak for its tail.
    func flush() throws {
        guard windowFilled > 0 else { return }
        try handle.write(contentsOf: [emitWindow()])
    }

    /// The peaks made since the last call, as 0 to 1.
    func drain() -> [Float] {
        defer { pending.removeAll(keepingCapacity: true) }
        return pending
    }

    func close() {
        try? handle.close()
    }

    private func emitWindow() -> UInt8 {
        let value = Self.value(ofPeak: windowPeak)
        pending.append(value)
        windowPeak = 0
        windowFilled = 0
        return UInt8((value * 255).rounded())
    }
}
