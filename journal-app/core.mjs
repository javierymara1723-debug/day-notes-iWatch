// The journal's logic, kept apart from the web server so it can also run in a preview.
// `store` is a flat folder: { version(), list(), read(name, fallback), text(name), write(name, value) }.
// Nothing here is personal: names, places and settings all live in the data folder.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_FILE = /^(\d{4}-\d{2}-\d{2})\.(places\.json|notes\.json|json|md)$/;
const F = {
  settings: 'growth-settings.json', weights: 'weights.json', picks: 'meal-picks.json', placeNames: 'place-names.json',
  peopleSeed: 'people-seed.json', people: 'people.json', posts: 'post-edits.json', splits: 'splits.json',
  cats: 'categories.json', checkins: 'checkins.json', done: 'done.json',
};
export const FILES = F;
const SIDES = ['personal', 'business'];

// ---------- small helpers ----------
export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'x';
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
const arr = x => Array.isArray(x) ? x : [];
function hash(s) { // two 32-bit FNV-1a passes, enough to tell a day's posts apart
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export function addDays(date, n) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const CENTRAL = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function central(ms) {
  const p = Object.fromEntries(CENTRAL.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const clock = min => `${(Math.floor(min / 60) + 11) % 12 + 1}:${String(min % 60).padStart(2, '0')} ${min >= 720 ? 'PM' : 'AM'}`;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
export function minutesOf(t) { // "2:15 PM", "14:15", "2026-12-05T14:15:00-06:00"
  if (STAMP.test(String(t ?? ''))) { const ms = Date.parse(t); return Number.isNaN(ms) ? null : central(ms).min; }
  const m = /^\s*\[?(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i.exec(String(t ?? ''));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  let h = Number(m[1]); const ap = m[3]?.toLowerCase();
  if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0;
  return h * 60 + Number(m[2]);
}
function meters(a, b) {
  const r = x => x * Math.PI / 180, dl = r(b.lat - a.lat), dn = r(b.lon - a.lon);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// ---------- categories ----------
// Words are matched whole, without accents, in English and Spanish. The category with the most different words wins.
export const CATS = [
  { id: 'school', side: 'personal', name: 'School', words: 'school homework teacher class classroom grade grades kindergarten principal pickup spelling recess tarea escuela maestra maestro clase kinder' },
  { id: 'health', side: 'personal', name: 'Health', words: 'doctor dentist hospital clinic medicine weight walk walked fasting sick fever appointment pain diet workout gym cita medico medicina enfermo peso dolor calentura' },
  { id: 'faith', side: 'personal', name: 'Faith', words: 'church bible pray prayer prayed sermon pastor god jesus worship scripture verse iglesia biblia orar oracion misa dios pastor' },
  { id: 'meals', side: 'personal', name: 'Meals and outings', words: 'restaurant lunch dinner breakfast movie movies park trip vacation beach zoo tacos bbq barbecue comida cena almuerzo desayuno parque cine playa viaje' },
  { id: 'money', side: 'personal', name: 'Money and home', words: 'bill bills rent mortgage bank insurance budget groceries repair plumber electric payment dinero banco renta recibo pago mandado' },
  { id: 'learning', side: 'personal', name: 'Learning', words: 'book podcast course learned lesson study training read reading idea libro curso aprendi leccion' },
  { id: 'family', side: 'personal', name: 'Family', words: 'family birthday kids son daughter wife husband mom dad brother sister grandkids anniversary christmas familia cumpleanos hijo hija esposa mama papa hermano hermana nietos navidad' },
  { id: 'friends', side: 'personal', name: 'Friends', words: 'friend friends veterans legion buddy amigo amigos compadre' },
  { id: 'estimates', side: 'business', name: 'Estimates', words: 'estimate estimates quote proposal bid bids pricing measure measurements presupuesto cotizacion estimado' },
  { id: 'jobs', side: 'business', name: 'Jobs and crew', words: 'crew shingle shingles install installed tear-off tearoff decking underlayment leak repair repairs inspection inspect permit delivery ladder foreman tarp drip flashing roof cuadrilla techo gotera instalar' },
  { id: 'vendors', side: 'business', name: 'Suppliers and bills', words: 'supplier vendor invoice statement past-due credit account balance materials order distributor proveedor factura material' },
  { id: 'customers', side: 'business', name: 'Customers', words: 'customer homeowner client complaint warranty claim adjuster insurance schedule callback cliente garantia seguro' },
  { id: 'sales', side: 'business', name: 'Sales and marketing', words: 'lead leads sales marketing ad ads website google facebook commission closing ventas anuncio' },
  { id: 'team', side: 'business', name: 'Team and office', words: 'employee payroll hire hiring meeting office training schedule manager software crm nomina empleado oficina junta' },
].map(c => ({ ...c, words: c.words.split(' ') }));
const OTHER = 'other';
const wordCache = new Map();
function hits(text, words) {
  const found = [];
  for (const w of words) {
    let re = wordCache.get(w); if (!re) wordCache.set(w, re = new RegExp(`(^|[^a-z0-9])${w}($|[^a-z0-9])`));
    if (re.test(text)) found.push(w);
  }
  return found;
}
export function classify(text, side, cats = CATS) {
  const t = fold(text); let best = null;
  for (const c of cats) {
    if (c.side !== side || !c.words?.length) continue;
    const f = hits(t, c.words);
    if (f.length && (!best || f.length > best.words.length)) best = { id: c.id, words: f };
  }
  return best;
}

// ---------- people ----------
const NOBODY = new Set(['', 'me', 'myself', 'i', 'george', 'unknown', 'unclear', 'someone', 'somebody', 'speaker', 'user', 'n/a', 'none', 'self', 'other', 'others', 'everyone', 'group', 'family', 'kids', 'the kids', 'unknown speaker', 'unknown person',
  'high', 'crm alert', 'calls i made', 'day in review', 'week in review']); // the last ones are labels the scan writes, not people
// A number is only a sender when it is long enough to be a phone number.
const isNobody = n => NOBODY.has(fold(n)) || (!/\p{L}/u.test(n) && String(n).replace(/\D/g, '').length < 7) || /^(unknown|speaker|unidentified)\b/.test(fold(n));
const tidy = n => clean(String(n ?? '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' '), 80);

function loadPeople(store) {
  const mine = store.read(F.people, {}), edits = mine.people || {}, byId = {};
  const add = (id, p) => { byId[id] = { id, name: '', aka: [], relation: '', group: 'other', always: '', birthday: '', notes: '', photo: '', ...byId[id], ...p }; };
  for (const f of arr(store.read(F.settings, {}).family)) {
    const p = typeof f === 'string' ? { name: f } : f; if (!p?.name) continue;
    add('f-' + slug(p.name), { name: String(p.name), aka: arr(p.aka).map(String), group: 'family' });
  }
  for (const p of arr(store.read(F.peopleSeed, []))) {
    if (!p?.name) continue;
    // A seed for someone already listed (same name or nickname) adds to them instead of making a second person.
    const names = [p.name, ...arr(p.aka)].map(fold);
    const same = Object.values(byId).find(x => [x.name, ...x.aka].some(n => names.includes(fold(n))));
    const id = same?.id || 'f-' + slug(p.name);
    add(id, { name: clean(p.name, 80), relation: clean(p.relation, 60), group: clean(p.group, 20) || same?.group || 'family', birthday: clean(p.birthday, 10),
      aka: [...new Set([...(same ? [same.name, ...same.aka] : []), ...arr(p.aka).map(String)])] });
  }
  for (const [id, p] of Object.entries(edits)) {
    const base = byId[id];
    add(id, { ...p, aka: [...new Set([...(base ? [base.name, ...base.aka] : []), ...arr(p.aka)])] });
  }
  const list = Object.values(byId).filter(p => p.name && !p.removed);
  for (const p of list) p.aka = p.aka.filter(a => fold(a) !== fold(p.name));
  const exact = new Map(), first = new Map();
  for (const p of list) for (const n of [p.name, ...p.aka]) if (!exact.has(fold(n))) exact.set(fold(n), p);
  for (const p of list) { const w = fold(p.name).split(' '); if (w.length > 1 && !NOBODY.has(w[0])) first.set(w[0], first.has(w[0]) ? null : p); }
  const find = n => { const k = fold(tidy(n)); return exact.get(k) || (k.includes(' ') ? null : first.get(k)) || null; };
  const ignored = new Set(arr(mine.ignored).map(fold));
  // "Ana, Luis" is two people. "Smith and Sons" stays one name unless a part of it is somebody we know.
  const split = who => arr(Array.isArray(who) ? who : String(who ?? '').split(/\s*[,;/+]\s*/)).flatMap(n => {
    n = tidy(typeof n === 'object' ? n?.name : n);
    if (find(n)) return [n];
    const parts = n.split(/\s+(?:and|&|y)\s+/i);
    return parts.length > 1 && parts.some(find) ? parts : [n];
  });
  const resolve = who => {
    const out = [], seen = new Set();
    for (const n of split(who)) {
      const p = find(n);
      if (!p && (isNobody(n) || ignored.has(fold(n)))) continue;
      const key = p ? p.id : fold(n); if (seen.has(key)) continue; seen.add(key);
      out.push(p ? { id: p.id, name: p.name } : { id: null, name: n });
    }
    return out;
  };
  const mentioned = text => { // people named inside something George wrote
    const t = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ')} `;
    return list.filter(p => [p.name, fold(p.name).split(' ')[0], ...p.aka].some(n => fold(n).length > 2 && !NOBODY.has(fold(n)) && t.includes(` ${fold(n).replace(/[^a-z0-9]+/g, ' ')} `)) && first.get(fold(p.name).split(' ')[0]) !== null)
      .map(p => ({ id: p.id, name: p.name }));
  };
  return { list, byId: Object.fromEntries(list.map(p => [p.id, p])), find, resolve, mentioned };
}

// ---------- context, rebuilt only when a file in the folder changes ----------
const memo = new WeakMap();
function context(store) {
  const v = store.version(); let c = memo.get(store);
  if (c && c.v === v) return c;
  c = { v, store, posts: new Map(), people: loadPeople(store), edits: store.read(F.posts, {}), splits: store.read(F.splits, {}),
    picks: store.read(F.picks, {}), names: arr(store.read(F.placeNames, [])), checkins: arr(store.read(F.checkins, [])), done: store.read(F.done, {}),
    cats: [...CATS, ...arr(store.read(F.cats, [])).map(x => ({ ...x, words: [] }))] };
  const set = new Set(c.checkins.map(x => x.date));
  for (const n of store.list()) { const m = DATE_FILE.exec(n); if (m) set.add(m[1]); }
  c.dates = [...set].sort().reverse();
  memo.set(store, c); return c;
}

// ---------- places ----------
const placeKey = v => slug(v.name || v.address || 'unknown place');
function placeName(pt, names) {
  let best = null;
  for (const n of names) { const d = meters(pt, n); if (d <= 150 && (!best || d < best.d)) best = { d, name: n.name }; }
  return best?.name || null;
}
function dayPlaces(c, date) {
  const raw = c.store.read(`${date}.places.json`, null), mine = c.checkins.filter(x => x.date === date);
  if (!raw && !mine.length) return null;
  const meals = arr(raw?.meals).map(m => { const pk = c.picks[`${date}/${m.id}`]; return { ...m, pick: pk?.pick ?? null, notMeal: !!pk?.notMeal, confirmed: !!pk }; });
  const picked = id => meals.find(m => m.id === id && m.pick)?.pick || null;
  const visits = arr(raw?.visits).map(v => ({ ...v, name: placeName(v, c.names) || picked(v.id) || (v.home ? 'Home' : null) }));
  for (const x of mine) visits.push({ id: x.id, mine: true, start: x.start, end: null, minutes: 0, lat: x.lat, lon: x.lon, name: x.name, address: '', with: x.with || [], note: x.note || '' });
  for (const v of visits) v.key = placeKey(v);
  visits.sort((a, b) => a.start - b.start);
  return { visits, meals };
}

// ---------- posts ----------
// Everything that comes in (a Bee conversation, a text, an email, a note, a meal) becomes one kind of thing: a post with
// people, a category, a side (personal or business) and a place.
const lines = t => String(t || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const GAP = 10; // minutes of silence inside one recording that start a new conversation
const CHATS = new Set(['text', 'whatsapp', 'email']); // people answer these hours later, so silence says nothing

// A Bee line reads "- Unknown (17:31): Hello", and Bee often sends the lines out of order.
const BEE_LINE = /^- [^(]{1,60} \((\d{1,2}:\d{2})\):/;
const lineMin = row => minutesOf(BEE_LINE.exec(row)?.[1] ?? row);
function inOrder(rec) {
  const rows = lines(rec.transcript); if (!rows.some(r => BEE_LINE.test(r))) return rec.transcript;
  const first = minutesOf(rec.time) ?? 0; let last = 0;
  // Counted from ten minutes before the start, so a recording that runs past midnight stays in order. A line with no time stays with the one above it.
  return rows.map(row => { const m = BEE_LINE.test(row) ? lineMin(row) : null; if (m !== null) last = (m - first + 1450) % 1440; return { row, at: last }; })
    .sort((a, b) => a.at - b.at).map(x => x.row).join('\n');
}
function cutsOf(c, id, rows, source) {
  if (Array.isArray(c.splits[id])) return c.splits[id].filter(n => n > 0 && n < rows.length);
  if (CHATS.has(source)) return [];
  const cuts = []; let last = null;
  rows.forEach((r, i) => { const m = lineMin(r); if (m === null) return; if (last !== null && m - last >= GAP) cuts.push(i); last = m; });
  return cuts;
}

// Who speaks in a stretch of transcript, from lines like "3:41 PM Ray: Are you coming?"
function speakers(c, rows) {
  const names = rows.map(r => /^\[?(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*[-–]?\s*)?([\p{L}][\p{L}.’' -]{0,40}):\s/iu.exec(r)?.[1]).filter(n => n && fold(n) !== 'you');
  return [...new Set(names)].filter(n => c.people.resolve([n]).length);
}

function divide(c, base) {
  const { rec, id } = base, made = [];
  if (arr(rec.segments).length > 1 && !Array.isArray(c.splits[id])) {
    rec.segments.forEach((s, i) => made.push({ ...base, id: i ? `${id}.${slug(s.id || s.time || 's' + i)}` : id, who: s.people || s.who || '', title: s.title || '', text: s.summary || '',
      time: s.time || base.time, side: SIDES.includes(s.side) ? s.side : base.side, cat: s.category || '', transcript: s.transcript || '', rec: null }));
    const seen = {}; for (const m of made) { if (seen[m.id]) m.id += '-' + seen[m.id]; seen[m.id] = (seen[m.id] || 0) + 1; }
  } else {
    const rows = lines(rec.transcript), cuts = cutsOf(c, id, rows, base.source), chat = CHATS.has(base.source);
    if (chat) base.who = [...(Array.isArray(base.who) ? base.who : [base.who]), ...speakers(c, rows)]; // whoever wrote in a group counts too
    if (!cuts.length) return [base];
    [0, ...cuts].forEach((from, i) => {
      const part = rows.slice(from, cuts[i] ?? rows.length), at = lineMin(part[0]);
      made.push({ ...base, id: i ? `${id}.${from}` : id, title: i ? '' : base.title, text: i ? part.slice(0, 3).join(' ').slice(0, 280) : base.text,
        time: i && at !== null ? clock(at) : base.time, transcript: part.join('\n'), cat: i && !chat ? '' : base.cat, who: i && !chat ? speakers(c, part) : base.who, rec: null });
    });
  }
  made.forEach((m, i) => { m.part = i + 1; m.parts = made.length; m.root = id; });
  return made;
}

function postsOf(c, date) {
  if (c.posts.has(date)) return c.posts.get(date);
  const day = c.store.read(`${date}.json`, null) || {}, notes = arr(c.store.read(`${date}.notes.json`, [])), pl = dayPlaces(c, date);
  const raw = [], used = {};
  const add = (side, kind, source, x) => {
    const key = x.id ? `${kind}|${x.id}` : `${side}|${kind}|${source}|${x.time || ''}|${x.time ? '' : fold(x.who) + (x.title || x.text || '')}`;
    let id = `${date}_${hash(key)}`; if (used[id]) id += '-' + used[id]++; else used[id] = 1;
    const p = { date, side, kind, source, title: '', text: '', time: '', who: '', cat: '', transcript: '', ...x, id };
    raw.push(...(kind === 'talk' ? divide(c, p) : [p]));
  };
  for (const side of SIDES) {
    const s = day[side]; if (!s || typeof s !== 'object') continue;
    const recs = arr(s.recordings), twin = e => recs.some(r => (r.id && r.id === e.id) || (e.time && r.time === e.time && r.source === e.channel && fold(r.who) === fold(e.who)));
    for (const x of recs) { const r = { ...x, transcript: inOrder(x), ...(Array.isArray(x.segments) ? { segments: x.segments.map(g => ({ ...g, transcript: inOrder({ time: g.time || x.time, transcript: g.transcript }) })) } : {}) }; add(side, 'talk', r.source || 'bee', { id: r.id, who: r.people || r.who, title: r.title, text: r.summary, time: r.time, transcript: r.transcript, location: r.location, cat: r.category, rec: r }); }
    for (const e of arr(s.entries)) if (!twin(e)) add(side, 'entry', e.channel || '', { id: e.id, who: e.people || e.who, text: e.what, time: e.time, cat: e.category });
    if (s.mosa) add(side, 'entry', '', { who: 'Mosa', title: 'Today together', text: s.mosa });
  }
  if (!day.personal && !day.business) for (const p of arr(day.people)) add('', 'entry', p.channel || '', { who: p.name, text: p.summary, time: p.time });
  for (const h of arr(day.highlights)) add('personal', 'moment', '', { title: 'Moment to remember', text: String(h) });
  for (const n of notes) raw.push({ id: `${date}_n${n.id}`, noteId: n.id, date, side: n.side || 'personal', kind: 'note', source: 'me', who: arr(n.people), title: '', text: n.text || '', time: n.time || '', cat: n.cat || '', photos: arr(n.photos), location: n.place || '', transcript: '' });
  for (const m of pl?.meals || []) if (!m.notMeal) raw.push({ id: `${date}_m${m.id}`, date, side: 'personal', kind: 'meal', source: 'place', who: m.with || [], cat: 'meals',
    title: `${{ breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' }[m.meal] || 'Meal'}${m.pick || m.guess ? ' at ' + (m.pick || m.guess) : ' out'}`, text: '', time: clock(central(m.start).min), transcript: '', meal: m });
  for (const v of pl?.visits || []) if (v.mine) raw.push({ id: `${date}_c${v.id}`, date, side: 'personal', kind: 'checkin', source: 'place', who: v.with, cat: 'meals', title: `At ${v.name}`, text: v.note, time: clock(central(v.start).min), transcript: '', location: v.name, checkin: v.id });

  const out = raw.map(p => finish(c, p, pl)).sort((a, b) => (b.min ?? -1) - (a.min ?? -1));
  c.posts.set(date, out); return out;
}

function finish(c, p, pl) {
  const e = c.edits[p.id] || {}, body = `${p.title || ''} ${p.text || ''}`.trim(), about = body.length > 40 ? body : `${body} ${String(p.transcript || '').slice(0, 6000)}`;
  let side = e.side || p.side;
  if (!side) side = (classify(about, 'business', c.cats)?.words.length || 0) > (classify(about, 'personal', c.cats)?.words.length || 0) ? 'business' : 'personal';
  let people = e.people ? e.people.map(x => c.people.byId[x] ? { id: x, name: c.people.byId[x].name } : c.people.resolve([x])[0]).filter(Boolean) : c.people.resolve(p.who);
  if (!e.people && !people.length && p.kind === 'note') people = c.people.mentioned(p.text);
  const known = people.map(x => c.people.byId[x.id]).filter(Boolean), ok = id => c.cats.some(x => x.id === id && x.side === side);
  let cat = '', why = '';
  const scan = p.cat && c.cats.find(x => x.side === side && [fold(x.id), fold(x.name)].includes(fold(p.cat)))?.id;
  const always = known.find(x => x.always && ok(x.always)), guess = classify(about, side, c.cats);
  if (e.cat && (ok(e.cat) || e.cat === OTHER)) { cat = e.cat; why = 'You chose this.'; }
  else if (always) { cat = always.always; why = `You file everything with ${always.name} here.`; }
  else if (scan === 'friends' && known.length && known.every(x => x.group === 'family')) { cat = 'family'; why = `${known[0].name} is family.`; }
  else if (scan) { cat = scan; why = p.source === 'me' ? 'You chose this.' : p.source === 'place' ? 'It came from a place you went.' : 'Picked when the conversation was read.'; }
  else if (guess) { cat = guess.id; why = `It mentions ${guess.words.slice(0, 3).map(w => `“${w}”`).join(', ')}.`; }
  else if (side === 'personal' && known.some(x => x.group === 'family')) { cat = 'family'; why = `${known.find(x => x.group === 'family').name} is family.`; }
  else if (side === 'personal' && known.some(x => x.group === 'friends')) { cat = 'friends'; why = `${known.find(x => x.group === 'friends').name} is a friend.`; }
  else if (side === 'business' && known.some(x => x.group === 'customers')) { cat = 'customers'; why = `${known.find(x => x.group === 'customers').name} is a customer.`; }
  else { cat = OTHER; why = 'Nothing in it matched a category yet.'; }
  const min = minutesOf(p.time);
  const at = min === null ? null : (pl?.visits || []).find(v => !v.mine && v.end && central(v.start).min <= min && min <= central(v.start).min + (v.end - v.start) / 6e4);
  const named = p.meal ? p.meal.pick || p.meal.guess : p.location;
  const here = at && at.name ? { name: at.name, key: at.key } : null; // a recording's own location is only an address, so a named stop says it better
  const place = p.kind === 'talk' && here ? here : named ? { name: named, key: slug(named) } : here;
  const { rec, who, cat: _c, location, meal, ...rest } = p;
  return { ...rest, title: String(p.title || ''), text: String(p.text || ''), time: (STAMP.test(p.time) || /^\d{1,2}:\d{2}$/.test(p.time)) && min !== null ? clock(min) : p.time || '', min, side, people, cat, why, place, edited: !!c.edits[p.id],
    ...(meal ? { meal: { id: meal.id, confirmed: meal.confirmed, address: meal.address, options: arr(meal.candidates).slice(0, 5).map(x => x.name) } } : {}) };
}
const publicPost = p => { const { transcript, min, ...r } = p; return { ...r, hasTranscript: !!transcript }; };
const matches = (p, q) => fold(`${p.title} ${p.text} ${p.people.map(x => x.name).join(' ')} ${p.place?.name || ''} ${p.transcript || ''}`).includes(q);
const postById = (c, id) => DATE.test(id.slice(0, 10)) ? postsOf(c, id.slice(0, 10)).find(p => p.id === id) : null;

function todos(c, side) {
  const seen = new Set(), out = [];
  for (const date of c.dates) for (const t of arr(c.store.read(`${date}.json`, null)?.[side]?.todo)) {
    if (!t?.text) continue;
    const id = String(t.id || hash(t.text)); if (seen.has(id)) continue; seen.add(id);
    const crm = /unlinked (https:\/\/\S+)/.exec(t.from || '');
    out.push({ id, date, text: String(t.text), due: t.due || '', people: c.people.resolve(t.who), link: crm?.[1] || '', needsYou: t.from === 'needs-you', done: c.done[id] || null });
  }
  return out;
}

function topPlaces(c, end, n) {
  const by = {};
  for (let i = 0; i < n; i++) {
    const date = addDays(end, -i);
    for (const v of dayPlaces(c, date)?.visits || []) {
      const e = by[v.key] ||= { key: v.key, name: v.name || v.address || 'Unknown place', named: !!v.name, home: !!v.home, address: v.address, lat: v.lat, lon: v.lon, minutes: 0, visits: 0, days: new Set(), last: date, people: new Map() };
      e.minutes += Number(v.minutes) || 0; e.visits++; e.days.add(date); e.address ||= v.address;
      for (const p of c.people.resolve(v.with)) e.people.set(p.id || p.name, p);
    }
  }
  return Object.values(by).map(e => ({ ...e, days: e.days.size, people: [...e.people.values()] })).sort((a, b) => b.minutes - a.minutes || b.visits - a.visits);
}

// ---------- growth (health, family, faith, learning) ----------
function growth(c, end) {
  const store = c.store, settings = store.read(F.settings, {});
  const family = arr(settings.family).map(f => typeof f === 'string' ? { name: f, aka: [] } : { name: String(f?.name || ''), aka: arr(f?.aka) }).filter(f => f.name);
  const match = n => family.find(f => [f.name, ...f.aka].some(a => fold(a) === fold(n) || fold(n).startsWith(fold(a) + ' ')));
  const dates = c.dates.filter(d => d <= end), byDate = Object.fromEntries(dates.map(d => [d, store.read(`${d}.json`, null) || {}])), weights = {};
  for (const d of dates) { const w = Number(byDate[d].growth?.weight); if (w > 50 && w < 500) weights[d] = { date: d, lbs: w, source: 'scan' }; }
  for (const w of store.read(F.weights, [])) if (w.date <= end && Number(w.lbs) > 0) weights[w.date] = { date: w.date, lbs: Number(w.lbs), source: 'me' };
  const last = {};
  for (const d of dates) {
    const names = [...arr(byDate[d].growth?.family).map(f => f.name), ...arr(byDate[d].people).map(p => p.name), ...postsOf(c, d).flatMap(p => p.people.map(x => x.name))];
    for (const n of names) { const who = match(n)?.name; if (who && (!last[who] || last[who] < d)) last[who] = d; }
  }
  const week = [];
  for (let i = 6; i >= 0; i--) { const date = addDays(end, -i), g = byDate[date]?.growth || {}; week.push({ date, walk: g.walk ?? null, family: arr(g.family), faith: arr(g.faith), learning: arr(g.learning) }); }
  return {
    end, settings: { weight: settings.weight || null, family: family.map(f => f.name) }, weights: Object.values(weights).sort((a, b) => a.date < b.date ? -1 : 1),
    lastContact: family.map(({ name }) => ({ name, date: last[name] || null, days: last[name] ? daysBetween(last[name], end) : null })),
    week, reflection: arr(store.read(`${end}.notes.json`, [])).filter(n => /^weekly review/i.test(n.text || '')),
  };
}

// ---------- the API ----------
const bad = (msg, code = 400) => [code, { error: msg }], ok = (x = {}) => [200, { ok: true, ...x }];
const newId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
const GROUPS = ['family', 'friends', 'church', 'customers', 'team', 'other'];

// Returns [status, body], or null when the address is not one of ours.
export function handle(store, method, path, q, body = {}) {
  const c = context(store), GET = method === 'GET', POST = method === 'POST', DEL = method === 'DELETE'; let m;
  body = body && typeof body === 'object' ? body : {};

  if (GET && path === '/api/posts') {
    const side = q.get('side') || 'personal', person = q.get('person'), cat = q.get('cat'), place = q.get('place'), day = DATE.test(q.get('day') || '') ? q.get('day') : '', text = fold(q.get('q'));
    const from = Math.max(0, Number(q.get('from')) || 0), limit = Math.min(100, Number(q.get('limit')) || 40), counts = {}, hit = [];
    for (const date of day ? [day] : c.dates) {
      const add = [];
      for (const p of postsOf(c, date)) {
        if (side !== 'all' && p.side !== side) continue;
        if (person && !p.people.some(x => x.id === person)) continue;
        if (place && p.place?.key !== place) continue;
        if (text && !matches(p, text)) continue;
        counts[p.cat] = (counts[p.cat] || 0) + 1;
        if (!cat || p.cat === cat) add.push(p);
      }
      hit.push(...add);
    }
    const page = hit.slice(from, from + limit), days = {};
    for (const p of page) if (!(p.date in days)) { const d = store.read(`${p.date}.json`, null); days[p.date] = String(side === 'all' ? '' : d?.[side]?.summary || (side === 'personal' && !d?.personal ? d?.summary || '' : '')); }
    return [200, { posts: page.map(publicPost), total: hit.length, next: from + limit < hit.length ? from + limit : null, counts, days }];
  }
  if ((m = /^\/api\/post\/([\w.-]+)$/.exec(path))) {
    const p = postById(c, m[1]); if (!p) return bad('That post is no longer there', 404);
    if (GET) return [200, { ...publicPost(p), lines: lines(p.transcript) }];
    if (POST) {
      const e = { ...c.edits[p.id] };
      if (body.reset) { const all = { ...c.edits }; delete all[p.id]; store.write(F.posts, all); return ok(); }
      if (body.side && SIDES.includes(body.side) && body.side !== p.side) { e.side = body.side; delete e.cat; }
      const side = e.side || p.side;
      if (body.cat !== undefined) { if (body.cat !== OTHER && !c.cats.some(x => x.id === body.cat && x.side === side)) return bad('Pick a category'); e.cat = body.cat; }
      if (Array.isArray(body.people)) e.people = body.people.map(x => clean(x, 80)).filter(Boolean).slice(0, 20);
      store.write(F.posts, { ...c.edits, [p.id]: e });
      return ok();
    }
  }
  if (POST && (m = /^\/api\/split\/([\w.-]+)$/.exec(path))) { // { at: line } cuts there; { join: true } puts it back together
    const p = postById(c, m[1]); if (!p || p.kind !== 'talk') return bad('That conversation is no longer there', 404);
    const root = p.root || p.id;
    if (body.join) { store.write(F.splits, { ...c.splits, [root]: [] }); return ok({ id: root }); }
    const at = Number(body.at), count = lines(p.transcript).length;
    if (!Number.isInteger(at) || at < 1 || at >= count) return bad('Pick the line where the new conversation starts');
    if (p.parts && !/\.\d+$|^[^.]+$/.test(p.id)) return bad('This one was already divided when it was read. Put it back together first.');
    const base = p.id.includes('.') ? Number(p.id.split('.')[1]) : 0;
    const siblings = postsOf(c, p.date).filter(x => x.root === root).map(x => x.id.includes('.') ? Number(x.id.split('.')[1]) : 0);
    if (siblings.some(Number.isNaN)) return bad('This one was already divided when it was read. Put it back together first.');
    store.write(F.splits, { ...c.splits, [root]: [...new Set([...siblings, base + at])].filter(Boolean).sort((a, b) => a - b) });
    return ok({ id: `${root}.${base + at}` });
  }

  if (GET && path === '/api/cats') return [200, { cats: [...c.cats.map(({ words, ...x }) => x), ...SIDES.map(side => ({ id: OTHER, side, name: 'Not sorted' }))] }];
  if (POST && path === '/api/cats') {
    const name = clean(body.name, 30), side = SIDES.includes(body.side) ? body.side : 'personal'; if (!name) return bad('Type a name');
    const same = c.cats.find(x => x.side === side && fold(x.name) === fold(name)); if (same) return ok({ id: same.id });
    const id = 'my-' + newId(); store.write(F.cats, [...arr(store.read(F.cats, [])), { id, side, name }]); return ok({ id });
  }

  if (GET && path === '/api/people') {
    const stat = {}, fresh = {};
    for (const date of c.dates) for (const p of postsOf(c, date)) for (const x of p.people) {
      const s = x.id ? stat[x.id] ||= { count: 0, last: date, personal: 0, business: 0 } : fresh[fold(x.name)] ||= { name: x.name, count: 0, last: date, personal: 0, business: 0, sample: p.title || p.text.slice(0, 90) };
      s.count++; s[p.side]++;
    }
    const people = c.people.list.map(p => ({ ...p, count: 0, last: null, personal: 0, business: 0, ...stat[p.id] })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const news = Object.values(fresh).map(f => ({ ...f, maybe: c.people.list.find(p => fold(p.name).split(' ')[0] === fold(f.name).split(' ')[0] || p.aka.some(a => fold(a) === fold(f.name).split(' ')[0]))?.id || null }));
    return [200, { people, fresh: news.sort((a, b) => b.count - a.count).slice(0, 60), groups: GROUPS }];
  }
  if (GET && (m = /^\/api\/person\/([\w-]+)$/.exec(path))) {
    const p = c.people.byId[m[1]]; if (!p) return bad('Not in your people', 404);
    const cats = {}, places = {}, photos = []; let count = 0, last = null;
    for (const date of c.dates) {
      for (const x of postsOf(c, date)) if (x.people.some(y => y.id === p.id)) { count++; last ||= date; cats[x.cat] = (cats[x.cat] || 0) + 1; for (const ph of x.photos || []) photos.push({ date, id: ph }); }
      for (const v of dayPlaces(c, date)?.visits || []) if (!v.home && v.name && c.people.resolve(v.with).some(y => y.id === p.id)) (places[v.key] ||= { key: v.key, name: v.name, times: 0 }).times++;
    }
    return [200, { ...p, count, last, cats, places: Object.values(places).sort((a, b) => b.times - a.times).slice(0, 8), photos: photos.slice(0, 30) }];
  }
  const savePeople = fn => { const f = store.read(F.people, {}), next = { people: { ...f.people }, ignored: arr(f.ignored).slice() }; fn(next); store.write(F.people, next); };
  if (POST && path === '/api/person') {
    const id = body.id ? String(body.id) : 'p-' + newId(), had = c.people.byId[id]; if (body.id && !had) return bad('Not in your people', 404);
    const p = {};
    if (body.name !== undefined || !had) { p.name = clean(body.name, 80); if (!p.name) return bad('Type a name'); }
    if (!had && c.people.find(p.name)) return bad(`${c.people.find(p.name).name} is already in your people`);
    for (const [k, n] of [['relation', 60], ['notes', 4000]]) if (body[k] !== undefined) p[k] = clean(body[k], n);
    if (body.birthday !== undefined) p.birthday = /^(\d{4}-)?\d{2}-\d{2}$/.test(body.birthday) ? body.birthday : '';
    if (body.group !== undefined) p.group = GROUPS.includes(body.group) ? body.group : 'other';
    if (body.always !== undefined) p.always = clean(body.always, 40);
    if (body.aka !== undefined) p.aka = arr(body.aka).map(x => clean(x, 80)).filter(Boolean).slice(0, 20);
    savePeople(f => { const old = f.people[id] || {}; f.people[id] = { ...old, ...p, aka: [...new Set([...(p.aka || old.aka || []), ...(had && p.name && p.name !== had.name ? [had.name] : [])])] }; });
    return ok({ id });
  }
  if (DEL && (m = /^\/api\/person\/([\w-]+)$/.exec(path))) { savePeople(f => { f.people[m[1]] = { ...f.people[m[1]], removed: true }; }); return ok(); }
  if (POST && path === '/api/heard') { // a new name: { name, same: personId } or { name, ignore: true }
    const name = clean(body.name, 80); if (!name) return bad('Which name?');
    if (body.ignore) { savePeople(f => f.ignored.push(name)); return ok(); }
    if (!c.people.byId[body.same]) return bad('Pick a person');
    savePeople(f => { const old = f.people[body.same] || {}; f.people[body.same] = { ...old, aka: [...new Set([...arr(old.aka), name])] }; });
    return ok({ id: body.same });
  }

  if (GET && path === '/api/todos') return [200, { todos: todos(c, q.get('side') === 'business' ? 'business' : 'personal') }];
  if (POST && path === '/api/done') {
    const id = clean(body.id, 200); if (!id) return bad('Which one?');
    const d = { ...c.done }; if (body.done) d[id] = new Date().toISOString(); else delete d[id];
    store.write(F.done, d); return ok();
  }

  if (GET && (m = /^\/api\/day\/([\d-]{10})$/.exec(path))) {
    const d = store.read(`${m[1]}.json`, null), pl = dayPlaces(c, m[1]), i = c.dates.indexOf(m[1]);
    const near = { older: c.dates.find(x => x < m[1]) || null, newer: [...c.dates].reverse().find(x => x > m[1]) || null };
    if (i < 0) return [200, { date: m[1], empty: true, ...near }];
    const side = s => ({ summary: String(d?.[s]?.summary || (s === 'personal' && !d?.personal ? d?.summary || '' : '')), calls: arr(d?.[s]?.calls).map(String) });
    return [200, { date: m[1], ...near, personal: side('personal'), business: side('business'), markdown: d ? '' : store.text(`${m[1]}.md`) || '',
      visits: (pl?.visits || []).map(v => ({ ...v, people: c.people.resolve(v.with) })) }];
  }
  if ((m = /^\/api\/note\/([\d-]{10})(?:\/([a-f0-9]{12}))?$/.exec(path)) && DATE.test(m[1])) {
    const file = `${m[1]}.notes.json`, notes = arr(store.read(file, [])).slice(), i = notes.findIndex(n => n.id === m[2]);
    if (POST && !m[2]) {
      const text = clean(body.text, 20000), photos = arr(body.photos).filter(x => /^[a-f0-9]{16}$/.test(x)).slice(0, 20);
      if (!text && !photos.length) return bad('Write something or add a photo');
      const n = { id: newId(), time: clean(body.time, 20), text, photos, created: new Date().toISOString(), side: body.side === 'business' ? 'business' : 'personal' };
      if (arr(body.people).length) n.people = body.people.map(x => c.people.byId[x]?.name || clean(x, 80)).filter(Boolean);
      if (body.cat && c.cats.some(x => x.id === body.cat && x.side === n.side)) n.cat = body.cat;
      if (body.place) n.place = clean(body.place, 80);
      store.write(file, [...notes, n]); return [200, n];
    }
    if (i < 0) return bad('not found', 404);
    if (DEL) { const [gone] = notes.splice(i, 1); store.write(file, notes); return ok({ removedPhotos: arr(gone.photos) }); }
    if (method === 'PUT') { const text = clean(body.text, 20000); if (!text) return bad('Write something first'); notes[i] = { ...notes[i], text, edited: new Date().toISOString() }; store.write(file, notes); return ok(); }
  }

  if (GET && path === '/api/places') {
    const end = q.get('end') || '', n = Math.min(365, Math.max(1, Number(q.get('days')) || 30)); if (!DATE.test(end)) return bad('end date needed');
    const meals = [];
    for (let i = 0; i < n; i++) for (const p of postsOf(c, addDays(end, -i))) if (p.kind === 'meal') meals.push(publicPost(p));
    return [200, { end, days: n, places: topPlaces(c, end, n).slice(0, 200), meals }];
  }
  if (GET && (m = /^\/api\/place\/([a-z0-9-]+)$/.exec(path))) {
    let place = null; const visits = [];
    for (const date of c.dates) for (const v of dayPlaces(c, date)?.visits || []) if (v.key === m[1]) {
      place ||= { key: v.key, name: v.name || v.address || 'Unknown place', named: !!v.name, address: v.address, lat: v.lat, lon: v.lon };
      place.address ||= v.address; visits.push({ date, id: v.id, start: v.start, end: v.end, minutes: v.minutes, mine: !!v.mine, note: v.note || '', people: c.people.resolve(v.with) });
    }
    // A place can also be known only from what was said or eaten there, with no stop on record.
    if (!place) for (const date of c.dates) { const p = postsOf(c, date).find(x => x.place?.key === m[1]); if (p) { place = { key: m[1], name: p.place.name, named: true, address: p.meal?.address || '' }; break; } }
    return place ? [200, { ...place, visits }] : bad('No visits there yet', 404);
  }
  if (POST && path === '/api/place-name') {
    const lat = Number(body.lat), lon = Number(body.lon), name = clean(body.name, 80);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !name) return bad('Type a name');
    store.write(F.placeNames, [...c.names.filter(n => meters(n, { lat, lon }) > 150), { lat, lon, name }]); return ok({ key: slug(name) });
  }
  if (POST && path === '/api/checkin') {
    const name = clean(body.name, 80), start = Number(body.start) || Date.now(); if (!name) return bad('Where are you?');
    const spot = body.lat != null && body.lon != null && Math.abs(body.lat) <= 90 && Math.abs(body.lon) <= 180 ? { lat: Number(body.lat), lon: Number(body.lon) } : {};
    const x = { id: newId(), date: central(start).date, start, name, note: clean(body.note, 2000), with: arr(body.people).map(p => c.people.byId[p]?.name || clean(p, 80)).filter(Boolean), ...spot };
    store.write(F.checkins, [...c.checkins, x]); return ok({ id: x.id, key: slug(name) });
  }
  if (DEL && (m = /^\/api\/checkin\/([a-f0-9]{12})$/.exec(path))) { store.write(F.checkins, c.checkins.filter(x => x.id !== m[1])); return ok(); }
  if (POST && (m = /^\/api\/meal\/([\d-]{10})\/([a-z0-9-]{1,40})$/.exec(path))) {
    const picks = { ...c.picks }, key = `${m[1]}/${m[2]}`;
    if (body.undo) delete picks[key];
    else { const pick = clean(body.pick, 120); if (!pick && !body.notMeal) return bad('Pick a place or type one'); picks[key] = { pick: body.notMeal ? null : pick, notMeal: !!body.notMeal, at: new Date().toISOString() }; }
    store.write(F.picks, picks); return ok();
  }

  if (GET && path === '/api/growth') { const end = q.get('end') || ''; return DATE.test(end) ? [200, growth(c, end)] : bad('end date needed'); }
  if (POST && path === '/api/weight') {
    const lbs = Math.round(Number(body.lbs) * 10) / 10, date = String(body.date || '');
    if (!DATE.test(date) || !(lbs > 50 && lbs < 500)) return bad('Type your weight, like 200.4');
    const list = store.read(F.weights, []).filter(w => w.date !== date); list.push({ date, lbs, saved: new Date().toISOString() });
    store.write(F.weights, list.sort((a, b) => a.date < b.date ? -1 : 1)); return ok();
  }
  return null;
}
// Used by the server when a cropped picture of a person has been saved.
export function setPersonPhoto(store, id, photo) {
  if (!context(store).people.byId[id]) return false;
  const f = store.read(F.people, {}); store.write(F.people, { ...f, people: { ...f.people, [id]: { ...f.people?.[id], photo } } }); return true;
}
