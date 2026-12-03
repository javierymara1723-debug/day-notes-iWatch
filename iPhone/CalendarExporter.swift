import Foundation
import EventKit

/// Puts approved items on the calendar you pick in Settings.
/// To land in Google Calendar: on the iPhone, Settings > Calendar > Accounts > add your Google account
/// with Calendars turned on, then pick that Google calendar in Day Notes settings.
@MainActor
final class CalendarExporter {
    static let shared = CalendarExporter()
    let store = EKEventStore()

    func requestAccess() async -> Bool {
        (try? await store.requestFullAccessToEvents()) ?? false
    }

    var writableCalendars: [EKCalendar] {
        store.calendars(for: .event).filter(\.allowsContentModifications)
            .sorted { $0.source.title + $0.title < $1.source.title + $1.title }
    }

    private var targetCalendar: EKCalendar? {
        if let id = AppSettings.calendarID, let cal = store.calendar(withIdentifier: id) { return cal }
        return store.defaultCalendarForNewEvents
    }

    /// Adds the item as a 15-minute event with an alert. Items without a time go on the next morning at 8 AM
    /// for follow-ups, and are left off the calendar for plain tasks (they stay on the Today list).
    func export(_ item: NoteItem) throws -> String? {
        guard EKEventStore.authorizationStatus(for: .event) == .fullAccess, let cal = targetCalendar else { return nil }
        let start: Date
        if let due = item.due {
            start = due
        } else if item.kind == .followUp {
            let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date())!
            start = Calendar.current.date(bySettingHour: 8, minute: 0, second: 0, of: tomorrow)!
        } else {
            return nil
        }
        let event = EKEvent(eventStore: store)
        event.calendar = cal
        event.title = (item.important ? "⭐️ " : "") + item.title
        var notes = item.detail
        if let p = item.person { notes += "\nWith: \(p)" }
        notes += "\n(From Day Notes)"
        event.notes = notes
        event.startDate = start
        event.endDate = start.addingTimeInterval(15 * 60)
        event.addAlarm(EKAlarm(relativeOffset: item.kind == .reminder ? -15 * 60 : 0))
        try store.save(event, span: .thisEvent)
        return event.eventIdentifier
    }
}
