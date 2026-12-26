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
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { handle, setPersonPhoto, FILES } from './core.mjs';
import { mapFiles } from './map.mjs';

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
// core.mjs holds what the journal does; this is the folder it reads and writes. Each file is parsed once until it changes.
const SETTINGS_FILE = FILES.settings, SEED_FILE = FILES.peopleSeed;
const cache = new Map();
function writeFile(name, data) {
  const f = path.join(JOURNAL_DIR, name), tmp = path.join(JOURNAL_DIR, `.${name}.tmp`);
  fs.writeFileSync(tmp, data); fs.renameSync(tmp, f); cache.delete(name); writes++;
}
let writes = 0;
const store = {
  version: () => `${fs.statSync(JOURNAL_DIR).mtimeMs}/${writes}`,
  list: () => { try { return fs.readdirSync(JOURNAL_DIR); } catch { return []; } },
  text: name => { try { return fs.readFileSync(path.join(JOURNAL_DIR, name), 'utf8'); } catch { return ''; } },
  read(name, fallback) {
    const f = path.join(JOURNAL_DIR, name);
    try {
      const { mtimeMs, size } = fs.statSync(f), had = cache.get(name);
      if (had && had.mtimeMs === mtimeMs && had.size === size) return had.value;
      const value = JSON.parse(fs.readFileSync(f, 'utf8')) ?? fallback;
      cache.set(name, { mtimeMs, size, value }); return value;
    } catch { return fallback; }
  },
  write: (name, value) => writeFile(name, JSON.stringify(value, null, 2)),
};

const mapFile = mapFiles(path.join(JOURNAL_DIR, 'map-cache'));

// ---- http ----
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000', 'Referrer-Policy': 'no-referrer', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const OPEN_FILES = new Set(['/login.html', '/manifest.webmanifest', '/icon.svg', '/icon-180.png', '/icon-512.png', '/style.css', '/figtree.woff2']);

const zipped = new Map(); // the map code is large and never changes, so it is sent compressed and kept by the browser
function serveVendor(req, res, rel) {
  const p = path.join(PUBLIC, rel); if (!fs.existsSync(p)) return send(res, 404, { error: 'not found' });
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); if (gz && !zipped.has(rel)) zipped.set(rel, zlib.gzipSync(fs.readFileSync(p)));
  send(res, 200, gz ? zipped.get(rel) : fs.readFileSync(p), TYPES[path.extname(p)] || 'text/plain; charset=utf-8',
    { 'Cache-Control': 'private, max-age=2592000', Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
}

function serveFile(res, rel, extra) {
  const p = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!p.startsWith(PUBLIC) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return send(res, 404, { error: 'not found' });
  send(res, 200, fs.readFileSync(p), TYPES[path.extname(p)] || 'application/octet-stream', extra);
}

function readBody(req, max = 1e4) {
  return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > max) req.destroy(); }); req.on('end', () => r(b)); });
}

