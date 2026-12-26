import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mapFiles, MAP_HOST } from '../map.mjs';

const TILE = 'planet/20261220_080001_pt/14/3724/6951.pbf';
function setup() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'map-')), 'tiles'), asked = [], net = { status: 200, down: false };
  const file = mapFiles(dir, async (url, o) => { asked.push([url, o.headers]); if (net.down) throw new Error('offline'); return new Response(net.status === 200 ? 'tile' : null, { status: net.status }); });
  return { dir, asked, net, file };
}
test('a map file is fetched once, then comes from disk, and says nothing about the journal', async () => {
  const m = setup(), [a, b] = await Promise.all([m.file(TILE), m.file(TILE)]);
  assert.equal(String(a.data), 'tile'); assert.equal(String(b.data), 'tile'); await m.file(TILE);
  assert.equal(m.asked.length, 1); assert.equal(m.asked[0][0], MAP_HOST + TILE); assert.deepEqual(Object.keys(m.asked[0][1]), ['User-Agent']);
});
test('only map files can be asked for', async () => {
  const m = setup();
  for (const p of ['', 'http://evil.test/x', '../../etc/passwd', 'planet/../../x', 'styles/other', 'planet/a/1/2/3.pbf?x=1', 'fonts/../x/0-255.pbf']) assert.equal(await m.file(p), null, p);
  assert.equal(m.asked.length, 0); await m.file('fonts/Noto Sans Regular/0-255.pbf'); assert.equal(m.asked[0][0], MAP_HOST + 'fonts/Noto%20Sans%20Regular/0-255.pbf');
});
test('an old copy is used when the map cannot be reached, and an error is not saved', async () => {
  const m = setup(); await m.file('planet'); const f = path.join(m.dir, fs.readdirSync(m.dir)[0]); fs.utimesSync(f, 1, 1);
  m.net.down = true; assert.equal(String((await m.file('planet')).data), 'tile'); await assert.rejects(m.file(TILE));
  m.net.down = false; m.net.status = 500; await assert.rejects(m.file(TILE)); m.net.status = 404; assert.equal((await m.file(TILE)).data.length, 0);
  m.net.status = 200; assert.equal(String((await m.file(TILE)).data), 'tile');
});
