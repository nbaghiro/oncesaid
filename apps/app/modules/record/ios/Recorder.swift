import AVFoundation
import CallKit

/// Drives the microphone, the audio session and the entry being recorded. Every piece of mutable
/// state lives on `queue`; the engine's tap only converts audio and hands it over.
final class Recorder: @unchecked Sendable {
    enum State: String {
        case idle, recording, paused, stopping
    }

    struct StartRequest {
        let entryId: String
        let directory: String
        let startedAt: Int64
        let maxSeconds: Double
        let noticeSeconds: Double
    }

    typealias Emit = (String, [String: Any]) -> Void

    /// Room for a full 30 minute entry's PCM segments (about 160 MB) and its joined AAC.
    static let minimumFreeBytes: Int64 = 250_000_000
    private static let tickSeconds = 0.1
    /// With no audio for this long while recording, the input was taken away without notice.
    private static let stallSeconds = 1.5

    var emit: Emit = { _, _ in }

    private let queue = DispatchQueue(label: "app.oncesaid.record", qos: .userInitiated)
    private let format = AVAudioFormat(standardFormatWithSampleRate: Take.sampleRate, channels: 1)!
    private let callObserver = CXCallObserver()
    private var engine = AVAudioEngine()
    private var engineNeedsRebuild = false
    private var state = State.idle
    private var take: Take?
    private var stopTask: Task<[String: Any], Error>?
    private var lastStopped: [String: Any]?
    private var timer: DispatchSourceTimer?
    private var ticks = 0
    private var lastAudioAt: TimeInterval = 0
    private var observers: [NSObjectProtocol] = []

    init() {
        observe()
    }

    deinit {
        observers.forEach(NotificationCenter.default.removeObserver)
    }

    // MARK: - Permission

    static func permission() -> String {
        switch AVAudioApplication.shared.recordPermission {
        case .granted: "granted"
        case .denied: "denied"
        default: "undetermined"
        }
    }

    static func requestPermission() async -> String {
        if AVAudioApplication.shared.recordPermission == .undetermined {
            _ = await AVAudioApplication.requestRecordPermission()
        }
        return permission()
    }

    // MARK: - Controls

    func start(_ request: StartRequest) throws {
        try queue.sync {
            guard state == .idle else { throw RecordFailure.busy }
            guard AVAudioApplication.shared.recordPermission == .granted else {
                throw RecordFailure.notAllowed
            }
            guard request.maxSeconds > 0, request.noticeSeconds <= request.maxSeconds else {
                throw RecordFailure("The recording limits don't make sense.")
            }
            let folder = EntryFolder(path: request.directory)
            guard folder.readManifest() == nil else { throw RecordFailure.exists }
            guard EntryFolder.freeBytes(near: folder.directory) >= Self.minimumFreeBytes else {
                throw RecordFailure.lowSpace
            }

            let take: Take
            do {
                take = try Take(
                    entryId: request.entryId,
                    folder: folder,
                    startedAt: request.startedAt,
                    format: format,
                    maxSeconds: request.maxSeconds,
                    noticeSeconds: request.noticeSeconds
                )
            } catch {
                throw RecordFailure("Oncesaid couldn't make a place for this entry on your iPhone.")
            }
            do {
                try activateSession()
                try startEngine()
            } catch {
                take.abandon()
                deactivateSession()
                throw error
            }
            self.take = take
            lastStopped = nil
            startTimer()
            setState(.recording)
        }
    }

    func pause() throws {
        try queue.sync {
            guard state == .recording else { throw RecordFailure.notRecording }
            hold()
        }
    }

    func resume() throws {
        try queue.sync {
            guard state == .paused, let take else { throw RecordFailure.notPaused }
            let needed = Self.minimumFreeBytes - Int64(take.seconds * 88_200)
            guard EntryFolder.freeBytes(near: take.folder.directory) >= max(needed, 20_000_000) else {
                throw RecordFailure.lowSpace
            }
            try activateSession()
            try startEngine()
            take.setState("recording")
            startTimer()
            setState(.recording)
        }
    }

