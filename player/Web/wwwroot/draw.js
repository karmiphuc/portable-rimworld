// WebGL2 drawing for the player: interface quads, glyph sheet, textures and map meshes.
import { decode, shrink } from './bc.js';
import { translate } from './glsl.js';
let gl, rt, canvas, say = () => {}, bptc, s3tc;
const textures = new Map(), targets = new Map(), meshes = new Map(); let white, black, gray, sheet, progQuad, vaoQuad, quadBuf, quadIdx, quadCap = 0, cur = 0, curW = 1, curH = 1;
/// For tests: the largest pictures held, with their numbers.
export const held = (n = 14) => [...textures].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, n).map(([id, e]) => `${id}:${e.w}x${e.h}${e.fb ? ' target' : ''} ${(e.bytes / 1048576).toFixed(1)}`).join(', ');
export const stats = { textures: 0, bytes: 0, meshes: 0, meshBytes: 0, shaders: 0, meshCalls: 0, quads: 0, calls: 0, lost: false };
const u8 = () => rt.Module.HEAPU8;
export function program(vs, fs) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) say('SHADER', gl.getShaderInfoLog(o), s.slice(0, 200)); gl.attachShader(p, o); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) say('LINK', gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u };
}
export function setup(c, runtime, log, bc = true) {
  canvas = c; rt = runtime; say = log; gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('This browser has no WebGL2.');
  c.addEventListener('webglcontextlost', () => { stats.lost = true; say('graphics context lost'); });
  bptc = gl.getExtension('EXT_texture_compression_bptc'); s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc'); gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('EXT_float_blend');
  if (!bc) bptc = s3tc = null;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  white = make(gl.RGBA, 1, 1, new Uint8Array([255, 255, 255, 255]));
  black = make(gl.RGBA, 1, 1, new Uint8Array([0, 0, 0, 255])); gray = make(gl.RGBA, 1, 1, new Uint8Array([128, 128, 128, 255])); valueBuf = gl.createBuffer(); gl.vertexAttrib4f(1, 0, 1, 0, 0); gl.vertexAttrib4f(3, 1, 1, 1, 1); for (let i = 4; i < 12; i++) gl.vertexAttrib4f(i, 0, 0, 0, 0);
  progQuad = program(`layout(location=0) in vec2 p; layout(location=1) in vec2 t; layout(location=2) in vec4 c; uniform vec3 s; out vec2 uv; out vec4 k; void main(){ uv=t; k=c; vec2 q=p/s.xy*2.0-1.0; gl_Position=vec4(q.x,q.y*s.z,0,1); }`,
    `in vec2 uv; in vec4 k; uniform sampler2D a, m; uniform int kind; uniform vec4 two; out vec4 o; void main(){ vec4 q=texture(a,uv); if(kind==1){ float g=dot(q.rgb,vec3(.3,.59,.11)); q.rgb=vec3(g); } if(kind==2) q.a=1.0; if(kind>=16){ vec4 w=texture(m,uv); q.rgb*=mix(mix(vec3(1),k.rgb,w.r),two.rgb,w.g); q.a*=k.a; } else q*=k; o=q; }`);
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
  let e = textures.get(id); if (!e) { e = { t: gl.createTexture(), bytes: 0 }; textures.set(id, e); stats.textures++; } e.filter = flags & 15; e.wrap = flags >> 4 & 15; e.mips = !!(flags & 256) && ![18, 19, 20].includes(format); if (level === 0) { stats.bytes -= e.bytes; e.bytes = 0; }
  gl.bindTexture(gl.TEXTURE_2D, e.t); e.w ||= w; e.h ||= h; if (level === 0) { e.w = w; e.h = h; }
  const src = u8().subarray(ptr, ptr + n), filter = flags & 15, wrap = flags >> 4 & 15, mips = !!(flags & 256), swizzle = !!(flags & 512), levels = flags >>> 16, T = gl.TEXTURE_2D, B = gl.UNSIGNED_BYTE;
  if (levels) { const F = format === 25 ? bptc.COMPRESSED_RGBA_BPTC_UNORM_EXT : format === 10 ? s3tc.COMPRESSED_RGBA_S3TC_DXT1_EXT : s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT; gl.compressedTexImage2D(T, level, F, w, h, 0, src); gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, levels - 1); e.bytes += n; stats.bytes += n; if (level === 0) params(filter, wrap, true); return; }
  let bytes = w * h * 4;
  if ([10, 12, 25].includes(format) && Math.max(w, h) > 2560) { const r = shrink(format, w, h, src, Math.max(w, h) > 5120 ? 4 : 2); gl.texImage2D(T, 0, gl.RGBA, r.w, r.h, 0, gl.RGBA, B, r.px); bytes = r.w * r.h * 4; }
  else if ([10, 12, 25, 26, 27].includes(format)) { const px = decode(format, w, h, src); if (format === 26 && swizzle) { const one = new Uint8Array(w * h); for (let i = 0; i < one.length; i++) one[i] = px[i * 4]; gl.texImage2D(T, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, B, one); bytes = w * h; } else gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, px); }
  else if (format === 4) gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, src);
  else if (format === 3) gl.texImage2D(T, 0, gl.RGB, w, h, 0, gl.RGB, B, src);
  else if (format === 1 || format === 63) { const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) if (format === 1) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = src[i]; } else { px[i * 4] = src[i]; px[i * 4 + 3] = 255; } gl.texImage2D(T, 0, gl.RGBA, w, h, 0, gl.RGBA, B, px); }
  else if (format === 18) gl.texImage2D(T, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, new Float32Array(src.slice().buffer));
  else if (format === 19) gl.texImage2D(T, 0, gl.RG32F, w, h, 0, gl.RG, gl.FLOAT, new Float32Array(src.slice().buffer));
  else if (format === 20) gl.texImage2D(T, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, new Float32Array(src.slice().buffer));
  else if (format === 17) gl.texImage2D(T, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, new Uint16Array(src.slice().buffer));
  else { say('texture format not handled', format, w, h); gl.texImage2D(T, 0, gl.RGBA, 1, 1, 0, gl.RGBA, B, new Uint8Array([255, 0, 255, 255])); }
  const m = mips && ![18, 19, 20].includes(format); if (m) gl.generateMipmap(T); params(filter, wrap, m); e.bytes = m ? bytes * 4 / 3 : bytes; stats.bytes += e.bytes;
}
export function target(id, w, h, kind = 0) {
  free(id); const F = [[gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 4], [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, 8], [gl.R16F, gl.RED, gl.HALF_FLOAT, 2]][kind], t = { t: gl.createTexture(), w, h, bytes: w * h * F[3], filter: 1, wrap: 1 };
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texImage2D(gl.TEXTURE_2D, 0, F[0], w, h, 0, F[1], F[2], null); params(1, 1, false); t.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0);
  gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) say('target not usable', w, h, kind);
  textures.set(id, t); targets.set(id, t); stats.textures++; stats.bytes += t.bytes; bind(cur);
}
// Depth buffers are shared by every target of the same size.
const depths = new Map();
function needDepth(t) { if (t.z) return; const k = t.w + 'x' + t.h; let z = depths.get(k); if (!z) { z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, t.w, t.h); depths.set(k, z); if (depths.size > 24) say('many depth sizes', depths.size); } gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, z); t.z = z; }
export function free(id) { const e = textures.get(id); if (!e) return; gl.deleteTexture(e.t); if (e.fb) gl.deleteFramebuffer(e.fb); textures.delete(id); targets.delete(id); stats.textures--; stats.bytes -= e.bytes; }
function bind(id) { const t = id ? targets.get(id) : null; cur = t ? id : 0; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); curW = t ? t.w : canvas.width; curH = t ? t.h : canvas.height; gl.viewport(0, 0, curW, curH); }
export const glTexture = id => entry(id).t;
const entry = id => id === 0 ? white : id === -1 ? sheet : id === -2 ? black : id === -3 ? gray : textures.get(id) || white;
// ---- meshes and the shaders from the imported files
const shaders = new Map(); let valueBuf, valueCap = 0; const samplers = [];
export function meshStream(id, i, count, ptr, n) { let m = meshes.get(id); if (!m) { m = { b: [], vao: null, bytes: 0, sizes: [] }; meshes.set(id, m); stats.meshes++; } gl.bindVertexArray(null); m.b[i] ||= gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.b[i]); gl.bufferData(gl.ARRAY_BUFFER, u8().subarray(ptr, ptr + n), gl.STATIC_DRAW); stats.meshBytes += n - (m.sizes[i] || 0); m.sizes[i] = n; }
export function meshIndices(id, ptr, n, wide, aPtr, an) {
  const m = meshes.get(id), a = new Int32Array(u8().buffer, aPtr, an).slice(), key = a.join(); m.i ||= gl.createBuffer(); m.wide = wide;
  if (m.key !== key) { dropArrays(m); m.key = key; m.a = a; } gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u8().subarray(ptr, ptr + n), gl.STATIC_DRAW); stats.meshBytes += n - (m.sizes[9] || 0); m.sizes[9] = n;
}
function dropArrays(m) { if (m.vao) for (const v of m.vao.values()) gl.deleteVertexArray(v); m.vao = null; }
export function freeMesh(id) { const m = meshes.get(id); if (!m) return; dropArrays(m); for (const b of m.b) gl.deleteBuffer(b); gl.deleteBuffer(m.i); for (const n of m.sizes) stats.meshBytes -= n || 0; meshes.delete(id); stats.meshes--; }
function arrays(m, base) {
  m.vao ||= new Map(); let v = m.vao.get(base); if (v) { gl.bindVertexArray(v); return; } v = gl.createVertexArray(); m.vao.set(base, v); gl.bindVertexArray(v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
  for (let k = 0; k < m.a.length; k += 7) { const [what, format, size, stream, at, stride] = m.a.subarray(k, k + 7); if (what > 10) continue; const T = [gl.FLOAT, gl.HALF_FLOAT, gl.UNSIGNED_BYTE, gl.BYTE, gl.UNSIGNED_SHORT, gl.SHORT, gl.UNSIGNED_BYTE, gl.BYTE, gl.UNSIGNED_SHORT, gl.SHORT, gl.UNSIGNED_INT, gl.INT][format]; gl.bindBuffer(gl.ARRAY_BUFFER, m.b[stream]); gl.enableVertexAttribArray(what); gl.vertexAttribPointer(what, size, T, format >= 2 && format <= 5, stride, at + base * stride); }
}
export function shader(id, vs, fs, names, instanced, textured) {
  const [v, f] = translate(vs, fs, instanced, textured), p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) say('SHADER', id, gl.getShaderInfoLog(o)); gl.deleteShader(o); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (!gl.isContextLost()) say('LINK', id, gl.getProgramInfoLog(p)); shaders.set(id, null); return; }
  for (const [n, at] of [['VertexUniforms', 0], ['FragmentUniforms', 1], ['MaterialUniforms', 2], ['MaterialUniformsV', 2]]) { const b = gl.getUniformBlockIndex(p, n); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, b, at); }
  gl.useProgram(p); names.split(',').forEach((n, i) => { const u = n && gl.getUniformLocation(p, n); if (u) gl.uniform1i(u, i); }); shaders.set(id, { p, m: gl.getUniformLocation(p, 'push.modelMatrix') }); stats.shaders++; mode = 0;
}
function sampler(e, wrap) { const k = wrap * 8 + (e.filter || 0) * 2 + (e.mips ? 1 : 0); let s = samplers[k]; if (!s) { s = samplers[k] = gl.createSampler(); const W = [gl.REPEAT, gl.CLAMP_TO_EDGE, gl.MIRRORED_REPEAT][wrap] || gl.CLAMP_TO_EDGE; gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, W); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, W); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, e.filter ? gl.LINEAR : gl.NEAREST); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, e.mips ? (e.filter === 2 ? gl.LINEAR_MIPMAP_LINEAR : e.filter ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST_MIPMAP_NEAREST) : e.filter ? gl.LINEAR : gl.NEAREST); } return s; }
let stateNow = -1, stencilNow = -1, biasNow = -1, mode = 0, used = 0; const unitTex = [], unitSmp = [];
function state(bits, stencil) {
  if (bits !== stateNow) {
    const d = bits ^ stateNow; stateNow = bits;
    if (d & 0x7ffff || d < 0) { if (bits & 1) { gl.enable(gl.BLEND); const F = [gl.ZERO, gl.ONE, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.SRC_COLOR, gl.DST_COLOR, gl.ONE_MINUS_SRC_COLOR, gl.ONE_MINUS_DST_COLOR], A = [gl.ZERO, gl.ONE, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.SRC_ALPHA, gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE_MINUS_DST_ALPHA], O = [gl.FUNC_ADD, gl.FUNC_SUBTRACT, gl.FUNC_REVERSE_SUBTRACT, gl.MIN, gl.MAX]; gl.blendFuncSeparate(F[bits >> 1 & 7], F[bits >> 4 & 7], A[bits >> 7 & 7], A[bits >> 10 & 7]); gl.blendEquationSeparate(O[bits >> 13 & 7], O[bits >> 16 & 7]); } else gl.disable(gl.BLEND); }
    if (bits & 1 << 19) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.GEQUAL); } else gl.disable(gl.DEPTH_TEST);
    gl.depthMask(!!(bits & 1 << 20)); const c = bits >> 21 & 3; if (c) { gl.enable(gl.CULL_FACE); gl.cullFace(c === 1 ? gl.BACK : gl.FRONT); } else gl.disable(gl.CULL_FACE); const w = !!(bits & 1 << 23); gl.colorMask(w, w, w, w);
  }
  if (stencil !== stencilNow) { stencilNow = stencil; if (!stencil) gl.disable(gl.STENCIL_TEST); else { const C = [gl.NEVER, gl.LESS, gl.EQUAL, gl.LEQUAL, gl.GREATER, gl.NOTEQUAL, gl.GEQUAL, gl.ALWAYS], O = [gl.KEEP, gl.ZERO, gl.REPLACE, gl.INCR, gl.DECR, gl.INVERT, gl.INCR_WRAP, gl.DECR_WRAP]; gl.enable(gl.STENCIL_TEST); gl.stencilFunc(C[stencil >> 1 & 7], stencil >> 13 & 255, 255); gl.stencilOp(O[stencil >> 7 & 7], O[stencil >> 10 & 7], O[stencil >> 4 & 7]); gl.stencilMask(255); } }
}
function leaveMeshes() { gl.bindVertexArray(null); for (let i = 0; i < 16; i++) if (unitSmp[i]) { gl.bindSampler(i, null); unitSmp[i] = null; } unitTex.length = 0; gl.activeTexture(gl.TEXTURE0); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD); stateNow = stencilNow = -1; used = 0; }
export const compressed = () => !!(bptc && s3tc);
export function read(t, x, y, w, h, ptr) { const e = targets.get(t); if (!e) return false; gl.bindFramebuffer(gl.FRAMEBUFFER, e.fb); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, u8().subarray(ptr, ptr + w * h * 4)); bind(cur); return true; }
export function run(cPtr, cn, qPtr, qn, vPtr, vn) {
  const heap = u8(), c = new Int32Array(heap.buffer, cPtr, cn), v = new Float32Array(heap.buffer, vPtr, vn), bits = new Uint32Array(heap.buffer, vPtr, vn); stats.calls = stats.meshCalls = 0;
  if (vn > 64) { gl.bindBuffer(gl.UNIFORM_BUFFER, valueBuf); const size = vn * 4 + 1024; if (size > valueCap) valueCap = Math.max(size, valueCap * 2, 1 << 18); gl.bufferData(gl.UNIFORM_BUFFER, valueCap, gl.STREAM_DRAW); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, heap.subarray(vPtr, vPtr + vn * 4)); }
  if (qn) {
    gl.bindVertexArray(vaoQuad); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, heap.subarray(qPtr, qPtr + qn), gl.STREAM_DRAW); const n = qn / 80; stats.quads = n;
    if (n > quadCap) { quadCap = Math.max(8192, n * 2); const i = new Uint32Array(quadCap * 6); for (let k = 0, o = 0; k < quadCap; k++) { const b = k * 4; i[o++] = b; i[o++] = b + 1; i[o++] = b + 2; i[o++] = b; i[o++] = b + 2; i[o++] = b + 3; } gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); }
  }
  bind(0); mode = 0; let kindNow = -1, meshNow = -1, baseNow = -1, blockNow = -1;
  for (let i = 0; i < cn;) {
    const op = c[i];
    if (op === 1) {
      if (mode !== 1) { if (mode === 3) leaveMeshes(); mode = 1; kindNow = -1; gl.useProgram(progQuad.p); gl.uniform1i(progQuad.u.a, 0); gl.uniform1i(progQuad.u.m, 1); gl.bindVertexArray(vaoQuad); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST); gl.uniform3f(progQuad.u.s, curW, curH, cur ? 1 : -1); }
      const kind = c[i + 2], x0 = Math.max(0, c[i + 5]), y0 = Math.max(0, c[i + 6]), x1 = Math.min(curW, c[i + 7]), y1 = Math.min(curH, c[i + 8]);
      if (x1 > x0 && y1 > y0) {
        if (kind !== kindNow) { kindNow = kind; gl.uniform1i(progQuad.u.kind, kind); if (kind >= 16) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glTexture(v[kind - 16])); gl.activeTexture(gl.TEXTURE0); const q = bits[kind - 15]; gl.uniform4f(progQuad.u.two, (q & 255) / 255, (q >> 8 & 255) / 255, (q >> 16 & 255) / 255, (q >>> 24) / 255); } }
        gl.scissor(x0, cur ? y0 : curH - y1, x1 - x0, y1 - y0); gl.bindTexture(gl.TEXTURE_2D, glTexture(c[i + 1])); gl.drawElements(gl.TRIANGLES, c[i + 4] * 6, gl.UNSIGNED_INT, c[i + 3] * 24); stats.calls++;
      } i += 9;
    } else if (op === 2) {
      if (mode === 3) leaveMeshes(); mode = 0; bind(c[i + 1]); const how = c[i + 2], a = c[i + 3], w = c[i + 6], t = cur && targets.get(cur); if (t && how & 2) needDepth(t); if (w) { gl.viewport(c[i + 4], c[i + 5], w, c[i + 7]); gl.enable(gl.SCISSOR_TEST); gl.scissor(c[i + 4], c[i + 5], w, c[i + 7]); } else gl.disable(gl.SCISSOR_TEST);
      let bits = 0; if (how & 1) { bits |= gl.COLOR_BUFFER_BIT; gl.colorMask(true, true, true, true); gl.clearColor(v[a], v[a + 1], v[a + 2], v[a + 3]); } if (how & 2) { bits |= gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT; gl.depthMask(true); gl.stencilMask(255); gl.clearDepth(0); gl.clearStencil(0); } if (bits) gl.clear(bits); i += 8;
    } else if (op === 3) {
      // 3, length, program, mesh, first, count, base vertex, state, stencil, matrix at, block at, block size, instances, instance matrices at, instance values at, value size, then texture and wrap pairs
      const n = c[i + 1], sh = shaders.get(c[i + 2]), m = meshes.get(c[i + 3]);
      if (sh && m) {
        if (mode !== 3) { mode = 3; used = 0; meshNow = -1; blockNow = -1; stateNow = stencilNow = -1; gl.activeTexture(gl.TEXTURE0); }
        if (used !== c[i + 2]) { used = c[i + 2]; gl.useProgram(sh.p); } state(c[i + 7], c[i + 8]);
        if (meshNow !== c[i + 3] || baseNow !== c[i + 6]) { meshNow = c[i + 3]; baseNow = c[i + 6]; arrays(m, baseNow); }
        if (sh.m) gl.uniformMatrix4fv(sh.m, true, v, c[i + 9], 16);
        if (c[i + 11] && blockNow !== c[i + 10]) { blockNow = c[i + 10]; gl.bindBufferRange(gl.UNIFORM_BUFFER, 2, valueBuf, blockNow * 4, 512); }
        for (let k = i + 16, u = 0; k < i + n; k += 2, u++) { const e = entry(c[k]), w = c[k + 1] < 0 ? e.wrap ?? 1 : c[k + 1], q = sampler(e, w); if (unitTex[u] !== e.t) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, e.t); unitTex[u] = e.t; } if (unitSmp[u] !== q) { gl.bindSampler(u, q); unitSmp[u] = q; } }
        const T = m.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, at = c[i + 4] * (m.wide ? 4 : 2), many = c[i + 12];
        if (many) {
          gl.bindBuffer(gl.ARRAY_BUFFER, valueBuf); for (let r = 0; r < 4; r++) { gl.enableVertexAttribArray(12 + r); gl.vertexAttribPointer(12 + r, 4, gl.FLOAT, false, 64, c[i + 13] * 4 + r * 16); gl.vertexAttribDivisor(12 + r, 1); } const x = c[i + 15]; if (x) { gl.enableVertexAttribArray(11); gl.vertexAttribPointer(11, x, gl.FLOAT, false, x * 4, c[i + 14] * 4); gl.vertexAttribDivisor(11, 1); }
          gl.drawElementsInstanced(gl.TRIANGLES, c[i + 5], T, at, many); for (let r = 11; r < 16; r++) { gl.disableVertexAttribArray(r); gl.vertexAttribDivisor(r, 0); }
        } else gl.drawElements(gl.TRIANGLES, c[i + 5], T, at); stats.meshCalls++;
      } i += n;
    } else if (op === 4) { gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, valueBuf, c[i + 1] * 4, 64); gl.bindBufferRange(gl.UNIFORM_BUFFER, 1, valueBuf, c[i + 2] * 4, 144); i += 3; }
    else if (op === 5) { const s = targets.get(cur), d = targets.get(c[i + 1]); if (s && d) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d.fb); gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, d.w, d.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb); } i += 2; }
    else { say('unknown command', op, 'at', i); break; }
  }
  if (mode === 3) leaveMeshes(); mode = 0; gl.bindVertexArray(null);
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
