import { listen } from './input.js';
import { buttons } from './bar.js';
import { readIndex, fromFolder, extras, choose, bundle } from './store.js';
import { player } from './sound.js';
import { lighten } from './lighter.js';
const $ = id => document.getElementById(id), q = new URLSearchParams(location.search), o = window.o = $('o'), log = s => { o.textContent = (o.textContent + s + '\n').slice(-20000); }; o.hidden = !q.has('debug');
if ('serviceWorker' in navigator && !q.has('nosw')) {
  const sw = navigator.serviceWorker, had = !!sw.controller; let swapped = false;
  const r = await sw.getRegistration().catch(() => null); if (r?.waiting && had) await new Promise(done => { sw.addEventListener('controllerchange', () => { swapped = true; location.reload(); }); r.waiting.postMessage('use'); setTimeout(done, 4000); });
  if (!swapped) sw.register('sw.js').catch(e => log('offline install: ' + e.message));
}
const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1, mb = n => (n / 1048576).toFixed(0) + ' MB';
const w = window.w = new Worker('./worker.js', { type: 'module' }), waiting = new Map(), sound = window.sound = player(w); let id = 0, playing = false, typing = false;
const fail = m => { $('loading').hidden = true; $('error').textContent = m; $('error').hidden = false; if (playing) { document.body.append($('error')); $('error').style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;margin:0'; $('error').onclick = () => { $('error').hidden = true; }; } };
w.onmessage = ({ data: d }) => {
  if (d.log) log(d.log); else if (d.sounds) sound.run(d.sounds); else if (d.soundAt !== undefined) sound.got(d.soundAt, d.bytes); else if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id); }
  else if ('progress' in d) $('bar').value = d.progress; else if (d.ready) { $('loading').hidden = true; if (touch) bar?.first(); } else if ('hand' in d) { if (touch) bar?.state(d.hand); } else if ('typing' in d) { typing = d.typing; $('keys').hidden = !typing || !touch; if (!typing) $('text').blur(); } else if (d.quit) location.replace('./'); else if (d.alert) fail(d.alert);
};
w.onerror = e => { log('WORKER ERROR ' + e.message); fail('The player could not start: ' + e.message); };
const ask = m => new Promise(r => { waiting.set(++id, r); w.postMessage({ id, ...m }); });
window.call = async (name, ...args) => (await ask({ call: name, args })).result;
const job = async j => { const r = await ask({ job: j }); if (r.error) throw new Error(r.error); return r.result; };