async function readBytes(req, max) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) return null; chunks.push(c); }
  return Buffer.concat(chunks);
}
function sendJpeg(res, file) {
  if (!fs.existsSync(file)) return send(res, 404, { error: 'not found' });
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
  fs.createReadStream(file).pipe(res);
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
    writeFile(`${um[1]}.${um[2]}`, body);
    return send(res, 200, { ok: true, saved: `${um[1]}.${um[2]}` });
  }
  // Same token can send the growth settings and a starting list of people: PUT /api/upload/growth-settings.json, .../people-seed.json
  const setting = [SETTINGS_FILE, SEED_FILE].find(f => p === '/api/upload/' + f);
  if (setting && (req.method === 'PUT' || req.method === 'POST')) {
    const auth = req.headers.authorization || '';
    const want = 'Bearer ' + UPLOAD_TOKEN;
    if (!UPLOAD_TOKEN || auth.length !== want.length || !crypto.timingSafeEqual(Buffer.from(auth), Buffer.from(want)))
      return send(res, 401, { error: 'bad token' });
    const body = await readBody(req, 1e5);
    try { JSON.parse(body); } catch { return send(res, 400, { error: 'not valid JSON' }); }
    store.write(setting, JSON.parse(body));
    return send(res, 200, { ok: true, saved: setting });
  }
  if (p === '/api/logout') return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': 'jsess=; Path=/; Max-Age=0' });

  if (OPEN_FILES.has(p)) return serveFile(res, p);
  if (!authed) {
    if (p.startsWith('/api/')) return send(res, 401, { error: 'sign in' });
    return send(res, 302, '', 'text/plain', { Location: '/login.html' });
  }

  // Photos: the phone shrinks each one to a JPEG first, then sends the raw bytes here.
  const pm = p.match(/^\/api\/photo\/(\d{4}-\d{2}-\d{2})(?:\/([a-f0-9]{16})\.jpg)?$/);
  if (pm && req.method === 'POST' && !pm[2]) {
    const buf = await readBytes(req, 15e6);
    if (!buf) return send(res, 413, { error: 'Photo too large' });
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 400, { error: 'Not a JPEG' });
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(JOURNAL_DIR, 'photos', pm[1]); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, id + '.jpg'), buf);
    return send(res, 200, { id });
  }
  if (pm && pm[2] && req.method === 'GET') return sendJpeg(res, path.join(JOURNAL_DIR, 'photos', pm[1], pm[2] + '.jpg'));
  // A person's picture: a square JPEG the phone already cropped.
  const fm = p.match(/^\/api\/face\/([\w-]{1,80})(?:\/([a-f0-9]{16})\.jpg)?$/);
  if (fm && req.method === 'POST' && !fm[2]) {
    const buf = await readBytes(req, 3e6);
    if (!buf) return send(res, 413, { error: 'Photo too large' });
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 400, { error: 'Not a JPEG' });
    const id = crypto.randomBytes(8).toString('hex'), dir = path.join(JOURNAL_DIR, 'faces');
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, id + '.jpg'), buf);
    if (!setPersonPhoto(store, fm[1], id)) { fs.rmSync(path.join(dir, id + '.jpg')); return send(res, 404, { error: 'Not in your people' }); }
    return send(res, 200, { id });
  }
  if (fm && fm[2] && req.method === 'GET') return sendJpeg(res, path.join(JOURNAL_DIR, 'faces', fm[2] + '.jpg'));

  if (p.startsWith('/api/map/') && req.method === 'GET') {
    let f; try { f = await mapFile(decodeURIComponent(p.slice(9))); } catch (e) { console.error('Map:', e.message); return send(res, 502, { error: 'The map could not be reached' }); }
    if (!f) return send(res, 404, { error: 'not found' });
    return f.data.length ? send(res, 200, f.data, f.type, { 'Cache-Control': `private, max-age=${f.seconds}` }) : send(res, 204, '');
  }

  if (p.startsWith('/api/')) {
    let body = {};
    if (req.method !== 'GET') { try { body = JSON.parse(await readBody(req, 1e5)); } catch {} }
    let out;
    try { out = handle(store, req.method, p, url.searchParams, body); }
    catch (e) { console.error(`${req.method} ${p}:`, e); return send(res, 500, { error: 'Something went wrong. Nothing was changed.' }); }
    if (!out) return send(res, 404, { error: 'not found' });
    const gone = /^\/api\/note\/([\d-]{10})\//.exec(p);
    for (const ph of gone && out[1].removedPhotos || []) if (/^[a-f0-9]{16}$/.test(ph)) fs.rmSync(path.join(JOURNAL_DIR, 'photos', gone[1], ph + '.jpg'), { force: true });
    return send(res, ...out);
  }

  // The page may only talk to this server, so no part of the map can go around it.
  if (p === '/' || p === '/index.html') return serveFile(res, '/index.html', { 'Content-Security-Policy': "connect-src 'self' blob: data:" });
  if (/^\/vendor\/[\w.-]+$/.test(p)) return serveVendor(req, res, p);
  return serveFile(res, p);
});

server.listen(/^\d+$/.test(PORT) ? Number(PORT) : PORT, () => console.log(`Journal running on ${PORT} (reading ${JOURNAL_DIR})`));
