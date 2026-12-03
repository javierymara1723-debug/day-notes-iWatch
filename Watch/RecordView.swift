import SwiftUI

struct RecordView: View {
    @ObservedObject var recorder = WatchRecorder.shared

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                if recorder.isRecording {
                    Text(recorder.mode == .continuous ? "Listening" : "Quick note")
                        .font(.headline)
                    Text(timeString(recorder.elapsed))
                        .font(.system(.title, design: .rounded).monospacedDigit())
                    Button {
                        recorder.flag()
                    } label: {
                        Label(recorder.flagsThisChunk > 0 ? "Flagged \(recorder.flagsThisChunk)" : "Flag this",
                              systemImage: "flag.fill")
                    }
                    .tint(.orange)
                    Button(role: .destructive) {
                        recorder.stop()
                    } label: {
                        Label("Stop", systemImage: "stop.fill")
                    }
                } else {
                    Button {
                        recorder.start(mode: .quick)
                    } label: {
                        Label("Quick note", systemImage: "mic.fill")
                    }
                    .tint(.red)
                    Button {
                        recorder.start(mode: .continuous)
                    } label: {
                        Label("Meeting / site visit", systemImage: "waveform")
                    }
                    .tint(.blue)
                    Text("Say \"flag this\" or tap Flag when something matters.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                if recorder.pendingTransfers > 0 {
                    Text("\(recorder.pendingTransfers) clip(s) waiting for iPhone")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if let err = recorder.lastError {
                    Text(err).font(.footnote).foregroundStyle(.red)
                }
            }
            .padding(.horizontal, 4)
        }
    }

    private func timeString(_ t: TimeInterval) -> String {
        let s = Int(t)
        return String(format: "%d:%02d", s / 60, s % 60)
    }
}
