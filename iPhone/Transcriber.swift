import Foundation
import Speech

/// Turns an audio file into text on the iPhone using Apple's speech recognizer.
/// When the phone supports it, recognition stays on the device, so audio never leaves the phone.
///
/// Two engines: `MarvaTranscriber` (the default, the same one Marva CRM's Start pitch uses) and
/// `AppleTranscriber` (on the iPhone). Anything that conforms to `Transcribing` works.
protocol Transcribing {
    func transcribe(_ url: URL) async throws -> String
}

enum Transcribers {
    static var current: Transcribing {
        switch AppSettings.transcriptionEngine {
        case .marva: MarvaTranscriber()
        case .apple: AppleTranscriber()
        }
    }
}

enum TranscriberError: LocalizedError {
    case notAuthorized, unavailable, noResult, noOpenAIKey, tooLarge, service(Int)
    var errorDescription: String? {
        switch self {
        case .noOpenAIKey: "Add the OpenAI key in Settings, or switch transcription to \"On iPhone\"."
        case .tooLarge: "This clip is too large to transcribe."
        case .service(let code): "Transcription needs review (error \(code)). Tap Try again; it won't retry on its own."
        case .notAuthorized: "Speech recognition is off. Turn it on in Settings > Day Notes."
        case .unavailable: "Speech recognition isn't available right now."
        case .noResult: "Nothing was heard in this clip."
        }
    }
}

final class AppleTranscriber: Transcribing {
    static func requestAuthorization() async -> Bool {
        await withCheckedContinuation { cont in
            SFSpeechRecognizer.requestAuthorization { cont.resume(returning: $0 == .authorized) }
        }
    }

    func transcribe(_ url: URL) async throws -> String {
        guard SFSpeechRecognizer.authorizationStatus() == .authorized else { throw TranscriberError.notAuthorized }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: AppSettings.speechLocale)),
              recognizer.isAvailable else { throw TranscriberError.unavailable }

        let request = SFSpeechURLRecognitionRequest(url: url)
        request.shouldReportPartialResults = false
        request.addsPunctuation = true
        // On-device has no length limit and keeps audio private; the server path caps at about a minute.
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }

        return try await withCheckedThrowingContinuation { cont in
            var resumed = false
            recognizer.recognitionTask(with: request) { result, error in
                guard !resumed else { return }
                if let result, result.isFinal {
                    resumed = true
                    let text = result.bestTranscription.formattedString
                    text.isEmpty ? cont.resume(throwing: TranscriberError.noResult) : cont.resume(returning: text)
                } else if let error {
                    resumed = true
                    cont.resume(throwing: error)
                }
            }
        }
    }
}

/// Port of Marva CRM's `transcribeOfficeHandAudio` (lib/officehand-archive-provider.mjs), which the
/// Start pitch table recording (lib/pitch-recording.mjs) uses: OpenAI `gpt-transcribe`, one clip per call,
/// 25 MB limit, and no automatic paid retry when a call fails.
struct MarvaTranscriber: Transcribing {
    static let model = "gpt-transcribe"
    static let maxBytes = 25_000_000

    func transcribe(_ url: URL) async throws -> String {
        guard let key = Keychain.openAIKey, !key.isEmpty else { throw TranscriberError.noOpenAIKey }
        let audio = try Data(contentsOf: url)
        guard !audio.isEmpty else { throw TranscriberError.noResult }
        guard audio.count <= Self.maxBytes else { throw TranscriberError.tooLarge }

        let boundary = "DayNotes-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        field("model", Self.model)
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"clip.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n".utf8))
        body.append(audio)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))

        var req = URLRequest(url: URL(string: "https://api.openai.com/v1/audio/transcriptions")!)
        req.httpMethod = "POST"
        req.timeoutInterval = 120
        req.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        let (data, resp) = try await URLSession.shared.upload(for: req, from: body)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 else { throw TranscriberError.service(code) }
        struct Result: Decodable { let text: String }
        guard let text = try? JSONDecoder().decode(Result.self, from: data).text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw TranscriberError.noResult }
        return text
    }
}
