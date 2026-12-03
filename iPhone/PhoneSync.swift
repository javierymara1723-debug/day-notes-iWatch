import Foundation
import WatchConnectivity

/// Receives audio clips from the Watch, saves them, and queues them for transcription.
final class PhoneSync: NSObject, WCSessionDelegate {
    static let shared = PhoneSync()

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }

    func session(_ session: WCSession, didReceive file: WCSessionFile) {
        let meta = file.metadata ?? [:]
        let id = (meta[ClipMetaKey.id] as? String).flatMap(UUID.init) ?? UUID()
        let fileName = "\(id.uuidString).m4a"
        let dest = Store.clipsDirectory.appendingPathComponent(fileName)

        // The system deletes `file.fileURL` when this method returns, so move it synchronously.
        do {
            if FileManager.default.fileExists(atPath: dest.path) { try FileManager.default.removeItem(at: dest) }
            try FileManager.default.moveItem(at: file.fileURL, to: dest)
        } catch {
            return
        }

        let flags = meta[ClipMetaKey.flagOffsets] as? [Double] ?? []
        let clip = Clip(
            id: id,
            recordedAt: Date(timeIntervalSince1970: meta[ClipMetaKey.recordedAt] as? Double ?? Date().timeIntervalSince1970),
            duration: meta[ClipMetaKey.duration] as? Double ?? 0,
            fileName: fileName,
            mode: CaptureMode(rawValue: meta[ClipMetaKey.mode] as? String ?? "") ?? .quick,
            sessionID: meta[ClipMetaKey.session] as? String ?? id.uuidString,
            chunkIndex: meta[ClipMetaKey.chunkIndex] as? Int ?? 0,
            flagOffsets: flags,
            flagged: !flags.isEmpty
        )
        Task { @MainActor in
            Store.shared.add(clip)
            await Pipeline.shared.process()
        }
    }
}
