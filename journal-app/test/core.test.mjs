import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, classify } from '../core.mjs';
import { files, NOW } from '../sample/demo.mjs';

function journal(extra = {}) {
  const f = structuredClone({ ...files, ...extra }); let v = 0;
  const store = { version: () => v, list: () => Object.keys(f), text: () => '', read: (n, d) => n in f ? f[n] : d, write: (n, x) => { f[n] = structuredClone(x); v++; } };
  const call = (m, u, b) => { const url = new URL(u, 'http://x'), [code, body] = handle(store, m, url.pathname, url.searchParams, b); if (code !== 200) throw Object.assign(new Error(body.error), { code }); return body; };
  return { f, get: u => call('GET', u), post: (u, b) => call('POST', u, b), del: u => call('DELETE', u) };
}
const all = (j, q = '') => j.get('/api/posts?side=all&limit=100' + q).posts;
const named = (j, title) => all(j).find(p => p.title === title);

test('a long silence starts a new conversation, filed with whoever speaks in it', () => {
  const j = journal(), parts = all(j).filter(p => p.root && p.date === '2026-12-24' && p.time.startsWith('3:'));
  assert.deepEqual(parts.map(p => p.people[0].name).sort(), ['Mateo', 'Ray Dominguez']);
  assert.equal(parts.find(p => p.part === 1).cat, 'school'); assert.equal(parts.find(p => p.part === 2).cat, 'friends');
  assert.equal(j.get('/api/person/f-ray-dominguez').count, 1);
});
test('dividing by hand, dividing again and joining keep each part’s own edits', () => {
  const j = journal(), p = named(j, 'Plans for Christmas morning');
  const { id } = j.post('/api/split/' + p.id, { at: 2 });
  j.post('/api/post/' + id, { people: ['f-carmen'], cat: 'faith' });
  j.post('/api/split/' + p.id, { at: 1 });
  assert.equal(all(j).filter(x => x.root === p.id).length, 3);
  assert.deepEqual([j.get('/api/post/' + id).people[0].name, j.get('/api/post/' + id).cat], ['Carmen', 'faith']);
  j.post('/api/split/' + id, { join: true });
  assert.equal(j.get('/api/post/' + p.id).lines.length, 3);
  assert.throws(() => j.post('/api/split/' + p.id, { at: 99 }));
});
test('joining an automatic division sticks', () => {
  const j = journal(), p = named(j, 'Mateo’s school play'); j.post('/api/split/' + p.id, { join: true });
  assert.equal(j.get('/api/post/' + p.id).lines.length, 7); assert.equal(j.get('/api/post/' + p.id).parts, undefined);
});
test('texts stay one conversation per day, under everyone who wrote, at a readable time', () => {
  const rec = { id: 't1', source: 'text', who: 'Ray', time: '2026-12-20T07:05:09-06:00', title: 'Texts with Ray', transcript: '07:05 Ray: Morning\n09:40 George: Hello, home later\n15:10 Carmen: See you both' };
  const j = journal({ '2026-12-20.json': { personal: { recordings: [rec] } } }), day = () => all(j, '&day=2026-12-20').filter(p => p.kind === 'talk'), [p, ...more] = day();
  assert.equal(more.length, 0); assert.equal(p.time, '7:05 AM'); assert.deepEqual(p.people.map(x => x.name), ['Ray Dominguez', 'Carmen']);
  j.post('/api/split/' + p.id, { at: 1 });
  assert.deepEqual(day().map(x => x.people.length), [2, 2]); // cut by hand, no part loses the people
});
test('recording lines that arrive out of order are put back in order, past midnight too', () => {
  const say = (t, w) => `- Unknown (${t}): ${w}`, rec = { id: 'b1', source: 'bee', time: '2026-12-20T23:50:00-06:00', title: 'Late talk' };
  const j = journal({ '2026-12-20.json': { personal: { recordings: [
    { ...rec, transcript: [say('00:02', 'four'), say('23:51', 'one'), say('23:58', 'three'), say('23:51', 'two'), say('00:20', 'five')].join('\n') }] } } });
  const parts = all(j, '&day=2026-12-20').filter(p => p.kind === 'talk').sort((a, b) => a.part - b.part);
  assert.deepEqual(parts.map(p => p.time), ['11:50 PM', '12:20 AM']); // eighteen quiet minutes start a new one
  assert.deepEqual(parts.flatMap(p => j.get('/api/post/' + p.id).lines.map(l => l.split(': ')[1])), ['one', 'two', 'three', 'four', 'five']);
});
test('a recording shows the named stop it happened at, and an everyday time', () => {
  const at = h => Date.parse(`2026-12-20T${h}:00-06:00`), address = '1 Test St, Edinburg, TX, Hidalgo County, 78539, United States';
  const j = journal({ '2026-12-20.json': { personal: { recordings: [{ id: 'b1', source: 'bee', time: '13:08', location: address, title: 'Talk', transcript: '- Unknown (13:08): Hi' }] } },
    '2026-12-20.places.json': { visits: [{ id: 'v1', start: at('12:00'), end: at('15:00'), minutes: 180, lat: 1, lon: 1, address, home: true }] } });
  const p = named(j, 'Talk'); assert.deepEqual([p.time, p.place.name], ['1:08 PM', 'Home']);
});
test('the scan may use the short name of a category', () => {
  const e = { time: '9:00 AM', channel: 'text', what: 'Hello there', category: 'Jobs' };
  const j = journal({ '2026-12-20.json': { business: { entries: [e] }, personal: { entries: [{ ...e, category: 'Money' }] } } });
  assert.deepEqual(all(j, '&day=2026-12-20').filter(p => p.kind === 'entry').map(p => p.cat).sort(), ['jobs', 'money']);
});
test('family filed under friends by the scan goes to family', () => {
  const e = (people, id) => ({ id, time: '9:00 AM', channel: 'text', what: 'Said hello', category: 'Friends', people });
  const j = journal({ '2026-12-20.json': { personal: { entries: [e(['Carmen'], 'a'), e(['Carmen', 'Ray'], 'b')] } } }), day = all(j, '&day=2026-12-20').filter(p => p.kind === 'entry');
  assert.equal(day.find(p => p.people.length === 1).cat, 'family'); assert.equal(day.find(p => p.people.length === 2).cat, 'friends');
});
test('parts already divided by the scan can land in different journals', () => {
  const j = journal({ '2026-12-10.json': { personal: { recordings: [{ id: 'x', time: '1:00 PM', source: 'bee', who: 'Elena', transcript: 'a', segments: [
    { title: 'Dinner', people: ['Elena'], category: 'meals', transcript: 'a' }, { title: 'Leak', people: ['Nora Beltran'], side: 'business', category: 'jobs', transcript: 'b' }] }] } } });
  const d = all(j, '&day=2026-12-10'); assert.deepEqual(d.map(p => [p.title, p.side, p.cat]).sort(), [['Dinner', 'personal', 'meals'], ['Leak', 'business', 'jobs']]);
  assert.throws(() => j.post('/api/split/' + d[1].id, { at: 1 }));
});
test('categories: a choice wins, "always" applies to everything with that person, moving sides drops the old category', () => {
  const j = journal(), p = named(j, 'Sofia is thinking about nursing');
  j.post('/api/person', { id: 'f-sofia', always: 'school' }); assert.equal(j.get('/api/post/' + p.id).cat, 'school');
  const { id } = j.post('/api/cats', { name: 'College', side: 'personal' }); j.post('/api/post/' + p.id, { cat: id }); assert.equal(j.get('/api/post/' + p.id).cat, id);
  j.post('/api/post/' + p.id, { side: 'business' }); const q = j.get('/api/post/' + p.id); assert.equal(q.side, 'business'); assert.notEqual(q.cat, id);
  assert.throws(() => j.post('/api/post/' + p.id, { cat: 'faith' }));
  assert.equal(classify('Tiene cita con el médico', 'personal').id, 'health'); assert.equal(classify('nothing here', 'personal'), null);
});
test('new names: save as a person, attach to someone, or ignore', () => {
  const j = journal(), fresh = () => j.get('/api/people').fresh.map(f => f.name);
  assert.ok(fresh().includes('Tony') && fresh().includes('Dr. Shah') && fresh().includes('Paul Reyes'));
  j.post('/api/heard', { name: 'Tony', same: 'f-ray-dominguez' }); j.post('/api/heard', { name: 'Paul Reyes', ignore: true }); const { id } = j.post('/api/person', { name: 'Dr. Shah', group: 'other' });
  assert.deepEqual(fresh(), []); assert.equal(j.get('/api/person/' + id).count, 1); assert.equal(j.get('/api/person/f-ray-dominguez').count, 2);
  assert.throws(() => j.post('/api/person', { name: 'elena' }), /already/);
  j.post('/api/person', { id, name: 'Amir Shah' }); assert.equal(j.get('/api/person/' + id).count, 1); // the old name still finds them
});
test('a different person with the same first name is not mixed in', () => {
  const j = journal({ '2026-12-11.json': { business: { entries: [{ time: '1:00 PM', who: 'Elena Garza', channel: 'text', what: 'Needs a quote' }, { time: '2:00 PM', who: 'Smith and Sons', channel: 'email', what: 'Invoice' }, { time: '3:00 PM', who: 'Elena and Sofia', channel: 'text', what: 'hi' }] } } });
  assert.deepEqual(all(j, '&day=2026-12-11').map(p => p.people.map(x => x.name)), [['Elena', 'Sofia'], ['Smith and Sons'], ['Elena Garza']]);
  assert.equal(j.get('/api/people').fresh.find(f => f.name === 'Elena Garza').maybe, 'f-elena');
});
test("the owner's own name, short numbers and scan labels are not people", () => {
  const e = who => ({ time: '1:00 PM', who, channel: 'text', what: 'hi' });
  const j = journal({ '2026-12-11.json': { business: { entries: ['George', '99467', 'HIGH', '\u202a', '\u202a956 555 0100\u202c', 'George Junior'].map(e) } } });
  j.post('/api/person', { name: 'George Junior', group: 'family' });
  assert.deepEqual(all(j, '&day=2026-12-11').flatMap(p => p.people.map(x => x.name)).sort(), ['956 555 0100', 'George Junior']);
});
test('places: check-ins, naming, meals and who was there', () => {
  const j = journal(), { key } = j.post('/api/checkin', { name: 'Zoo', people: ['f-lucas'], start: NOW });
  assert.equal(j.get('/api/place/' + key).visits[0].people[0].name, 'Lucas'); assert.ok(named(j, 'At Zoo'));
  j.post('/api/meal/2026-12-24/v2', { pick: 'Taqueria Rio' }); assert.ok(named(j, 'Lunch at Taqueria Rio')); assert.equal(j.get('/api/place/taqueria-rio').visits.length, 1);
  j.post('/api/meal/2026-12-24/v2', { notMeal: true }); assert.ok(!named(j, 'Lunch at Taqueria Rio'));
  assert.equal(j.get('/api/person/f-mateo').places[0].name, 'Grace Chapel');
  j.del('/api/checkin/' + j.f['checkins.json'][0].id); assert.throws(() => j.get('/api/place/zoo'));
});
test('entries from before the journals were split still show, and to-dos can be checked off', () => {
  const j = journal({ '2026-12-05.json': { summary: 'Old day', people: [{ name: 'Nora Beltran', channel: 'call', time: '1:00 PM', summary: 'Wants an estimate for the roof' }, { name: 'Elena', channel: 'text', time: '2:00 PM', summary: 'Dinner plans' }] } });
  assert.deepEqual(all(j, '&day=2026-12-05').map(p => p.side), ['personal', 'business']);
  j.post('/api/done', { id: 't1', done: true }); assert.ok(j.get('/api/todos?side=personal').todos.find(t => t.id === 't1').done);
});
test('my week still works, and a bad day name never reaches the disk', () => {
  const j = journal(), g = j.get('/api/growth?end=2026-12-24'); assert.equal(g.weights.at(-1).lbs, 201.2); assert.equal(g.lastContact.find(c => c.name === 'Mateo').days, 0);
  assert.equal(j.get('/api/posts?day=../../etc/passwd').posts[0].date, '2026-12-24');
});
