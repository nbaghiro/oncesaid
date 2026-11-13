import AVFoundation
import CoreMedia
import OncesaidRecord
import Speech

/// Follows the entry being recorded through the recorder's live audio tap. Buffers arrive on the
/// recorder's audio thread, are converted to the analyzer's format and stamped with their place
/// in the entry's file timeline, so word times line up with the audio even across pauses.
final class LiveTranscription: LiveAudioConsumer, @unchecked Sendable {
    let locale: Locale

    private let analyzer: SpeechAnalyzer
    private let transcriber: SpeechTranscriber
    private let format: AVAudioFormat
    private let input: AsyncStream<AnalyzerInput>.Continuation
    private let onVolatile: (String) -> Void
    private let onFinal: ([SpokenWord]) -> Void
    private var results: Task<Void, Never>?

    private let lock = NSLock()
    private var words: [SpokenWord] = []
    private var failure: Error?
    private var ended = false
    private var receivedAudio = false
    private var converter: AVAudioConverter?
    private var expectedSample: AVAudioFramePosition?
    private var outputCursor: AVAudioFramePosition = 0

    private init(
        locale: Locale,
        analyzer: SpeechAnalyzer,
        transcriber: SpeechTranscriber,
        format: AVAudioFormat,
        input: AsyncStream<AnalyzerInput>.Continuation,
        onVolatile: @escaping (String) -> Void,
        onFinal: @escaping ([SpokenWord]) -> Void
    ) {
        self.locale = locale
        self.analyzer = analyzer
        self.transcriber = transcriber
        self.format = format
        self.input = input
        self.onVolatile = onVolatile
        self.onFinal = onFinal
    }

    static func start(
        locale: Locale,
        onVolatile: @escaping (String) -> Void,
        onFinal: @escaping ([SpokenWord]) -> Void
    ) async throws -> LiveTranscription {
        let transcriber = TranscriberLocale.makeTranscriber(locale, volatile: true)
        let modules: [any SpeechModule] = [transcriber]
        let natural = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: modules)
        let fallback = await transcriber.availableCompatibleAudioFormats.first
        guard let format = natural ?? fallback else {
            throw TranscribeError.noAudioFormat()
        }

        let analyzer = SpeechAnalyzer(modules: modules)
        let (stream, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        let live = LiveTranscription(
            locale: locale,
            analyzer: analyzer,
            transcriber: transcriber,
            format: format,
            input: input,
            onVolatile: onVolatile,
            onFinal: onFinal
        )
        live.results = Task { await live.collect() }

        do {
            try await analyzer.prepareToAnalyze(in: format)
            try await analyzer.start(inputSequence: stream)
        } catch {
            input.finish()
            await analyzer.cancelAndFinishNow()
            live.results?.cancel()
            throw TranscribeError.failed(error)
        }
        LiveAudioTap.attach(live)
        return live
    }

    func liveAudio(_ buffer: AVAudioPCMBuffer, sampleTime: AVAudioFramePosition) {
        lock.lock()
        defer { lock.unlock() }
        guard !ended, buffer.frameLength > 0 else {
            return
        }

        let inputRate = buffer.format.sampleRate
        if expectedSample != sampleTime {
            outputCursor = AVAudioFramePosition(
                (Double(sampleTime) * format.sampleRate / inputRate).rounded()
            )
            converter?.reset()
        }
        expectedSample = sampleTime + AVAudioFramePosition(buffer.frameLength)

        guard let converted = convert(buffer) else {
            return
        }
        let start = CMTime(value: outputCursor, timescale: CMTimeScale(format.sampleRate))
        outputCursor += AVAudioFramePosition(converted.frameLength)
        receivedAudio = true
        input.yield(AnalyzerInput(buffer: converted, bufferStartTime: start))
    }

    func liveAudioEnded() {
        lock.withLock { ended = true }
        input.finish()
    }

    /// Waits for the recorder to end the tap (briefly, in case it never does), lets the analyzer
    /// finish everything it was given, and returns every final word.
    func finish() async throws -> [SpokenWord] {
        var waited = 0
        while waited < 100, !lock.withLock({ ended }) {
            try? await Task.sleep(for: .milliseconds(50))
            waited += 1
        }
        LiveAudioTap.detach(self)
        liveAudioEnded()

        if lock.withLock({ receivedAudio }) {
            do {
                try await analyzer.finalizeAndFinishThroughEndOfInput()
            } catch {
                lock.withLock { failure = failure ?? error }
            }
        } else {
            await analyzer.cancelAndFinishNow()
        }
        await results?.value

        let (collected, failed) = lock.withLock { (words, failure) }
        if let failed {
            throw TranscribeError.failed(failed)
        }
        return collected
    }

    func cancel() async {
        LiveAudioTap.detach(self)
        liveAudioEnded()
        await analyzer.cancelAndFinishNow()
        results?.cancel()
    }

    private func collect() async {
        do {
            for try await result in transcriber.results {
                if result.isFinal {
                    let incoming = TranscriptWords.words(from: result.text)
                    lock.withLock { TranscriptWords.append(incoming, to: &words) }
                    if !incoming.isEmpty {
                        onFinal(incoming)
                    }
                    onVolatile("")
                } else {
                    let text = String(result.text.characters)
                    onVolatile(text.trimmingCharacters(in: .whitespacesAndNewlines))
                }
            }
        } catch is CancellationError {
            return
        } catch {
            lock.withLock { failure = failure ?? error }
        }
    }

    /// Called with the lock held. Returns a buffer the analyzer can keep.
    private func convert(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        if buffer.format == format {
            return copy(buffer)
        }
        if converter?.inputFormat != buffer.format {
            converter = AVAudioConverter(from: buffer.format, to: format)
        }
        guard let converter else {
            return nil
        }
        let ratio = format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 64
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
            return nil
        }
        var supplied = false
        var error: NSError?
        let status = converter.convert(to: output, error: &error) { _, inputStatus in
            if supplied {
                inputStatus.pointee = .noDataNow
                return nil
            }
            supplied = true
            inputStatus.pointee = .haveData
            return buffer
        }
        guard status != .error, output.frameLength > 0 else {
            return nil
        }
        return output
    }

    private func copy(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard
            let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength)
        else {
            return nil
        }
        copy.frameLength = buffer.frameLength
        let source = UnsafeMutableAudioBufferListPointer(
            UnsafeMutablePointer(mutating: buffer.audioBufferList))
        let target = UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
        for (from, to) in zip(source, target) {
            if let data = from.mData, let destination = to.mData {
                memcpy(destination, data, Int(min(from.mDataByteSize, to.mDataByteSize)))
            }
        }
        return copy
    }
}
