import SwiftUI
import EventKit

struct SettingsView: View {
    @AppStorage(SettingsKey.triggerPhrase) private var triggerPhrase = "flag this"
    @AppStorage(SettingsKey.speechLocale) private var speechLocale = "en-US"
    @AppStorage(SettingsKey.reviewHour) private var reviewHour = 18
    @AppStorage(SettingsKey.reviewMinute) private var reviewMinute = 0
    @AppStorage(SettingsKey.calendarID) private var calendarID = ""
    @AppStorage(SettingsKey.autoOrganize) private var autoOrganize = false
    @AppStorage(Organizer.aboutMeKey) private var aboutMe = ""

    @State private var apiKey = Keychain.apiKey ?? ""
    @State private var calendars: [EKCalendar] = []
    @State private var calendarAccess = EKEventStore.authorizationStatus(for: .event) == .fullAccess

    private var reviewTime: Binding<Date> {
        Binding {
            Calendar.current.date(bySettingHour: reviewHour, minute: reviewMinute, second: 0, of: Date()) ?? Date()
        } set: { d in
            let c = Calendar.current.dateComponents([.hour, .minute], from: d)
            reviewHour = c.hour ?? 18
            reviewMinute = c.minute ?? 0
            ReviewScheduler.shared.schedule()
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Trigger phrase", text: $triggerPhrase)
                        .textInputAutocapitalization(.never)
                    Picker("Language", selection: $speechLocale) {
                        Text("English").tag("en-US")
                        Text("Español").tag("es-US")
                    }
                } header: { Text("Listening") } footer: {
                    Text("Say \"\(triggerPhrase)\" in a recording to mark that part as important.")
                }

                Section("Daily review") {
                    DatePicker("Remind me at", selection: reviewTime, displayedComponents: .hourAndMinute)
                    Toggle("Sort as clips arrive", isOn: $autoOrganize)
                }

                Section {
                    if calendarAccess {
                        Picker("Add to", selection: $calendarID) {
                            Text("Default calendar").tag("")
                            ForEach(calendars, id: \.calendarIdentifier) { cal in
                                Text("\(cal.title) (\(cal.source.title))").tag(cal.calendarIdentifier)
                            }
                        }
                    } else {
                        Button("Allow calendar access") {
                            Task {
                                calendarAccess = await CalendarExporter.shared.requestAccess()
                                calendars = CalendarExporter.shared.writableCalendars
                            }
                        }
                    }
                } header: { Text("Calendar") } footer: {
                    Text("For Google Calendar: iPhone Settings > Calendar > Accounts > Add Account > Google, then pick that calendar here.")
                }

                Section {
                    SecureField("Claude API key", text: $apiKey)
                        .textInputAutocapitalization(.never)
                        .onSubmit { Keychain.apiKey = apiKey }
                    Button("Save key") { Keychain.apiKey = apiKey }
                    TextField("About me (optional)", text: $aboutMe, axis: .vertical)
                        .lineLimit(3...6)
                } header: { Text("Sorting") } footer: {
                    Text("Transcripts (not audio) are sent to Claude to pull out tasks. \"About me\" helps it recognize names, e.g. \"I own Marva Roofing. My wife is Martha; my sons Marcus and Matthew are in school in Edinburg.\"")
                }
            }
            .navigationTitle("Settings")
            .onAppear { if calendarAccess { calendars = CalendarExporter.shared.writableCalendars } }
        }
    }
}