    func stop() async throws -> [String: Any] {
        let task: Task<[String: Any], Error> = try queue.sync {
            if let stopTask { return stopTask }
            if state == .idle, let lastStopped {
                self.lastStopped = nil
                return Task { lastStopped }
            }
            guard take != nil else { throw RecordFailure.notRecording }
            return beginStop(endedBy: "user")
        }
        return try await task.value
    }

    func discard() throws {
        try queue.sync {
            guard let take else { return }
            guard state != .stopping else { throw RecordFailure.stopping }
            stopEngine()
            stopTimer()
            LiveAudioTap.end()
            take.abandon()
            self.take = nil
            setState(.idle)
            deactivateSession()
        }
    }

    func status() -> [String: Any] {
        queue.sync {
            var status: [String: Any] = ["state": state.rawValue, "elapsed": take?.seconds ?? 0]
            if let take {
                status["entryId"] = take.entryId
            }
            return status
        }
    }

    // MARK: - Recovery

    func findUnfinished(root: String) -> [[String: Any]] {
        let active = queue.sync { take?.folder.directory.standardizedFileURL.path }
        let rootURL = URL(fileURLWithPath: root, isDirectory: true)
        let names = (try? FileManager.default.contentsOfDirectory(atPath: rootURL.path)) ?? []
        return names
            .map { EntryFolder(directory: rootURL.appendingPathComponent($0, isDirectory: true)) }
            .filter { $0.directory.standardizedFileURL.path != active }
            .compactMap { folder -> (EntryFolder, Manifest)? in
                guard let manifest = folder.readManifest(), manifest.isUnfinished else { return nil }
                return (folder, manifest)
            }
            .sorted { $0.1.startedAt < $1.1.startedAt }
            .map { folder, manifest in
                [
                    "entryId": manifest.entryId,
                    "directory": folder.directory.path,
                    "startedAt": Double(manifest.startedAt),
                    "duration": manifest.seconds,
                    "segments": manifest.segments.count,
                ]
            }
    }

    func finishUnfinished(directory: String) async throws -> [String: Any] {
        let folder = EntryFolder(path: directory)
        let active = queue.sync { take?.folder.directory.standardizedFileURL.path }
        guard folder.directory.standardizedFileURL.path != active else { throw RecordFailure.busy }
        guard let manifest = folder.readManifest() else {
            throw RecordFailure("This folder doesn't hold a recording.")
        }

        if manifest.state == "finished",
            FileManager.default.fileExists(atPath: folder.audioURL.path)
        {
            return Self.recording(folder: folder, manifest: manifest, duration: manifest.seconds, endedBy: "recovered")
        }
        let background = BackgroundTime("Finishing an entry")
        defer { background.end() }
        do {
            let duration = try await folder.finish()
            return Self.recording(folder: folder, manifest: manifest, duration: duration, endedBy: "recovered")
        } catch {
            // Only a folder with nothing readable is given up on; anything else is tried again
            // on the next launch.
            let failure = error as? RecordFailure
            if failure == RecordFailure.lowSpace { throw RecordFailure.lowSpace }
            guard failure == RecordFailure.empty else { throw RecordFailure.notSaved }
            folder.markFailed()
            throw RecordFailure.nothingSaved
        }
    }

    // MARK: - Stopping

    /// Runs on `queue`. Closes everything synchronously, then joins the segments off the queue.
    @discardableResult
    private func beginStop(endedBy: String) -> Task<[String: Any], Error> {
        let take = self.take!
        let background = BackgroundTime("Saving an entry")
        stopEngine()
        stopTimer()
        if let closed = try? take.closeSegment() {
            emitSegment(closed)
        }
        try? take.finishPeaks()
        take.setState("paused")
        LiveAudioTap.end()
        setState(.stopping)
        if endedBy == "limit" {
            emit("limit", ["kind": "reached", "seconds": take.seconds])
        }

        let task = Task { [self] () throws -> [String: Any] in
            defer { background.end() }
            do {
                let duration = try await take.folder.finish()
                let manifest = take.folder.readManifest()
                    ?? Manifest(entryId: take.entryId, startedAt: take.startedAt, state: "finished", segments: [], seconds: duration)
                let recording = Self.recording(folder: take.folder, manifest: manifest, duration: duration, endedBy: endedBy)
                queue.sync { finishStop(recording, rememberForStop: endedBy == "limit") }
                return recording
            } catch {
                let failure = (error as? RecordFailure) == RecordFailure.lowSpace
                    ? RecordFailure.lowSpaceToFinish : RecordFailure.notSaved
                queue.sync {
                    self.take = nil
                    stopTask = nil
                    setState(.idle)
                    deactivateSession()
                    // JavaScript doesn't call stop() when the cap ends the entry, so it learns
                    // of the failure here.
                    emit("stopFailed", ["entryId": take.entryId, "message": failure.message])
                }
                throw failure
            }
        }
        stopTask = task
        return task
    }

