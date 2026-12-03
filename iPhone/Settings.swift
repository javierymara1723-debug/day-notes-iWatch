import Foundation
import Security

enum SettingsKey {
    static let triggerPhrase = "triggerPhrase"          // default "flag this"
    static let speechLocale = "speechLocale"            // "en-US" or "es-US"
    static let reviewHour = "reviewHour"                // default 18
    static let reviewMinute = "reviewMinute"            // default 0
    static let calendarID = "calendarID"                // EventKit calendar identifier
    static let autoOrganize = "autoOrganize"            // organize as soon as clips are transcribed
}

enum AppSettings {
    static var triggerPhrase: String {
        let v = UserDefaults.standard.string(forKey: SettingsKey.triggerPhrase) ?? ""
        return v.isEmpty ? "flag this" : v
    }
    static var speechLocale: String { UserDefaults.standard.string(forKey: SettingsKey.speechLocale) ?? "en-US" }
    static var reviewHour: Int { UserDefaults.standard.object(forKey: SettingsKey.reviewHour) as? Int ?? 18 }
    static var reviewMinute: Int { UserDefaults.standard.object(forKey: SettingsKey.reviewMinute) as? Int ?? 0 }
    static var calendarID: String? { UserDefaults.standard.string(forKey: SettingsKey.calendarID) }
    static var autoOrganize: Bool { UserDefaults.standard.object(forKey: SettingsKey.autoOrganize) as? Bool ?? false }
}

/// Stores the Claude API key in the iPhone Keychain (never in the app's files).
enum Keychain {
    private static let service = "com.marvaroofing.daynotes"
    private static let account = "anthropic-api-key"

    static var apiKey: String? {
        get {
            let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account,
                                    kSecReturnData as String: true]
            var out: AnyObject?
            guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
                  let data = out as? Data else { return nil }
            return String(data: data, encoding: .utf8)
        }
        set {
            let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                       kSecAttrService as String: service,
                                       kSecAttrAccount as String: account]
            SecItemDelete(base as CFDictionary)
            guard let newValue, !newValue.isEmpty, let data = newValue.data(using: .utf8) else { return }
            var add = base
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }
}
