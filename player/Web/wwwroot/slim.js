// Shows an asset archive without its sounds. The stored file is not touched: only what is held in memory gets smaller.
// Each sound becomes a 16-byte note saying where it sits in the pack, and is read from there when it is played.
const NOTE = 0x31444e53;
export function slim(readAt, base, size, drop = () => false) {
  const get = (at, n) => { const b = new Uint8Array(n); readAt(b, at); return b; }, view = b => new DataView(b.buffer, b.byteOffset, b.byteLength), text = new TextDecoder();
  const tail = get(Math.max(0, size - 65557), Math.min(size, 65557)), tv = view(tail); let e = tail.length - 22; while (e >= 0 && tv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null; const count = tv.getUint16(e + 10, true), dirSize = tv.getUint32(e + 12, true), dirAt = tv.getUint32(e + 16, true);
  if (count === 65535 || dirAt === 0xffffffff) return null;
  const dir = get(dirAt, dirSize), dv = view(dir), items = [], out = []; let kept = 0;
  for (let p = 0, i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) return null; const n = dv.getUint16(p + 28, true), x = dv.getUint16(p + 30, true), c = dv.getUint16(p + 32, true), len = 46 + n + x + c;
    items.push({ p, len, name: text.decode(dir.subarray(p + 46, p + 46 + n)), method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) }); p += len;
  }
  if (items.some(i => i.at === 0xffffffff || i.csize === 0xffffffff)) return null; items.sort((a, b) => a.at - b.at);
  const parts = []; let at = 0; const add = (n, from, bytes) => { const l = parts.at(-1); if (!bytes && l && !l.bytes && l.from + l.n === from) l.n += n; else parts.push({ at, n, from, bytes }); at += n; };
  for (const i of items) {
    if (drop(i.name)) continue; const h = get(i.at, 30), hv = view(h), head = 30 + hv.getUint16(26, true) + hv.getUint16(28, true), rec = dir.slice(i.p, i.p + i.len), rv = view(rec); rv.setUint32(42, at, true);
    if (i.method === 0 && /\.(ogg|wav|mp3)$/i.test(i.name) && i.csize > 16) {
      const b = new Uint8Array(head + 16), bv = view(b); b.set(get(i.at, head)); bv.setUint32(head, NOTE, true); bv.setUint32(head + 4, base + i.at + head, true); bv.setUint32(head + 8, i.csize, true);
      for (const [v, k] of [[bv, 18], [bv, 22], [rv, 20], [rv, 24]]) v.setUint32(k, 16, true); add(b.length, 0, b);
    } else add(head + i.csize, i.at);
    out.push(rec); kept++;
  }
  const start = at; for (const r of out) add(r.length, 0, r); const end = tail.slice(e, e + 22), ev = view(end); ev.setUint16(8, kept, true); ev.setUint16(10, kept, true); ev.setUint32(12, at - start, true); ev.setUint32(16, start, true); ev.setUint16(20, 0, true); add(22, 0, end);
  const total = at; return { size: total, read(b, pos) {
    let lo = 0, hi = parts.length - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; if (parts[m].at <= pos) lo = m; else hi = m - 1; }
    let done = 0; for (let i = lo; i < parts.length && done < b.length; i++) { const p = parts[i], off = pos + done - p.at, n = Math.min(p.n - off, b.length - done); if (n <= 0) continue; const to = b.subarray(done, done + n); if (p.bytes) to.set(p.bytes.subarray(off, off + n)); else readAt(to, p.from + off); done += n; } return done;
  } };
}
/// Channels, rate and length of an Ogg Vorbis sound, from its first and last pages.
export function oggInfo(readAt, at, size) {
  const h = new Uint8Array(Math.min(64, size)); readAt(h, at); const v = new DataView(h.buffer); if (size < 64 || v.getUint32(0, true) !== 0x5367674f) return [2, 44100, 0]; const p = 27 + h[26], ch = h[p + 11] || 1, rate = v.getUint32(p + 12, true) || 44100;
  for (const n of [Math.min(size, 9000), Math.min(size, 70000)]) { const t = new Uint8Array(n); readAt(t, at + size - n); const tv = new DataView(t.buffer); for (let i = n - 27; i >= 0; i--) if (t[i] === 0x4f && tv.getUint32(i, true) === 0x5367674f) return [ch, rate, tv.getUint32(i + 6, true)]; }
  return [ch, rate, 0];
}
