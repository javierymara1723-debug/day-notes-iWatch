import Foundation

/// How a clip was captured on the Watch.
enum CaptureMode: String, Codable, CaseIterable {
    /// One tap (or the Action button): records until you tap stop, max 2 minutes.
    case quick
    /// Meetings, site visits, calls: records until stopped, sent to the iPhone in 5-minute chunks.
    case continuous
}

/// Keys for the metadata the Watch attaches to each audio file it sends to the iPhone.
enum ClipMetaKey {
    static let id = "id"
    static let recordedAt = "recordedAt"      // TimeInterval since 1970
    static let duration = "duration"          // seconds
    static let mode = "mode"                  // CaptureMode.rawValue
    static let session = "session"            // UUID string shared by chunks of one continuous recording
    static let chunkIndex = "chunkIndex"      // Int, 0-based
    static let flagOffsets = "flagOffsets"    // [Double], seconds into the clip where you tapped "Flag"
}

enum CaptureConfig {
    static let quickMaxSeconds: TimeInterval = 120
    static let chunkSeconds: TimeInterval = 300
}
