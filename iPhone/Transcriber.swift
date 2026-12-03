import Foundation
import Speech

/// Turns an audio file into text on the iPhone using Apple's speech recognizer.
/// When the phone supports it, recognition stays on the device, so audio never leaves the phone.
///
/// If Marva's "Start pitch" transcription turns out to be better (for example a Whisper or cloud service),
/// swap it in here: anything that conforms to `Transcribing` works.
protocol Transcribing {
    func transcribe(_ url: URL) async throws -> String
}

enum TranscriberError: LocalizedError {
    case notAuthorized, unavailable, noResult
    var errorDescription: String? {
        switch self {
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
