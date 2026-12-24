// Makes a lighter copy of an asset archive for the game pack. The player's own file is only read.
// Menu backdrops of the expansions are left out. Unless all music is wanted, each folder of songs keeps every eighth one, and the names of the others lead to a song that is kept.
const SONG = /(^|\/)Songs\//, BACKDROP = /HeroArt\/MenuBG_/;
/// blob: the archive. swap(name, bytes) may return a smaller version of a stored file as { bytes, crc }. Returns the lighter archive as a Blob, or the same one if it is not understood.
export async function lighter(blob, { music = false, swap } = {}) {
  const get = async (at, n) => new Uint8Array(await blob.slice(at, at + n).arrayBuffer()), view = b => new DataView(b.buffer, b.byteOffset, b.byteLength), text = new TextDecoder();
  const tail = await get(Math.max(0, blob.size - 65557), 65557), tv = view(tail); let e = tail.length - 22; while (e >= 0 && tv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return blob;
  const count = tv.getUint16(e + 10, true), dirAt = tv.getUint32(e + 16, true); if (count === 65535 || dirAt === 0xffffffff) return blob;
  const dir = await get(dirAt, tv.getUint32(e + 12, true)), dv = view(dir), items = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) return blob; const n = dv.getUint16(p + 28, true), len = 46 + n + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    items.push({ rec: dir.slice(p, p + len), name: text.decode(dir.subarray(p + 46, p + 46 + n)), method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) }); p += len;
  }
  if (items.some(i => i.at === 0xffffffff || i.size === 0xffffffff)) return blob;
  const keep = items.filter(i => !BACKDROP.test(i.name)), folders = new Map(), twin = new Map();
  if (!music) { for (const i of keep) if (SONG.test(i.name)) { const f = i.name.slice(0, i.name.lastIndexOf('/')); folders.set(f, [...folders.get(f) ?? [], i]); } for (const list of folders.values()) list.forEach((s, k) => { if (k % 8) twin.set(s, list[k - k % 8]); }); }
  // Everything between one file's start and the next one's is copied as it is, so neighbours can go in one stretch and need not be read.
  const order = [...new Set(items.map(i => i.at))].sort((a, b) => a - b), ends = new Map(order.map((a, k) => [a, order[k + 1] ?? dirAt])), parts = [], placed = new Map(); let at = 0, run = null;
  const add = (b, n) => { flush(); parts.push(b); at += n; }, flush = () => { if (run) parts.push(blob.slice(run[0], run[1])); run = null; }, stretch = (a, b) => { if (run && run[1] === a) run[1] = b; else { flush(); run = [a, b]; } at += b - a; };
  const heads = async i => { const h = view(await get(i.at, 30)); return 30 + h.getUint16(26, true) + h.getUint16(28, true); };
  const swapped = new Map(); if (swap) await Promise.all(keep.filter(i => i.method === 0 && !twin.has(i)).map(async i => { const s = await swap(i.name, i.size, async () => get(i.at + await heads(i), i.size)); if (s) swapped.set(i, s); }));
  for (const i of keep.filter(i => !twin.has(i)).sort((a, b) => a.at - b.at)) {
    const s = swapped.get(i); placed.set(i, { at, s });
    if (s) { const head = await heads(i), b = await get(i.at, head), bv = view(b); bv.setUint32(14, s.crc, true); bv.setUint32(18, s.bytes.length, true); bv.setUint32(22, s.bytes.length, true); add(b, head); add(s.bytes, s.bytes.length); } else { const end = ends.get(i.at); stretch(i.at, end - i.at > i.size + 4096 ? i.at + await heads(i) + i.size : end); } // a larger gap is empty space left by an update
  }
  flush();
  const start = at; for (const i of keep) {
    const from = twin.get(i) ?? i, { at: to, s } = placed.get(from), rec = i.rec.slice(), rv = view(rec); if (from !== i) rec.set(from.rec.subarray(16, 28), 16);
    rv.setUint32(42, to, true); if (s) { rv.setUint32(16, s.crc, true); rv.setUint32(20, s.bytes.length, true); rv.setUint32(24, s.bytes.length, true); } add(rec, rec.length);
  }
  const end = tail.slice(e, e + 22), ev = view(end); ev.setUint16(8, keep.length, true); ev.setUint16(10, keep.length, true); ev.setUint32(12, at - start, true); ev.setUint32(16, start, true); ev.setUint16(20, 0, true); add(end, 22);
  return new Blob(parts);
}
/// The files to install, with lighter archives.
export async function lighten(files, options) { return Promise.all(files.map(async f => { if (!/(^|\/)Assets\.zip$/.test(f.path)) return f; const blob = await lighter(f.blob, options); return { path: f.path, size: blob.size, blob }; })); }
const small = /\.(dll|xml|txt|dds)$/i, through = (blob, s) => new Response(blob.stream().pipeThrough(s)).blob();
/// Packs a file tighter for carrying, if that helps. It is unpacked again when it is installed.
export async function press(f) { if (!small.test(f.path) || f.size < 200) return null; const b = await through(f.blob, new CompressionStream('deflate-raw')); return b.size < f.size * .95 ? b : null; }
export const unpress = (blob, size) => async () => { const b = await through(blob, new DecompressionStream('deflate-raw')); if (b.size !== size) throw new Error('The game pack is damaged.'); return b; };
