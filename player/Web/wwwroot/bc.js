// Decodes block-compressed textures to RGBA. iPads cannot sample BC7, which is what the imported files use.
const P2 = [0xcccc,0x8888,0xeeee,0xecc8,0xc880,0xfeec,0xfec8,0xec80,0xc800,0xffec,0xfe80,0xe800,0xffe8,0xff00,0xfff0,0xf000,0xf710,0x008e,0x7100,0x08ce,0x008c,0x7310,0x3100,0x8cce,0x088c,0x3110,0x6666,0x366c,0x17e8,0x0ff0,0x718e,0x399c,0xaaaa,0xf0f0,0x5a5a,0x33cc,0x3c3c,0x55aa,0x9696,0xa55a,0x73ce,0x13c8,0x324c,0x3bdc,0x6996,0xc33c,0x9966,0x0660,0x0272,0x04e4,0x4e40,0x2720,0xc936,0x936c,0x39c6,0x639c,0x9336,0x9cc6,0x817e,0xe718,0xccf0,0x0fcc,0x7744,0xee22];
const P3 = [0xaa685050,0x6a5a5040,0x5a5a4200,0x5450a0a8,0xa5a50000,0xa0a05050,0x5555a0a0,0x5a5a5050,0xaa550000,0xaa555500,0xaaaa5500,0x90909090,0x94949494,0xa4a4a4a4,0xa9a59450,0x2a0a4250,0xa5945040,0x0a425054,0xa5a5a500,0x55a0a0a0,0xa8a85454,0x6a6a4040,0xa4a45000,0x1a1a0500,0x0050a4a4,0xaaa59090,0x14696914,0x69691400,0xa08585a0,0xaa821414,0x50a4a450,0x6a5a0200,0xa9a58000,0x5090a0a8,0xa8a09050,0x24242424,0x00aa5500,0x24924924,0x24499224,0x50a50a50,0x500aa550,0xaaaa4444,0x66660000,0xa5a0a5a0,0x50a050a0,0x69286928,0x44aaaa44,0x66666600,0xaa444444,0x54a854a8,0x95809580,0x96969600,0xa85454a8,0x80959580,0xaa141414,0x96960000,0xaaaa1414,0xa05050a0,0xa0a5a5a0,0x96000000,0x40804080,0xa9a8a9a8,0xaaaaaa44,0x2a4a5254];
const A2 = [15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,2,8,2,2,8,8,15,2,8,2,2,8,8,2,2,15,15,6,8,2,8,15,15,2,8,2,2,2,15,15,6,6,2,6,8,15,15,2,2,15,15,15,15,15,2,2,15];
const A3a = [3,3,15,15,8,3,15,15,8,8,6,6,6,5,3,3,3,3,8,15,3,3,6,10,5,8,8,6,8,5,15,15,8,15,3,5,6,10,8,15,15,3,15,5,15,15,15,15,3,15,5,5,5,8,5,10,5,10,8,13,15,12,3,3];
const A3b = [15,8,8,3,15,15,3,8,15,15,15,15,15,15,15,8,15,8,15,3,15,8,15,8,3,15,6,10,15,15,10,8,15,3,15,10,10,8,9,10,6,15,8,15,3,6,6,8,15,3,15,15,15,15,15,15,15,15,15,15,3,15,15,8];
const W = { 2: [0, 21, 43, 64], 3: [0, 9, 18, 27, 37, 46, 55, 64], 4: [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64] };
// subsets, partition bits, rotation bits, index-select bits, colour bits, alpha bits, unique p-bits, shared p-bits, index bits, second index bits
const M = [[3,4,0,0,4,0,1,0,3,0],[2,6,0,0,6,0,0,1,3,0],[3,6,0,0,5,0,0,0,2,0],[2,6,0,0,7,0,1,0,2,0],[1,0,2,1,5,6,0,0,2,3],[1,0,2,0,7,8,0,0,2,2],[1,0,0,0,7,7,1,0,4,0],[2,6,0,0,5,5,1,0,2,0]];
const e = new Uint8Array(24); let src, pos, end;
function bits(n) { let r = 0; for (let got = 0; got < n;) { const b = pos >> 3, o = pos & 7, k = Math.min(8 - o, n - got); r |= ((src[b] >> o) & ((1 << k) - 1)) << got; got += k; pos += k; } return r; }
function bc7(s, at, out, o, stride) {
  src = s; pos = at * 8; let m = 0; while (m < 8 && !bits(1)) m++;
  if (m === 8) { for (let y = 0; y < 4; y++) out.fill(0, o + y * stride, o + y * stride + 16); return; }
  const [ns, pb, rb, isb, cb, ab, upb, spb, ib, ib2] = M[m], part = bits(pb), rot = bits(rb), sel = bits(isb), n = ns * 2;
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) e[i * 4 + c] = bits(cb);
  for (let i = 0; i < n; i++) e[i * 4 + 3] = ab ? bits(ab) : 255;
  let c2 = cb, a2 = ab;
  if (upb || spb) { c2++; if (ab) a2++; const p = []; for (let i = 0; i < (upb ? n : ns); i++) p.push(bits(1));
    for (let i = 0; i < n; i++) { const b = upb ? p[i] : p[i >> 1]; for (let c = 0; c < (ab ? 4 : 3); c++) e[i * 4 + c] = (e[i * 4 + c] << 1) | b; } }
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { const v = e[i * 4 + c] << (8 - c2); e[i * 4 + c] = v | (v >> c2); } if (ab) { const v = e[i * 4 + 3] << (8 - a2); e[i * 4 + 3] = v | (v >> a2); } }
  const first = pos, w1 = W[ib], w2 = ib2 ? W[ib2] : null, anchors = ns - 1 + (ns > 0 ? 1 : 0); let p1 = first, p2 = first + 16 * ib - anchors;
  for (let i = 0; i < 16; i++) {
    const g = ns === 1 ? 0 : ns === 2 ? (P2[part] >> i) & 1 : (P3[part] >>> (2 * i)) & 3;
    const anchor = i === 0 || (ns === 2 && i === A2[part]) || (ns === 3 && (i === A3a[part] || i === A3b[part]));
    pos = p1; const a = w1[bits(anchor ? ib - 1 : ib)]; p1 = pos; let cw = a, aw = a;
    if (w2) { pos = p2; const b = w2[bits(i === 0 ? ib2 - 1 : ib2)]; p2 = pos; if (sel) cw = b; else aw = b; }
    const k = g * 8, q = o + (i >> 2) * stride + (i & 3) * 4;
    let r = ((64 - cw) * e[k] + cw * e[k + 4] + 32) >> 6, gr = ((64 - cw) * e[k + 1] + cw * e[k + 5] + 32) >> 6, bl = ((64 - cw) * e[k + 2] + cw * e[k + 6] + 32) >> 6, al = ab ? ((64 - aw) * e[k + 3] + aw * e[k + 7] + 32) >> 6 : 255, t;
    if (rot === 1) { t = al; al = r; r = t; } else if (rot === 2) { t = al; al = gr; gr = t; } else if (rot === 3) { t = al; al = bl; bl = t; }
    out[q] = r; out[q + 1] = gr; out[q + 2] = bl; out[q + 3] = al;
  }
}
function color(s, at, out, o, stride, dxt1) {
  const c0 = s[at] | s[at + 1] << 8, c1 = s[at + 2] | s[at + 3] << 8, p = [], u = c => [(c >> 11) * 255 / 31, (c >> 5 & 63) * 255 / 63, (c & 31) * 255 / 31], a = u(c0), b = u(c1), four = !dxt1 || c0 > c1;
  const mix = (x, y) => a.map((v, i) => (v * x + b[i] * y) / (x + y)); p.push(a, b, four ? mix(2, 1) : mix(1, 1), four ? mix(1, 2) : [0, 0, 0]);
  for (let i = 0; i < 16; i++) { const k = s[at + 4 + (i >> 2)] >> (2 * (i & 3)) & 3, q = o + (i >> 2) * stride + (i & 3) * 4; out[q] = p[k][0] + .5; out[q + 1] = p[k][1] + .5; out[q + 2] = p[k][2] + .5; out[q + 3] = !four && k === 3 ? 0 : 255; }
}
function single(s, at, out, o, stride, ch) {
  const a = s[at], b = s[at + 1], v = [a, b]; if (a > b) for (let i = 1; i < 7; i++) v.push(((7 - i) * a + i * b) / 7); else { for (let i = 1; i < 5; i++) v.push(((5 - i) * a + i * b) / 5); v.push(0, 255); }
  src = s; pos = (at + 2) * 8; for (let i = 0; i < 16; i++) out[o + (i >> 2) * stride + (i & 3) * 4 + ch] = v[bits(3)] + .5;
}
/// format numbers are the engine's own: 10 BC1, 12 BC3, 25 BC7, 26 BC4, 27 BC5
export function decode(format, w, h, s) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), pw = bw * 4, stride = pw * 4, out = new Uint8ClampedArray(pw * bh * 4 * 4), size = format === 10 || format === 26 ? 8 : 16;
  if (format === 26 || format === 27) for (let i = 3; i < out.length; i += 4) out[i] = 255;
  for (let y = 0, at = 0; y < bh; y++) for (let x = 0; x < bw; x++, at += size) { const o = y * 4 * stride + x * 16;
    if (format === 25) bc7(s, at, out, o, stride); else if (format === 10) color(s, at, out, o, stride, true); else if (format === 12) { color(s, at + 8, out, o, stride, false); single(s, at, out, o, stride, 3); }
    else { single(s, at, out, o, stride, 0); if (format === 27) single(s, at + 8, out, o, stride, 1); } }
  if (pw === w && bh * 4 === h) return new Uint8Array(out.buffer);
  const cut = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) cut.set(out.subarray(y * stride, y * stride + w * 4), y * w * 4); return cut;
}
/// Decodes to a picture k times smaller (k = 2 or 4), for backdrops far larger than any screen.
export function shrink(format, w, h, s, k) {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2, W = Math.max(1, Math.floor(w / k)), H = Math.max(1, Math.floor(h / k)), out = new Uint8Array(W * H * 4), px = new Uint8ClampedArray(64), size = format === 10 ? 8 : 16, n = 4 / k, area = k * k;
  for (let y = 0, at = 0; y < bh; y++) for (let x = 0; x < bw; x++, at += size) {
    if (format === 25) bc7(s, at, px, 0, 16); else if (format === 10) color(s, at, px, 0, 16, true); else { color(s, at + 8, px, 0, 16, false); single(s, at, px, 0, 16, 3); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = x * n + i, Y = y * n + j; if (X >= W || Y >= H) continue; const o = (Y * W + X) * 4; for (let c = 0; c < 4; c++) { let t = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) t += px[((j * k + b) * 4 + i * k + a) * 4 + c]; out[o + c] = t / area; } }
  }
  return { px: out, w: W, h: H };
}
