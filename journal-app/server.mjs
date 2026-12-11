// George's private daily journal. Zero dependencies: needs only Node 18+.
// Reads one file per day from JOURNAL_DIR (YYYY-MM-DD.json, or YYYY-MM-DD.md as a fallback)
// and serves a phone-friendly app with search. Passcode sign-in required for everything.
//
//   node server.mjs --set-passcode 123456   (once, saves a hashed passcode)
//   node server.mjs                          (runs on port 4747)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JOURNAL_DIR = process.env.JOURNAL_DIR || path.join(os.homedir(), 'MarvaTextScan', 'journal');
const PORT = process.env.PORT || '4747';
const CONFIG = path.join(HERE, 'config.json');
const PUBLIC = path.join(HERE, 'public');
const SESSION_DAYS = 90;

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return {}; }
}
function saveConfig(c) { fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 }); }

// ---- passcode setup ----
const argi = process.argv.indexOf('--set-passcode');
if (argi !== -1) {
  const code = process.argv[argi + 1];
  if (!code || code.length < 10) { console.error('Password must be at least 10 characters.'); process.exit(1); }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 64).toString('hex');
  const c = loadConfig();
  c.salt = salt; c.hash = hash; c.secret = crypto.randomBytes(32).toString('hex'); // new secret signs everyone out
  saveConfig(c);
  console.log('Passcode saved.');
  process.exit(0);
}

// In the cloud the secrets come from environment variables; locally from config.json.
let config = loadConfig();
if (process.env.PASSCODE_HASH) config = { ...config, salt: process.env.PASSCODE_SALT, hash: process.env.PASSCODE_HASH };
if (process.env.SESSION_SECRET) config.secret = process.env.SESSION_SECRET;
const UPLOAD_TOKEN = process.env.UPLOAD_TOKEN || config.uploadToken || '';
if (!config.hash || !config.secret) { console.error('No passcode yet. Run: node server.mjs --set-passcode <code>'); process.exit(1); }
fs.mkdirSync(JOURNAL_DIR, { recursive: true });

// ---- sessions (signed cookie, no server state) ----
function sign(v) { return crypto.createHmac('sha256', config.secret).update(v).digest('hex'); }
function makeToken() { const exp = String(Date.now() + SESSION_DAYS * 864e5); return `${exp}.${sign(exp)}`; }
function validToken(t) {
  if (!t) return false;
  const [exp, sig] = t.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}
function cookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

// Lockout: every 5 wrong tries locks sign-in, 5 minutes the first time, doubling each time after (max 24 hours).
const fails = { n: 0, until: 0, locks: 0 };

// ---- journal data ----
const DATE_RE = /^(\d{4}-\d{2}-\d{2})\.(notes\.json|json|md)$/;
// Growth tracking settings (family names, weight goal) live in the data folder, not in this public code.
const SETTINGS_FILE = 'growth-settings.json', WEIGHTS_FILE = 'weights.json';

function readDay(date) {
  const j = path.join(JOURNAL_DIR, `${date}.json`);
  const m = path.join(JOURNAL_DIR, `${date}.md`);
  let day = null;
  if (fs.existsSync(j)) {
    try { day = JSON.parse(fs.readFileSync(j, 'utf8')); } catch { day = null; }
  }
  if (!day && fs.existsSync(m)) day = { date, markdown: fs.readFileSync(m, 'utf8') };
  const notes = readNotes(date);
  if (!day && !notes.length) return null;
  day ||= { date };
  day.notes = notes;
  day.date = date;
  day.people ||= []; day.filed ||= []; day.highlights ||= [];
  day.personal = side(day.personal); day.business = side(day.business);
  const done = readJson(DONE_FILE, {});
  for (const k of SIDES) for (const t of day[k].todo) t.done = done[`${date}:${t.id}`] || null;
  if (!day.markdown && fs.existsSync(m)) day.markdown = fs.readFileSync(m, 'utf8');
  return day;
}

