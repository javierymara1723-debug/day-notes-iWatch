#!/usr/bin/python3 -I
"""Hourly places + meals pull for George's private journal (no Claude, read-only on Bee's side).

Each run, for today and yesterday (Central time):
  1. Asks the Bee CLI for location visits (`bee locations recent`). Bee records them from the phone app.
  2. Marks the place where George spends the most time overall (Bee's top location cluster) as home.
  3. Checks the Bee transcripts during each stop away from home for family members' names and
     nicknames (family list from growth-settings.json) and lists who was there.
  4. For each such stop of at least MEAL_MIN minutes that overlaps breakfast, lunch or dinner hours, looks up
     restaurants within 400 m on OpenStreetMap (Overpass API; only the coordinates are sent). If there is one,
     it becomes a meal entry with the nearest as the guess and up to 5 choices.
  5. Writes state/places/YYYY-MM-DD.json (read by the hourly scan for the evening review)
     and uploads it to the journal as YYYY-MM-DD.places.json.
George confirms or changes meal guesses in the journal app; his picks are kept apart and never overwritten.

Usage: places_pull.py [YYYY-MM-DD ...]     (default: yesterday and today)
       places_pull.py --dry-run DATE       (print the JSON, upload nothing)
"""
import json, os, re, subprocess, sys, datetime, urllib.request, urllib.parse, math, time, unicodedata
from zoneinfo import ZoneInfo

HOME = os.path.expanduser("~")
BASE = os.environ.get("MARVA_SCAN_BASE") or os.path.join(HOME, "MarvaTextScan")
STATE, LOGS = os.path.join(BASE, "state"), os.path.join(BASE, "logs")
OUT = os.path.join(STATE, "places")
CACHE = os.path.join(STATE, "places-osm-cache.json")
BEE = os.path.join(HOME, ".npm-global/bin/bee")
# The journal's address is kept out of this (public) code: env JOURNAL_URL or the file journal-url next to the token.
JOURNAL = (os.environ.get("JOURNAL_URL") or open(os.path.join(BASE, "journal-url")).read()).strip().rstrip("/")
CENTRAL = ZoneInfo("America/Chicago")
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
STOP_MIN = 5          # shorter than this is driving past, not a stop
MEAL_MIN = 20         # a meal stop lasts at least this long
HOME_RADIUS = 150     # meters
# Meal windows, local time (hour, minute). George eats 1 to 7 PM on his fasting plan, so lunch/dinner are most likely.
MEALS = [("breakfast", (6, 0), (10, 30)), ("lunch", (11, 0), (15, 30)), ("dinner", (16, 30), (21, 30))]
FOOD = "restaurant|fast_food|cafe|bar|pub|ice_cream|food_court|biergarten"

for d in (STATE, LOGS, OUT):
    os.makedirs(d, exist_ok=True)


def log(msg):
    line = f"[{datetime.datetime.now(CENTRAL):%Y-%m-%d %H:%M:%S}] places: {msg}\n"
    with open(os.path.join(LOGS, "scan.log"), "a") as f:
        f.write(line)
    sys.stderr.write(line)


def bee(*args, timeout=120):
    env = dict(os.environ, PATH=os.path.dirname(BEE) + ":/usr/local/bin:/usr/bin:/bin")
    r = subprocess.run([BEE, *args, "--json"], capture_output=True, text=True, timeout=timeout, env=env)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return json.loads(r.stdout)


