import AVFoundation
import OncesaidRecord

/// Follows the entry being recorded through the recorder's live audio tap.
final class LiveTranscription: LiveAudioConsumer {
    func liveAudio(_ buffer: AVAudioPCMBuffer, sampleTime: AVAudioFramePosition) {}

    func liveAudioEnded() {}
}
