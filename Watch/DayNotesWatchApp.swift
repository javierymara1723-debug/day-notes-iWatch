import SwiftUI
import AppIntents

@main
struct DayNotesWatchApp: App {
    var body: some Scene {
        WindowGroup {
            RecordView()
        }
    }
}

/// Lets you start a quick note from Shortcuts, Siri, or the Action button on Apple Watch Ultra
/// (Settings > Action Button > Shortcut > "Start Day Note").
struct StartQuickNoteIntent: AppIntent {
    static var title: LocalizedStringResource = "Start Day Note"
    static var description = IntentDescription("Starts recording a quick note on your Watch.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        WatchRecorder.shared.start(mode: .quick)
        return .result()
    }
}

struct StartMeetingIntent: AppIntent {
    static var title: LocalizedStringResource = "Start Meeting Recording"
    static var description = IntentDescription("Records a meeting or site visit until you stop it.")
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        WatchRecorder.shared.start(mode: .continuous)
        return .result()
    }
}

struct DayNotesShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartQuickNoteIntent(),
                    phrases: ["Start a \(.applicationName)", "Take a \(.applicationName)"],
                    shortTitle: "Quick note", systemImageName: "mic.fill")
        AppShortcut(intent: StartMeetingIntent(),
                    phrases: ["Record meeting with \(.applicationName)"],
                    shortTitle: "Meeting", systemImageName: "waveform")
    }
}
