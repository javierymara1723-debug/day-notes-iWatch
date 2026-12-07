# Places and meals (Mac mini job)

`places_pull.py` runs hourly on the Mac mini (launchd `com.marva.places`, minute 20). It reads the Bee wearable's
location visits and transcripts through the signed-in Bee CLI, looks up restaurants near each meal-time stop on
OpenStreetMap (only coordinates are sent), and uploads `YYYY-MM-DD.places.json` to the journal with the same upload
token as the day entries. The journal address comes from `JOURNAL_URL` or `~/MarvaTextScan/journal-url`.

George's choices (which restaurant a meal was, place names like "Office") are saved by the app in
`meal-picks.json` and `place-names.json` and are never overwritten by uploads.
