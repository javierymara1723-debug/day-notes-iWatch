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
