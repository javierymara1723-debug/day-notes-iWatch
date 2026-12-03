import Foundation

/// Moves clips through: received -> transcribed -> organized into review items.
@MainActor
final class Pipeline {
    static let shared = Pipeline()

    private let transcriber: Transcribing = AppleTranscriber()
    private let organizer = Organizer()
    private var running = false

    /// Transcribes every waiting clip. Organizes right away only when "Sort as clips arrive" is on;
    /// otherwise organizing happens at the evening review (or when you tap "Sort now").
    func process() async {
        guard !running else { return }
        running = true
        defer { running = false }

        let store = Store.shared
        let phrase = AppSettings.triggerPhrase.lowercased()

        for var clip in store.clips where clip.status == .received || clip.status == .failed {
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
