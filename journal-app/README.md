# Daily Journal

George's private daily journal: one page per day, built from the hourly texts/Bee scan on the Mac mini,
plus his own written entries and photos. Posts are filed by person, category and place. Search across every day. Passcode required for everything.

- Runs with plain Node 18+ (no packages): `node server.mjs`
- Data folder: `JOURNAL_DIR` (default `~/MarvaTextScan/journal`)
  - `YYYY-MM-DD.json` — automatic day entry (fields: date, summary, people[], filed[], highlights[])
  - `YYYY-MM-DD.notes.json` — George's own entries (never touched by the scan)
  - `photos/YYYY-MM-DD/<id>.jpg`
- Cloud settings (environment variables): `PASSCODE_SALT`, `PASSCODE_HASH`, `SESSION_SECRET`, `UPLOAD_TOKEN`, `JOURNAL_DIR`
- Local: `node server.mjs --set-passcode 123456` writes a hashed passcode to config.json.
- The Mac mini sends each day: `curl -X PUT -H "Authorization: Bearer $UPLOAD_TOKEN" --data-binary @2026-12-04.json https://<host>/api/upload/2026-12-04.json`
- `core.mjs` holds what the journal does, `server.mjs` the sign-in, files and photos, `public/app.js` the screens.
- Tests: `npm test`. Clickable preview with made-up people: `node sample/build-preview.mjs preview.html`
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
"Not a meal") and "Where I went" (tap "Name this place"). The Places page lists each stop with visits, time
and last visit beside a street map with a numbered pin per row; on a phone the map sits above the list.

The map is drawn by MapLibre (`public/vendor/`) from OpenFreeMap files (OpenStreetMap data, no account or key). The browser
only asks this server (`/api/map/...`, see `map.mjs`), which fetches each file once and keeps it in `map-cache/` in the data
folder, so OpenFreeMap sees which areas were viewed but not who viewed them or the journal's address. A
Content-Security-Policy on the page blocks any direct request.

## Posts, people and categories

Every recording, text, email, note, meal and check-in is shown as a post with people, a category and a side (personal or
business). The day files the scan sends:

- `personal` and `business`: `{ summary, mosa, entries:[{time,who,channel,what,id}], todo:[{id,text,due,who,from}],
  recordings:[{id,time,source,who,title,summary,transcript,location}], calls:[...] }`
- Optional, and better than the built-in guesses: `category` (a category name) and `people` (a list of names) on entries and
  recordings, and `segments` on a recording that holds more than one conversation:
  `[{time,title,summary,people,category,side,transcript}]`. Each segment becomes its own post and may go to either side.

Without them the journal decides: ten quiet minutes in a recording start a new conversation (a day of texts, WhatsApp or
email with someone stays whole), speaker labels say who it was
with, and words in English or Spanish pick the category. What George changes always wins and is kept apart from the uploads:
`people.json`, `post-edits.json`, `splits.json`, `categories.json`, `checkins.json`, `done.json`, and `faces/` for pictures.

`people-seed.json` (upload token: `PUT /api/upload/people-seed.json`) is a starting list:
`[{ "name", "aka": [], "relation", "group": "family|friends|church|customers|team|other", "birthday": "YYYY-MM-DD" }]`.
