# Daily Journal

George's private daily journal: one page per day, built from the hourly texts/Bee scan on the Mac mini,
plus his own written entries and photos. Search across every day. Passcode required for everything.

- Runs with plain Node 18+ (no packages): `node server.mjs`
- Data folder: `JOURNAL_DIR` (default `~/MarvaTextScan/journal`)
  - `YYYY-MM-DD.json` — automatic day entry (fields: date, summary, people[], filed[], highlights[])
  - `YYYY-MM-DD.notes.json` — George's own entries (never touched by the scan)
  - `photos/YYYY-MM-DD/<id>.jpg`
- Cloud settings (environment variables): `PASSCODE_SALT`, `PASSCODE_HASH`, `SESSION_SECRET`, `UPLOAD_TOKEN`, `JOURNAL_DIR`
- Local: `node server.mjs --set-passcode 123456` writes a hashed passcode to config.json.
- The Mac mini sends each day: `curl -X PUT -H "Authorization: Bearer $UPLOAD_TOKEN" --data-binary @2026-12-04.json https://<host>/api/upload/2026-12-04.json`
- `sample/` holds two made-up days for testing: `JOURNAL_DIR=sample node server.mjs`

## Business and Personal journals
The app has two journals, picked with the Personal / Business switch at the top (remembered on the phone; business pages are blue).
The hourly scan writes both into the same day file, so nothing goes to the calendar except real appointments:
```
"personal": { "summary", "mosa", "entries":[{time,who,channel,what}], "todo":[{id,text,due,who,from}],
              "recordings":[{time,end,source,who,title,summary,transcript}], "calls":["judgment calls"] },
"business": { same fields, entries may carry "crm": "what was filed in the CRM" }
```
- `source`/`channel`: `bee`, `text`, `email`, `whatsapp`, `call`. Recordings keep the full Bee transcript or message text.
- To-dos (follow-ups, unlinked items) show under "Still to do" until ticked; ticks live in `done.json`, keyed `date:id`,
  so give each to-do a stable `id` (for example the Bee conversation id plus a short tag) and keep it the same on every upload.
- George's own entries carry `"side": "personal" | "business"`. Older days without these fields show their old sections
  (people and highlights in Personal, CRM filings in Business).

## Growth tracking (My week page, `#growth`)
- Day entries may carry `growth`: `{ "weight": 200.4, "walk": true, "family": [{"name","what"}], "faith": [{"kind":"church|bible|prayer","what"}], "learning": ["..."] }`
- `growth-settings.json` in the data folder (sent with the upload token: `PUT /api/upload/growth-settings.json`):
  `{ "family": ["Name", {"name":"Name","aka":["nickname"]}], "weight": {"start":0,"startDate":"YYYY-MM-DD","goal":0,"goalDate":"YYYY-MM-DD"} }`.
  Names and goals stay out of this (public) code.
- Weigh-ins typed on the page go to `weights.json` and win over the scan for that day.
- The weekly review answers are saved as an own entry starting with "Weekly review".
