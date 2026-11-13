#if DEBUG
import AVFoundation

/// Development builds only: makes speech without a microphone, so the simulator can exercise
/// file and live transcription. `speak` writes synthesized speech to a file, and `feed` plays a
/// file into a live transcription the way the recorder's tap would.
enum DevSpeech {
    private static let recorderFormat = AVAudioFormat(
        commonFormat: .pcmFormatFloat32, sampleRate: 44_100, channels: 1, interleaved: false)!

    static func speak(text: String, output: String) async throws -> Double {
        let url = URL(fileURLWithPath: output)
        try? FileManager.default.removeItem(at: url)
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(), withIntermediateDirectories: true)

        let synthesizer = AVSpeechSynthesizer()
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
        var file: AVAudioFile?
        var failure: Error?

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            var finished = false
            synthesizer.write(utterance) { buffer in
                guard !finished else {
                    return
                }
                guard let pcm = buffer as? AVAudioPCMBuffer, pcm.frameLength > 0 else {
                    finished = true
                    continuation.resume()
                    return
                }
                do {
                    if file == nil {
                        file = try AVAudioFile(
                            forWriting: url,
                            settings: pcm.format.settings,
                            commonFormat: pcm.format.commonFormat,
                            interleaved: pcm.format.isInterleaved)
                    }
                    try file?.write(from: pcm)
                } catch {
                    failure = error
                }
            }
        }
        if let failure {
            throw failure
        }
        guard let written = file else {
            throw DevSpeechError.noSpeech
        }
        return Double(written.length) / written.processingFormat.sampleRate
    }

    /// Sends the file as 44.1 kHz mono buffers of 0.1 seconds, at `speed` times real time, then
    /// ends the tap as `Recorder.stop` would.
    static func feed(path: String, into live: LiveTranscription, speed: Double) async throws {
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        guard let converter = AVAudioConverter(from: file.processingFormat, to: recorderFormat)
        else {
            throw DevSpeechError.noSpeech
        }
        let chunk: AVAudioFrameCount = 4410
        var sampleTime: AVAudioFramePosition = 0
        var done = false

        while !done {
            guard let output = AVAudioPCMBuffer(pcmFormat: recorderFormat, frameCapacity: chunk)
            else {
                break
            }
            var error: NSError?
            let status = converter.convert(to: output, error: &error) { frames, inputStatus in
                let remaining = file.length - file.framePosition
                guard remaining > 0,
                    let source = AVAudioPCMBuffer(
                        pcmFormat: file.processingFormat,
                        frameCapacity: min(frames, AVAudioFrameCount(remaining))),
                    (try? file.read(into: source)) != nil
                else {
                    inputStatus.pointee = .endOfStream
                    return nil
                }
                inputStatus.pointee = .haveData
                return source
            }
            if status == .error {
                throw error ?? DevSpeechError.noSpeech
            }
            done = status == .endOfStream || output.frameLength == 0
            if output.frameLength > 0 {
                live.liveAudio(output, sampleTime: sampleTime)
                sampleTime += AVAudioFramePosition(output.frameLength)
                let seconds = Double(output.frameLength) / recorderFormat.sampleRate
                try await Task.sleep(for: .seconds(seconds / max(speed, 0.1)))
            }
        }
        live.liveAudioEnded()
    }
}

enum DevSpeechError: LocalizedError {
    case noSpeech

    var errorDescription: String? {
        "No speech audio was produced."
    }
}
#endif
