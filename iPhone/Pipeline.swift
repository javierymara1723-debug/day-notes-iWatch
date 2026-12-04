import Foundation

/// Moves clips through: received -> transcribed -> organized into review items.
@MainActor
final class Pipeline {
    static let shared = Pipeline()

    private let organizer = Organizer()

    // Same rules as Marva CRM's Start pitch table recording (lib/pitch-recording.mjs).
    static let minClipSeconds: TimeInterval = 4      // MIN_CLIP_MS: shorter clips are skipped, not paid for
    static let keepAudioDays = 30                    // KEEP_AUDIO_DAYS: audio deleted after this; transcript kept
    private var running = false

    /// Transcribes every waiting clip. Organizes right away only when "Sort as clips arrive" is on;
    /// otherwise organizing happens at the evening review (or when you tap "Sort now").
    func process() async {
        guard !running else { return }
        running = true
        defer { running = false }

        let store = Store.shared
        let phrase = AppSettings.triggerPhrase.lowercased()
        let transcriber = Transcribers.current
        deleteOldAudio()

        // Failed clips are not retried automatically (no automatic paid retry); use retry(_:).
        for var clip in store.clips where clip.status == .received {
            if clip.duration < Self.minClipSeconds {
                clip.status = .skipped
                clip.error = "Shorter than \(Int(Self.minClipSeconds)) seconds."
                store.update(clip)
                continue
            }
            clip.status = .transcribing
            store.update(clip)
            do {
                let text = try await transcriber.transcribe(clip.fileURL)
                clip.transcript = text
                clip.status = .transcribed
                clip.error = nil
                if text.lowercased().contains(phrase) { clip.flagged = true }
            } catch {
                clip.status = .failed
                clip.error = error.localizedDescription
            }
            store.update(clip)
        }

        if AppSettings.autoOrganize { await organize() }
    }

    /// Manual retry for a clip whose transcription failed.
    func retry(_ id: UUID) async {
        guard var clip = Store.shared.clip(id), clip.status == .failed || clip.status == .skipped else { return }
        clip.status = .received
        clip.error = nil
        clip.duration = max(clip.duration, Self.minClipSeconds)   // a manual retry overrides the short-clip skip
        Store.shared.update(clip)
        await process()
    }

    private func deleteOldAudio() {
        let store = Store.shared
        let cutoff = Calendar.current.date(byAdding: .day, value: -Self.keepAudioDays, to: Date())!
        for var clip in store.clips where clip.recordedAt < cutoff && clip.audioDeleted != true {
            try? FileManager.default.removeItem(at: clip.fileURL)
            clip.audioDeleted = true
            store.update(clip)
        }
    }

    func organize() async {
        let store = Store.shared
        let batch = store.clipsToOrganize
        guard !batch.isEmpty, !store.isOrganizing else { return }
        store.isOrganizing = true
        defer { store.isOrganizing = false }
        do {
            let items = try await organizer.organize(batch)
            store.addItems(items)
            for var c in batch {
                c.organized = true
                store.update(c)
            }
            store.lastError = nil
        } catch {
            store.lastError = error.localizedDescription
        }
    }
}
