// The street map on the Places page. The browser asks this server for map files and this server asks OpenFreeMap
// (OpenStreetMap data), so the map company never sees who is looking or the journal's address. Files are kept on disk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAP_HOST = 'https://tiles.openfreemap.org/';
const DAY = 864e5, KEEP = 60 * DAY, MAX = 5e6;
const KINDS = [ // [allowed path, type, how long a saved copy counts as fresh]
  [/^styles\/(liberty|dark)$/, 'application/json', 7 * DAY],
  [/^planet$/, 'application/json', DAY],
  [/^planet\/\w{1,40}\/\d{1,2}\/\d{1,6}\/\d{1,6}\.pbf$/, 'application/x-protobuf', KEEP],
  [/^natural_earth\/ne2sr\/\d\/\d{1,3}\/\d{1,3}\.png$/, 'image/png', KEEP],
  [/^sprites\/\w{1,40}\/ofm(@2x)?\.json$/, 'application/json', KEEP],
  [/^sprites\/\w{1,40}\/ofm(@2x)?\.png$/, 'image/png', KEEP],
  [/^fonts\/[A-Za-z ]{1,40}\/\d{1,5}-\d{1,5}\.pbf$/, 'application/x-protobuf', KEEP],
];

export function mapFiles(dir, get = fetch) {
  const busy = new Map();
  try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > KEEP) fs.rmSync(p); } } catch {}
  async function download(rel, file) {
    const r = await get(MAP_HOST + encodeURI(rel), { headers: { 'User-Agent': 'DayNotesJournal/2.1' }, signal: AbortSignal.timeout(10000) });
    if (r.status === 404 || r.status === 204) return Buffer.alloc(0); // nothing drawn there, such as open sea
    if (!r.ok) throw new Error(`map file ${r.status}`);
    const data = Buffer.from(await r.arrayBuffer()); if (data.length > MAX) throw new Error('map file too large');
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}`; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file);
    return data;
  }
  // Returns { type, data, seconds }, or null for a path that is not part of the map. Throws when the map cannot be reached.
  return async rel => {
    const kind = KINDS.find(([re]) => re.test(rel)); if (!kind) return null;
    const [, type, fresh] = kind, file = path.join(dir, crypto.createHash('sha256').update(rel).digest('hex').slice(0, 32));
    let age = Infinity; try { age = Date.now() - fs.statSync(file).mtimeMs; } catch {}
    const out = data => ({ type, data, seconds: Math.min(fresh, 30 * DAY) / 1000 });
    if (age < fresh) return out(fs.readFileSync(file));
    if (!busy.has(rel)) busy.set(rel, download(rel, file).finally(() => busy.delete(rel)));
    try { return out(await busy.get(rel)); }
    catch (e) { if (age < Infinity) return out(fs.readFileSync(file)); throw e; } // an old copy beats no map
  };
}
