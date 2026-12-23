// Turns the shader text found in the player's own game files (Vulkan GLSL 4.50) into WebGL's GLSL ES 3.00.
// Vertex inputs sit at fixed places by meaning: position 0, normal 1, tangent 2, colour 3, texture coordinates 4 and up.
// Per-instance data comes in as attributes: 11 a value, 12 to 15 the rows of the matrix.
const PLACE = { Position: 0, Normal: 1, Tangent: 2, Color: 3, TexCoord0: 4, TexCoord1: 5, TexCoord2: 6, TexCoord3: 7, TexCoord4: 8, TexCoord5: 9, TexCoord6: 10 };
const SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const VARYING = /layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*((?:flat\s+)?(?:in|out)(?:\s+flat)?)\s+(\w+)\s+(\w+)\s*;/g;
const bare = s => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*/g, '');
function common(s) {
  return s.replace(/#version.*/g, '').replace(/#extension.*/g, '').replace(/#include.*/g, '')
    .replace(/layout\s*\(\s*push_constant\s*\)\s*uniform\s+(\w+)\s*(\{[^}]*\})\s*(\w+)\s*;/g, 'struct $1 $2; uniform $1 $3;')
    .replace(/layout\s*\(\s*set\s*=\s*\d+\s*,\s*binding\s*=\s*\d+\s*\)\s*uniform\s+(sampler\w+)/g, 'uniform $1')
    .replace(/layout\s*\(\s*set\s*=\s*\d+\s*,\s*binding\s*=\s*\d+\s*\)\s*uniform/g, 'layout(std140, row_major) uniform');
}
// Storage blocks become attributes in the vertex stage and vanish elsewhere.
function storage(s, vertex) {
  let extra = ''; const names = [];
  s = s.replace(/layout\s*\([^)]*std430[^)]*\)\s*(?:readonly\s+)?buffer\s+\w+\s*\{\s*(\w+)\s+(\w+)\s*\[\s*\]\s*;\s*\}\s*\w*\s*;/g, (_, type, name) => { names.push([type, name]); return ''; });
  for (const [type, name] of names) {
    if (vertex) extra += type === 'mat4' ? 'layout(location=12) in vec4 _r0; layout(location=13) in vec4 _r1; layout(location=14) in vec4 _r2; layout(location=15) in vec4 _r3;\n' : 'layout(location=11) in vec4 _extra;\n';
    s = s.replace(new RegExp(name + '\\s*\\[\\s*gl_InstanceIndex\\s*\\]', 'g'), type === 'mat4' ? 'transpose(mat4(_r0,_r1,_r2,_r3))' : type === 'vec4' ? '_extra' : '_extra.x');
  }
  return extra + s;
}
export function translate(vs, fs, instanced, textured = true) {
  const outs = {}, define = (instanced ? '#define INSTANCED 1\n' : '') + (textured ? '#define USE_TEXTURE 1\n' : '');
  vs = vs.replace(/layout\s*\(\s*location\s*=\s*\d+\s*\)\s*in(\s+\w+\s+\w+\s*;\s*\/\/\s*@vertex\s+(\w+))/g, (_, rest, what) => `layout(location = ${PLACE[what] ?? 10}) in${rest}`);
  const inputs = []; vs = common(bare(vs)).replace(/layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*in\s+(\w+)\s+(\w+)\s*;/g, m => { inputs.push(m); return ''; });
  vs = vs.replace(VARYING, (_, at, how, type, name) => { outs[at] = { type, flat: /flat/.test(how) }; return `${/flat/.test(how) ? 'flat ' : ''}out ${type} _v${at};\n#define ${name} _v${at}\n`; });
  vs = storage(vs, true).replace(/gl_InstanceIndex/g, 'gl_InstanceID').replace(/gl_VertexIndex/g, 'gl_VertexID').replace(/\bMaterialUniforms\b/g, 'MaterialUniformsV').replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void main_()');
  vs = HEAD + define + inputs.join('\n') + '\n' + vs + '\nvoid main(){ main_(); gl_Position.z = 2.0 * gl_Position.z - gl_Position.w; }';
  fs = common(bare(fs)).replace(VARYING, (all, at, how, type, name) => {
    if (/out/.test(how)) return all; const o = outs[at]; if (!o) return `const ${type} ${name} = ${type}(0.0);`;
    const cut = SIZE[type] < SIZE[o.type] ? '.' + 'xyzw'.slice(0, SIZE[type]) : ''; return `${o.flat ? 'flat ' : ''}in ${o.type} _v${at};\n#define ${name} _v${at}${cut}\n`;
  });
  return [vs, HEAD + define + storage(fs, false)];
}
