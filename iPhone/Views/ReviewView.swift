import SwiftUI

/// The evening review: sort the day's recordings, then approve or dismiss each item.
struct ReviewView: View {
    @EnvironmentObject var store: Store
    @State private var exportNote: String?

    var body: some View {
        NavigationStack {
            List {
                let waiting = store.clipsToOrganize.count
                if waiting > 0 || store.isOrganizing {
                    Section {
                        if store.isOrganizing {
                            HStack { ProgressView(); Text("Sorting \(waiting) recording(s)…") }
                        } else {
                            Button("Sort \(waiting) new recording(s) into tasks") {
                                Task { await Pipeline.shared.organize() }
                            }
                        }
                    }
                }
                if let err = store.lastError {
                    Section { Text(err).foregroundStyle(.red) }
                }
                ForEach(NoteItem.Kind.allCases, id: \.self) { kind in
                    let list = store.pendingItems.filter { $0.kind == kind }
                        .sorted { ($0.important ? 0 : 1, $0.due ?? .distantFuture) < ($1.important ? 0 : 1, $1.due ?? .distantFuture) }
                    if !list.isEmpty {
                        Section(kind.label + "s") {
                            ForEach(list) { item in
                                ItemRow(item: item)
                                    .swipeActions(edge: .leading) {
                                        Button("Approve") { approve(item) }.tint(.green)
                                    }
                                    .swipeActions(edge: .trailing) {
                                        Button("Dismiss", role: .destructive) { dismiss(item) }
                                    }
                            }
                        }
                    }
                }
                if !store.pendingItems.isEmpty {
                    Section {
                        Button("Approve all") { store.pendingItems.forEach(approve) }
                    } footer: {
                        Text("Swipe right to approve, left to dismiss. Approved reminders and follow-ups go on your calendar.")
                    }
                }
            }
            .navigationTitle("Review")
            .overlay {
                if store.pendingItems.isEmpty && store.clipsToOrganize.isEmpty && !store.isOrganizing {
                    ContentUnavailableView("All caught up", systemImage: "checkmark.circle",
                                           description: Text("New items show up here after your recordings are sorted."))
                }
            }
            .task {
                // Opening the review sorts anything new automatically.
                await Pipeline.shared.organize()
            }
            .alert("Calendar", isPresented: .constant(exportNote != nil), actions: {
                Button("OK") { exportNote = nil }
            }, message: { Text(exportNote ?? "") })
        }
    }

    private func approve(_ item: NoteItem) {
        var i = item
        i.status = .approved
        do {
            i.calendarEventID = try CalendarExporter.shared.export(i)
        } catch {
            exportNote = "Couldn't add \"\(i.title)\" to the calendar: \(error.localizedDescription)"
        }
        store.update(i)
    }

    private func dismiss(_ item: NoteItem) {
        var i = item
        i.status = .dismissed
        store.update(i)
    }
}
