import Foundation

/// Sends the day's transcripts to Claude and gets back tasks, follow-ups and reminders.
/// Uses the Claude Messages API over HTTPS (there is no official Swift SDK).
struct Organizer {
    enum OrganizerError: LocalizedError {
        case noAPIKey, http(Int, String), refused, badResponse
        var errorDescription: String? {
            switch self {
            case .noAPIKey: "Add your Claude API key in Settings."
            case .http(let code, let body): "Claude API error \(code): \(body.prefix(200))"
            case .refused: "Claude declined to process these notes."
            case .badResponse: "Couldn't read Claude's answer. Try again."
            }
        }
    }

    static let model = "claude-opus-5-5"
    static let aboutMeKey = "aboutMe"

    func organize(_ clips: [Clip]) async throws -> [NoteItem] {
        guard let key = Keychain.apiKey, !key.isEmpty else { throw OrganizerError.noAPIKey }
        guard !clips.isEmpty else { return [] }

        let now = Date()
        let tz = TimeZone.current
        let iso = ISO8601DateFormatter()
        iso.timeZone = tz
        iso.formatOptions = [.withInternetDateTime]
        let phrase = AppSettings.triggerPhrase

        let transcriptBlock = clips.map { c in
            let flag = c.flagged ? " FLAGGED" : ""
            return "<clip id=\"\(c.id.uuidString)\" at=\"\(iso.string(from: c.recordedAt))\" mode=\"\(c.mode.rawValue)\"\(flag)>\n\(c.transcript ?? "")\n</clip>"
        }.joined(separator: "\n\n")

        let aboutMe = UserDefaults.standard.string(forKey: Self.aboutMeKey) ?? ""

        let system = """
        You turn a busy person's recorded workday into a short, useful action list. \
        The recordings come from an Apple Watch: quick voice notes to self, and longer recordings of meetings, \
        site visits and phone calls. Transcripts are machine-made and may have errors; read through them.

        Extract only things the person needs to act on or remember:
        - task: something they need to do.
        - follow_up: something they owe another person (call back, send an estimate, check in), or a promise someone made to them that they should chase.
        - reminder: something tied to a specific time or date (appointments, pickups, deadlines).

        Rules:
        - One item per distinct action. Merge duplicates across clips.
        - Title: short imperative, under 10 words. Detail: one or two sentences with the specifics (names, addresses, amounts) from the transcript.
        - person: the main person involved, or null.
        - due: an ISO 8601 date-time with the UTC offset, resolved against the current time below, only when the transcript gives or clearly implies a time ("tomorrow morning" means 9:00 AM tomorrow). Otherwise null.
        - important: true when the clip is marked FLAGGED near that content, when the speaker says "\(phrase)", or when it is clearly urgent or money-related.
        - source_clip_ids: the clip ids the item came from.
        - Skip small talk, and skip anything already done in the recording.
        - Return an empty list if nothing needs action.

        Current time: \(iso.string(from: now)) (\(tz.identifier)).
        \(aboutMe.isEmpty ? "" : "About the person: \(aboutMe)")
        """

        let schema: [String: Any] = [
            "type": "object",
            "additionalProperties": false,
            "required": ["items"],
            "properties": [
                "items": [
                    "type": "array",
                    "items": [
                        "type": "object",
                        "additionalProperties": false,
                        "required": ["kind", "title", "detail", "person", "due", "important", "source_clip_ids"],
                        "properties": [
                            "kind": ["type": "string", "enum": ["task", "follow_up", "reminder"]],
                            "title": ["type": "string"],
                            "detail": ["type": "string"],
                            "person": ["anyOf": [["type": "string"], ["type": "null"]]],
                            "due": ["anyOf": [["type": "string", "format": "date-time"], ["type": "null"]]],
                            "important": ["type": "boolean"],
                            "source_clip_ids": ["type": "array", "items": ["type": "string"]]
                        ]
                    ]
                ]
            ]
        ]

        let body: [String: Any] = [
            "model": Self.model,
            "max_tokens": 16000,
            "fallbacks": "default",
            "output_config": [
                "effort": "medium",
                "format": ["type": "json_schema", "schema": schema]
            ],
            "system": system,
            "messages": [["role": "user", "content": "Here are today's recordings:\n\n\(transcriptBlock)"]]
        ]

        var req = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!)
        req.httpMethod = "POST"
        req.timeoutInterval = 300
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.setValue(key, forHTTPHeaderField: "x-api-key")
        req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        req.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 else { throw OrganizerError.http(code, String(data: data, encoding: .utf8) ?? "") }

        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw OrganizerError.badResponse }
        if (json["stop_reason"] as? String) == "refusal" { throw OrganizerError.refused }
        // Thinking blocks come first; the answer is the text block.
        guard let content = json["content"] as? [[String: Any]],
              let text = content.first(where: { $0["type"] as? String == "text" })?["text"] as? String,
              let parsed = try? JSONDecoder().decode(Output.self, from: Data(text.utf8)) else {
            throw OrganizerError.badResponse
        }

        let known = Set(clips.map(\.id))
        return parsed.items.map { raw in
            NoteItem(
                kind: NoteItem.Kind(rawValue: raw.kind) ?? .task,
                title: raw.title,
                detail: raw.detail,
                person: raw.person,
                due: raw.due.flatMap(Self.parseDate),
                important: raw.important,
                sourceClipIDs: raw.source_clip_ids.compactMap(UUID.init).filter(known.contains)
            )
        }
    }

    private struct Output: Decodable {
        struct Item: Decodable {
            let kind: String
            let title: String
            let detail: String
            let person: String?
            let due: String?
            let important: Bool
            let source_clip_ids: [String]
        }
        let items: [Item]
    }

    static func parseDate(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.date(from: s)
    }
}
