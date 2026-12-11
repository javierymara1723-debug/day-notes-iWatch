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

## Growth tracking (My week page, `#growth`)
- Day entries may carry `growth`: `{ "weight": 200.4, "walk": true, "family": [{"name","what"}], "faith": [{"kind":"church|bible|prayer","what"}], "learning": ["..."] }`
- `growth-settings.json` in the data folder (sent with the upload token: `PUT /api/upload/growth-settings.json`):
  `{ "family": ["Name", {"name":"Name","aka":["nickname"]}], "weight": {"start":0,"startDate":"YYYY-MM-DD","goal":0,"goalDate":"YYYY-MM-DD"} }`.
  Names and goals stay out of this (public) code.
- Weigh-ins typed on the page go to `weights.json` and win over the scan for that day.
- The weekly review answers are saved as an own entry starting with "Weekly review".

## Places and meals

The hourly Mac mini job in `mac/` sends `YYYY-MM-DD.places.json` (stops from the Bee's location, and meal guesses with
nearby restaurants and who was heard there). Day pages show "Meals out" (tap the right restaurant, type another, or
"Not a meal") and "Where I went" (tap "Name this place"). "Where I spend my time" ranks places over a week, month or
3 months.

## Business log (`#biz`)
- Day entries may carry `personal` and `business` parts (built on the Mac mini by journal_sections.py):
  `{ summary, mosa, entries:[{time,who,channel,what,id}], todo:[{id,text,due,who,from}], recordings:[{time,source,who,title,summary,transcript,location}], calls:[...] }`.
- The Personal journal tab shows `personal` (and hides the mixed top-level people/filed lists when it exists).
  The Business log tab (`GET /api/days?side=business`, `GET /api/search?side=business`) shows only `business`.
- These notes used to be Google Calendar events; since 2026-12-10 they come here instead.
