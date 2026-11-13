import AVFoundation

/// Receives the microphone audio that is being written to the entry, in the file's own timeline,
/// so the transcriber can follow along without the audio crossing the JavaScript bridge.
public protocol LiveAudioConsumer: AnyObject {
    /// `sampleTime` counts frames from the start of the entry's audio file, excluding paused time.
    func liveAudio(_ buffer: AVAudioPCMBuffer, sampleTime: AVAudioFramePosition)
    func liveAudioEnded()
}

/// One consumer at a time: the live transcription for the entry being recorded.
public enum LiveAudioTap {
    private static let lock = NSLock()
    private static weak var consumer: LiveAudioConsumer?

    public static func attach(_ newConsumer: LiveAudioConsumer) {
        lock.withLock { consumer = newConsumer }
    }

    public static func detach(_ oldConsumer: LiveAudioConsumer) {
        lock.withLock {
            if consumer === oldConsumer {
                consumer = nil
            }
        }
    }

    /// Called by the recorder on its audio thread for every buffer it writes.
    static func send(_ buffer: AVAudioPCMBuffer, sampleTime: AVAudioFramePosition) {
        let current = lock.withLock { consumer }
        current?.liveAudio(buffer, sampleTime: sampleTime)
    }

    static func end() {
        let current = lock.withLock { consumer }
        current?.liveAudioEnded()
    }
}