// Two journals: business and personal. The scan fills day.business / day.personal:
//   { summary, mosa (personal only), entries:[{time,who,channel,what,crm}], todo:[{id,text,due,who,from}], calls:[...],
//     recordings:[{time,end,source:'bee'|'text'|'email'|'whatsapp'|'call',who,title,summary,transcript}] }
// recordings keep the whole Bee conversation (or text thread / email) so nothing is lost.
// To-dos are things that used to go on the calendar ("Unlinked:" items, follow-ups); George ticks them off here.
const SIDES = ['personal', 'business'], DONE_FILE = 'done.json';
const arr = v => Array.isArray(v) ? v : [];
function todoId(t) { return String(t.id || crypto.createHash('sha1').update(String(t.text || '')).digest('hex').slice(0, 12)).slice(0, 80); }
function side(v) {
  const o = v && typeof v === 'object' ? v : {};
  return { summary: o.summary || '', mosa: o.mosa || '', entries: arr(o.entries), calls: arr(o.calls), recordings: arr(o.recordings),
    todo: arr(o.todo).filter(t => t && t.text).map(t => ({ ...t, id: todoId(t) })) };
}
const noteSide = n => n.side === 'business' ? 'business' : 'personal';

// George's own hand-written entries live in a separate file the hourly scan never touches.
function notesPath(date) { return path.join(JOURNAL_DIR, `${date}.notes.json`); }
function readNotes(date) { try { return JSON.parse(fs.readFileSync(notesPath(date), 'utf8')); } catch { return []; } }
function writeNotes(date, notes) {
  const tmp = notesPath(date) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(notes, null, 2)); fs.renameSync(tmp, notesPath(date));
}

function listDates() {
  let names = [];
  try { names = fs.readdirSync(JOURNAL_DIR); } catch { return []; }
  const set = new Set();
  for (const n of names) { const mm = n.match(DATE_RE); if (mm) set.add(mm[1]); }
  return [...set].sort().reverse();
}

function sideText(x) {
  return [x.summary, x.mosa, ...x.calls, ...x.entries.map(e => `${e.who || ''} ${e.what || ''} ${e.crm || ''}`),
    ...x.todo.map(t => `${t.text} ${t.who || ''} ${t.from || ''}`),
    ...x.recordings.map(r => `${r.who || ''} ${r.title || ''} ${r.summary || ''} ${r.transcript || ''}`)];
}
function dayText(d, only) {
  if (only) return [...d.notes.filter(n => noteSide(n) === only).map(n => n.text), ...sideText(d[only]),
    ...(only === 'personal' ? [d.summary, d.markdown, ...d.highlights, ...d.people.map(p => `${p.name} ${p.summary || ''}`)] : []),
    ...(only === 'business' ? d.filed.filter(f => f.where === 'crm').map(f => `${f.what || ''} ${f.contact || ''}`) : [])]
    .filter(Boolean).join('\n');
  return [...d.notes.map(n => n.text), d.summary, d.markdown, ...d.highlights, ...sideText(d.personal), ...sideText(d.business),
    ...d.people.map(p => `${p.name} ${p.channel || ''} ${p.summary || ''}`),
    ...d.filed.map(f => `${f.where || ''} ${f.what || ''} ${f.contact || ''}`)].filter(Boolean).join('\n');
}

function snippet(text, q) {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return text.slice(0, 160);
  const s = Math.max(0, i - 70);
  return (s ? '…' : '') + text.slice(s, i + q.length + 90).replace(/\s+/g, ' ') + '…';
}