// ---- home screen
let picked = null;
async function home() {
  const i = await readIndex(); $('ready').hidden = !i; $('getTitle').textContent = i ? 'Replace your game files' : 'Add your game files';
  if (i) $('about').textContent = `${i.files.length} files, ${mb(i.total)}. ${i.expansions.some(Boolean) ? 'Expansions: ' + i.expansions.filter(Boolean).join(', ') + '.' : 'Base game.'}${(n => n ? ` ${n} mods.` : '')(new Set(i.files.map(f => /^IpadMods\/([^/]+)\//.exec(f[0])?.[1]).filter(Boolean)).size)}`;
  $('how').textContent = touch ? 'On your PC, open this page and choose your RimWorld folder to make one game pack file. Copy it to this iPad with iCloud Drive, a cable or a USB stick, then choose it here. You only do this once.' : 'Choose the RimWorld folder from your Steam library (steamapps/common/RimWorld). You can install it here, or save one pack file to copy to your iPad.';
  $('folderLabel').classList.toggle('alt', touch); $('packLabel').classList.toggle('alt', !touch);
  const list = await saves(); $('saves').hidden = !i; $('list').replaceChildren(...list.map(s => { const li = document.createElement('li'), t = document.createElement('span'), m = document.createElement('small'), b = document.createElement('button'); t.textContent = s.name.replace(/\.rws$/, ''); m.textContent = `${new Date(s.file.lastModified).toLocaleString('en')}, ${(s.file.size / 1048576).toFixed(1)} MB`; t.append(m); b.className = 'alt'; b.textContent = 'Export'; b.onclick = () => give(s.file, s.name); li.append(t, b); return li; }));
  if (!list.length) $('list').innerHTML = '<li><span>No saved games yet.</span></li>';
}
async function saves() { const out = []; try { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('saves'); for await (const [n, h] of d.entries()) { const p = decodeURIComponent(n); if (p.startsWith('Saves/') && p.endsWith('.rws')) out.push({ name: p.slice(6), file: await h.getFile() }); } } catch { } return out.sort((a, b) => b.file.lastModified - a.file.lastModified); }
function give(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 600000); }
async function busy(text, f) { $('error').hidden = true; $('work').hidden = false; $('bar').value = 0; $('step').textContent = text; const all = document.querySelectorAll('#home button, #home input'); all.forEach(x => { x.disabled = true; }); try { await f(); } catch (e) { fail(e.message); } finally { all.forEach(x => { x.disabled = false; }); $('work').hidden = true; await home(); } }
const install = j => busy('Copying your game files. Keep this page open.', async () => { await navigator.storage.persist?.(); await job(j); $('picked').hidden = true; picked = null; });
$('pack').onchange = e => { const f = e.target.files[0]; if (f) install({ pack: f }); e.target.value = ''; };
$('folder').onchange = e => {
  try { picked = fromFolder(e.target.files); $('error').hidden = true; const x = extras(picked); $('extras').replaceChildren(...x.map(n => { const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.value = n; c.onchange = sum; l.append(c, 'Include ' + n); return l; })); $('picked').hidden = false; sum(); } catch (x) { picked = null; $('picked').hidden = true; fail(x.message); } e.target.value = '';
};
const wanted = () => [...document.querySelectorAll('#extras input:checked')].map(c => c.value);
let sums = 0;
async function sum() { const n = ++sums; try { const k = await light(); if (n === sums) $('found').textContent = `Found your game. ${k.length} files, ${mb(k.reduce((a, f) => a + f.size, 0))} are needed; the rest is left out.${$('extras').childElementCount ? ' Expansions make loading slower and use more memory.' : ''}`; } catch (e) { fail(e.message); $('picked').hidden = true; } }
const light = () => lighten(choose(picked, wanted()), { music: $('music').checked });
$('save').onclick = () => busy('Making the game pack.', async () => { give(await bundle(await light(), wanted()), 'game.ownpack'); $('found').textContent = 'Saving game.ownpack. Copy it to your iPad, open this page there and choose it.'; });
$('fetch').onclick = () => busy('Downloading your game. Keep this page open.', async () => { await navigator.storage.persist?.(); await job({ fetch: true }); }).then(locked);
// Only a site whose owner has set up a private download answers this; everywhere else the section stays hidden.
async function locked() { let s; try { s = await (await fetch('/download/state', { cache: 'no-store' })).json(); } catch { } $('private').hidden = !s?.privatePack; $('fetch').hidden = !s?.signedIn; $('signIn').hidden = !!s?.signedIn; }
locked();
$('here').onclick = async () => { try { install({ files: await light(), expansions: wanted() }); } catch (e) { fail(e.message); } }; $('music').onchange = sum;
$('addSave').onchange = e => { const f = e.target.files[0]; if (f) busy('Adding the save.', () => job({ putSave: f })); e.target.value = ''; };

// ---- play
const measure = () => { const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr); return { w, h, scale: Math.max(.75, Math.min(dpr, w / 1024, h / 700), touch ? Math.min(w / 1024, h / 768) : 0), dpr, touch }; };
let send, bar;
function play() {
  if (playing) return; playing = true; $('home').hidden = true; $('loading').hidden = false; const view = $('view'); view.hidden = false; const off = view.transferControlToOffscreen();
  w.postMessage({ start: true, bc: !q.has('nobc'), trace: q.has('trace'), canvas: off, first: measure() }, [off]); bar = buttons((...e) => send(...e)); send = listen(view, w, bar);
  let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (document.activeElement !== $('text')) w.postMessage({ size: measure() }); }, 120); });
  navigator.wakeLock?.request('screen').catch(() => {});
  document.addEventListener('visibilitychange', () => { const h = document.visibilityState === 'hidden'; if (q.has('stay')) return; w.postMessage(h ? { hide: true } : { show: true }); sound.hush(h); if (!h) navigator.wakeLock?.request('screen').catch(() => {}); });
  view.addEventListener('pointerup', () => { if (touch && typing) $('text').focus({ preventScroll: true }); });
}
$('play').onclick = play;
const T = $('text'), key = (k, on) => send(4, 0, 0, k, on ? 1 : 0), tap = k => { key(k, true); setTimeout(() => key(k, false), 60); }; T.value = '  ';
$('keys').onclick = () => T.focus({ preventScroll: true });
T.addEventListener('beforeinput', e => { e.preventDefault(); if (e.inputType.startsWith('delete')) tap(65); else if (e.inputType === 'insertLineBreak') tap(2); else for (const c of e.data || '') send(5, 0, 0, c.charCodeAt(0), 0); });
T.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tap(2); T.blur(); } });
T.addEventListener('blur', () => { scrollTo(0, 0); w.postMessage({ size: measure() }); });
if (q.has('import') || q.has('auto') && !await readIndex()) await busy('Copying the test files.', () => job({ test: q.get('expansions') || '' }));
await home(); if (!HTMLCanvasElement.prototype.transferControlToOffscreen || !navigator.storage?.getDirectory) { fail('This needs iPadOS 17 or newer, opened over https.'); $('play').disabled = true; } else if (q.has('auto')) play();
