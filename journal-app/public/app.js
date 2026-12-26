// The journal's screens. All words from recordings, texts and people are escaped before they reach the page.
const $ = id => document.getElementById(id), $top = $('top'), $main = $('main'), $bar = $('bar'), $sheet = $('sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pathTo = window.journalFile || (u => u); // a preview can swap in its own pictures
const ICON = {
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.500-6s6.500 2.400 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.200.8 3.500 2.800 3.500 5.500"/>',
  pin: '<path d="M12 21c4.500-4.700 7-8.200 7-11.500A7 7 0 0 0 5 9.500C5 12.800 7.500 16.300 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>', week: '<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  cut: '<circle cx="6" cy="7" r="2.500"/><circle cx="6" cy="17" r="2.500"/><path d="M8 8.500L20 17M8 15.500L20 7"/>', edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const HOW = { bee: 'In person', text: 'Text', call: 'Call', email: 'Email', whatsapp: 'WhatsApp', me: 'Written by you', place: '' };
const GROUP = { family: 'Family', friends: 'Friends', church: 'Church', customers: 'Customers', team: 'Team and vendors', other: 'Everyone else' };

let side = 'personal'; try { side = localStorage.side === 'business' ? 'business' : 'personal'; } catch {}
let cats = [], people = [], fresh = [], feed = { person: '', cat: '', q: '', posts: [], days: {} }, turn = 0;

// ---------- talking to the server ----------
async function call(method, url, body) {
  const r = await fetch(url, { method, credentials: 'same-origin', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (r.status === 401) { location.href = '/login.html'; throw new Error('Sign in again'); }
  const j = await r.json(); if (!r.ok) throw new Error(j.error || 'That did not work'); return j;
}
const get = u => call('GET', u), post = (u, b) => call('POST', u, b || {});
async function upload(url, blob) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  if (!r.ok) throw new Error('The photo did not upload. Try again.'); return (await r.json()).id;
}
let toastTimer; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }
addEventListener('unhandledrejection', e => { e.preventDefault(); if (e.reason?.message) toast(e.reason.message); });
async function loadPeople() { const r = await get('/api/people'); people = r.people; fresh = r.fresh; }
async function loadCats() { cats = (await get('/api/cats')).cats; }
const person = id => people.find(p => p.id === id), catName = (id, s) => cats.find(c => c.id === id && c.side === s)?.name || 'Not sorted';

// ---------- dates ----------
const TZ = 'America/Chicago';
const today = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(window.journalNow ? new Date(window.journalNow) : new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const nowMs = () => window.journalNow || Date.now();
const fmt = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', o);
const shift = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nice = d => d === today() ? 'Today' : d === shift(today(), -1) ? 'Yesterday' : fmt(d, { weekday: 'long', month: 'long', day: 'numeric', ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) });
const short = d => fmt(d, { month: 'short', day: 'numeric' }), wk = d => fmt(d, { weekday: 'short' });
const clock = ms => new Date(ms).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}` : `${Math.max(1, Math.round(m))} min`;
const ago = d => { if (!d) return 'Not yet'; const n = Math.round((new Date(today()) - new Date(d)) / 864e5); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 14 ? `${n} days ago` : short(d); };
// "4615 Main St, Edinburg, TX, Hidalgo County, 78539, United States, Corner Mall" reads as Corner Mall, 4615 Main St, Edinburg, TX.
function spot(p) {
  const long = p.address || p.name || 'Unknown place', [where, inside = ''] = long.split(/, United States(?:, |$)/), a = where.split(', ').filter(x => !/ County$|^\d{5}(-\d{4})?$/.test(x)), street = a.join(', ');
  if (p.name && p.name !== p.address && p.named !== false) return { name: p.name, sub: p.address ? street : '' };
  return inside ? { name: inside, sub: street } : { name: a[0], sub: a.slice(1).join(', ') };
}
const shortPlace = n => n.includes(', United States') ? spot({ address: n }).name : n;
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;

// ---------- pieces ----------
function face(p, cls = '') {
  const known = p.id && person(p.id), name = known?.name || p.name || '?';
  if (known?.photo) return `<img class="face ${cls}" src="${esc(pathTo(`/api/face/${p.id}/${known.photo}.jpg`))}" alt="">`;
  const w = name.split(/\s+/), tint = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 6;
  return `<span class="face ${known ? 't' + tint : 'new'} ${cls}" aria-hidden="true">${esc((w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase())}</span>`;
}
const mark = (t, q) => { t = String(t ?? ''); const i = q ? t.toLowerCase().indexOf(q.toLowerCase()) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
const nameLink = p => p.id ? `<a href="#person/${p.id}">${esc(p.name)}</a>` : `<a href="#people" data-act="heard" data-name="${esc(p.name)}">${esc(p.name)}</a>`;
const names = ps => ps.map(nameLink).join(', ');
function postHtml(p, q) {
  const [a, b] = p.people, how = HOW[p.source] ?? p.source;
  const lead = p.kind === 'meal' || p.kind === 'checkin' ? `<span class="pin">${icon('pin')}</span>` : a ? `<span class="stack">${face(a)}</span>` : p.kind === 'note' ? `<span class="pin">${icon('edit')}</span>` : '<span class="face new" aria-hidden="true">?</span>';
  const meta = [how, p.time, p.place && !p.title.includes(p.place.name) ? `<a href="#place/${p.place.key}">${esc(shortPlace(p.place.name))}</a>` : ''].filter(Boolean).map((x, i) => i === 2 || String(x).startsWith('<a') ? x : esc(x)).join(' · ');
  const ask = p.meal && !p.meal.confirmed;
  return `<article class="post" data-id="${p.id}"><div>${lead}</div><div class="body" data-act="open" data-id="${p.id}">
    ${p.people.length ? `<div class="who">${p.kind === 'meal' || p.kind === 'checkin' ? 'With ' : ''}${names(p.people)}</div>` : p.kind === 'talk' ? '<div class="who">Who was this?</div>' : ''}
    <div class="meta">${meta}</div>${p.title ? `<h3>${mark(p.title, q)}</h3>` : ''}${p.text ? `<div class="txt clamp">${mark(p.text, q)}</div>` : ''}
    ${p.photos?.length ? `<div class="pics ${p.photos.length === 1 ? 'one' : ''}">${p.photos.map(x => `<img loading="lazy" src="${esc(pathTo(`/api/photo/${p.date}/${x}.jpg`))}" alt="">`).join('')}</div>` : ''}
    ${ask ? `<p class="dim small" style="margin:6px 0">Is that the right place?</p><div class="wrap">${p.meal.options.slice(0, 3).map(o => `<button class="opt" data-act="meal" data-day="${p.date}" data-meal="${p.meal.id}" data-pick="${esc(o)}">${esc(o)}</button>`).join('')}<button class="opt" data-act="open" data-id="${p.id}">Other</button></div>` : ''}
    <div class="foot"><button class="cat ${p.cat}" data-act="open" data-id="${p.id}">${esc(p.cat === 'other' ? 'Pick a category' : catName(p.cat, p.side))}</button>
    ${p.parts ? `<span class="dim small">Part ${p.part} of ${p.parts} from one recording</span>` : ''}</div></div></article>`;
}
function postList(posts, q, opts = {}) {
  let h = '', day = opts.after || '';
  for (const p of posts) {
    if (p.date !== day && !opts.noDays) { day = p.date; h += `<div class="dayhead"><h2 style="margin:0"><a href="#day/${day}">${nice(day)}</a></h2>${opts.days?.[day] ? `<p class="clamp small">${esc(opts.days[day])}</p>` : ''}</div>`; }
    h += postHtml(p, q);
  }
  return h;
}
const chips = (list, on, act) => list.map(([id, name, n]) => `<button class="chip" data-act="${act}" data-v="${id}" aria-pressed="${id === on}">${esc(name)}${n ? ` <b>${n}</b>` : ''}</button>`).join('');
const catChips = (counts, on, act) => chips([['', 'Everything'], ...cats.filter(c => (side === 'all' || c.side === side) && (counts[c.id] || c.id === on)).map(c => [c.id, c.name, counts[c.id]])], on, act);

function head({ title, sub = '', back = '', sw = false, search = false, extra = '' }) {
  $top.innerHTML = `<div class="row" ${back || sw || search ? '' : 'hidden'}>${back ? `<button data-act="back" data-to="${back}" aria-label="Back">${icon('back')} Back</button>` : sw ? `<div class="switch" role="group" aria-label="Which journal">${['personal', 'business'].map(s => `<button data-act="side" data-v="${s}" aria-pressed="${side === s}">${s === 'personal' ? 'Personal' : 'Business'}</button>`).join('')}</div>` : '<span></span>'}
    ${search ? `<button data-act="search" aria-label="Search">${icon('search')}</button>` : ''}</div>${title ? `<h1>${esc(title)}</h1>` : ''}${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${extra}`;
}
function bar(on) {
  const t = (id, href, ic, name) => `<a href="${href}" ${on === id ? 'aria-current="page"' : ''}>${icon(ic)}${name}</a>`;
  $bar.innerHTML = t('feed', '#', 'book', 'Journal') + t('people', '#people', 'people', 'People') + `<button data-act="write" aria-label="Write or check in"><span>${icon('plus')}</span></button>` + t('places', '#places', 'pin', 'Places') + t('week', '#growth', 'week', 'My week');
}
function setSide(s) { side = s; document.documentElement.dataset.side = s; try { localStorage.side = s; } catch {} }

// ---------- journal ----------
const feedUrl = from => '/api/posts?' + new URLSearchParams({ side, person: feed.person, cat: feed.cat, q: feed.q, from });
async function showFeed() {
  const mine = ++turn, [r, t] = await Promise.all([get(feedUrl(0)), get('/api/todos?side=' + side)]); if (mine !== turn) return;
  Object.assign(feed, r);
  const strip = people.filter(p => p[side] > 0).slice(0, 14), first = !feed.person && !feed.cat && !feed.q;
  head({ sw: true, search: true, extra: `${feed.search ? `<input id="q" type="search" placeholder="Search ${side} posts" aria-label="Search" value="${esc(feed.q)}" autocomplete="off">` : ''}
    ${strip.length ? `<div class="faces" id="faces">${strip.map(p => `<button data-act="who" data-v="${p.id}" aria-pressed="${feed.person === p.id}">${face(p)}<span class="n">${esc(p.name.split(' ')[0])}</span></button>`).join('')}</div>` : `<h1>${side === 'personal' ? 'Personal' : 'Business'} journal</h1>`}` });
  const open = t.todos.filter(x => !x.done), recent = open.filter(x => x.date >= shift(today(), -7));
  $main.innerHTML = `<div class="scroll" id="cats">${catChips(r.counts, feed.cat, 'cat')}</div>
    ${feed.person ? `<div class="row"><span class="dim">${many(r.total, 'post')} with ${esc(person(feed.person)?.name)}</span><a class="btn link" href="#person/${feed.person}">Open their page</a></div>` : ''}
    ${feed.q ? `<p class="dim">${many(r.total, 'post')} mention “${esc(feed.q)}”</p>` : ''}
    ${first && open.length ? `<section class="panel"><div class="row"><h2>Still to do</h2><a class="btn link" href="#todo">See all ${open.length}</a></div>${(recent.length ? recent : open).slice(0, 2).map(todoHtml).join('')}</section>` : ''}
    <div id="list">${postList(r.posts, feed.q, { days: first ? r.days : {} })}</div>${r.posts.length ? '' : `<div class="empty">${first ? 'Nothing here yet. New conversations arrive every hour, or tap + to write.' : 'No posts match. Tap Everything to see them all.'}</div>`}
    ${r.next ? '<button id="more" data-act="more" style="width:100%;margin-top:18px">Show older posts</button>' : ''}`;
}
async function more() {
  const r = await get(feedUrl(feed.next)), last = feed.posts.at(-1)?.date;
  $('list').insertAdjacentHTML('beforeend', postList(r.posts, feed.q, { after: last, days: !feed.person && !feed.cat && !feed.q ? r.days : {} }));
  feed.posts = feed.posts.concat(r.posts); feed.next = r.next; if (!r.next) $('more').remove();
}
const todoHtml = t => `<div class="todo ${t.done ? 'done' : ''}"><button data-act="done" data-id="${esc(t.id)}" aria-pressed="${!!t.done}" aria-label="Mark done: ${esc(t.text.slice(0, 80))}"></button><div class="t">${esc(t.text)}
  <div class="dim small">${[t.needsYou ? 'Needs you' : '', t.due ? 'Due ' + esc(/^\d{4}-\d\d-\d\d$/.test(t.due) ? short(t.due) : t.due) : '', names(t.people), `From ${short(t.date)}`, t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener">Link in CRM</a>` : ''].filter(Boolean).join(' · ')}</div></div></div>`;
async function showTodo() {
  const { todos } = await get('/api/todos?side=' + side), open = todos.filter(t => !t.done), done = todos.filter(t => t.done), wkAgo = shift(today(), -7);
  head({ title: 'Still to do', sub: `${side === 'personal' ? 'Personal' : 'Business'}, ${many(open.length, 'thing')} open`, back: '#' });
  const now = open.filter(t => t.date >= wkAgo), old = open.filter(t => t.date < wkAgo);
  $main.innerHTML = `${now.length ? `<h2>From the last week</h2>${now.map(todoHtml).join('')}` : ''}${old.length ? `<h2>Older</h2>${old.map(todoHtml).join('')}` : ''}
    ${open.length ? '' : '<div class="empty">All done.</div>'}${done.length ? `<details><summary class="btn link">Done (${done.length})</summary>${done.slice(0, 60).map(todoHtml).join('')}</details>` : ''}`;
}
async function showDay(date) {
  const [d, r] = await Promise.all([get('/api/day/' + date), get(`/api/posts?side=${side}&day=${date}&limit=100`)]), s = d[side] || {};
  head({ title: nice(date), sub: nice(date).includes(',') ? '' : fmt(date, { weekday: 'long', month: 'long', day: 'numeric' }), back: '#', extra: '' });
  const stops = side === 'personal' ? (d.visits || []) : [];
  $main.innerHTML = `<div class="row"><a class="btn ${d.older ? '' : 'dim'}" ${d.older ? `href="#day/${d.older}"` : 'aria-disabled="true"'}>Day before</a><button class="link" data-act="flip">${side === 'personal' ? 'Business' : 'Personal'} side</button><a class="btn ${d.newer ? '' : 'dim'}" ${d.newer ? `href="#day/${d.newer}"` : 'aria-disabled="true"'}>Next day</a></div>
    ${s.summary ? `<p class="txt" style="margin-top:16px">${esc(s.summary)}</p>` : ''}${d.markdown ? `<p class="txt">${esc(d.markdown)}</p>` : ''}
    ${stops.length ? `<h2>Where you went</h2>${stops.map(v => `<a class="item" href="#place/${v.key}"><span class="pin">${icon('pin')}</span><span class="g"><b>${esc(spot(v).name)}</b><br><span class="dim small">${clock(v.start)}${v.minutes ? `, ${dur(v.minutes)}` : ''}${v.people.length ? ` with ${esc(v.people.map(p => p.name).join(', '))}` : ''}</span></span></a>`).join('')}` : ''}
    <h2>What happened</h2>${r.posts.length ? postList(r.posts, '', { noDays: true }) : '<p class="dim">Nothing on this side for this day.</p>'}
    ${s.calls?.length ? `<h2>Decisions the scan made for you</h2><ul>${s.calls.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}

// ---------- one post ----------
let now = null; // the post on the open sheet
function sheet(title, html) {
  $sheet.innerHTML = `<div class="in" tabindex="-1" autofocus><div class="head row"><h2>${esc(title)}</h2><button class="link" data-act="close" aria-label="Close">${icon('x')}</button></div>${html}</div>`;
  if (!$sheet.open) $sheet.showModal(); $sheet.scrollTop = 0;
}
const closeSheet = () => { now = null; $sheet.close(); };
async function openPost(id, keep) {
  const at = keep ? $sheet.scrollTop : 0, p = now = await get('/api/post/' + id), one = p.people.length === 1 && p.people[0].id ? person(p.people[0].id) : null, edits = p.people.map(x => x.id || x.name);
  p.edits = edits;
  sheet(p.title || (p.people.length ? p.people.map(x => x.name).join(', ') : 'Conversation'), `
    <p class="dim">${[HOW[p.source], nice(p.date), p.time].filter(Boolean).map(esc).join(' · ')}${p.place ? ` · <a href="#place/${p.place.key}">${esc(shortPlace(p.place.name))}</a>` : ''}</p>
    ${p.text ? `<p class="txt">${esc(p.text)}</p>` : ''}
    ${p.photos?.length ? `<div class="pics ${p.photos.length === 1 ? 'one' : ''}">${p.photos.map(x => `<a href="${esc(pathTo(`/api/photo/${p.date}/${x}.jpg`))}" target="_blank"><img src="${esc(pathTo(`/api/photo/${p.date}/${x}.jpg`))}" alt=""></a>`).join('')}</div>` : ''}
    ${p.meal ? `<label for="mealname">Where did you eat?</label><div class="wrap">${p.meal.options.map(o => `<button class="opt" data-act="meal" data-day="${p.date}" data-meal="${p.meal.id}" data-pick="${esc(o)}" aria-pressed="${p.meal.confirmed && p.title.endsWith(o)}">${esc(o)}</button>`).join('')}<button class="opt" data-act="notmeal" data-day="${p.date}" data-meal="${p.meal.id}">Not a meal</button></div>
      <form class="row" data-form="meal" data-day="${p.date}" data-meal="${p.meal.id}" style="margin-top:10px"><input id="mealname" placeholder="Somewhere else" maxlength="120"><button>Save</button></form>` : ''}
    ${p.kind === 'meal' || p.kind === 'checkin' ? '' : `<label>Who</label><div class="wrap">${p.people.map((x, i) => `<button class="opt" data-act="unwho" data-i="${i}" aria-label="Remove ${esc(x.name)}">${face(x)} ${esc(x.name)} ${icon('x')}</button>`).join('')}<button class="opt" data-act="addwho">${icon('plus')} Add</button></div>
    ${p.people.filter(x => !x.id).map(x => `<button class="link" data-act="heard" data-name="${esc(x.name)}">Save ${esc(x.name)} to your people</button>`).join('')}
    <label>Category</label><div class="wrap">${cats.filter(c => c.side === p.side).map(c => `<button class="opt" data-act="setcat" data-v="${c.id}" aria-pressed="${c.id === p.cat}">${esc(c.name)}</button>`).join('')}<button class="opt" data-act="newcat">${icon('plus')} New</button></div>
    <div class="why small">${esc(p.why)}${one && p.cat !== 'other' && one.always !== p.cat ? `<br><button class="link" data-act="always" data-id="${one.id}" data-v="${p.cat}">Always file ${esc(one.name.split(' ')[0])} under ${esc(catName(p.cat, p.side))}</button>` : one?.always === p.cat ? `<br><button class="link" data-act="always" data-id="${one.id}" data-v="">Stop always doing this</button>` : ''}</div>
    <button data-act="move" data-v="${p.side === 'personal' ? 'business' : 'personal'}">Move to ${p.side === 'personal' ? 'Business' : 'Personal'}</button>`}
    ${p.lines.length ? `<div class="row" style="margin-top:18px"><h3>What was said</h3>${p.lines.length > 1 && p.kind === 'talk' ? `<button class="link" data-act="split">${icon('cut')} Divide</button>` : ''}</div>
      ${p.parts ? `<p class="small dim">Part ${p.part} of ${p.parts} from one recording. <button class="link" data-act="join">Put it back together</button></p>` : ''}
      <p class="small" id="splithelp" hidden>Tap the spot where a different conversation starts.</p>
      <div id="said">${p.lines.map((l, i) => `${i && p.kind === 'talk' ? `<button class="cut" data-act="cut" data-i="${i}" tabindex="-1">New conversation starts here</button>` : ''}<span class="line">${esc(l)}</span>`).join('')}</div>` : ''}
    ${p.noteId ? `<button class="link" data-act="delnote">Delete this entry</button>` : ''}${p.checkin ? `<button class="link" data-act="delcheck" data-id="${p.checkin}">Delete this check-in</button>` : ''}`);
  if (keep) $sheet.scrollTop = at;
}
async function edit(b) { const id = now.id; await post('/api/post/' + id, b); await refresh(); await openPost(id, true); }
async function refresh() { await loadPeople(); const y = scrollY; await route(true); scrollTo(0, y); }

// Choose people: used for posts, notes and check-ins.
function pickPeople(title, chosen, done) {
  const on = new Set(chosen);
  const draw = () => {
    sheet(title, `<div class="wrap">${people.map(p => `<button class="opt" data-p="${p.id}" aria-pressed="${on.has(p.id)}">${face(p)} ${esc(p.name)}</button>`).join('')}</div>
      <form id="np" class="row" style="margin-top:16px"><input id="npname" placeholder="Someone new" maxlength="80" aria-label="Someone new"><button>Add</button></form><button class="primary" id="pdone" style="width:100%;margin-top:16px">Done</button>`);
    $sheet.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { on.has(b.dataset.p) ? on.delete(b.dataset.p) : on.add(b.dataset.p); b.setAttribute('aria-pressed', on.has(b.dataset.p)); });
    $('np').onsubmit = async e => { e.preventDefault(); const name = $('npname').value.trim(); if (!name) return; const r = await post('/api/person', { name, group: side === 'business' ? 'customers' : 'other' }); on.add(r.id); await loadPeople(); draw(); };
    $('pdone').onclick = () => done([...on]);
  };
  draw();
}

// ---------- people ----------
async function showPeople() {
  await loadPeople();
  const here = p => side === 'business' ? p.business > 0 || ['customers', 'team'].includes(p.group) : p.personal > 0 || !['customers', 'team'].includes(p.group);
  const list = people.filter(here), news = fresh.filter(f => f[side] > 0);
  head({ title: 'People', sub: list.length ? 'Tap a face to see every conversation with them.' : '', sw: true, extra: '' });
  $main.innerHTML = `${news.length ? `<section class="panel"><h2>New names to sort</h2><p class="dim small">Heard in your conversations but not saved yet.</p>${news.slice(0, 5).map(f => `<div class="item">${face(f)}<span class="g"><b>${esc(f.name)}</b><br><span class="dim small">${many(f.count, 'conversation')}, ${ago(f.last).toLowerCase()}</span></span><button data-act="heard" data-name="${esc(f.name)}">Sort</button></div>`).join('')}${news.length > 5 ? `<p class="dim small" style="margin:10px 0 0">${news.length - 5} more after these.</p>` : ''}</section>` : ''}
    ${Object.entries(GROUP).map(([g, name]) => { const ps = list.filter(p => (GROUP[p.group] ? p.group : 'other') === g); return ps.length ? `<h2>${name}</h2><div class="grid">${ps.map(p => `<a href="#person/${p.id}">${face(p)}${esc(p.name)}<span class="dim">${p.count ? ago(p.last) : esc(p.relation) || 'Nothing yet'}</span></a>`).join('')}</div>` : ''; }).join('')}
    <button data-act="newperson" style="width:100%;margin-top:26px">${icon('plus')} Add a person</button>`;
}
let pcat = '';
async function showPerson(id) {
  const keep = side; const [p, r] = await Promise.all([get('/api/person/' + id), get(`/api/posts?side=all&person=${id}&cat=${pcat}&limit=60`)]);
  head({ back: '#people', extra: `<div class="hero"><button class="pic" data-act="photo" data-id="${p.id}" aria-label="${p.photo ? 'Change' : 'Add'} photo">${face(p)}<span class="cam">${icon('cam')}</span></button><div><h1 style="margin:0">${esc(p.name)}</h1><p class="sub">${[p.relation, p.birthday ? 'Birthday ' + fmt(('2024-' + p.birthday.slice(-5)), { month: 'long', day: 'numeric' }) : ''].filter(Boolean).map(esc).join('. ')}</p></div></div>` });
  const seen = {}; const list = cats.filter(c => p.cats[c.id] && c.id !== 'other' && !seen[c.id] && (seen[c.id] = 1)).map(c => [c.id, c.name, p.cats[c.id]]); if (p.cats.other) list.push(['other', 'Not sorted', p.cats.other]);
  $main.innerHTML = `<div class="row"><span>${p.count ? `<b>${many(p.count, 'post')}</b>, last ${ago(p.last).toLowerCase()}` : 'No conversations saved yet'}</span><button class="link" data-act="editperson" data-id="${p.id}">${icon('edit')} Edit</button></div>
    ${p.notes ? `<section class="panel"><h2>Remember</h2><div class="txt">${esc(p.notes)}</div></section>` : ''}
    ${p.places.length ? `<h2>Places together</h2><div class="wrap">${p.places.map(x => `<a class="btn chip" href="#place/${x.key}">${esc(x.name)} <b>${x.times}</b></a>`).join('')}</div>` : ''}
    ${p.photos.length ? `<h2>Photos</h2><div class="pics">${p.photos.slice(0, 9).map(x => `<a href="#day/${x.date}"><img loading="lazy" src="${esc(pathTo(`/api/photo/${x.date}/${x.id}.jpg`))}" alt="From ${short(x.date)}"></a>`).join('')}</div>` : ''}
    <h2>Conversations</h2>${list.length ? `<div class="scroll">${chips([['', 'Everything'], ...list], pcat, 'pcat')}</div>` : ''}${postList(r.posts, '')}${r.posts.length ? '' : '<p class="dim">They will show up here as they come in.</p>'}${r.next ? `<p class="dim" style="margin-top:14px">Showing the latest 60 of ${r.total}. Use search in the journal to find older ones.</p>` : ''}`;
  side = keep;
}
function personForm(p = {}, after) {
  sheet(p.id ? 'Edit ' + p.name : 'Add a person', `<form id="pf"><label for="pn">Name</label><input id="pn" required maxlength="80" value="${esc(p.name || '')}">
    <label for="pr">Who they are to you</label><input id="pr" maxlength="60" placeholder="Wife, son, foreman, customer" value="${esc(p.relation || '')}">
    <label for="pg">Group</label><select id="pg">${Object.entries(GROUP).map(([k, v]) => `<option value="${k}" ${(p.group || (side === 'business' ? 'customers' : 'family')) === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label for="pa">Other names you call them</label><input id="pa" placeholder="Separate with commas" value="${esc((p.aka || []).join(', '))}">
    <label for="pb">Birthday</label><input id="pb" type="date" value="${/^\d{4}-/.test(p.birthday || '') ? p.birthday : ''}">
    <label for="px">Things to remember</label><textarea id="px" placeholder="Favorite food, allergies, what they are praying about">${esc(p.notes || '')}</textarea>
    <button class="primary" style="width:100%;margin-top:16px">Save</button></form>${p.id ? `<button class="link" data-act="delperson" data-id="${p.id}">Remove from people</button>` : ''}`);
  $('pf').onsubmit = async e => {
    e.preventDefault(); const b = $('pb').value || (/^\d\d-\d\d$/.test(p.birthday || '') ? p.birthday : '');
    const r = await post('/api/person', { id: p.id, name: $('pn').value, relation: $('pr').value, group: $('pg').value, aka: $('pa').value.split(','), birthday: b, notes: $('px').value });
    closeSheet(); await loadPeople(); if (after) await after(r.id); location.hash === '#person/' + r.id ? route() : location.hash = 'person/' + r.id;
  };
}
function heard(name) {
  const f = fresh.find(x => x.name === name) || { name }, first = f.maybe && person(f.maybe), rest = people.filter(p => p !== first);
  sheet(`Who is ${name}?`, `${f.sample ? `<p class="dim">Latest: ${esc(f.sample)}</p>` : ''}<button class="primary" style="width:100%" id="hn">Add ${esc(name)} as a new person</button>
    <label>Or it’s someone you already have</label><div class="wrap">${[first, ...rest].filter(Boolean).map(p => `<button class="opt" data-same="${p.id}">${face(p)} ${esc(p.name)}</button>`).join('')}</div><button class="link" id="hi" style="margin-top:12px">Not a person I want to keep</button>`);
  const done = async m => { closeSheet(); toast(m); await refresh(); };
  $('hn').onclick = () => personForm({ name }); $('hi').onclick = async () => { await post('/api/heard', { name, ignore: true }); done(`${name} is hidden`); };
  $sheet.querySelectorAll('[data-same]').forEach(b => b.onclick = async () => { await post('/api/heard', { name, same: b.dataset.same }); done(`${name} is now filed with ${person(b.dataset.same).name}`); });
}

// ---------- pictures ----------
async function bitmap(file) { // also turns iPhone HEIC into something the page can draw
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null); if (b) return b;
  const im = new Image(); im.src = URL.createObjectURL(file); await im.decode(); return im;
}
const toBlob = (c, q = .86) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
async function toJpeg(file) {
  const b = await bitmap(file), k = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return toBlob(c);
}
function choose(multiple, cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = multiple; i.onchange = () => i.files.length && cb([...i.files]); i.click(); }
async function cropFace(id, file) {
  const b = await bitmap(file), src = document.createElement('canvas'), k = Math.min(1, 1600 / Math.max(b.width, b.height));
  src.width = Math.round(b.width * k); src.height = Math.round(b.height * k); src.getContext('2d').drawImage(b, 0, 0, src.width, src.height);
  sheet('Fit their face in the circle', `<div class="crop" id="crop"><img alt="" src="${src.toDataURL('image/jpeg', .9)}"></div><label for="zoom">Zoom</label><input id="zoom" type="range" min="1" max="5" step="0.01" value="1"><p class="dim small">Drag the picture to move it.</p><button class="primary" id="use" style="width:100%">Use this photo</button>`);
  const box = $('crop'), im = box.firstChild, S = box.clientWidth, base = S / Math.min(src.width, src.height); let z = 1, x = 0, y = 0;
  const put = () => { const mx = Math.max(0, (src.width * base * z - S) / 2), my = Math.max(0, (src.height * base * z - S) / 2); x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y)); im.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) scale(${base * z})`; };
  im.style.width = src.width + 'px'; put();
  $('zoom').oninput = e => { const n = Number(e.target.value); x *= n / z; y *= n / z; z = n; put(); };
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); let px = e.clientX, py = e.clientY; box.onpointermove = m => { x += m.clientX - px; y += m.clientY - py; px = m.clientX; py = m.clientY; put(); }; box.onpointerup = box.onpointercancel = () => box.onpointermove = null; };
  $('use').onclick = async () => {
    const c = document.createElement('canvas'), s = S / (base * z); c.width = c.height = Math.min(600, Math.max(200, Math.round(s)));
    c.getContext('2d').drawImage(src, src.width / 2 - x / (base * z) - s / 2, src.height / 2 - y / (base * z) - s / 2, s, s, 0, 0, c.width, c.height);
    await upload('/api/face/' + id, await toBlob(c, .9)); closeSheet(); toast('Photo saved'); await refresh();
  };
}

// ---------- places ----------
// Two windows: the list on the left and a street map on the right. On a phone the map sits above the list.
const spots = { sort: 'visits', down: true, on: '', list: [], pins: [], map: null };
const COLS = [['name', 'Place'], ['visits', 'Visits'], ['minutes', 'Time there'], ['last', 'Last visit']];
const lastVisit = d => d === today() ? 'Today' : d === shift(today(), -1) ? 'Yesterday' : d > shift(today(), -7) ? wk(d) : short(d), narrow = () => innerWidth < 760;
async function showPlaces(n) {
  n = Number(n) || 30; const r = await get(`/api/places?end=${today()}&days=${n}`), ask = r.meals.filter(m => !m.meal.confirmed);
  if (location.hash.slice(1).split('/')[0] !== 'places') return;
  dropMap(); spots.list = r.places.filter(p => !p.home); if (!spots.list.some(p => p.key === spots.on)) spots.on = '';
  head({ extra: `<div class="row"><h1>Places</h1><button class="zest" data-act="checkin">${icon('pin')} I’m here</button></div><p class="sub">${many(spots.list.length, 'place')} in the last ${n} days</p>` });
  $main.innerHTML = `<div class="two"><section class="list" aria-label="Places you went"><div class="scroll">${[[7, 'Week'], [30, 'Month'], [90, '3 months']].map(([x, l]) => `<a class="btn chip" href="#places/${x}" ${x === n ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>
    ${spots.list.length ? `<table><thead><tr>${COLS.map(([k, l]) => `<th scope="col" class="${k}" data-col="${k}"><button data-act="sortplaces" data-v="${k}">${l}</button></th>`).join('')}</tr></thead><tbody id="rows"></tbody></table>` : '<div class="empty">No places yet. Tap “I’m here” to save the first one.</div>'}
    ${ask.length ? `<section class="panel"><h2>Did you eat here?</h2>${ask.slice(0, 3).map(m => postHtml(m)).join('')}</section>` : ''}</section>
    <section class="map" aria-label="Map of your places"><div id="map"></div><p id="nomap" hidden></p><button class="all" data-act="allplaces" hidden>Show all</button><div class="zoom"><button data-act="zoom" data-v="1" aria-label="Zoom in">+</button><button data-act="zoom" data-v="-1" aria-label="Zoom out">−</button></div><div id="spot"></div></section></div>`;
  fitTop(); if (spots.list.length) rowsHtml(); markSpot(); drawMap();
}
const fitTop = () => document.documentElement.style.setProperty('--top', $top.offsetHeight + 'px'); addEventListener('resize', fitTop);
function rowsHtml() {
  const { sort: k, down } = spots, way = down ? -1 : 1;
  spots.list.sort((a, b) => (k === 'name' ? spot(a).name.localeCompare(spot(b).name, 'en', { numeric: true }) : k === 'last' ? a.last.localeCompare(b.last) : a[k] - b[k]) * way || b.visits - a.visits || b.minutes - a.minutes);
  $('rows').innerHTML = spots.list.map((p, i) => `<tr data-act="spot" data-k="${p.key}"><td><button class="nm"><span class="num ${p.lat == null ? 'off' : ''}">${i + 1}</span><span><b>${esc(spot(p).name)}</b><span class="dim small">${esc(spot(p).sub)}</span></span></button></td><td class="visits">${p.visits}</td><td class="minutes">${p.minutes ? dur(p.minutes) : ''}</td><td class="last">${lastVisit(p.last)}</td></tr>`).join('');
  $main.querySelectorAll('th').forEach(t => t.dataset.col === k ? t.setAttribute('aria-sort', down ? 'descending' : 'ascending') : t.removeAttribute('aria-sort'));
}
function markSpot() { // shows which place is chosen in the list, on its pin and on the card
  const p = spots.list.find(x => x.key === spots.on);
  $main.querySelectorAll('tr[data-k]').forEach(t => { const on = t.dataset.k === spots.on; t.classList.toggle('on', on); t.querySelector('button').setAttribute('aria-pressed', on); });
  for (const x of spots.pins) { const el = x.getElement(), on = el.dataset.k === spots.on; el.classList.toggle('on', on); el.style.zIndex = on ? 2 : ''; el.querySelector('span').textContent = spots.list.findIndex(y => y.key === el.dataset.k) + 1; }
  $main.querySelector('.all').hidden = !p || !spots.map;
  $('spot').innerHTML = p ? `<div class="card"><button class="cx" data-act="allplaces" aria-label="Close">${icon('x')}</button><h2>${esc(spot(p).name)}</h2><div class="dim small">${esc(spot(p).sub)}</div>
    <div class="facts"><span><b>${p.visits}</b><span class="dim small">${p.visits === 1 ? 'visit' : 'visits'}</span></span>${p.minutes ? `<span><b>${dur(p.minutes)}</b><span class="dim small">time there</span></span>` : ''}<span><b>${lastVisit(p.last)}</b><span class="dim small">last visit</span></span></div>
    ${p.people.length ? `<div class="with"><span class="stack">${p.people.slice(0, 4).map(x => face(x)).join('')}</span><span class="small">With ${esc(p.people.map(x => x.name).join(', '))}</span></div>` : ''}${p.lat == null ? '<p class="dim small">No spot on the map was saved for this one.</p>' : ''}
    <div class="wrap"><a class="btn primary" href="#place/${p.key}">See every visit</a>${p.lat == null ? '' : `<a class="btn" href="https://maps.apple.com/?daddr=${Number(p.lat)},${Number(p.lon)}" target="_blank" rel="noopener">Directions</a>`}</div></div>` : '';
}
function aim(quick) { // move the map to the chosen place, or fit every pin
  const m = spots.map; if (!m) return; const p = spots.list.find(x => x.key === spots.on && x.lat != null), card = ($('spot').firstElementChild?.offsetHeight || -14) + 14, o = { duration: quick || matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 500 };
  if (p) return m.easeTo({ center: [p.lon, p.lat], zoom: Math.max(m.getZoom(), 13), offset: [0, 26 - card / 2], ...o });
  const at = spots.list.filter(x => x.lat != null); if (!at.length) return;
  const lon = at.map(x => Number(x.lon)), lat = at.map(x => Number(x.lat));
  m.fitBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]], { padding: { top: 76, bottom: 56, left: 40, right: 90 }, maxZoom: 14, ...o });
}
function dropMap() { spots.map?.remove(); spots.map = null; spots.pins = []; }
let mapCode; const loadMapCode = () => mapCode ||= new Promise((yes, no) => {
  const css = document.createElement('link'), js = document.createElement('script'); css.rel = 'stylesheet'; css.href = '/vendor/maplibre-gl.css'; js.src = '/vendor/maplibre-gl.js';
  js.onload = yes; js.onerror = () => { mapCode = null; no(new Error('no map code')); }; document.head.append(css, js);
});
const MAP_HOST = 'https://tiles.openfreemap.org/'; // never contacted from here: every request is sent to this journal's own server instead
async function drawMap() {
  const box = $('map'), at = spots.list.filter(p => p.lat != null), sorry = t => { $('nomap').textContent = t; $('nomap').hidden = false; };
  if (!at.length) { $main.querySelector('.zoom').hidden = true; return sorry('Your pins will show here once a place has a spot on the map.'); }
  try {
    await loadMapCode(); if (!box.isConnected) return;
    const theme = document.documentElement.dataset.theme, dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
    const m = spots.map = new maplibregl.Map({ container: box, style: MAP_HOST + 'styles/' + (dark ? 'dark' : 'liberty'), center: [at[0].lon, at[0].lat], zoom: 11, maxZoom: 18, maxPitch: 0, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
      transformRequest: url => ({ url: url.startsWith(MAP_HOST) ? `${location.origin}/api/map/${url.slice(MAP_HOST.length)}` : url, credentials: 'same-origin' }) });
    m.touchZoomRotate.disableRotation(); m.keyboard.disableRotation();
    m.on('error', e => { if (!m.isStyleLoaded() && !m.getStyle()?.layers?.length) { setTimeout(() => { if (spots.map === m) { dropMap(); markSpot(); } }); $main.querySelector('.zoom').hidden = true; sorry('The street map did not load. Your list still works.'); } console.warn('Map:', e.error?.message); });
    spots.pins = at.map(p => {
      const el = document.createElement('button'); el.className = 'mk'; el.dataset.act = 'spot'; el.dataset.k = p.key; el.setAttribute('aria-label', `${spot(p).name}, ${many(p.visits, 'visit')}`);
      el.innerHTML = '<svg viewBox="0 0 38 48" aria-hidden="true"><path d="M19 47C30 34 36 27 36 18A17 17 0 0 0 2 18C2 27 8 34 19 47z"/></svg><span></span>';
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(m);
    });
    markSpot(); aim(true);
  } catch (e) { if (box.isConnected) { $main.querySelector('.zoom').hidden = true; sorry('The street map did not load. Your list still works.'); } console.warn('Map:', e.message); }
}
async function showPlace(key) {
  const [p, r] = await Promise.all([get('/api/place/' + key), get(`/api/posts?side=all&place=${key}&limit=60`)]), who = new Map(p.visits.flatMap(v => v.people).map(x => [x.id || x.name, x])), total = p.visits.reduce((a, v) => a + (v.minutes || 0), 0);
  head({ title: spot(p).name, sub: [spot(p).sub, `${many(p.visits.length, 'visit')}${total ? `, ${dur(total)} in all` : ''}`].filter(Boolean).join('. '), back: '#places' });
  $main.innerHTML = `<div class="wrap">${p.lat != null ? `<a class="btn" href="https://maps.apple.com/?ll=${Number(p.lat)},${Number(p.lon)}&q=${encodeURIComponent(p.name)}" target="_blank" rel="noopener">Open in Maps</a><button data-act="nameplace" data-lat="${Number(p.lat)}" data-lon="${Number(p.lon)}" data-name="${p.named ? esc(p.name) : ''}">${p.named ? 'Rename' : 'Name this place'}</button>` : ''}</div>
    ${who.size ? `<h2>Who you go with</h2><div class="grid">${[...who.values()].map(x => `<a href="${x.id ? '#person/' + x.id : '#people'}">${face(x)}${esc(x.name)}</a>`).join('')}</div>` : ''}
    ${r.posts.length ? `<h2>What happened here</h2>${postList(r.posts, '')}` : ''}
    ${p.visits.length ? `<h2>Visits</h2>${p.visits.slice(0, 60).map(v => `<a class="item" href="#day/${v.date}"><span class="g"><b>${nice(v.date)}</b><br><span class="dim small">${clock(v.start)}${v.minutes ? `, ${dur(v.minutes)}` : ', checked in by you'}${v.people.length ? ` with ${esc(v.people.map(x => x.name).join(', '))}` : ''}</span></span></a>`).join('')}` : ''}`;
}

// ---------- write and check in ----------
function write(draft = { text: '', people: [], cat: '', files: [], side }) {
  sheet('What do you want to remember?', `<textarea id="wt" placeholder="What happened, what was said, how it felt" aria-label="Your entry">${esc(draft.text)}</textarea>
    <div class="thumbs">${draft.files.map(f => `<img src="${f.url ||= URL.createObjectURL(f.file)}" alt="">`).join('')}</div>
    <div class="wrap" style="margin-top:10px"><button data-w="pics">${icon('cam')} Photos</button><button data-w="who">${icon('people')} ${draft.people.length ? esc(draft.people.map(i => person(i)?.name.split(' ')[0]).join(', ')) : 'Who'}</button><button data-w="here">${icon('pin')} I’m here</button></div>
    <label for="ws">Journal</label><select id="ws">${['personal', 'business'].map(s => `<option value="${s}" ${draft.side === s ? 'selected' : ''}>${s === 'personal' ? 'Personal' : 'Business'}</option>`).join('')}</select>
    <label for="wc">Category</label><select id="wc"><option value="">Decide for me</option>${cats.filter(c => c.side === draft.side && c.id !== 'other').map(c => `<option value="${c.id}" ${c.id === draft.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    <p id="wm" class="dim" role="status" style="margin-top:10px"></p><button class="primary" id="wsave" style="width:100%">Save</button>`);
  const keep = () => { draft.text = $('wt').value; draft.cat = $('wc').value; };
  $('ws').onchange = () => { keep(); draft.side = $('ws').value; draft.cat = ''; write(draft); };
  $sheet.querySelector('[data-w=pics]').onclick = () => { keep(); choose(true, fs => { draft.files.push(...fs.map(file => ({ file }))); write(draft); }); };
  $sheet.querySelector('[data-w=who]').onclick = () => { keep(); pickPeople('Who is this about?', draft.people, ids => { draft.people = ids; write(draft); }); };
  $sheet.querySelector('[data-w=here]').onclick = () => { keep(); checkin(draft); };
  $('wsave').onclick = async () => {
    keep(); if (!draft.text.trim() && !draft.files.length) { $('wm').textContent = 'Write something or add a photo.'; return; }
    $('wsave').disabled = true; const date = today();
    try {
      for (const [i, f] of draft.files.entries()) { $('wm').textContent = `Uploading photo ${i + 1} of ${draft.files.length}`; f.id ||= await upload('/api/photo/' + date, await toJpeg(f.file)); }
      await post('/api/note/' + date, { text: draft.text, photos: draft.files.map(f => f.id), people: draft.people, cat: draft.cat, side: draft.side, time: clock(nowMs()) });
    } catch (e) { $('wm').textContent = e.message; $('wsave').disabled = false; return; }
    setSide(draft.side); closeSheet(); toast('Saved to your journal'); feed = { person: '', cat: '', q: '', posts: [], days: {} }; await loadPeople(); location.hash ? location.hash = '' : route();
  };
}
function checkin(draft = { people: [], text: '' }, at = null, name = '') {
  sheet('Where are you?', `<label for="cn">Place</label><input id="cn" list="known" maxlength="80" placeholder="Olive Garden, Mom’s house" value="${esc(name)}"><datalist id="known"></datalist>
    <button id="cl" style="margin-top:10px">${icon('pin')} ${at ? 'Location added' : 'Use my location'}</button><p id="cm" class="dim small" role="status" style="margin-top:6px"></p>
    <label for="cx">Note</label><textarea id="cx" placeholder="Optional">${esc(draft.text)}</textarea>
    <button id="cw">${icon('people')} ${draft.people.length ? esc(draft.people.map(i => person(i)?.name.split(' ')[0]).join(', ')) : 'Who is with you?'}</button>
    <button class="primary" id="cs" style="width:100%;margin-top:16px">Save this place</button>`);
  get(`/api/places?end=${today()}&days=90`).then(r => { if ($('known')) $('known').innerHTML = r.places.filter(p => p.named).map(p => `<option value="${esc(p.name)}">`).join(''); });
  const keep = () => { draft.text = $('cx').value; name = $('cn').value; };
  $('cl').onclick = () => {
    if (!navigator.geolocation) { $('cm').textContent = 'This device can’t share its location. Typing the name is enough.'; return; }
    $('cm').textContent = 'Finding you';
    navigator.geolocation.getCurrentPosition(g => { keep(); checkin(draft, { lat: g.coords.latitude, lon: g.coords.longitude }, name); }, () => { $('cm').textContent = 'Your location is off for this page. Typing the name is enough.'; }, { enableHighAccuracy: true, timeout: 12000 });
  };
  $('cw').onclick = () => { keep(); pickPeople('Who is with you?', draft.people, ids => { draft.people = ids; checkin(draft, at, name); }); };
  $('cs').onclick = async () => { keep(); const r = await post('/api/checkin', { name, note: draft.text, people: draft.people, start: nowMs(), ...at }); closeSheet(); toast('Place saved'); await loadPeople(); location.hash === '#place/' + r.key ? route() : location.hash = 'place/' + r.key; };
}

// ---------- my week ----------
const QUESTIONS = ['Best moment as a husband this week', 'Best moment as a father this week', 'One thing to do better next week'];
function weightChart(g) {
  const goal = g.settings.weight, pts = g.weights; if (!goal && !pts.length) return '';
  const x0 = goal?.startDate || pts[0].date, x1 = goal?.goalDate || pts.at(-1).date, span = Math.max(1, (new Date(x1) - new Date(x0)) / 864e5);
  const vals = [...pts.map(p => p.lbs), goal?.start, goal?.goal].filter(v => v > 0), lo = Math.floor(Math.min(...vals) - 2), hi = Math.ceil(Math.max(...vals) + 2), W = 640, H = 300, L = 52, R = 12, T = 14, B = 34;
  const X = d => L + (W - L - R) * Math.min(1, Math.max(0, (new Date(d) - new Date(x0)) / 864e5 / span)), Y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Weight trend">`;
  for (let v = Math.ceil(lo / 5) * 5; v <= hi; v += 5) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid-l"/><text x="${L - 8}" y="${Y(v) + 7}" class="axis" text-anchor="end">${v}</text>`;
  if (goal) s += `<line x1="${X(x0)}" y1="${Y(goal.start)}" x2="${X(x1)}" y2="${Y(goal.goal)}" class="target"/>`;
  if (pts.length > 1) s += `<polyline class="actual" points="${pts.map(p => `${X(p.date)},${Y(p.lbs)}`).join(' ')}"/>`;
  return s + pts.map(p => `<circle cx="${X(p.date)}" cy="${Y(p.lbs)}" r="6" class="dot"/>`).join('') + `<text x="${L}" y="${H - 6}" class="axis">${short(x0)}</text><text x="${W - R}" y="${H - 6}" class="axis" text-anchor="end">${short(x1)}</text></svg>`;
}
function weightStatus(g) {
  const goal = g.settings.weight, w = g.weights.at(-1), r1 = n => Math.round(n * 10) / 10; if (!w) return 'No weigh-ins yet. Say your weight near the Bee on Saturday, or type it below.';
  let s = `Latest: <b>${w.lbs} lbs</b> on ${short(w.date)}.`; if (!goal) return s;
  const lost = r1(goal.start - w.lbs), left = r1(w.lbs - goal.goal), f = (new Date(w.date) - new Date(goal.startDate)) / (new Date(goal.goalDate) - new Date(goal.startDate)), should = r1(goal.start - (goal.start - goal.goal) * Math.max(0, f));
  return s + ` ${lost >= 0 ? `Down ${lost}` : `Up ${-lost}`} since you started, ${left > 0 ? `${left} to go` : 'goal reached'}. ` + (w.lbs <= should ? `<b class="good">On track</b> (that day’s target was ${should}).` : `<b class="warn">${r1(w.lbs - should)} lbs behind the line</b> (target ${should}).`);
}
async function showWeek(end) {
  end ||= today(); const g = await get('/api/growth?end=' + end), next = shift(end, 7) > today() ? today() : shift(end, 7);
  head({ title: 'My week', sub: `${short(shift(end, -6))} to ${short(end)}`, extra: '' });
  const rows = k => g.week.flatMap(d => d[k].map(f => ({ ...(typeof f === 'string' ? { what: f } : f), date: d.date }))), fam = rows('family'), list = k => rows(k).map(f => `<p>${wk(f.date)}: ${f.kind ? `<b>${esc(f.kind)}</b> ` : ''}${esc(f.what)}</p>`).join('') || '<p class="dim">Nothing logged yet this week.</p>';
  $main.innerHTML = `<div class="row"><a class="btn" href="#growth/${shift(end, -7)}">Week before</a>${end < today() ? `<a class="btn" href="#growth/${next}">Next week</a>` : ''}</div>
    <h2>Health</h2>${weightChart(g)}<p>${weightStatus(g)}</p><form id="wf" class="row"><input id="lbs" type="number" step="0.1" inputmode="decimal" placeholder="Weight, like 200.4" aria-label="Weight"><button style="flex:none">Log weigh-in</button></form>
    <p style="margin:16px 0 0">Walks: ${g.week.some(d => d.walk !== null) ? `<b>${g.week.filter(d => d.walk === true).length} of 7 days</b>` : 'not tracked yet this week'}</p><div class="week">${g.week.map(d => `<span class="${d.walk === true ? 'on' : ''}" title="${wk(d.date)}">${wk(d.date)[0]}</span>`).join('')}</div>
    <h2>Family time</h2>${g.lastContact.map(c => { const p = people.find(x => x.name === c.name) || { name: c.name }, far = c.days === null || c.days >= 14; return `<a class="item" href="${p.id ? '#person/' + p.id : '#people'}">${face(p)}<span class="g"><b>${esc(c.name)}</b>${fam.filter(f => f.name === c.name).map(f => `<br><span class="dim small">${wk(f.date)}: ${esc(f.what)}</span>`).join('')}</span><span class="small ${far ? 'warn' : 'dim'}">${ago(c.date)}</span></a>`; }).join('') || '<p class="dim">Nothing logged yet this week.</p>'}
    <h2>Church and Bible</h2>${list('faith')}<h2>Learning</h2>${list('learning')}
    <h2>How did I do?</h2>${g.reflection.length ? g.reflection.map(n => `<div class="panel txt">${esc(n.text.replace(/^weekly review\s*/i, ''))}</div>`).join('') : `<form id="rf">${QUESTIONS.map((q, i) => `<label for="q${i}">${q}</label><textarea id="q${i}" style="min-height:76px"></textarea>`).join('')}<button class="primary" style="width:100%;margin-top:14px">Save to my journal</button></form>`}`;
  $('wf').onsubmit = async e => { e.preventDefault(); await post('/api/weight', { date: end, lbs: $('lbs').value }); toast('Weigh-in saved'); showWeek(end); };
  if ($('rf')) $('rf').onsubmit = async e => {
    e.preventDefault(); const a = QUESTIONS.map((q, i) => [q, $('q' + i).value.trim()]).filter(x => x[1]); if (!a.length) return toast('Answer at least one.');
    await post('/api/note/' + end, { text: 'Weekly review\n' + a.map(x => x.join(': ')).join('\n'), time: clock(nowMs()) }); toast('Saved to your journal'); showWeek(end);
  };
}

// ---------- taps ----------
const sure = b => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return false; };
const ACT = {
  back: b => { if (history.length > 1 && window.cameFrom) history.back(); else location.hash = b.dataset.to; }, close: closeSheet, write: () => write({ text: '', people: [], cat: '', files: [], side }), checkin: () => checkin(), more,
  side: b => { setSide(b.dataset.v); feed = { person: '', cat: '', q: '', posts: [], days: {} }; route(); }, flip: () => { setSide(side === 'personal' ? 'business' : 'personal'); route(); },
  who: async b => { const x = $('faces').scrollLeft; feed.person = feed.person === b.dataset.v ? '' : b.dataset.v; feed.cat = ''; await showFeed(); $('faces').scrollLeft = x; },
  cat: async b => { const x = $('cats').scrollLeft; feed.cat = b.dataset.v; await showFeed(); $('cats').scrollLeft = x; }, pcat: b => { pcat = b.dataset.v; route(true); },
  search: async () => { feed.search = !feed.search; feed.q = ''; await showFeed(); $('q')?.focus(); },
  open: b => openPost(b.dataset.id), done: async b => { const on = b.getAttribute('aria-pressed') !== 'true'; await post('/api/done', { id: b.dataset.id, done: on }); b.setAttribute('aria-pressed', on); b.parentElement.classList.toggle('done', on); },
  setcat: b => edit({ cat: b.dataset.v }), move: async b => { await edit({ side: b.dataset.v }); toast(`Moved to ${b.dataset.v === 'business' ? 'Business' : 'Personal'}`); },
  always: async b => { const id = now.id; await post('/api/person', { id: b.dataset.id, always: b.dataset.v }); await refresh(); openPost(id, true); },
  newcat: b => { b.outerHTML = '<form data-form="newcat" class="row"><input id="ncat" maxlength="30" placeholder="Category name" aria-label="Category name"><button>Add</button></form>'; $('ncat').focus(); },
  unwho: b => edit({ people: now.edits.filter((_, i) => i !== Number(b.dataset.i)) }),
  addwho: () => { const p = now, extra = p.people.filter(x => !x.id).map(x => x.name); pickPeople('Who was this?', p.people.map(x => x.id).filter(Boolean), async ids => { now = p; await edit({ people: [...ids, ...extra] }); }); },
  split: b => { const on = $('said').classList.toggle('splitting'); $('splithelp').hidden = !on; $('said').querySelectorAll('.cut').forEach(x => x.tabIndex = on ? 0 : -1); },
  cut: async b => { if (!$('said').classList.contains('splitting')) return; const r = await post('/api/split/' + now.id, { at: Number(b.dataset.i) }); await refresh(); await openPost(r.id); toast('Divided. Now pick who this one was with.'); },
  join: async () => { const r = await post('/api/split/' + now.id, { join: true }); await refresh(); openPost(r.id); },
  delnote: async b => { if (!sure(b)) return; const p = now; await call('DELETE', `/api/note/${p.date}/${p.noteId}`); closeSheet(); toast('Deleted'); refresh(); },
  delcheck: async b => { if (!sure(b)) return; await call('DELETE', '/api/checkin/' + b.dataset.id); closeSheet(); toast('Deleted'); refresh(); },
  meal: async b => { await post(`/api/meal/${b.dataset.day}/${b.dataset.meal}`, { pick: b.dataset.pick }); if ($sheet.open) closeSheet(); toast(`Saved: ${b.dataset.pick}`); refresh(); },
  notmeal: async b => { await post(`/api/meal/${b.dataset.day}/${b.dataset.meal}`, { notMeal: true }); closeSheet(); toast('Removed'); refresh(); },
  heard: (b, e) => { e.preventDefault(); heard(b.dataset.name); }, newperson: () => personForm(), editperson: b => personForm(person(b.dataset.id)),
  delperson: async b => { if (!sure(b)) return; await call('DELETE', '/api/person/' + b.dataset.id); closeSheet(); toast('Removed. Their conversations are still here.'); location.hash = 'people'; },
  photo: b => choose(false, ([f]) => cropFace(b.dataset.id, f)),
  spot: b => { spots.on = b.dataset.k; markSpot(); aim(); if (narrow()) $main.querySelector('.map').scrollIntoView({ block: 'start' }); }, allplaces: () => { spots.on = ''; markSpot(); aim(); },
  sortplaces: b => { const k = b.dataset.v; spots.down = spots.sort === k ? !spots.down : k !== 'name'; spots.sort = k; rowsHtml(); markSpot(); }, zoom: b => spots.map?.[b.dataset.v === '1' ? 'zoomIn' : 'zoomOut'](),
  nameplace: b => { const { lat, lon, name } = b.dataset; sheet('Name this place', `<form data-form="nameplace" data-lat="${lat}" data-lon="${lon}"><input id="plname" maxlength="80" aria-label="Name" value="${esc(name)}" placeholder="Office, Mom’s house"><button class="primary" style="width:100%;margin-top:12px">Save</button></form>`); },
};
const FORM = {
  newcat: async () => { const side = now.side, r = await post('/api/cats', { name: $('ncat').value, side }); await loadCats(); await edit({ cat: r.id }); },
  meal: async f => { await post(`/api/meal/${f.dataset.day}/${f.dataset.meal}`, { pick: $('mealname').value }); closeSheet(); refresh(); },
  nameplace: async f => { const r = await post('/api/place-name', { lat: f.dataset.lat, lon: f.dataset.lon, name: $('plname').value }); closeSheet(); toast('Named'); location.hash === '#place/' + r.key ? route() : location.hash = 'place/' + r.key; },
};
document.addEventListener('click', e => {
  if (e.target === $sheet) return closeSheet();
  const a = e.target.closest('a[href]'), b = e.target.closest('[data-act]');
  if (a && !(b && a.contains(b)) && !a.dataset.act) { if ($sheet.open && a.getAttribute('href').startsWith('#')) closeSheet(); return; }
  if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b, e);
});
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); FORM[f.dataset.form](f); } });
let typing; document.addEventListener('input', e => { if (e.target.id !== 'q') return; clearTimeout(typing); typing = setTimeout(async () => { feed.q = e.target.value.trim().length > 1 ? e.target.value.trim() : ''; await showFeed(); const q = $('q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 300); });

// ---------- where we are ----------
let last = null;
async function route(stay) {
  const h = location.hash.slice(1), [a, b] = h.split('/');
  if (h !== last) { window.cameFrom = last !== null; pcat = ''; } last = h;
  document.documentElement.dataset.side = side; document.body.dataset.page = a || 'feed'; if (a !== 'places') dropMap();
  bar(({ people: 'people', person: 'people', places: 'places', place: 'places', growth: 'week' })[a] || 'feed');
  if (a === 'biz') { setSide('business'); return location.replace(b ? '#day/' + b : '#'); } // links saved from the old journal
  if (/^\d{4}-\d{2}-\d{2}$/.test(h)) return location.replace('#day/' + h);
  try { await ({ todo: showTodo, day: showDay, people: showPeople, person: showPerson, places: showPlaces, place: showPlace, growth: showWeek }[a] || showFeed)(b); }
  catch (e) { head({ title: 'Journal', back: '#' }); $main.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  if (stay !== true) scrollTo(0, 0);
}
addEventListener('hashchange', () => route());
Promise.all([loadCats(), loadPeople()]).then(() => route());
