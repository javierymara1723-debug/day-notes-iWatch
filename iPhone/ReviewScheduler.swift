import Foundation
import UserNotifications
import UIKit

/// Daily nudge (6 PM by default) to review what the day produced.
final class ReviewScheduler: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ReviewScheduler()
    private let id = "daily-review"

    func requestPermission() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
    }

    func schedule() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.removePendingNotificationRequests(withIdentifiers: [id])
        let content = UNMutableNotificationContent()
        content.title = "Review your day"
        content.body = "Approve today's tasks, follow-ups and reminders."
        content.sound = .default
        var when = DateComponents()
        when.hour = AppSettings.reviewHour
        when.minute = AppSettings.reviewMinute
        let trigger = UNCalendarNotificationTrigger(dateMatching: when, repeats: true)
        center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse) async {
        await MainActor.run { Store.shared.selectedTab = .review }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}
