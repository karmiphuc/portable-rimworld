// Runs the game off the page's main thread. Files are read from the pack only when the game asks for them.
import { dotnet } from './_framework/dotnet.js';
import * as draw from './draw.js';
import { slim, oggInfo } from './slim.js';
import { restore, keep } from './saves.js';
import { writePack, openBundle, fetchPack } from './store.js';
const t0 = performance.now(), say = (...a) => postMessage({ log: `${((performance.now() - t0) / 1000).toFixed(1)}s ${a.join(' ').slice(0, 1200)}` });
for (const k of ['error', 'warn', 'log', 'info']) console[k] = (...a) => say(...a);
self.addEventListener('unhandledrejection', e => say('REJECTED', e.reason?.stack || e.reason));
let pack, sounds = [], ready = false, typing = false, hand = 0, lastKeep = 0, lastFrame = 0; const readAt = (b, at) => { bytesRead += b.length; return pack.read(b, { at }); };
const sound = { info: (at, size) => oggInfo(readAt, at, size).join(), start: (...a) => { sounds.push([0, ...a]); }, change: (id, ...a) => { sounds.push([1, id, ...a]); }, stop: id => { sounds.push([2, id]); } };
const OPTIONS = ['--jiterpreter-table-size=65536', '--jiterpreter-wasm-bytes-limit=67108864'], ENV = {}; // room for more of the game to be compiled while it runs; the standard room fills up while a map is made
let canvas, size, P, rt, run = true, n = 0, bytesRead = 0; const times = [];
const edits = new Map(), views = []; let far = 0; // far: the next free address outside the memory, once the engine's reader has been taught to ask for pieces
const files = { edit: (path, at, bytes) => { edits.set(path, [at, bytes.slice()]); far = 0xE0000000; }, piece: (from, n, to) => { const v = views.find(v => from >= v.at && from + n <= v.at + v.size); if (!v) throw new Error('Pack entry lies outside the file'); v.read(rt.Module.HEAPU8, to, n, from - v.at); } };
async function mount(FS) {
  const d = await navigator.storage.getDirectory(), index = JSON.parse(await (await (await d.getFileHandle('game.json')).getFile()).text());
  const file = await d.getFileHandle('game.pack'), dirs = new Set(); pack = null;
  for (let i = 0; !pack; i++) try { pack = await file.createSyncAccessHandle(); } catch (e) { if (i > 40) throw new Error('The game is still open in another tab. Close it and try again.'); await new Promise(r => setTimeout(r, 250)); }
  for (const [path, at, full0] of index.files) {
    const z = path.endsWith('Assets.zip') ? slim((b, p) => readAt(b, at + p), at, full0, n => /HeroArt\/MenuBG_/.test(n)) : null, size = z ? z.size : full0; if (z) say(path, (full0 / 1048576).toFixed(0), 'MB, held as', (size / 1048576).toFixed(0), 'MB');
    const full = '/game/' + path.replace(/^IpadMods\//, 'Mods/'), parent = full.slice(0, full.lastIndexOf('/'));
    if (!dirs.has(parent)) { FS.mkdirTree(parent); dirs.add(parent); }
    FS.writeFile(full, new Uint8Array(0)); const node = FS.lookupPath(full).node, ops = node.stream_ops;
    const read = (buf, off, len, pos) => { const k = Math.min(len, size - pos); if (k <= 0) return 0; const to = new Uint8Array(buf.buffer, buf.byteOffset + off, k); const got = z ? z.read(to, pos) : readAt(to, at + pos), e = edits.get(full); if (e) for (let i = Math.max(0, e[0] - pos); i < k && pos + i < e[0] + e[1].length; i++) to[i] = e[1][pos + i - e[0]]; return got; };
    node.usedBytes = size; node.mode = (node.mode & ~0o777) | 0o444;
    node.stream_ops = { ...ops, read: (s, buf, off, len, pos) => read(buf, off, len, pos),
      mmap: (s, len, pos) => { if (z && far && pos === 0 && far + len < 0xFFFF0000) { const at = far; far += Math.ceil(len / 65536) * 65536; views.push({ at, size: len, read }); return { ptr: at, allocated: false }; } const ptr = rt.Module._malloc(len); if (!ptr) throw new FS.ErrnoError(48); if (len > 4e6) say('mapped', path, (len / 1048576).toFixed(1), 'MB'); read(rt.Module.HEAPU8, ptr, len, pos); return { ptr, allocated: true }; } };
  }
  return index.files.length;
}
async function store() { lastKeep = performance.now(); const d = await keep(); if (d.length) say('kept', d.slice(0, 8).join(', ')); if (d.failed) postMessage({ alert: 'The game could not be saved on this device: ' + d.failed }); }
const frame = () => {
  if (!run) return; const t = lastFrame = performance.now(); try { P.Frame(); } catch (e) { postMessage({ alert: 'The game stopped: ' + String(e.message || e).slice(0, 300) }); return say('FRAME FAILED', e.stack || e); }
  if (sounds.length) { postMessage({ sounds }); sounds = []; }
  const ms = performance.now() - t; times[n % 120] = ms; if (ms > 1000 || n % 6000 === 0) say('frame', n, ms.toFixed(0) + ' ms', P.Status(), 'heap', (rt.Module.HEAPU8.length / 1048576).toFixed(0) + 'MB', 'read', (bytesRead / 1048576).toFixed(0) + 'MB'); n++;
  if (!ready && /loaded=True busy=False/.test(P.Status())) { ready = true; postMessage({ ready }); } if (n % 8 === 0) calm = P.Calm(); if (ready && n % 4 === 0) { const h = P.Hand(); if (h !== hand) postMessage({ hand: hand = h }); } const want = P.Wants(), y = want === 1; if (want === 2) { run = false; store().then(() => postMessage({ quit: true })); return; } if (y !== typing) postMessage({ typing: typing = y });
  if (ready && t - lastKeep > 3000) store(); next();
};
// Smooth while a finger is down or was a moment ago; fewer pictures while watching, fewer still while paused. That leaves more time for the game itself and keeps the device cool.
let touched = 0, calm = 0; const pace = () => { const quiet = performance.now() - touched; return !ready || calm === 0 || quiet < 1200 ? 14 : calm === 2 && quiet > 4000 ? 64 : 31; };
function next() { let done = false; const go = () => { if (done) return; if (performance.now() - lastFrame < pace()) { requestAnimationFrame(go); return; } done = true; clearTimeout(t); frame(); }, t = setTimeout(go, 120); requestAnimationFrame(go); }
async function jobs(data) {
  if (data.fetch) { const f = await fetchPack(p => postMessage({ progress: p * .8 })), b = await openBundle(f.file), r = await writePack(b.files, b.expansions, (at, total) => postMessage({ progress: .8 + .2 * at / total })); await f.done(); return r; }
  if (data.pack || data.files) { const b = data.pack ? await openBundle(data.pack) : data; let last = 0; const r = await writePack(b.files, b.expansions, (at, total) => { const t = performance.now(); if (t - last > 100 || at === total) { last = t; postMessage({ progress: at / total }); } }); return r; }
  if (data.test !== undefined) { const list = await (await fetch('/game-list?expansions=' + data.test)).json(); return writePack(list.map(([path, size]) => ({ path, size, blob: async () => (await fetch('/game/' + path.split('/').map(encodeURIComponent).join('/'))).blob() })), data.test.split(',').filter(Boolean)); }
  if (data.putSave) { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('saves', { create: true }), h = await (await d.getFileHandle(encodeURIComponent('Saves/' + data.putSave.name), { create: true })).createSyncAccessHandle(); try { h.truncate(0); h.write(new Uint8Array(await data.putSave.arrayBuffer()), { at: 0 }); h.flush(); } finally { h.close(); } return true; }
}
function fit(d) { size = d; canvas.width = d.w; canvas.height = d.h; P?.Resize(d.w, d.h, d.scale); }
onmessage = async ({ data }) => {
  if (data.job) { let r; try { r = { result: await jobs(data.job) }; } catch (e) { r = { error: String(e.message || e) }; } return postMessage({ id: data.id, ...r }); }
  if (data.sound) { const [at, size] = data.sound, b = new Uint8Array(size); readAt(b, at); return postMessage({ soundAt: at, bytes: b.buffer }, [b.buffer]); }
  if (data.hide) { if (!P) return; run = false; if (!ready) { run = true; return; } try { say('hidden:', P.SaveNow()); } catch (e) { say('save on hide failed', e.message || e); } await store(); return postMessage({ hidden: true }); }
  if (data.show) { if (ready && !run) { run = true; frame(); } return; }
  if (data.input) { touched = performance.now(); for (const e of data.input) P?.Input(...e); return; }
  if (data.size) { fit(data.size); return; }
  if (data.call === 'gpu') return postMessage({ id: data.id, result: { ...draw.stats, frames: n, ms: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(1), worst: +Math.max(...times).toFixed(0), heapMB: rt.Module.HEAPU8.length >> 20 } });
  if (data.call && !P) return postMessage({ id: data.id, result: '' });
  if (data.call) { let r; try { r = await P[data.call](...(data.args || [])); } catch (e) { r = 'ERR ' + (e.stack || e); } return postMessage({ id: data.id, result: r }); }
  if (!data.start) return;
  try {
    canvas = data.canvas; rt = await dotnet.withRuntimeOptions(data.options || OPTIONS).withEnvironmentVariables(data.env || ENV).create(); draw.setup(canvas, rt, say, data.bc); rt.setModuleImports('draw', draw); rt.setModuleImports('sound', sound); rt.setModuleImports('files', files); const G = (await rt.getAssemblyExports('Web.dll')).Player.Program; say('runtime ready, heap', rt.Module.HEAPU8.length >> 20, 'MB');
    say(await mount(rt.Module.FS), 'files mounted,', await restore(rt.Module.FS, say), 'saved files'); if (data.trace) G.Trace(); G.Boot('/game', '/save'); P = G; /* taps before this point are ignored: they would load the game's code too early */ for (let i = 0; i < 3; i++) await draw.font(i, P.Font(i)); fit(data.first); if (data.first.touch) P.Input(6, 0, 0, 0, 1); say('booted, heap', rt.Module.HEAPU8.length >> 20, 'MB'); if (data.trace) { P.Frame(); P.Verbose(); } frame();
  } catch (e) { say('FAILED', e.stack || e); postMessage({ alert: String(e.message || e) }); }
};