// ---- growth (health, family, faith, learning) ----
// Each automatic day entry may carry growth: { weight, walk, family:[{name,what}], faith:[{kind,what}], learning:[...] }.
// George can also type a weigh-in on the Growth page; those go in weights.json and win over the scan for that day.
function readJson(name, fallback) { try { return JSON.parse(fs.readFileSync(path.join(JOURNAL_DIR, name), 'utf8')); } catch { return fallback; } }
function writeJson(name, v) {
  const f = path.join(JOURNAL_DIR, name), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2)); fs.renameSync(tmp, f);
}
function addDays(date, n) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5); }
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function growth(end) {
  const settings = readJson(SETTINGS_FILE, {});
  // family: ["Name", ...] or [{ name, aka: ["nickname", ...] }, ...]
  const family = (Array.isArray(settings.family) ? settings.family : [])
    .map(f => typeof f === 'string' ? { name: f, aka: [] } : { name: String(f.name || ''), aka: Array.isArray(f.aka) ? f.aka : [] })
    .filter(f => f.name);
  const match = n => family.find(f => [f.name, ...f.aka].some(a => same(a, n) || String(n || '').toLowerCase().startsWith(String(a).toLowerCase() + ' ')));
  const dates = listDates().filter(d => d <= end);
  const byDate = {}; for (const d of dates) byDate[d] = readDay(d);
  const weights = {};
  for (const d of dates) { const w = Number(byDate[d]?.growth?.weight); if (w > 50 && w < 500) weights[d] = { date: d, lbs: w, source: 'scan' }; }
  for (const w of readJson(WEIGHTS_FILE, [])) if (w.date <= end && Number(w.lbs) > 0) weights[w.date] = { date: w.date, lbs: Number(w.lbs), source: 'me' };
  // Last time each family member came up: a growth.family entry, or a conversation listed under people.
  const last = {};
  for (const d of dates) {
    const g = byDate[d]?.growth || {};
    const names = [...(g.family || []).map(f => f.name), ...(byDate[d]?.people || []).map(p => p.name)];
    for (const n of names) {
      const who = match(n)?.name;
      if (!who) continue;
      if (!last[who] || last[who] < d) last[who] = d;
    }
  }
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(end, -i), d = byDate[date], g = d?.growth || {};
    week.push({ date, walk: g.walk ?? null, family: g.family || [], faith: g.faith || [], learning: g.learning || [] });
  }
  const reflection = (byDate[end]?.notes || readNotes(end)).filter(n => /^weekly review/i.test(n.text || ''));
  return {
    end, settings: { weight: settings.weight || null, family: family.map(f => f.name) },
    weights: Object.values(weights).sort((a, b) => a.date < b.date ? -1 : 1),
    lastContact: family.map(f => f.name).map(name => ({ name, date: last[name] || null, days: last[name] ? daysBetween(last[name], end) : null })),
    week, reflection,
  };
}

// ---- http ----
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000', 'Referrer-Policy': 'no-referrer', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const OPEN_FILES = new Set(['/login.html', '/manifest.webmanifest', '/icon.svg', '/icon-180.png', '/icon-512.png', '/style.css']);

function serveFile(res, rel) {
  const p = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!p.startsWith(PUBLIC) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return send(res, 404, { error: 'not found' });
  send(res, 200, fs.readFileSync(p), TYPES[path.extname(p)] || 'application/octet-stream');
}