    private func finishStop(_ recording: [String: Any], rememberForStop: Bool) {
        take = nil
        stopTask = nil
        if rememberForStop {
            lastStopped = recording
        }
        setState(.idle)
        deactivateSession()
        emit("stopped", recording)
    }

    private static func recording(
        folder: EntryFolder,
        manifest: Manifest,
        duration: Double,
        endedBy: String
    ) -> [String: Any] {
        [
            "entryId": manifest.entryId,
            "audioFile": folder.audioURL.path,
            "peaksFile": folder.peaksURL.path,
            "duration": duration,
            "startedAt": Double(manifest.startedAt),
            "endedBy": endedBy,
        ]
    }

    // MARK: - Audio

    private func startEngine() throws {
        if engineNeedsRebuild {
            engine = AVAudioEngine()
            engineNeedsRebuild = false
        }
        let input = engine.inputNode
        input.removeTap(onBus: 0)
        let inputFormat = input.outputFormat(forBus: 0)
        guard inputFormat.sampleRate > 0, inputFormat.channelCount > 0 else {
            throw RecordFailure.noMicrophone
        }

        let target = format
        var converter: AVAudioConverter?
        input.installTap(onBus: 0, bufferSize: 4096, format: inputFormat) { [weak self] buffer, _ in
            if converter == nil || converter?.inputFormat != buffer.format {
                converter = AVAudioConverter(from: buffer.format, to: target)
                converter?.downmix = true
            }
            guard let converter, let converted = Self.convert(buffer, with: converter, to: target) else {
                return
            }
            self?.queue.async { self?.process(converted) }
        }
        engine.prepare()
        do {
            try engine.start()
        } catch {
            input.removeTap(onBus: 0)
            throw RecordFailure.micInUse
        }
        lastAudioAt = ProcessInfo.processInfo.systemUptime
    }

