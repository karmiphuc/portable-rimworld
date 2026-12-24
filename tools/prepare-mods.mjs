// Prepares chosen mods from your own PC for the player: node tools/prepare-mods.mjs <out folder> <list file> <RimWorld Mods folder> <Workshop folder>
// Mods are only read. Copies the parts for this game version in English, turns PNG pictures into DDS (the player has no PNG decoder) and refuses mods that need Harmony.
// A line "mod.id as new.id = New name: folder, folder, file.dll" takes only those parts of a mod and makes a small separate mod of them; the original stays as it is. "-folder" leaves that folder out, "used textures" adds the shared pictures those parts name.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [out, listFile, ...bases] = process.argv.slice(2), GAME = '1.7';
if (path.basename(out) !== 'IpadMods') throw new Error('The out folder must be called IpadMods; it is emptied first.');
const walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name.startsWith('.') || /^(source|obj|src)$/i.test(e.name) && e.isDirectory() ? [] : e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]);
export function png(b) {
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG'); let w, h, depth, type, lace, pal, tr; const parts = [];
  for (let p = 8; p < b.length;) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); p += 12 + n; if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; lace = d[12]; } else if (t === 'PLTE') pal = d; else if (t === 'tRNS') tr = d; else if (t === 'IDAT') parts.push(d); else if (t === 'IEND') break; }
  if ((depth !== 8 && !(type === 3 || type === 0)) || depth === 16) throw new Error(`PNG kind ${type}/${depth}/${lace} not supported`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bpp = Math.max(1, ch * depth >> 3), raw = zlib.inflateSync(Buffer.concat(parts)), o = Buffer.alloc(w * h * 4); let at = 0;
  for (const [x0, y0, dx, dy] of lace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]]) { // an interlaced PNG holds seven smaller pictures
  const W = Math.ceil((w - x0) / dx), Hn = Math.ceil((h - y0) / dy), row = Math.ceil(W * ch * depth / 8); if (W <= 0 || Hn <= 0) continue; let prev = Buffer.alloc(row);
  for (let y = 0; y < Hn; y++) {
    const f = raw[at], l = raw.subarray(at + 1, at + 1 + row);
    for (let i = 0; i < row; i++) { const a = i >= bpp ? l[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0; let v = 0; if (f === 1) v = a; else if (f === 2) v = u; else if (f === 3) v = a + u >> 1; else if (f === 4) { const q = a + u - c, x = Math.abs(q - a), z = Math.abs(q - u), k = Math.abs(q - c); v = x <= z && x <= k ? a : z <= k ? u : c; } l[i] = l[i] + v; }
    for (let x = 0; x < W; x++) {
      const t = ((y0 + y * dy) * w + x0 + x * dx) * 4, s = x * ch; let r, g, bl, al = 255;
      if (type === 6) [r, g, bl, al] = [l[s], l[s + 1], l[s + 2], l[s + 3]]; else if (type === 2) { [r, g, bl] = [l[s], l[s + 1], l[s + 2]]; if (tr && r === tr[1] && g === tr[3] && bl === tr[5]) al = 0; } else if (type === 4) { r = g = bl = l[s]; al = l[s + 1]; }
      else { const v = depth === 8 ? l[x] : l[x * depth >> 3] >> 8 - depth - (x * depth & 7) & (1 << depth) - 1; if (type === 3) { r = pal[v * 3]; g = pal[v * 3 + 1]; bl = pal[v * 3 + 2]; al = tr && v < tr.length ? tr[v] : 255; } else r = g = bl = v * 255 / ((1 << depth) - 1); }
      o[t] = r; o[t + 1] = g; o[t + 2] = bl; o[t + 3] = al;
    }
    prev = l; at += row + 1;
  }
  }
  return { w, h, d: o };
}
const half = ({ w, h, d }) => { const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = Buffer.alloc(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0, a = 0, pr = 0, pg = 0, pb = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = (Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)) * 4, A = d[p + 3]; r += d[p]; g += d[p + 1]; b += d[p + 2]; a += A; pr += d[p] * A; pg += d[p + 1] * A; pb += d[p + 2] * A; } const t = (y * W + x) * 4; o[t] = a ? pr / a : r / 4; o[t + 1] = a ? pg / a : g / 4; o[t + 2] = a ? pb / a : b / 4; o[t + 3] = a / 4; } return { w: W, h: H, d: o }; };
// Block compression (BC3) for the pictures made here: a quarter of the size.
function bc3({ w, h, d }) {
  const o = Buffer.alloc(((w + 3) >> 2) * ((h + 3) >> 2) * 16), p = new Float64Array(64), W = new Float64Array(16); let at = 0; const q = (v, n) => Math.max(0, Math.min(n, Math.round(v * n / 255)));
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, at += 16) {
    let lo = 255, hi = 0, sw = 0; const m = [0, 0, 0];
    for (let i = 0; i < 16; i++) { const s = (Math.min(h - 1, by + (i >> 2)) * w + Math.min(w - 1, bx + (i & 3))) * 4; for (let c = 0; c < 4; c++) p[i * 4 + c] = d[s + c]; const a = d[s + 3]; lo = Math.min(lo, a); hi = Math.max(hi, a); W[i] = a / 255 + .02; sw += W[i]; for (let c = 0; c < 3; c++) m[c] += W[i] * d[s + c]; }
    // alpha: two ends and six steps between them
    o[at] = hi; o[at + 1] = lo; if (hi > lo) { let bits = 0n; for (let i = 0; i < 16; i++) { const k = Math.round((hi - p[i * 4 + 3]) * 7 / (hi - lo)); bits |= BigInt(k === 0 ? 0 : k === 7 ? 1 : k + 1) << BigInt(i * 3); } for (let i = 0; i < 6; i++) o[at + 2 + i] = Number(bits >> BigInt(i * 8) & 255n); }
    // colour: the line through the block's colours that fits best, then its ends are fitted once more
    for (let c = 0; c < 3; c++) m[c] /= sw; const v = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 16; i++) { const r = p[i * 4] - m[0], g = p[i * 4 + 1] - m[1], b = p[i * 4 + 2] - m[2], k = W[i]; v[0] += k * r * r; v[1] += k * r * g; v[2] += k * r * b; v[3] += k * g * g; v[4] += k * g * b; v[5] += k * b * b; }
    let x = [v[0] + .01, v[3] + .01, v[5] + .01]; for (let n = 0; n < 8; n++) { const y = [v[0] * x[0] + v[1] * x[1] + v[2] * x[2], v[1] * x[0] + v[3] * x[1] + v[4] * x[2], v[2] * x[0] + v[4] * x[1] + v[5] * x[2]], l = Math.hypot(...y); if (l < 1e-6) break; x = y.map(t => t / l); }
    let tl = 1e9, th = -1e9; for (let i = 0; i < 16; i++) { const t = (p[i * 4] - m[0]) * x[0] + (p[i * 4 + 1] - m[1]) * x[1] + (p[i * 4 + 2] - m[2]) * x[2]; tl = Math.min(tl, t); th = Math.max(th, t); }
    let A = m.map((c, i) => c + x[i] * th), B = m.map((c, i) => c + x[i] * tl), best = null;
    for (let n = 0; n < 2; n++) {
      let a = q(A[0], 31) << 11 | q(A[1], 63) << 5 | q(A[2], 31), b = q(B[0], 31) << 11 | q(B[1], 63) << 5 | q(B[2], 31); if (a < b) { [a, b] = [b, a]; [A, B] = [B, A]; } const un = z => [(z >> 11) * 255 / 31, (z >> 5 & 63) * 255 / 63, (z & 31) * 255 / 31], ca = un(a), cb = un(b), cs = [ca, cb, ca.map((c, i) => (2 * c + cb[i]) / 3), ca.map((c, i) => (c + 2 * cb[i]) / 3)];
      let err = 0, bits = 0; const T = [1, 0, 2 / 3, 1 / 3]; let aa = 0, ab = 0, bb = 0; const ax = [0, 0, 0], bx_ = [0, 0, 0];
      for (let i = 0; i < 16; i++) { let k = 0, e = 1e12; for (let j = 0; j < 4; j++) { const z = (p[i * 4] - cs[j][0]) ** 2 + (p[i * 4 + 1] - cs[j][1]) ** 2 + (p[i * 4 + 2] - cs[j][2]) ** 2; if (z < e) { e = z; k = j; } } err += e * W[i]; bits = (bits | k << i * 2) >>> 0; const s = T[k], u = 1 - s; aa += W[i] * s * s; ab += W[i] * s * u; bb += W[i] * u * u; for (let c = 0; c < 3; c++) { ax[c] += W[i] * s * p[i * 4 + c]; bx_[c] += W[i] * u * p[i * 4 + c]; } }
      if (!best || err < best.err) best = { err, a, b, bits }; const det = aa * bb - ab * ab; if (det < 1e-9) break; A = ax.map((c, i) => (c * bb - bx_[i] * ab) / det); B = bx_.map((c, i) => (c * aa - ax[i] * ab) / det);
    }
    o.writeUInt16LE(best.a, at + 8); o.writeUInt16LE(best.b, at + 10); o.writeUInt32LE(best.bits, at + 12);
  }
  return o;
}
function dds(img) {
  while (Math.max(img.w, img.h) > 512) img = half(img); const flip = ({ w, h, d }) => Buffer.concat(Array.from({ length: h }, (_, y) => d.subarray((h - 1 - y) * w * 4, (h - y) * w * 4))), levels = [flip(img)], H = Buffer.alloc(128);
  for (let m = img; m.w > 1 || m.h > 1;) levels.push(flip(m = half(m)));
  [[0, 0x20534444], [4, 124], [8, 0x2100f], [12, img.h], [16, img.w], [20, img.w * 4], [28, levels.length], [76, 32], [80, 0x41], [88, 32], [92, 0xff], [96, 0xff00], [100, 0xff0000], [104, 0xff000000], [108, 0x401008]].forEach(([p, v]) => H.writeUInt32LE(v, p));
  if (img.w % 4 || img.h % 4 || img.w * img.h < 4096) return Buffer.concat([H, ...levels]);
  const sizes = levels.map((d, i) => ({ d, w: Math.max(1, img.w >> i), h: Math.max(1, img.h >> i) })); [[8, 0xa1007], [20, img.w * img.h], [80, 4], [84, 0x35545844], [88, 0], [92, 0], [96, 0], [100, 0], [104, 0]].forEach(([p, v]) => H.writeUInt32LE(v, p)); return Buffer.concat([H, ...sizes.map(bc3)]);
}
const about = d => { const f = path.join(d, 'About/About.xml'); if (!fs.existsSync(f)) return null; const x = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<(modDep|load|incomp)\w*>[\s\S]*?<\/\1\w*>/g, ''); return { id: /<packageId>\s*([^<\s]+)/.exec(x)?.[1], name: /<name>([^<]+)/.exec(x)?.[1] }; };
const want = fs.readFileSync(listFile, 'utf8').split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean), all = new Map();
for (const b of bases) for (const e of fs.readdirSync(b, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.')) { const a = about(path.join(b, e.name)); if (a?.id && !all.has(a.id.toLowerCase())) all.set(a.id.toLowerCase(), { ...a, dir: path.join(b, e.name), folder: e.name }); }
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }); const active = [];
function copy(from, keep, to) {
  let bytes = 0; const names = new Set(keep.map(f => f.toLowerCase()));
  for (const f of keep) {
    const twin = f.replace(/\.\w+$/, ''), big = g => fs.statSync(path.join(from, g)).size > 700000;
    if (/\.png$/i.test(f) && names.has(twin.toLowerCase() + '.dds') && !big(twin + '.dds') || /\.dds$/i.test(f) && names.has(twin.toLowerCase() + '.png') && big(f)) continue; // a large DDS gives way to its PNG, which is shrunk
    let b = fs.readFileSync(path.join(from, f)), t = f; if (/\.png$/i.test(f)) try { b = dds(png(b)); t = f.replace(/png$/i, 'dds'); } catch (e) { console.log('  picture skipped', f, e.message); continue; }
    if (/\.xml$/i.test(f)) b = Buffer.from(b.toString('utf8').replace(/<JumpRange>/g, '<JumpRange MayRequire="Ludeon.RimWorld.Royalty">')); // a stat that only Royalty has
    t = path.join(to, t); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, b); bytes += b.length;
  }
  return bytes;
}
const harmony = (d, files) => files.filter(f => /\.dll$/i.test(f) && fs.readFileSync(path.join(d, f)).includes('0Harmony'));
// The top-level entries of an XML file (each Def or patch Operation), as [start, end] in the text.
function entries(x) {
  const o = []; let depth = 0, from = 0;
  for (const t of x.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)[\w:.-]+(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*(\/?)>/g)) {
    if (t[1] === undefined) continue; const end = t.index + t[0].length;
    if (t[1]) { if (--depth === 1) o.push([from, end]); } else if (t[2]) { if (depth === 1) o.push([t.index, end]); } else if (++depth === 2) from = t.index;
  }
  return o;
}
function parts(id, newId, name, list) {
  const m = all.get(id.toLowerCase()); if (!m) return console.log('NOT FOUND', id);
  const not = list.filter(p => p[0] === '-').map(p => p.slice(1)), files = walk(m.dir).filter(f => /\.(xml|txt|dll|png|dds|wav|ogg|mp3)$/i.test(f) && !not.some(n => f === n || f.startsWith(n + '/'))), keep = new Set(), folders = [''], used = list.includes('used textures'), drop = list.filter(p => p.startsWith('no ')).map(p => new RegExp(`<(${p.slice(3).replace(/\*/g, '\\w*')})(?:\\s[^<>]*)?>[^<]*</\\1>`, 'g')); list = list.filter(p => !p.startsWith('no '));
  for (const p of list.filter(p => p[0] !== '-' && p !== 'used textures')) {
    const loose = /(^|\/)(Textures|Sounds)\//.test(p + '/'), got = files.filter(f => f === p || f.startsWith(p + '/') && (loose || /^(Defs|Patches|Assemblies|Textures|Sounds|Languages\/English[^/]*)\//.test(f.slice(p.length + 1))));
    if (!got.length) { console.log('PART NOT FOUND', p); continue; }
    const bad = harmony(m.dir, got); if (bad.length) console.log('  left out, needs Harmony:', bad.join(', '));
    const good = got.filter(f => !bad.includes(f)); for (const f of good) keep.add(f); const at = good.some(f => f !== p) ? p : p.replace(/\/?(Defs|Patches|Assemblies)\/.*$/, ''); if (!loose && good.length && !folders.includes(at)) folders.push(at);
  }
  const to = path.join(out, newId.replace(/\W+/g, '_')); let bytes = copy(m.dir, [...keep], to);
  // Entries that name code which is not in this small mod would only cause errors, so they go; the rest of their file stays.
  const code = [...keep].filter(f => /\.dll$/i.test(f)).map(f => fs.readFileSync(path.join(m.dir, f)).toString('latin1')), here = c => /^(Verse|RimWorld|UnityEngine)\./.test(c) || code.some(d => d.includes(c.slice(c.lastIndexOf('.') + 1))), seen = new Set(), want = new Set();
  for (const f of [...keep].filter(f => /\.xml$/i.test(f) && /(^|\/)(Defs|Patches)\//.test(f))) {
    const t = path.join(to, f); let x = fs.readFileSync(t, 'utf8'); const gone = [], whole = x; for (const d of drop) x = x.replace(d, '');
    for (const [a, b] of entries(x).reverse()) { const e = x.slice(a, b), miss = [...e.replace(/<!--[\s\S]*?-->/g, '').matchAll(/(?:Class="|<\w*[cC]lass>\s*|^\s*<)([\w]+(?:\.[\w+]+)+)/g)].map(c => c[1]).find(c => !here(c)); if (miss) { gone.push(`${/<defName>([^<]+)/.exec(e)?.[1] ?? 'patch'} (${miss})`); x = x.slice(0, a) + x.slice(b); } }
    if (gone.length) { console.log('  left out of', f + ':', gone.reverse().join(', ')); } if (x !== whole) fs.writeFileSync(t, x);
    for (const c of x.matchAll(/<(?:\w*[pP]ath|li)>\s*([\w][^<>\n]*\/[^<>\n]*?)\s*</g)) want.add(c[1].toLowerCase());
    // The game loads only one of two files with the same place in different folders, so the second gets another name.
    const at = f.slice(f.search(/(Defs|Patches)\//)).toLowerCase(); if (seen.has(at)) fs.renameSync(t, t.replace(/\.xml$/i, `_${seen.size}.xml`)); seen.add(at);
  }
  if (used) { const pics = files.filter(f => f.startsWith('Textures/') && [...want].some(w => f.toLowerCase().startsWith('textures/' + w) && /^([._/]|[a-z]\.)/i.test(f.slice(9 + w.length)))); for (const f of pics) keep.add(f); bytes += copy(m.dir, pics, to); }
  const x = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'); fs.mkdirSync(path.join(to, 'About'), { recursive: true });
  fs.writeFileSync(path.join(to, 'About/About.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<ModMetaData><name>${x(name)}</name><author>see ${x(m.name)}</author><packageId>${newId}</packageId><supportedVersions><li>${GAME}</li></supportedVersions><description>Selected parts of ${x(m.name)}, for this player only.</description></ModMetaData>\n`);
  fs.writeFileSync(path.join(to, 'LoadFolders.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<loadFolders><v${GAME}>${folders.map(f => `<li>${f || '/'}</li>`).join('')}</v${GAME}></loadFolders>\n`);
  active.push(newId.toLowerCase()); console.log('ok', name, '|', folders.length - 1, 'parts,', keep.size, 'files', (bytes / 1048576).toFixed(1), 'MB');
}
for (const id of want) {
  const pick = /^(\S+) as (\S+) = ([^:]+):(.+)$/.exec(id); if (pick) { parts(pick[1], pick[2], pick[3].trim(), pick[4].split(',').map(p => p.trim()).filter(Boolean)); continue; }
  const m = all.get(id.toLowerCase()); if (!m) { console.log('NOT FOUND', id); continue; }
  const files = walk(m.dir), versions = [...new Set(files.map(f => /^(\d\.\d)\//.exec(f)?.[1]).filter(Boolean))].filter(v => +v <= +GAME).sort((a, b) => b - a), folders = files.includes('LoadFolders.xml');
  const keep = files.filter(f => { const v = /^(\d\.\d)\//.exec(f)?.[1]; if (v && (folders ? +v < 1.6 : v !== versions[0])) return false; const lang = /(?:^|\/)Languages\/([^/]+)\//.exec(f)?.[1]; if (lang && !lang.startsWith('English')) return false; return /\.(xml|txt|dll|png|dds|wav|ogg|mp3)$/i.test(f) && (!f.startsWith('About/') || /^About\/(About\.xml|PublishedFileId\.txt)$/i.test(f)); });
  if (harmony(m.dir, keep).length) { console.log('NEEDS HARMONY, skipped:', m.name); continue; }
  const bytes = copy(m.dir, keep, path.join(out, m.folder.replace(/\W+/g, '_')));
  active.push(m.id.toLowerCase()); console.log('ok', m.name, '|', keep.length, 'files', (bytes / 1048576).toFixed(1), 'MB', versions[0] || '');
}
fs.writeFileSync(path.join(out, 'active.txt'), active.join('\n'));
