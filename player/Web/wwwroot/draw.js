// WebGL2 drawing for the player: interface quads, glyph sheet, textures and (later) map meshes.
import { decode } from './bc.js';
let gl, rt, canvas, say = () => {}, bptc, s3tc;
const textures = new Map(), targets = new Map(), meshes = new Map(); let white, sheet, progQuad, vaoQuad, quadBuf, quadIdx, quadCap = 0, cur = 0, curW = 1, curH = 1;
export const stats = { textures: 0, bytes: 0, quads: 0, calls: 0, lost: false };
const u8 = () => rt.Module.HEAPU8;
export function program(vs, fs) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) say('SHADER', gl.getShaderInfoLog(o), s.slice(0, 200)); gl.attachShader(p, o); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) say('LINK', gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u };
}
export function setup(c, runtime, log) {
  canvas = c; rt = runtime; say = log; gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('This browser has no WebGL2.');
  c.addEventListener('webglcontextlost', () => { stats.lost = true; say('graphics context lost'); });
  bptc = gl.getExtension('EXT_texture_compression_bptc'); s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc'); gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_color_buffer_float');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  white = make(gl.RGBA, 1, 1, new Uint8Array([255, 255, 255, 255]));
  progQuad = program(`layout(location=0) in vec2 p; layout(location=1) in vec2 t; layout(location=2) in vec4 c; uniform vec3 s; out vec2 uv; out vec4 k; void main(){ uv=t; k=c; vec2 q=p/s.xy*2.0-1.0; gl_Position=vec4(q.x,q.y*s.z,0,1); }`,
    `in vec2 uv; in vec4 k; uniform sampler2D a, m; uniform int kind; uniform vec4 two; out vec4 o; void main(){ vec4 q=texture(a,uv); if(kind==1){ float g=dot(q.rgb,vec3(.3,.59,.11)); q.rgb=vec3(g); } if(kind>=16){ vec4 w=texture(m,uv); q.rgb*=mix(mix(vec3(1),k.rgb,w.r),two.rgb,w.g); q.a*=k.a; } else q*=k; o=q; }`);
  vaoQuad = gl.createVertexArray(); quadBuf = gl.createBuffer(); quadIdx = gl.createBuffer(); gl.bindVertexArray(vaoQuad); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIdx); gl.bindVertexArray(null); newSheet(); say('graphics', gl.getParameter(gl.VERSION), 'BC7', !!bptc, 'max texture', gl.getParameter(gl.MAX_TEXTURE_SIZE)); return gl;
}
function make(fmt, w, h, data) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data); params(0, 1, false); return { t, w, h, bytes: w * h * 4 }; }
// filter: 0 point, 1 bilinear, 2 trilinear. wrap: 0 repeat, 1 clamp, 2 mirror
function params(filter, wrap, mips) {
  const T = gl.TEXTURE_2D, W = [gl.REPEAT, gl.CLAMP_TO_EDGE, gl.MIRRORED_REPEAT][wrap] || gl.CLAMP_TO_EDGE;
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, W); gl.texParameteri(T, gl.TEXTURE_WRAP_T, W); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, filter ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mips ? (filter === 2 ? gl.LINEAR_MIPMAP_LINEAR : filter ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST_MIPMAP_NEAREST) : filter ? gl.LINEAR : gl.NEAREST);
}
export function tex(id, level, format, w, h, ptr, n, flags) {
  let e = textures.get(id); if (!e) { e = { t: gl.createTexture(), bytes: 0 }; textures.set(id, e); stats.textures++; } if (level === 0) { stats.bytes -= e.bytes; e.bytes = 0; }
  gl.bindTexture(gl.TEXTURE_2D, e.t); e.w ||= w; e.h ||= h; if (level === 0) { e.w = w; e.h = h; }
  const src = u8().subarray(ptr, ptr + n), filter = flags & 15, wrap = flags >> 4 & 15, mips = !!(flags & 256), swizzle = !!(flags & 512), levels = flags >>> 16, T = gl.TEXTURE_2D, B = gl.UNSIGNED_BYTE;
  if (levels) { const F = format === 25 ? bptc.COMPRESSED_RGBA_BPTC_UNORM_EXT : format === 10 ? s3tc.COMPRESSED_RGBA_S3TC_DXT1_EXT : s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT; gl.compressedTexImage2D(T, level, F, w, h, 0, src); gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, levels - 1); e.bytes += n; stats.bytes += n; if (level === 0) params(filter, wrap, true); return; }
  let bytes = w * h * 4;
  if ([10, 12, 25, 26, 27].includes(format)) { const px = decode(format, w, h, src); if (format === 26 && swizzle) { const one = new Uint8Array(w * h); for (let i = 0; i < one.length; i++) one[i] = px[i * 4]; gl.texImage2D(T, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, B, one); bytes = w * h; } else gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, px); }
  else if (format === 4) gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, src);
  else if (format === 3) gl.texImage2D(T, 0, gl.RGB, w, h, 0, gl.RGB, B, src);
  else if (format === 1 || format === 63) { const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) if (format === 1) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = src[i]; } else { px[i * 4] = src[i]; px[i * 4 + 3] = 255; } gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, px); }
  else if (format === 18) gl.texImage2D(T, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, new Float32Array(src.slice().buffer));
  else if (format === 20) gl.texImage2D(T, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, new Float32Array(src.slice().buffer));
  else if (format === 17) gl.texImage2D(T, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, new Uint16Array(src.slice().buffer));
  else { say('texture format not handled', format, w, h); gl.texImage2D(T, 0, gl.RGBA, 1, 1, 0, gl.RGBA, B, new Uint8Array([255, 0, 255, 255])); }
  const m = mips && ![18, 20].includes(format); if (m) gl.generateMipmap(T); params(filter, wrap, m); e.bytes = m ? bytes * 4 / 3 : bytes; stats.bytes += e.bytes;
}
export function target(id, w, h) {
  free(id); const t = make(gl.RGBA, w, h, null); gl.bindTexture(gl.TEXTURE_2D, t.t); params(1, 1, false); t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0);
  t.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.z); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  textures.set(id, t); targets.set(id, t); stats.textures++; stats.bytes += t.bytes; bind(cur);
}
export function free(id) { const e = textures.get(id); if (!e) return; gl.deleteTexture(e.t); if (e.fb) { gl.deleteFramebuffer(e.fb); gl.deleteRenderbuffer(e.z); } textures.delete(id); targets.delete(id); stats.textures--; stats.bytes -= e.bytes; }
function bind(id) { const t = id ? targets.get(id) : null; cur = t ? id : 0; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); curW = t ? t.w : canvas.width; curH = t ? t.h : canvas.height; gl.viewport(0, 0, curW, curH); }
export const glTexture = id => id === 0 ? white.t : id === -1 ? sheet.t : (textures.get(id) || white).t;
export function mesh() { } export function freeMesh() { }
export const compressed = () => !!(bptc && s3tc);
export function read(t, x, y, w, h, ptr) { const e = targets.get(t); if (!e) return false; gl.bindFramebuffer(gl.FRAMEBUFFER, e.fb); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, u8().subarray(ptr, ptr + w * h * 4)); bind(cur); return true; }
export function run(cPtr, cn, qPtr, qn, vPtr, vn) {
  const heap = u8(), c = new Int32Array(heap.buffer, cPtr, cn), v = new Float32Array(heap.buffer, vPtr, vn), bits = new Uint32Array(heap.buffer, vPtr, vn); stats.calls = 0;
  if (qn) {
    gl.bindVertexArray(vaoQuad); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, heap.subarray(qPtr, qPtr + qn), gl.STREAM_DRAW); const n = qn / 80; stats.quads = n;
    if (n > quadCap) { quadCap = Math.max(8192, n * 2); const i = new Uint32Array(quadCap * 6); for (let k = 0, o = 0; k < quadCap; k++) { const b = k * 4; i[o++] = b; i[o++] = b + 1; i[o++] = b + 2; i[o++] = b; i[o++] = b + 2; i[o++] = b + 3; } gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); }
  }
  bind(cur); let mode = 0, kindNow = -1;
  for (let i = 0; i < cn;) {
    const op = c[i];
    if (op === 1) {
      if (mode !== 1) { mode = 1; kindNow = -1; gl.useProgram(progQuad.p); gl.uniform1i(progQuad.u.a, 0); gl.uniform1i(progQuad.u.m, 1); gl.bindVertexArray(vaoQuad); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST); gl.uniform3f(progQuad.u.s, curW, curH, cur ? 1 : -1); }
      const kind = c[i + 2], x0 = Math.max(0, c[i + 5]), y0 = Math.max(0, c[i + 6]), x1 = Math.min(curW, c[i + 7]), y1 = Math.min(curH, c[i + 8]);
      if (x1 > x0 && y1 > y0) {
        if (kind !== kindNow) { kindNow = kind; gl.uniform1i(progQuad.u.kind, kind); if (kind >= 16) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glTexture(v[kind - 16])); gl.activeTexture(gl.TEXTURE0); const q = bits[kind - 15]; gl.uniform4f(progQuad.u.two, (q & 255) / 255, (q >> 8 & 255) / 255, (q >> 16 & 255) / 255, (q >>> 24) / 255); } }
        gl.scissor(x0, cur ? y0 : curH - y1, x1 - x0, y1 - y0); gl.bindTexture(gl.TEXTURE_2D, glTexture(c[i + 1])); gl.drawElements(gl.TRIANGLES, c[i + 4] * 6, gl.UNSIGNED_INT, c[i + 3] * 24); stats.calls++;
      } i += 9;
    } else if (op === 2) { bind(c[i + 1]); mode = 0; if (c[i + 2]) { const a = c[i + 3]; gl.disable(gl.SCISSOR_TEST); gl.depthMask(true); gl.clearColor(v[a], v[a + 1], v[a + 2], v[a + 3]); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } i += 4; }
    else { say('unknown command', op, 'at', i); break; }
  }
  gl.bindVertexArray(null);
}
// ---- glyph sheet: letters are drawn once with the imported fonts and then reused
const S = 2048; let pen, px = 1, py = 1, row = 0, fonts = [];
function newSheet() { pen ||= new OffscreenCanvas(160, 160).getContext('2d', { willReadFrequently: true }); if (!sheet) sheet = make(gl.RGBA, S, S, null); gl.bindTexture(gl.TEXTURE_2D, sheet.t); params(1, 1, false); px = py = 1; row = 0; }
export async function font(i, bytes) { const f = new FontFace('PF' + i, bytes); await f.load(); self.fonts.add(f); fonts[i] = `PF${i}, Arial, sans-serif`; }
export function glyph(f, style, size, code, ptr) {
  const out = new Float32Array(u8().buffer, ptr, 10); out.fill(0); if (f < 0) return newSheet();
  const ch = String.fromCodePoint(code), css = s => `${style & 2 ? 'italic ' : ''}${style & 1 ? 'bold ' : ''}${s}px ${fonts[f]}`;
  if (!size) { pen.font = css(100); out[0] = pen.measureText(ch).width / 100; return; }
  pen.font = css(size); const m = pen.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft) + 1, u = Math.ceil(m.actualBoundingBoxAscent) + 1, w = l + Math.ceil(m.actualBoundingBoxRight) + 1, h = u + Math.ceil(m.actualBoundingBoxDescent) + 1; out[0] = m.width;
  if (w <= 2 || h <= 2) return; if (w > pen.canvas.width || h > pen.canvas.height) { pen.canvas.width = Math.max(w, pen.canvas.width) + 32; pen.canvas.height = Math.max(h, pen.canvas.height) + 32; pen.font = css(size); }
  if (px + w + 1 > S) { px = 1; py += row + 1; row = 0; } if (py + h + 1 > S) { out[9] = 1; return; }
  pen.clearRect(0, 0, w, h); pen.fillStyle = '#fff'; pen.textBaseline = 'alphabetic'; pen.fillText(ch, l, u); const d = pen.getImageData(0, 0, w, h).data; for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
  gl.bindTexture(gl.TEXTURE_2D, sheet.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, px, py, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.buffer));
  out[1] = -l; out[2] = -u; out[3] = w; out[4] = h; out[5] = px / S; out[6] = py / S; out[7] = (px + w) / S; out[8] = (py + h) / S; px += w + 1; row = Math.max(row, h);
}
