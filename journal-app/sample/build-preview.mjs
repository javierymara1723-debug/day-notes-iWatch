// Puts the whole journal and the made-up days into one page that runs without a server: node sample/build-preview.mjs out.html
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const font = fs.readFileSync(path.join(root, 'public/figtree.woff2')).toString('base64');
const css = read('public/style.css').replace('/figtree.woff2', `data:font/woff2;base64,${font}`), plain = s => s.replace(/^export (?=const|function)/gm, '').replace(/<\/script/g, '<\\/script');
const body = read('public/index.html').match(/<body>([\s\S]*?)<script/)[1];
fs.writeFileSync(process.argv[2], `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Journal redesign preview</title>
<meta name="claude:search" content="A clickable preview of a private journal app with made-up people. Switch between personal and business posts, filter by face or category, open and divide a conversation, and see pages for people and places. Bright red or blue header, round portraits, phone layout with a bottom bar. Also called a diary or life log app mock-up.">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}
#note{max-width:752px;margin:0 auto;padding:10px 16px 0;font-size:14px;color:var(--dim)}</style></head><body>${body.replace('<main', '<div id="note">Made-up people. Changes reset when you reload.</div><main')}
<script type="module">
const Core = (() => { ${plain(read('core.mjs'))}
return { handle, setPersonPhoto }; })();
const Demo = (() => { ${plain(read('sample/demo.mjs'))}
return { files, pictures, NOW }; })();
let v = 0; const f = Demo.files, blobs = {}, opened = Date.now();
const store = { version: () => v, list: () => Object.keys(f), text: () => '', read: (n, d) => n in f ? f[n] : d, write: (n, x) => { f[n] = JSON.parse(JSON.stringify(x)); v++; } };
Object.defineProperty(window, 'journalNow', { get: () => Demo.NOW + Date.now() - opened });
window.journalFile = u => { const id = u.split('/').pop().replace('.jpg', ''), who = u.split('/')[3]; return blobs[id] || (u.startsWith('/api/face/') ? Demo.pictures.faces[who] : Demo.pictures.photos[id]) || ''; };
const answer = (code, body) => new Response(JSON.stringify(body), { status: code });
window.fetch = async (u, o = {}) => {
  const url = new URL(u, 'https://x'), m = /^\\/api\\/(photo|face)\\/([\\w-]+)$/.exec(url.pathname);
  if (m) { const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); blobs[id] = URL.createObjectURL(o.body); if (m[1] === 'face') Core.setPersonPhoto(store, m[2], id); return answer(200, { id }); }
  const r = Core.handle(store, o.method || 'GET', url.pathname, url.searchParams, o.body ? JSON.parse(o.body) : {}); return r ? answer(...r) : answer(404, { error: 'not found' });
};
const s = document.createElement('script'); s.textContent = document.getElementById('app').textContent; document.body.append(s);
</script>
<script type="text/plain" id="app">${read('public/app.js').replace(/<\/script/g, '<\\/script')}</script></body></html>`);
