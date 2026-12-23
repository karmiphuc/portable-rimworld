// Lists every vertex and fragment shader pair the imported game defines, as JSON for the check page. Private output only.
import fs from 'node:fs'; import path from 'node:path';
const game = process.argv[2], out = process.argv[3], root = path.join(game, 'Data/Core/Shaders'), extra = process.argv[4], files = {};
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.glsl')) files[e.name] = fs.readFileSync(p, 'utf8'); } }; walk(root); if (extra) walk(extra);
const expand = s => s.replace(/#include\s+"([^"]+)"/g, (_, n) => expand(files[path.basename(n)] ?? `#error missing ${n}`)), list = [];
for (const f of fs.readdirSync(path.join(game, 'Data/Core/Defs/ShaderDefs'))) for (const m of fs.readFileSync(path.join(game, 'Data/Core/Defs/ShaderDefs', f), 'utf8').matchAll(/<ShaderDef>([\s\S]*?)<\/ShaderDef>/g)) {
  const get = t => m[1].match(new RegExp(`<${t}>([^<]+)<`))?.[1], v = get('vertexShaderFileName') ?? 'SceneDefault.vert.glsl', g = get('fragmentShaderFileName') ?? 'SceneDefault.frag.glsl';
  list.push({ name: get('defName'), v: files[path.basename(v)] ? expand(files[path.basename(v)]) : null, f: files[path.basename(g)] ? expand(files[path.basename(g)]) : null });
}
fs.writeFileSync(out, JSON.stringify(list)); console.log(list.length, 'pairs,', list.filter(x => !x.v || !x.f).map(x => x.name).join(' ') || 'none missing');
