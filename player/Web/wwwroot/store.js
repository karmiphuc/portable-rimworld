// Keeps the player's own files on the device: one pack file plus an index, in the browser's private storage.
import { needed } from './needed.js';
const dir = () => navigator.storage.getDirectory();
export async function readIndex() {
  try { const f = await (await (await dir()).getFileHandle('game.json')).getFile(); return JSON.parse(await f.text()); } catch { return null; }
}
/// files: [{ path, size, blob: () => Promise<Blob> }]. The index is written last, so a broken import is never taken for a good one.
export async function writePack(files, { expansions = [], onProgress = () => {} } = {}) {
  const keep = files.filter(f => needed(f.path, { expansions })), total = keep.reduce((a, f) => a + f.size, 0), d = await dir();
  for (const must of ['Assembly-CSharp.dll', 'UnityStubs.dll', 'Waylith.dll', 'Assets.zip', 'Version.txt']) if (!keep.some(f => f.path === must)) throw new Error(`${must} is missing. Choose the whole RimWorld folder.`);
  await d.removeEntry('game.json').catch(() => {});
  const out = await (await d.getFileHandle('game.pack', { create: true })).createWritable(), index = []; let at = 0;
  for (const f of keep) { const b = await f.blob(); if (b.size !== f.size) throw new Error(`${f.path} could not be read completely.`); await out.write(b); index.push([f.path, at, f.size]); at += f.size; onProgress(at, total, f.path); }
  await out.close();
  const j = await (await d.getFileHandle('game.json', { create: true })).createWritable(); await j.write(JSON.stringify({ total, expansions, files: index })); await j.close();
  return { count: index.length, total };
}
