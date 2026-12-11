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
const DATE_RE = /^(\d{4}-\d{2}-\d{2})\.(places\.json|notes\.json|json|md)$/;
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
  const places = readPlaces(date);
  if (!day && !notes.length && !places) return null;
  day ||= { date };
  day.notes = notes;
  day.places = places;
  day.date = date;
  day.people ||= []; day.filed ||= []; day.highlights ||= [];
  if (!day.markdown && fs.existsSync(m)) day.markdown = fs.readFileSync(m, 'utf8');
  return day;
}

// George's own hand-written entries live in a separate file the hourly scan never touches.
function notesPath(date) { return path.join(JOURNAL_DIR, `${date}.notes.json`); }
function readNotes(date) { try { return JSON.parse(fs.readFileSync(notesPath(date), 'utf8')); } catch { return []; } }
function writeNotes(date, notes) {
  const tmp = notesPath(date) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(notes, null, 2)); fs.renameSync(tmp, notesPath(date));
}

// ---- places and meals ----
// The Mac mini sends YYYY-MM-DD.places.json each hour: { visits:[{id,start,end,minutes,lat,lon,address,home}],
// meals:[{id,meal,start,end,lat,lon,address,with:[names],heard:[cues],candidates:[{name,kind,meters}],guess}] }.
// George's own choices live in files the upload never touches: meal-picks.json and place-names.json.
const PICKS_FILE = 'meal-picks.json', NAMES_FILE = 'place-names.json';
function meters(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const dl = r(b.lat - a.lat), dn = r(b.lon - a.lon);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function placeName(pt, names) {
  let best = null;
  for (const n of names) { const d = meters(pt, n); if (d <= 150 && (!best || d < best.d)) best = { d, name: n.name }; }
  return best?.name || null;
}
function readPlaces(date) {
  const raw = readJson(`${date}.places.json`, null);
  if (!raw) return null;
  const picks = readJson(PICKS_FILE, {}), names = readJson(NAMES_FILE, []);
  const meals = (raw.meals || []).map(m => {
    const pk = picks[`${date}/${m.id}`];
    return { ...m, pick: pk?.pick ?? null, notMeal: !!pk?.notMeal, confirmed: !!pk };
  });
  // A stop is named by George's place names first, then by the restaurant he picked for a meal there.
  const picked = id => meals.find(m => m.id === id && m.pick)?.pick || null;
  const visits = (raw.visits || []).map(v => ({ ...v, name: placeName(v, names) || picked(v.id) || (v.home ? 'Home' : null) }));
  return { visits, meals };
}
// Where George spends his time: total minutes per place over the last N days (home included).
function topPlaces(end, n) {
  const names = readJson(NAMES_FILE, []), byKey = {};
  for (let i = 0; i < n; i++) {
    const date = addDays(end, -i), pl = readPlaces(date);
    for (const v of pl?.visits || []) {
      const label = v.name || v.address || 'Unknown place';
      const k = label.toLowerCase();
      const e = byKey[k] ||= { name: label, named: !!v.name, address: v.address, lat: v.lat, lon: v.lon, minutes: 0, visits: 0, days: new Set() };
      e.minutes += Number(v.minutes) || 0; e.visits++; e.days.add(date);
    }
  }
  return Object.values(byKey).map(e => ({ ...e, days: e.days.size })).sort((a, b) => b.minutes - a.minutes);
}

function listDates() {
  let names = [];
  try { names = fs.readdirSync(JOURNAL_DIR); } catch { return []; }
  const set = new Set();
  for (const n of names) { const mm = n.match(DATE_RE); if (mm) set.add(mm[1]); }
  return [...set].sort().reverse();
}

// The hourly scan splits each day into a personal part and a business part (journal_sections.py on the Mac mini).
// Both have { summary, mosa, entries[], todo[], recordings[], calls[] }. The Business log page shows only `business`.
const SIDES = ['personal', 'business'];
function sideText(x) {
  if (!x || typeof x !== 'object') return [];
  return [x.summary, x.mosa,
    ...(x.entries || []).map(e => `${e.who || ''} ${e.what || ''}`),
    ...(x.todo || []).map(t => t.text),
    ...(x.recordings || []).map(r => `${r.who || ''} ${r.title || ''} ${r.summary || ''} ${r.transcript || ''}`),
    ...(x.calls || [])].filter(Boolean);
}
function sideCounts(x) {
  return { entries: x?.entries?.length || 0, todo: x?.todo?.length || 0, recordings: x?.recordings?.length || 0, calls: x?.calls?.length || 0 };
}
const hasSide = x => !!x && (x.summary || x.mosa || ['entries', 'todo', 'recordings', 'calls'].some(k => x[k]?.length));

function dayText(d, side) {
  if (side) return sideText(d[side]).join('\n');
  return [...d.notes.map(n => n.text), d.summary, d.markdown, ...d.highlights, ...SIDES.flatMap(s => sideText(d[s])),
    ...d.people.map(p => `${p.name} ${p.channel || ''} ${p.summary || ''}`),
    ...d.filed.map(f => `${f.where || ''} ${f.what || ''} ${f.contact || ''}`),
    ...(d.places?.visits || []).map(v => `${v.name || ''} ${v.address || ''}`),
    ...(d.places?.meals || []).filter(m => !m.notMeal).map(m => `${m.meal} ${m.pick || m.guess || ''} ${(m.with || []).join(' ')}`)].filter(Boolean).join('\n');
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
  const um = p.match(/^\/api\/upload\/(\d{4}-\d{2}-\d{2})\.(places\.json|json|md)$/);
  if (um && (req.method === 'PUT' || req.method === 'POST')) {
    const auth = req.headers.authorization || '';
    const want = 'Bearer ' + UPLOAD_TOKEN;
    if (!UPLOAD_TOKEN || auth.length !== want.length || !crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(want)))
      return send(res, 401, { error: 'bad token' });
    const body = await readBody(req, 5e6);
    if (um[2] !== 'md') { try { JSON.parse(body); } catch { return send(res, 400, { error: 'not valid JSON' }); } }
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

  if (p === '/api/days' && url.searchParams.get('side') === 'business') {
    const days = [];
    for (const date of listDates()) {
      const b = readDay(date)?.business;
      if (!hasSide(b)) continue;
      const first = b.entries?.[0]?.what || b.todo?.[0]?.text || '';
      days.push({ date, summary: String(b.summary || first).slice(0, 200), ...sideCounts(b) });
    }
    return send(res, 200, { days });
  }
  if (p === '/api/days') {
    const days = listDates().map(date => {
      const d = readDay(date) || { people: [], filed: [] };
      const sum = d.personal?.summary || d.summary || (d.markdown || '').replace(/^#.*$/gm, '').trim();
      const first = d.notes?.[0]?.text || '';
      const meals = (d.places?.meals || []).filter(m => !m.notMeal).length, stops = (d.places?.visits || []).filter(v => !v.home).length;
      return { date, summary: (sum || first).slice(0, 200), people: d.people.length, filed: d.filed.length, notes: d.notes?.length || 0, meals, stops };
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
    const note = { id: crypto.randomBytes(6).toString('hex'), time: String(b.time || '').slice(0, 20), text, photos, created: new Date().toISOString() };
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

  // George confirms or changes a meal guess: { pick: "Olive Garden" } or { notMeal: true }; { undo: true } clears it.
  const mm = p.match(/^\/api\/meal\/(\d{4}-\d{2}-\d{2})\/([a-z0-9-]{1,40})$/);
  if (mm && req.method === 'POST') {
    let b = {}; try { b = JSON.parse(await readBody(req)); } catch {}
    const picks = readJson(PICKS_FILE, {}), key = `${mm[1]}/${mm[2]}`;
    if (b.undo) delete picks[key];
    else {
      const pick = String(b.pick || '').trim().slice(0, 120);
      if (!pick && !b.notMeal) return send(res, 400, { error: 'Pick a place or type one' });
      picks[key] = { pick: b.notMeal ? null : pick, notMeal: !!b.notMeal, at: new Date().toISOString() };
    }
    writeJson(PICKS_FILE, picks);
    return send(res, 200, { ok: true });
  }
  // George names a place ("Home", "Office", "Mom's house"); every visit within 150 m gets that name.
  if (p === '/api/place-name' && req.method === 'POST') {
    let b = {}; try { b = JSON.parse(await readBody(req)); } catch {}
    const lat = Number(b.lat), lon = Number(b.lon), name = String(b.name || '').trim().slice(0, 80);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !name) return send(res, 400, { error: 'Type a name' });
    const names = readJson(NAMES_FILE, []).filter(n => meters(n, { lat, lon }) > 150);
    names.push({ lat, lon, name }); writeJson(NAMES_FILE, names);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/places') {
    const end = url.searchParams.get('end') || '', n = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return send(res, 400, { error: 'end date needed' });
    const meals = [];
    for (let i = 0; i < n; i++) {
      const date = addDays(end, -i);
      for (const m of readPlaces(date)?.meals || []) if (!m.notMeal) meals.push({ date, meal: m.meal, place: m.pick || m.guess, confirmed: m.confirmed, with: m.with || [] });
    }
    return send(res, 200, { end, days: n, places: topPlaces(end, n).slice(0, 25), meals });
  }

  if (p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const side = url.searchParams.get('side') === 'business' ? 'business' : '';
    if (q.length < 2) return send(res, 200, { results: [] });
    const results = [];
    for (const date of listDates()) {
      const d = readDay(date); if (!d) continue;
      const text = dayText(d, side);
      if (text.toLowerCase().includes(q)) results.push({ date, snippet: snippet(text, q) });
    }
    return send(res, 200, { results });
  }

  if (p === '/' || p === '/index.html') return serveFile(res, '/index.html');
  return serveFile(res, p);
});

server.listen(/^\d+$/.test(PORT) ? Number(PORT) : PORT, () => console.log(`Journal running on ${PORT} (reading ${JOURNAL_DIR})`));
