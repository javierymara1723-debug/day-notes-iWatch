import SwiftUI
import AVFoundation

struct ClipDetailView: View {
    @EnvironmentObject var store: Store
    let clipID: UUID
    @State private var player: AVAudioPlayer?
    @State private var isPlaying = false

    var body: some View {
        if let clip = store.clip(clipID) {
            List {
                Section {
                    LabeledContent("Recorded", value: clip.recordedAt.formatted(date: .abbreviated, time: .shortened))
                    LabeledContent("Length", value: "\(Int(clip.duration / 60))m \(Int(clip.duration) % 60)s")
                    if !clip.flagOffsets.isEmpty {
                        LabeledContent("Flagged at", value: clip.flagOffsets.map { "\(Int($0) / 60):\(String(format: "%02d", Int($0) % 60))" }.joined(separator: ", "))
                    }
                    if clip.audioDeleted == true {
                        Text("Audio deleted after \(Pipeline.keepAudioDays) days. The transcript is kept.")
                            .foregroundStyle(.secondary)
                    } else {
                        Button(isPlaying ? "Stop" : "Play recording") { togglePlay(clip) }
                        if clip.status == .failed || clip.status == .skipped {
                            Button("Try transcribing again") {
                                Task { await Pipeline.shared.retry(clip.id) }
                            }
                        }
                    }
                }
                Section("Transcript") {
                    Text(clip.transcript ?? clip.error ?? "Transcribing…").textSelection(.enabled)
                }
                let fromClip = store.items.filter { $0.sourceClipIDs.contains(clip.id) }
                if !fromClip.isEmpty {
                    Section("Items from this clip") { ForEach(fromClip) { ItemRow(item: $0) } }
                }
            }
            .navigationTitle(clip.recordedAt.formatted(date: .omitted, time: .shortened))
            .onDisappear { player?.stop() }
        }
    }

    private func togglePlay(_ clip: Clip) {
        if isPlaying { player?.stop(); player = nil; isPlaying = false; return }
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        player = try? AVAudioPlayer(contentsOf: clip.fileURL)
        isPlaying = player?.play() ?? false
    }
}