    private func stopEngine() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }

    private static func convert(
        _ buffer: AVAudioPCMBuffer,
        with converter: AVAudioConverter,
        to format: AVAudioFormat
    ) -> AVAudioPCMBuffer? {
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
        guard status != .error, output.frameLength > 0 else { return nil }
        return output
    }

    /// Runs on `queue` for every converted buffer.
    private func process(_ buffer: AVAudioPCMBuffer) {
        guard state == .recording, let take else { return }
        lastAudioAt = ProcessInfo.processInfo.systemUptime
        let remaining = take.remainingFrames
        guard remaining > 0 else { return }
        if AVAudioFramePosition(buffer.frameLength) > remaining {
            buffer.frameLength = AVAudioFrameCount(remaining)
        }

        let sampleTime = take.totalFrames
        do {
            if let closed = try take.write(buffer) {
                emitSegment(closed)
            }
        } catch {
            hold(reason: "storage", canResume: false)
            return
        }
        LiveAudioTap.send(buffer, sampleTime: sampleTime)

        if !take.noticed, take.totalFrames >= take.noticeFrames {
            take.noticed = true
            emit("limit", ["kind": "notice", "seconds": take.seconds])
        }
        if take.totalFrames >= take.maxFrames {
            beginStop(endedBy: "limit")
        }
    }

    /// Runs on `queue`. Pauses a recording and keeps it; with a reason, tells JavaScript why.
    private func hold(reason: String? = nil, canResume: Bool = true) {
        guard state == .recording, let take else { return }
        stopEngine()
        stopTimer()
        if let closed = try? take.closeSegment() {
            emitSegment(closed)
        }
        take.setState("paused")
        setState(.paused)
        if let reason {
            emit("interrupted", ["reason": reason, "seconds": take.seconds, "canResume": canResume])
        }
    }

    /// Runs on `queue`. Keeps one timeline across a new input: the open segment stays open.
    private func restartEngine() {
        guard state == .recording else { return }
        stopEngine()
        do {
            try startEngine()
        } catch {
            hold(reason: "otherAudio", canResume: true)
        }
    }

    // MARK: - Session

    private func activateSession() throws {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playAndRecord,
                mode: .spokenAudio,
                options: [.allowBluetoothHFP, .defaultToSpeaker]
            )
            try session.setActive(true)
        } catch {
            throw RecordFailure.micInUse
        }
    }

    private func deactivateSession() {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func observe() {
        let center = NotificationCenter.default
        let session = AVAudioSession.sharedInstance()
        observers = [
            center.addObserver(
                forName: AVAudioSession.interruptionNotification,
                object: session,
                queue: nil
            ) { [weak self] note in
                guard
                    let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                    AVAudioSession.InterruptionType(rawValue: raw) == .began
                else { return }
                self?.queue.async { self?.interrupted() }
            },
            center.addObserver(
                forName: AVAudioSession.routeChangeNotification,
                object: session,
                queue: nil
            ) { [weak self] note in
                guard
                    let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                    AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable
                else { return }
                self?.queue.async { self?.routeChanged() }
            },
            center.addObserver(
                forName: .AVAudioEngineConfigurationChange,
                object: nil,
                queue: nil
            ) { [weak self] note in
                let changed = note.object as AnyObject?
                self?.queue.async {
                    guard let self, changed === self.engine else { return }
                    self.restartEngine()
                }
            },
            center.addObserver(
                forName: AVAudioSession.mediaServicesWereResetNotification,
                object: session,
                queue: nil
            ) { [weak self] _ in
                self?.queue.async {
                    guard let self else { return }
                    self.engineNeedsRebuild = true
                    self.hold(reason: "mediaReset", canResume: true)
                }
            },
        ]
    }

    /// Runs on `queue`. There's no API that names Siri, so anything that isn't a call is
    /// reported as other audio.
    private func interrupted() {
        let onCall = callObserver.calls.contains { !$0.hasEnded }
        hold(reason: onCall ? "call" : "otherAudio", canResume: true)
    }

    private func routeChanged() {
        guard state == .recording else { return }
        restartEngine()
        guard state == .recording else { return }
        let input = AVAudioSession.sharedInstance().currentRoute.inputs.first?.portName
        emit("route", ["input": input ?? "iPhone Microphone"])
    }

    // MARK: - Events

    private func setState(_ newState: State) {
        state = newState
        emit("state", ["state": newState.rawValue])
    }

    private func emitSegment(_ closed: Take.ClosedSegment) {
        emit("segmentWritten", ["index": closed.index, "file": closed.file, "seconds": closed.seconds])
    }

    private func startTimer() {
        stopTimer()
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + Self.tickSeconds, repeating: Self.tickSeconds)
        timer.setEventHandler { [weak self] in self?.tick() }
        timer.resume()
        self.timer = timer
    }

    private func stopTimer() {
        timer?.cancel()
        timer = nil
    }

    /// Runs on `queue` about 10 times a second: the newest peaks and a smoothed level for the
    /// record button, and the elapsed time every other tick.
    private func tick() {
        guard state == .recording, let take else { return }
        let stalled = ProcessInfo.processInfo.systemUptime - lastAudioAt > Self.stallSeconds
        if !engine.isRunning || stalled {
            hold(reason: "otherAudio", canResume: true)
            return
        }
        let peaks = take.drainPeaks()
        let loudest = peaks.max() ?? 0
        let rate: Float = loudest > take.smoothedLevel ? 0.6 : 0.15
        take.smoothedLevel += (loudest - take.smoothedLevel) * rate
        emit("level", ["peaks": peaks.map(Double.init), "level": Double(take.smoothedLevel)])
        ticks += 1
        if ticks % 2 == 0 {
            emit("elapsed", ["seconds": take.seconds])
        }
    }
}
