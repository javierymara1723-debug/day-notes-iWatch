import SwiftUI

@main
struct DayNotesApp: App {
    @StateObject private var store = Store.shared
    @Environment(\.scenePhase) private var phase

    init() {
        PhoneSync.shared.activate()
        ReviewScheduler.shared.schedule()
    }

    var body: some Scene {
        WindowGroup {
            TabView(selection: $store.selectedTab) {
                TodayView()
                    .tabItem { Label("Today", systemImage: "list.bullet.rectangle") }
                    .tag(AppTab.today)
                ReviewView()
                    .tabItem { Label("Review", systemImage: "checkmark.circle") }
                    .badge(store.pendingItems.count)
                    .tag(AppTab.review)
                SettingsView()
                    .tabItem { Label("Settings", systemImage: "gear") }
                    .tag(AppTab.settings)
            }
            .environmentObject(store)
            .task {
                _ = await AppleTranscriber.requestAuthorization()
                await ReviewScheduler.shared.requestPermission()
                await Pipeline.shared.process()
            }
            .onChange(of: phase) { _, newPhase in
                if newPhase == .active { Task { await Pipeline.shared.process() } }
            }
        }
    }
}