function readBody(req, max = 1e4) {
  return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > max) req.destroy(); }); req.on('end', () => r(b)); });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const authed = validToken(cookie(req, 'jsess'));

  if (p === '/api/login' && req.method === 'POST') {
    if (Date.now() < fails.until) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
    let code = '';
    try { code = JSON.parse(await readBody(req)).passcode || ''; } catch {}
    const hash = crypto.scryptSync(String(code), config.salt, 64);
    if (crypto.timingSafeEqual(hash, Buffer.from(config.hash, 'hex'))) {
      fails.n = 0; fails.locks = 0;
      return send(res, 200, { ok: true }, undefined, {
        'Set-Cookie': `jsess=${makeToken()}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}` });
    }
    if (++fails.n >= 5) { fails.n = 0; fails.until = Date.now() + Math.min(5 * 60e3 * 2 ** fails.locks++, 864e5); }
    console.log(`Failed sign-in from ${req.headers['x-forwarded-for'] || req.socket.remoteAddress}`);
    return send(res, 401, { error: 'Wrong password' });
  }
  // The Mac mini sends each day's entry here: PUT /api/upload/2026-12-04.json with "Authorization: Bearer <UPLOAD_TOKEN>".
  const um = p.match(/^\/api\/upload\/(\d{4}-\d{2}-\d{2})\.(json|md)$/);
  if (um && (req.method === 'PUT' || req.method === 'POST')) {
    const auth = req.headers.authorization || '';
    const want = 'Bearer ' + UPLOAD_TOKEN;
    if (!UPLOAD_TOKEN || auth.length !== want.length || !crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(want)))
      return send(res, 401, { error: 'bad token' });
    const body = await readBody(req, 5e6);
    if (um[2] === 'json') { try { JSON.parse(body); } catch { return send(res, 400, { error: 'not valid JSON' }); } }
    const tmp = path.join(JOURNAL_DIR, `.${um[1]}.${um[2]}.tmp`);
    fs.writeFileSync(tmp, body); fs.renameSync(tmp, path.join(JOURNAL_DIR, `${um[1]}.${um[2]}`));
    return send(res, 200, { ok: true, saved: `${um[1]}.${um[2]}` });
  }
  // Same token can send the growth settings: PUT /api/upload/growth-settings.json
  if (p === '/api/upload/' + SETTINGS_FILE && (req.method === 'PUT' || req.method === 'POST')) {
    const auth = req.headers.authorization || '';
    const want = 'Bearer ' + UPLOAD_TOKEN;
    if (!UPLOAD_TOKEN || auth.length !== want.length || !crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(want)))
      return send(res, 401, { error: 'bad token' });
    const body = await readBody(req, 1e5);
    try { JSON.parse(body); } catch { return send(res, 400, { error: 'not valid JSON' }); }
    writeJson(SETTINGS_FILE, JSON.parse(body));
    return send(res, 200, { ok: true, saved: SETTINGS_FILE });
  }
  if (p === '/api/logout') return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': 'jsess=; Path=/; Max-Age=0' });

  if (OPEN_FILES.has(p)) return serveFile(res, p);
  if (!authed) {
    if (p.startsWith('/api/')) return send(res, 401, { error: 'sign in' });
    return send(res, 302, '', 'text/plain', { Location: '/login.html' });
  }

  if (p === '/api/days') {
    const days = listDates().map(date => {
      const d = readDay(date) || { people: [], filed: [] };
      const sum = d.summary || (d.markdown || '').replace(/^#.*$/gm, '').trim();
      const first = d.notes?.[0]?.text || '';
      const per = {};
      for (const k of SIDES) {
        const x = d[k] || side(), mine = (d.notes || []).filter(n => noteSide(n) === k);
        per[k] = { summary: (x.summary || mine[0]?.text || '').slice(0, 200), entries: x.entries.length, recordings: x.recordings.length,
          todo: x.todo.length, open: x.todo.filter(t => !t.done).length, notes: mine.length };
      }
      return { date, summary: (sum || first).slice(0, 200), people: d.people.length, filed: d.filed.length, notes: d.notes?.length || 0, ...per };
    });
    return send(res, 200, { days });
  }
  const dm = p.match(/^\/api\/day\/(\d{4}-\d{2}-\d{2})$/);
  const nm = p.match(/^\/api\/note\/(\d{4}-\d{2}-\d{2})(?:\/([a-f0-9]{12}))?$/);
  if (nm && req.method === 'POST' && !nm[2]) {
    let b = {}; try { b = JSON.parse(await readBody(req, 1e5)); } catch {}
    const text = String(b.text || '').trim();
    const notes = readNotes(nm[1]);
    const photos = (Array.isArray(b.photos) ? b.photos : []).filter(x => /^[a-f0-9]{16}$/.test(x)).slice(0, 20);
    if (!text && !photos.length) return send(res, 400, { error: 'Write something or add a photo' });
    const note = { id: crypto.randomBytes(6).toString('hex'), time: String(b.time || '').slice(0, 20), text, photos,
      side: b.side === 'business' ? 'business' : 'personal', created: new Date().toISOString() };
    notes.push(note); writeNotes(nm[1], notes);
    return send(res, 200, note);
  }
  if (nm && nm[2] && (req.method === 'PUT' || req.method === 'DELETE')) {
    const notes = readNotes(nm[1]); const i = notes.findIndex(n => n.id === nm[2]);
    if (i < 0) return send(res, 404, { error: 'not found' });
    if (req.method === 'DELETE') {
      for (const ph of notes[i].photos || []) fs.rmSync(path.join(JOURNAL_DIR, 'photos', nm[1], ph + '.jpg'), { force: true });
      notes.splice(i, 1);
    }
    else { let b = {}; try { b = JSON.parse(await readBody(req, 1e5)); } catch {}
      const text = String(b.text || '').trim(); if (!text) return send(res, 400, { error: 'Write something first' });
      notes[i].text = text; notes[i].edited = new Date().toISOString(); }
    writeNotes(nm[1], notes); return send(res, 200, { ok: true });
  }
  // Photos: the phone shrinks each one to a JPEG first, then sends the raw bytes here.
  const pm = p.match(/^\/api\/photo\/(\d{4}-\d{2}-\d{2})(?:\/([a-f0-9]{16})\.jpg)?$/);
  if (pm && req.method === 'POST' && !pm[2]) {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 15e6) return send(res, 413, { error: 'Photo too large' }); chunks.push(c); }
    const buf = Buffer.concat(chunks);
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 400, { error: 'Not a JPEG' });
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(JOURNAL_DIR, 'photos', pm[1]); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, id + '.jpg'), buf);
    return send(res, 200, { id });
  }
  if (pm && pm[2] && req.method === 'GET') {
    const f = path.join(JOURNAL_DIR, 'photos', pm[1], pm[2] + '.jpg');
    if (!fs.existsSync(f)) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
    return fs.createReadStream(f).pipe(res);
  }
  if (dm) { const d = readDay(dm[1]); return d ? send(res, 200, d) : send(res, 404, { error: 'No entry for that day' }); }

  // Open to-dos across recent days, for the top of each journal.
  if (p === '/api/open') {
    const k = url.searchParams.get('side') === 'business' ? 'business' : 'personal';
    const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30));
    const items = [];
    for (const date of listDates().slice(0, days)) {
      const d = readDay(date); if (!d) continue;
      for (const t of d[k].todo) if (!t.done) items.push({ ...t, date });
    }
    items.sort((a, b) => String(a.due || a.date).localeCompare(String(b.due || b.date)));
    return send(res, 200, { items });
  }
  if (p === '/api/done' && req.method === 'POST') {
    let b = {}; try { b = JSON.parse(await readBody(req)); } catch {}
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) || !b.id) return send(res, 400, { error: 'date and id needed' });
    const done = readJson(DONE_FILE, {}), key = `${b.date}:${String(b.id).slice(0, 80)}`;
    if (b.done === false) delete done[key]; else done[key] = new Date().toISOString();
    writeJson(DONE_FILE, done);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/growth') {
    const end = url.searchParams.get('end') || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return send(res, 400, { error: 'end date needed' });
    return send(res, 200, growth(end));
  }
  if (p === '/api/weight' && req.method === 'POST') {
    let b = {}; try { b = JSON.parse(await readBody(req)); } catch {}
    const lbs = Math.round(Number(b.lbs) * 10) / 10, date = String(b.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(lbs > 50 && lbs < 500)) return send(res, 400, { error: 'Type your weight, like 200.4' });
    const list = readJson(WEIGHTS_FILE, []).filter(w => w.date !== date);
    list.push({ date, lbs, saved: new Date().toISOString() }); list.sort((a, b) => a.date < b.date ? -1 : 1);
    writeJson(WEIGHTS_FILE, list);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const only = SIDES.includes(url.searchParams.get('side')) ? url.searchParams.get('side') : null;
    if (q.length < 2) return send(res, 200, { results: [] });
    const results = [];
    for (const date of listDates()) {
      const d = readDay(date); if (!d) continue;
      const text = dayText(d, only);
      if (text.toLowerCase().includes(q)) results.push({ date, snippet: snippet(text, q) });
    }
    return send(res, 200, { results });
  }

  if (p === '/' || p === '/index.html') return serveFile(res, '/index.html');
  return serveFile(res, p);
});

server.listen(/^\d+$/.test(PORT) ? Number(PORT) : PORT, () => console.log(`Journal running on ${PORT} (reading ${JOURNAL_DIR})`));
