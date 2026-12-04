import Foundation
import SwiftUI

struct Clip: Codable, Identifiable, Hashable {
    enum Status: String, Codable { case received, transcribing, transcribed, failed, skipped }

    var id: UUID
    var recordedAt: Date
    var duration: TimeInterval
    var fileName: String
    var mode: CaptureMode
    var sessionID: String
    var chunkIndex: Int
    var flagOffsets: [Double]
    var transcript: String?
    var status: Status = .received
    var error: String?
    /// True when you tapped Flag on the Watch or said the trigger phrase.
    var flagged: Bool = false
    /// True once the clip has been sent to the organizer.
    var organized: Bool = false
    /// Set when the audio file was removed after the retention period. The transcript is kept.
    var audioDeleted: Bool?

    var fileURL: URL { Store.clipsDirectory.appendingPathComponent(fileName) }
}

struct NoteItem: Codable, Identifiable, Hashable {
    enum Kind: String, Codable, CaseIterable {
        case task, followUp = "follow_up", reminder
        var label: String {
            switch self { case .task: "Task"; case .followUp: "Follow-up"; case .reminder: "Reminder" }
        }
        var icon: String {
            switch self { case .task: "checklist"; case .followUp: "person.wave.2"; case .reminder: "bell" }
        }
    }
    enum Status: String, Codable { case pending, approved, dismissed, done }

    var id = UUID()
    var kind: Kind
    var title: String
    var detail: String
    var person: String?
    var due: Date?
    var important: Bool
    var sourceClipIDs: [UUID]
    var status: Status = .pending
    var calendarEventID: String?
    var createdAt = Date()
}

enum AppTab: Hashable { case today, review, settings }

@MainActor
final class Store: ObservableObject {
    static let shared = Store()

    @Published var clips: [Clip] = []
    @Published var items: [NoteItem] = []
    @Published var selectedTab: AppTab = .today
    @Published var isOrganizing = false
    @Published var lastError: String?

    static let clipsDirectory: URL = {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Clips", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    private static let storeURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("daynotes.json")

    private struct Snapshot: Codable { var clips: [Clip]; var items: [NoteItem] }

    init() { load() }

    func load() {
        guard let data = try? Data(contentsOf: Self.storeURL),
              let snap = try? JSONDecoder().decode(Snapshot.self, from: data) else { return }
        clips = snap.clips
        items = snap.items
    }

    func save() {
        do {
            let data = try JSONEncoder().encode(Snapshot(clips: clips, items: items))
            try data.write(to: Self.storeURL, options: [.atomic, .completeFileProtection])
        } catch {
            lastError = "Couldn't save: \(error.localizedDescription)"
        }
    }

    // MARK: Clips

    func add(_ clip: Clip) {
        guard !clips.contains(where: { $0.id == clip.id }) else { return }
        clips.append(clip)
        clips.sort { $0.recordedAt > $1.recordedAt }
        save()
    }

    func update(_ clip: Clip) {
        guard let i = clips.firstIndex(where: { $0.id == clip.id }) else { return }
        clips[i] = clip
        save()
    }

    func clip(_ id: UUID) -> Clip? { clips.first { $0.id == id } }

    func clips(on day: Date) -> [Clip] {
        clips.filter { Calendar.current.isDate($0.recordedAt, inSameDayAs: day) }
    }

    /// Clips that are transcribed but not yet turned into tasks.
    var clipsToOrganize: [Clip] {
        clips.filter { $0.status == .transcribed && !$0.organized }
            .sorted { $0.recordedAt < $1.recordedAt }
    }

    // MARK: Items

    var pendingItems: [NoteItem] { items.filter { $0.status == .pending } }
    var openItems: [NoteItem] { items.filter { $0.status == .approved } }

    func addItems(_ new: [NoteItem]) {
        items.append(contentsOf: new)
        save()
    }

    func update(_ item: NoteItem) {
        guard let i = items.firstIndex(where: { $0.id == item.id }) else { return }
        items[i] = item
        save()
    }

    // MARK: Search

    func search(_ text: String) -> (clips: [Clip], items: [NoteItem]) {
        let q = text.trimmingCharacters(in: .whitespaces).lowercased()
        guard !q.isEmpty else { return (clips, []) }
        let c = clips.filter { ($0.transcript ?? "").lowercased().contains(q) }
        let i = items.filter {
            "\($0.title) \($0.detail) \($0.person ?? "")".lowercased().contains(q)
        }
        return (c, i)
    }
}
