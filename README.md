# Day Notes: Apple Watch app for George's workday

Record on the Watch. The iPhone turns each recording into text and sorts it into **tasks, follow-ups and reminders**. Every evening at 6 PM you approve the list, and approved reminders go to your calendar (Google Calendar works).

## How you use it

| On the Watch | What happens |
|---|---|
| **Quick note** (or the Action button on an Ultra) | Records until you tap Stop, up to 2 minutes. |
| **Meeting / site visit** | Records until you tap Stop. Every 5 minutes it sends a chunk to the iPhone, so a dead battery never loses the whole meeting. |
| **Flag this** button, or say **"flag this"** | Marks that part as important. Flagged items go to the top of your review. |

On the iPhone:
- **Today** has your approved to-dos plus every recording and transcript. The search bar searches all of them.
- **Review** sorts new recordings and lists the suggested items. Swipe right to approve, left to dismiss, or tap **Approve all**.
- **Settings** has the trigger phrase, English or Spanish, review time, calendar, and Claude key.

## Good to know
- **Battery.** Nonstop all-day recording drains a Watch in a few hours. Use Quick notes during the day and Meeting mode for the parts that matter. Meeting mode on an Ultra lasts much longer than on a regular Watch.
- **Transcription** is the same as Marva CRM's Start pitch table recording: OpenAI `gpt-transcribe`, which handles English and Spanish in the same clip. Clips under 4 seconds are skipped, failed clips are never retried on their own (there's a Try again button), and audio is deleted after 30 days while the transcript stays. To keep everything on the phone for free, switch Settings > Transcription to "On iPhone".
- **Privacy.** Audio is stored on your iPhone. It goes to OpenAI only for transcription, and only the text goes to Claude to pull out the tasks.
- **Consent.** Texas lets you record a conversation you're part of. On calls with people in other states, or with clients, it's simplest to say you're taking notes.

## One-time setup on your Mac (about 20 minutes)

1. Install **Xcode** from the Mac App Store.
2. Open Terminal and install XcodeGen: `brew install xcodegen` (if you don't have Homebrew, get it at brew.sh first).
3. In Terminal: `git clone https://github.com/javierymara1723-debug/day-notes-iwatch`, `cd day-notes-iwatch`, then run `xcodegen`. This creates `DayNotes.xcodeproj`.
4. Open `DayNotes.xcodeproj`. Under **Signing & Capabilities**, pick your Apple ID team for both the **DayNotes** and **DayNotesWatch** targets.
5. Plug in your iPhone (with the Watch paired), choose the **DayNotes** scheme, and press Run. The Watch app installs with it.
6. On the iPhone, open Day Notes and allow Speech Recognition, Notifications and Calendar.
7. **Google Calendar:** on the iPhone go to Settings > Calendar > Accounts > Add Account > Google, and turn on Calendars. Then in Day Notes > Settings > Calendar, pick your Google calendar.
8. **OpenAI key:** paste the same key Marva CRM uses (`OPENAI_API_KEY`) into Day Notes > Settings > Transcription.
9. **Claude key:** create one at console.anthropic.com > API Keys, and paste it into Day Notes > Settings > Claude API key. Sorting a full day costs a few cents.
10. **Action button (Ultra):** on the Watch go to Settings > Action Button > Shortcut, and choose **Start Day Note**.

A free Apple ID works, but apps you install that way stop opening after 7 days. A $99/year Apple Developer account removes that limit and lets you share the app through TestFlight.

## Code map
- `Watch/WatchRecorder.swift`: recording, 5-minute chunks, the Flag button, sending clips to the iPhone
- `Watch/DayNotesWatchApp.swift`: the Watch screen hookup, plus the Shortcuts and Action button actions
- `iPhone/PhoneSync.swift`: receives clips from the Watch
- `iPhone/Transcriber.swift`: speech to text. `MarvaTranscriber` ports Start pitch's transcription from marva-crm (`lib/officehand-archive-provider.mjs`, used by `lib/pitch-recording.mjs`). `AppleTranscriber` is the on-iPhone option.
- `iPhone/Pipeline.swift`: Start pitch's clip rules (4-second minimum, no automatic paid retry, 30-day audio retention)
- `iPhone/Organizer.swift`: sends transcripts to Claude and gets tasks, follow-ups and reminders back
- `iPhone/CalendarExporter.swift`: adds approved items to the chosen calendar
- `iPhone/ReviewScheduler.swift`: the daily 6 PM nudge

Status: first version, written but not yet built or tested on a device.
