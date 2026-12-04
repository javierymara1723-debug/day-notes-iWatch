import SwiftUI

struct TodayView: View {
    @EnvironmentObject var store: Store
    @State private var query = ""

    var body: some View {
        NavigationStack {
            List {
                if query.isEmpty {
                    openItemsSection
                    clipsSections(store.clips)
                } else {
                    let r = store.search(query)
                    if !r.items.isEmpty {
                        Section("Matching items") { ForEach(r.items) { ItemRow(item: $0) } }
                    }
                    clipsSections(r.clips)
                }
            }
            .navigationDestination(for: Clip.self) { ClipDetailView(clipID: $0.id) }
            .searchable(text: $query, prompt: "Search everything you recorded")
            .navigationTitle("Day Notes")
            .refreshable { await Pipeline.shared.process() }
            .overlay {
                if store.clips.isEmpty {
                    ContentUnavailableView("No recordings yet",
                                           systemImage: "applewatch",
                                           description: Text("Tap Quick note or Meeting on your Watch. Clips show up here."))
                }
            }
        }
    }

    @ViewBuilder private var openItemsSection: some View {
        let open = store.openItems.sorted { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        if !open.isEmpty {
            Section("To do") {
                ForEach(open) { item in
                    ItemRow(item: item)
                        .swipeActions {
                            Button("Done") {
                                var i = item; i.status = .done; store.update(i)
                            }.tint(.green)
                        }
                }
            }
        }
    }

    @ViewBuilder private func clipsSections(_ clips: [Clip]) -> some View {
        let days = Dictionary(grouping: clips) { Calendar.current.startOfDay(for: $0.recordedAt) }
        ForEach(days.keys.sorted(by: >), id: \.self) { day in
            Section(day.formatted(.dateTime.weekday(.wide).month().day())) {
                ForEach(days[day]!.sorted { $0.recordedAt > $1.recordedAt }) { clip in
                    NavigationLink(value: clip) { ClipRow(clip: clip) }
                }
            }
        }
    }
}

struct ClipRow: View {
    let clip: Clip
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Image(systemName: clip.mode == .continuous ? "waveform" : "mic.fill")
                Text(clip.recordedAt.formatted(date: .omitted, time: .shortened))
                Text("· \(Int(clip.duration / 60))m \(Int(clip.duration) % 60)s").foregroundStyle(.secondary)
                if clip.flagged { Image(systemName: "flag.fill").foregroundStyle(.orange) }
                Spacer()
                switch clip.status {
                case .received, .transcribing: ProgressView()
                case .failed: Image(systemName: "exclamationmark.triangle").foregroundStyle(.red)
                case .transcribed, .skipped: EmptyView()
                }
            }
            .font(.subheadline)
            Text(clip.transcript ?? clip.error ?? "Transcribing…")
                .lineLimit(2)
                .foregroundStyle(clip.status == .failed ? Color.red : (clip.status == .skipped ? Color.secondary : Color.primary))
        }
    }
}

struct ItemRow: View {
    let item: NoteItem
    var body: some View {
        HStack(alignment: .top) {
            Image(systemName: item.kind.icon).foregroundStyle(item.important ? Color.orange : Color.accentColor)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title).font(.body.weight(item.important ? .semibold : .regular))
                if !item.detail.isEmpty { Text(item.detail).font(.footnote).foregroundStyle(.secondary) }
                HStack {
                    Text(item.kind.label)
                    if let p = item.person { Text("· \(p)") }
                    if let d = item.due { Text("· \(d.formatted(date: .abbreviated, time: .shortened))") }
                }
                .font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}