def meters(a, b):
    R, rad = 6371000, math.radians
    dl, dn = rad(b[0] - a[0]), rad(b[1] - a[1])
    h = math.sin(dl / 2) ** 2 + math.cos(rad(a[0])) * math.cos(rad(b[0])) * math.sin(dn / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def home_point():
    c = bee("locations", "clusters", "--limit", "1").get("clusters") or []
    return (c[0]["latitude"], c[0]["longitude"]) if c else None


def visits_for(date):
    d0 = datetime.date.fromisoformat(date)
    v = bee("locations", "recent", "--from", date, "--to", (d0 + datetime.timedelta(days=1)).isoformat(), "--limit", "100")
    return v.get("visits") or []


def day_bounds(date):
    d = datetime.date.fromisoformat(date)
    a = datetime.datetime(d.year, d.month, d.day, tzinfo=CENTRAL)
    return a.timestamp() * 1000, (a + datetime.timedelta(days=1)).timestamp() * 1000


def merge(visits, home, date):
    """Keep this day's part of each visit, drop pass-throughs, join back-to-back stops at the same spot, flag home."""
    d0, d1 = day_bounds(date)
    clipped = []
    for v in visits:
        if v["end_at"] < d0 or v["start_at"] >= d1:
            continue
        clipped.append(dict(v, start_at=max(v["start_at"], d0), end_at=min(v["end_at"], d1 - 1)))
    out = []
    for v in sorted(clipped, key=lambda x: x["start_at"]):
        pt = (v["latitude"], v["longitude"])
        if out and meters(pt, (out[-1]["lat"], out[-1]["lon"])) < 120 and v["start_at"] - out[-1]["end"] < 30 * 60e3:
            out[-1]["end"] = max(out[-1]["end"], v["end_at"])
            continue
        out.append({"id": v["visit_id"].replace("visit-", "v"), "start": v["start_at"], "end": v["end_at"],
                    "lat": round(pt[0], 6), "lon": round(pt[1], 6), "address": v.get("address") or ""})
    for o in out:
        o["minutes"] = round((o["end"] - o["start"]) / 60e3)
        o["home"] = bool(home and meters((o["lat"], o["lon"]), home) <= HOME_RADIUS)
    return [o for o in out if o["minutes"] >= STOP_MIN]


def meal_of(start, end):
    """The meal window this stop overlaps most, if any."""
    best = None
    for name, (h0, m0), (h1, m1) in MEALS:
        day = datetime.datetime.fromtimestamp(start / 1000, CENTRAL).date()
        w0 = datetime.datetime(day.year, day.month, day.day, h0, m0, tzinfo=CENTRAL).timestamp() * 1000
        w1 = datetime.datetime(day.year, day.month, day.day, h1, m1, tzinfo=CENTRAL).timestamp() * 1000
        ov = min(end, w1) - max(start, w0)
        if ov >= MEAL_MIN * 60e3 * 0.75 and (not best or ov > best[1]):
            best = (name, ov)
    return best[0] if best else None


def load_cache():
    try:
        return json.load(open(CACHE))
    except Exception:
        return {}


def food_nearby(lat, lon, cache):
    key = f"{lat:.4f},{lon:.4f}"
    if key in cache and time.time() - cache[key]["at"] < 30 * 86400:
        return cache[key]["places"]
    q = f'[out:json][timeout:60];nwr(around:400,{lat},{lon})[name][amenity~"^({FOOD})$"];out center tags 40;'
    err = None
    for attempt, url in enumerate(OVERPASS * 2):
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                         headers={"User-Agent": "private-journal/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                els = json.load(r).get("elements") or []
            break
        except Exception as e:
            err = e
            time.sleep(5 * (attempt + 1))
    else:
        raise err
    places = []
    for e in els:
        plat, plon = (e.get("lat"), e.get("lon")) if "lat" in e else (e.get("center", {}).get("lat"), e.get("center", {}).get("lon"))
        if plat is None:
            continue
        places.append({"name": e["tags"]["name"], "kind": e["tags"].get("amenity"), "meters": round(meters((lat, lon), (plat, plon)))})
    seen, uniq = set(), []
    for p in sorted(places, key=lambda p: p["meters"]):
        if p["name"].lower() not in seen:
            seen.add(p["name"].lower()); uniq.append(p)
    cache[key] = {"at": time.time(), "places": uniq[:8]}
    return uniq[:8]


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def family_cues():
    try:
        fam = json.load(open(os.path.join(BASE, "growth-settings.json"))).get("family") or []
    except Exception:
        fam = []
    cues = []
    for f in fam:
        f = {"name": f, "aka": []} if isinstance(f, str) else f
        for a in [f.get("name", ""), *(f.get("aka") or [])]:
            # first word of a full name is enough ("Marcus Villegas" -> "marcus"); skip "George" (that's him)
            w = fold(a).strip()
            if " " in w and w.split()[0] not in ("mi",):
                w = w.split()[0]
            if w and w not in ("george",) and len(w) >= 3:
                cues.append((f["name"], w))
    return cues


TRANSCRIPTS = {}


def transcript(cid, since):
    """One fetch per conversation per run (from the start of the earliest day asked for)."""
    if cid not in TRANSCRIPTS:
        try:
            TRANSCRIPTS[cid] = bee("conversations", "transcript", str(cid), "--since", str(int(since)), timeout=240).get("transcript") or []
        except Exception as e:
            log(f"transcript {cid} failed: {e}")
            TRANSCRIPTS[cid] = []
    return TRANSCRIPTS[cid]


def heard_family(start, end, convs, cues, since):
    """Names or nicknames of family members spoken during [start, end] in any Bee conversation."""
    who, heard = [], []
    for c in convs:
        cs, ce = c.get("start_time") or 0, c.get("end_time") or time.time() * 1000
        if ce < start or cs > end:
            continue
        for u in transcript(c["id"], since):
            if not (start - 5 * 60e3 <= (u.get("spoken_at") or 0) <= end + 5 * 60e3):
                continue
            text = fold(u.get("text") or "")
            for name, cue in cues:
                if re.search(r"\b" + re.escape(cue) + r"\b", text):
                    if name not in who:
                        who.append(name)
                    if cue not in heard:
                        heard.append(cue)
    return who, heard


def build(date, home, convs, cues, cache, since):
    visits = merge(visits_for(date), home, date)
    meals = []
    for v in visits:
        if v["home"]:
            continue
        who, heard = heard_family(v["start"], v["end"], convs, cues, since)
        v["with"] = who
        meal = meal_of(v["start"], v["end"]) if v["minutes"] >= MEAL_MIN else None
        if not meal:
            continue
        try:
            cands = food_nearby(v["lat"], v["lon"], cache)
        except Exception as e:
            log(f"overpass failed for {v['id']}: {e}")
            cands = []
        # A meal entry needs a restaurant on the map nearby (school games, parks and stores are just stops).
        if not cands:
            continue
        meals.append({"id": v["id"], "meal": meal, "start": v["start"], "end": v["end"], "lat": v["lat"], "lon": v["lon"],
                      "address": v["address"], "with": who, "heard": heard, "candidates": cands[:5],
                      "guess": cands[0]["name"] if cands else None})
    return {"date": date, "updated": datetime.datetime.now(CENTRAL).isoformat(timespec="seconds"), "visits": visits, "meals": meals}


def upload(date, path):
    tok = open(os.path.join(BASE, "journal-upload.token")).read().strip()
    req = urllib.request.Request(f"{JOURNAL}/api/upload/{date}.places.json", data=open(path, "rb").read(), method="PUT",
                                 headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r).get("ok")


def main():
    args = sys.argv[1:]
    dry = "--dry-run" in args
    dates = [a for a in args if re.fullmatch(r"\d{4}-\d{2}-\d{2}", a)]
    if not dates:
        today = datetime.datetime.now(CENTRAL).date()
        dates = [(today - datetime.timedelta(days=1)).isoformat(), today.isoformat()]
    home = home_point()
    convs = bee("conversations", "list", "--limit", "60").get("conversations") or []
    cues, cache = family_cues(), load_cache()
    since = min(day_bounds(d)[0] for d in dates) - 3600e3
    for date in dates:
        try:
            day = build(date, home, convs, cues, cache, since)
        except Exception as e:
            log(f"{date} failed: {e}")
            continue
        if dry:
            print(json.dumps(day, indent=2, ensure_ascii=False))
            continue
        path = os.path.join(OUT, f"{date}.json")
        tmp = path + ".tmp"
        json.dump(day, open(tmp, "w"), indent=2, ensure_ascii=False)
        os.replace(tmp, path)
        try:
            ok = upload(date, path)
            log(f"{date}: {len(day['visits'])} stops, {len(day['meals'])} meals, upload {'ok' if ok else 'FAILED'}")
        except Exception as e:
            log(f"{date}: upload failed: {e}")
    json.dump(cache, open(CACHE, "w"))


if __name__ == "__main__":
    main()
