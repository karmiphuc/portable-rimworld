// Keeps the player's own files on the device: one pack file plus an index, in the browser's private storage.
import { needed } from './needed.js'; import { press, unpress } from './lighter.js';
const dir = () => navigator.storage.getDirectory(), MAGIC = 'OWNPACK1', must = ['Assembly-CSharp.dll', 'UnityStubs.dll', 'Waylith.dll', 'Assets.zip', 'Version.txt'];
export async function readIndex() { try { return JSON.parse(await (await (await (await dir()).getFileHandle('game.json')).getFile()).text()); } catch { return null; } }
/// Picks what is needed out of a chosen folder. Returns files with paths relative to the game folder.
export function fromFolder(list) {
  const all = [...list].map(f => [f.webkitRelativePath || f.name, f]), v = all.filter(([p]) => /(^|\/)Version\.txt$/.test(p) && all.some(([q]) => q === p.replace(/Version\.txt$/, 'Assembly-CSharp.dll'))).sort((a, b) => a[0].length - b[0].length)[0];
  if (!v) throw new Error('That is not a RimWorld folder. Choose the folder that contains Assembly-CSharp.dll and Data.');
  const base = v[0].slice(0, -'Version.txt'.length); return all.filter(([p]) => p.startsWith(base)).map(([p, f]) => ({ path: p.slice(base.length), size: f.size, blob: f }));
}
export const extras = files => [...new Set(files.map(f => /^Data\/([^/]+)\/Assets\.zip$/.exec(f.path)?.[1]).filter(n => n && n !== 'Core'))].sort();
export function choose(files, expansions) { const keep = files.filter(f => needed(f.path, { expansions })); for (const m of must) if (!keep.some(f => f.path === m)) throw new Error(`${m} is missing. Choose the whole RimWorld folder.`); return keep; }
/// One file holding everything, for carrying to the iPad.
export async function bundle(files, expansions) {
  const keep = choose(files, expansions), tight = []; for (const f of keep) tight.push(await press(f));
  const j = new TextEncoder().encode(JSON.stringify({ expansions, files: keep.map((f, i) => tight[i] ? [f.path, f.size, tight[i].size] : [f.path, f.size]) })), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, j.length, true);
  return new Blob([MAGIC, n, j, ...keep.map((f, i) => tight[i] ?? f.blob)], { type: 'application/octet-stream' });
}
export async function openBundle(file) {
  const h = new Uint8Array(await file.slice(0, 12).arrayBuffer()); if (new TextDecoder().decode(h.subarray(0, 8)) !== MAGIC) throw new Error('That is not a game pack made by this app.');
  const n = new DataView(h.buffer).getUint32(8, true); if (n > 4e6) throw new Error('The game pack is damaged.'); const j = JSON.parse(await file.slice(12, 12 + n).text()); let at = 12 + n; const files = j.files.map(([path, size, held = size]) => { const b = file.slice(at, at + held); at += held; return { path, size, blob: held === size ? b : unpress(b, size) }; });
  if (at !== file.size) throw new Error('The game pack is incomplete. Copy it again.'); return { expansions: j.expansions, files };
}
/// Worker only. Fetches the owner's own pack from the password-protected part of their site, part by part, so a broken connection does not start again from zero.
export async function fetchPack(progress) {
  const get = async p => { const r = await fetch('/download/' + p, { cache: 'no-store' }); if (r.status === 401) throw new Error('Sign in again to download.'); if (!r.ok) throw new Error('The download stopped. Try again; it continues where it was.'); return r; };
  const m = await (await get('pack.json')).json(), key = await crypto.subtle.importKey('raw', Uint8Array.from((await (await get('key')).text()).match(/../g), h => parseInt(h, 16)), 'AES-GCM', false, ['decrypt']);
  const d = await dir(), name = 'incoming-' + m.id, old = []; for await (const n of d.keys()) if (n.startsWith('incoming-') && n !== name) old.push(n); for (const n of old) await d.removeEntry(n);
  const h = await d.getFileHandle(name, { create: true }), out = await h.createSyncAccessHandle();
  try {
    for (let i = Math.floor(out.getSize() / m.partSize); i < m.parts.length; i++) {
      const { file, iv } = m.parts[i]; let b; for (let n = 0; ; n++) try { b = await (await get(file)).arrayBuffer(); break; } catch (e) { if (n > 2 || /Sign in/.test(e.message)) throw e.message.startsWith('The download') || /Sign in/.test(e.message) ? e : new Error('The download stopped. Try again; it continues where it was.'); await new Promise(r => setTimeout(r, 1500)); }
      const c = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(atob(iv), x => x.charCodeAt(0)), additionalData: new TextEncoder().encode(`${m.id}/${i}`) }, key, b)); if (out.write(c, { at: i * m.partSize }) !== c.length) throw new Error('The device ran out of space.'); out.flush(); progress((i + 1) / m.parts.length);
    }
    if (out.getSize() !== m.size) { out.truncate(0); throw new Error('The download was damaged. Try again.'); }
  } finally { out.close(); }
  return { file: await h.getFile(), done: () => d.removeEntry(name).catch(() => {}) };
}
/// Worker only. The index is written last, so a broken import is never taken for a good one.
export async function writePack(files, expansions, progress = () => {}) {
  const keep = choose(files, expansions), total = keep.reduce((a, f) => a + f.size, 0), d = await dir(); await d.removeEntry('game.json').catch(() => {});
  const { quota = 0, usage = 0 } = await navigator.storage.estimate?.() ?? {}; const old = await d.getFileHandle('game.pack').then(h => h.getFile()).then(f => f.size, () => 0); if (quota && quota - usage + old < total * 1.05) throw new Error(`Not enough free space: ${(total / 1048576).toFixed(0)} MB is needed.`);
  const out = await (await d.getFileHandle('game.pack', { create: true })).createSyncAccessHandle(), index = []; let at = 0;
  try {
    out.truncate(0);
    for (const f of keep) { const b = typeof f.blob === 'function' ? await f.blob() : f.blob; if (b.size !== f.size) throw new Error(`${f.path} could not be read completely.`); for (let p = 0; p < f.size; p += 8 << 20) { const c = new Uint8Array(await b.slice(p, p + (8 << 20)).arrayBuffer()); if (out.write(c, { at: at + p }) !== c.length) throw new Error('The device ran out of space.'); } index.push([f.path, at, f.size]); at += f.size; progress(at, total); }
    out.flush();
  } finally { out.close(); }
  const j = new TextEncoder().encode(JSON.stringify({ total, expansions, files: index })), o = await (await d.getFileHandle('game.json', { create: true })).createSyncAccessHandle(); try { o.truncate(0); o.write(j, { at: 0 }); o.flush(); } finally { o.close(); }
  return { count: index.length, total };
}
