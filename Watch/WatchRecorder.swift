import Foundation
import AVFoundation
import WatchConnectivity
import WatchKit

/// Records audio on the Watch in chunks and hands each finished chunk to the iPhone.
@MainActor
final class WatchRecorder: NSObject, ObservableObject {
    static let shared = WatchRecorder()

    @Published private(set) var isRecording = false
    @Published private(set) var mode: CaptureMode = .quick
    @Published private(set) var elapsed: TimeInterval = 0
    @Published private(set) var flagsThisChunk = 0
    @Published private(set) var pendingTransfers = 0
    @Published var lastError: String?

    private var recorder: AVAudioRecorder?
    private var chunkStart = Date()
    private var sessionStart = Date()
    private var sessionID = UUID()
    private var chunkIndex = 0
    private var flagOffsets: [Double] = []
    private var currentURL: URL?
    private var ticker: Timer?

    private let settings: [String: Any] = [
        AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
        AVSampleRateKey: 16_000,          // speech quality, small files, easier on the battery
        AVNumberOfChannelsKey: 1,
        AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue
    ]

    override init() {
        super.init()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    // MARK: Controls

    func start(mode: CaptureMode) {
        guard !isRecording else { return }
        lastError = nil
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .default)
            try session.setActive(true)
        } catch {
            lastError = "Mic unavailable: \(error.localizedDescription)"
            return
        }
        AVAudioApplication.requestRecordPermission { [weak self] granted in
            Task { @MainActor in
                guard let self else { return }
                guard granted else { self.lastError = "Allow the microphone in Settings > Privacy."; return }
                self.mode = mode
                self.sessionID = UUID()
                self.sessionStart = Date()
                self.chunkIndex = 0
                if self.beginChunk() {
                    self.isRecording = true
                    WKInterfaceDevice.current().play(.start)
                    self.startTicker()
                }
            }
        }
    }

    func stop() {
        guard isRecording else { return }
        ticker?.invalidate()
        ticker = nil
        finishChunk()
        isRecording = false
        elapsed = 0
        try? AVAudioSession.sharedInstance().setActive(false)
        WKInterfaceDevice.current().play(.stop)
    }

    /// Marks "this part matters". The iPhone gives flagged moments priority when it sorts your day.
    func flag() {
        guard isRecording else { return }
        flagOffsets.append(Date().timeIntervalSince(chunkStart))
        flagsThisChunk = flagOffsets.count
        WKInterfaceDevice.current().play(.notification)
    }

    // MARK: Chunking

    private func beginChunk() -> Bool {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("clip-\(UUID().uuidString).m4a")
        do {
            let r = try AVAudioRecorder(url: url, settings: settings)
            guard r.record() else { lastError = "Couldn't start recording."; return false }
            recorder = r
            currentURL = url
            chunkStart = Date()
            flagOffsets = []
            flagsThisChunk = 0
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    private func finishChunk() {
        guard let recorder, let url = currentURL else { return }
        let duration = recorder.currentTime
        recorder.stop()
        self.recorder = nil
        currentURL = nil
        guard duration > 1 else { try? FileManager.default.removeItem(at: url); return }
        send(url: url, duration: duration)
        chunkIndex += 1
    }

    private func startTicker() {
        ticker = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
    }

    private func tick() {
        guard isRecording else { return }
        elapsed = Date().timeIntervalSince(sessionStart)
        let chunkElapsed = Date().timeIntervalSince(chunkStart)
        switch mode {
        case .quick:
            if chunkElapsed >= CaptureConfig.quickMaxSeconds { stop() }
        case .continuous:
            if chunkElapsed >= CaptureConfig.chunkSeconds {
                finishChunk()
                if !beginChunk() { stop() }
            }
        }
    }

    // MARK: Hand-off to iPhone

    private func send(url: URL, duration: TimeInterval) {
        let meta: [String: Any] = [
            ClipMetaKey.id: UUID().uuidString,
            ClipMetaKey.recordedAt: chunkStart.timeIntervalSince1970,
            ClipMetaKey.duration: duration,
            ClipMetaKey.mode: mode.rawValue,
            ClipMetaKey.session: sessionID.uuidString,
            ClipMetaKey.chunkIndex: chunkIndex,
            ClipMetaKey.flagOffsets: flagOffsets
        ]
        // transferFile queues and retries on its own, so clips recorded away from the phone arrive later.
        WCSession.default.transferFile(url, metadata: meta)
        pendingTransfers = WCSession.default.outstandingFileTransfers.count
    }
}

extension WatchRecorder: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}

    nonisolated func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        let url = fileTransfer.file.fileURL
        if error == nil { try? FileManager.default.removeItem(at: url) }
        Task { @MainActor in
            self.pendingTransfers = WCSession.default.outstandingFileTransfers.count
            if let error { self.lastError = "Send to iPhone failed, will retry: \(error.localizedDescription)" }
        }
    }
}
