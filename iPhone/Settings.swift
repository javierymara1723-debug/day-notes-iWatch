import Foundation
import Security

enum SettingsKey {
    static let triggerPhrase = "triggerPhrase"          // default "flag this"
    static let speechLocale = "speechLocale"            // "en-US" or "es-US"
    static let reviewHour = "reviewHour"                // default 18
    static let reviewMinute = "reviewMinute"            // default 0
    static let calendarID = "calendarID"                // EventKit calendar identifier
    static let autoOrganize = "autoOrganize"            // organize as soon as clips are transcribed
    static let transcriptionEngine = "transcriptionEngine" // TranscriptionEngine.rawValue
}

enum TranscriptionEngine: String, CaseIterable {
    /// Same transcription as Marva CRM's Start pitch table recording (OpenAI gpt-transcribe).
    /// Handles English and Spanish in the same clip. Audio is sent to OpenAI; costs per minute.
    case marva
    /// Apple's speech recognizer, on the iPhone. Free and private; one language at a time.
    case apple

    var label: String {
        switch self { case .marva: "Marva (same as Start pitch)"; case .apple: "On iPhone (free, private)" }
    }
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
    static var transcriptionEngine: TranscriptionEngine {
        TranscriptionEngine(rawValue: UserDefaults.standard.string(forKey: SettingsKey.transcriptionEngine) ?? "") ?? .marva
    }
}

/// Stores API keys in the iPhone Keychain (never in the app's files).
enum Keychain {
    private static let service = "com.marvaroofing.daynotes"

    /// Claude key, used to sort transcripts into tasks.
    static var apiKey: String? {
        get { read("anthropic-api-key") }
        set { write("anthropic-api-key", newValue) }
    }

    /// OpenAI key, used for Marva transcription (the same key Marva CRM uses as OPENAI_API_KEY).
    static var openAIKey: String? {
        get { read("openai-api-key") }
        set { write("openai-api-key", newValue) }
    }

    private static func read(_ account: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: service,
                                kSecAttrAccount as String: account,
                                kSecReturnData as String: true]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func write(_ account: String, _ value: String?) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                   kSecAttrService as String: service,
                                   kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        guard let value, !value.isEmpty, let data = value.data(using: .utf8) else { return }
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}
