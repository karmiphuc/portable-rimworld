// Makes the one-file game pack for your own iPad from your own game folder: node tools/make-pack.mjs <game folder> <out file> [Royalty,Ideology or -] [prepared IpadMods folder] [music]
// If FFmpeg is installed on this PC, sounds are saved again at a lower quality; without it they stay as they are. "music" keeps every song. The game folder is only read.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import os from 'node:os'; import { spawn, spawnSync } from 'node:child_process';
import { needed } from '../player/Web/wwwroot/needed.js'; import { bundle } from '../player/Web/wwwroot/store.js'; import { lighten } from '../player/Web/wwwroot/lighter.js';
const args = process.argv.slice(2), music = args.at(-1) === 'music'; if (music) args.pop(); const [game, out, extra = '-', mods] = args; os.setPriority(os.constants.priority.PRIORITY_LOW);
const expansions = extra.split(',').filter(n => n && n !== '-'), walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]);
const at = new Map(walk(game).filter(f => !f.startsWith('IpadMods/') && needed(f, { expansions })).map(f => [f, path.join(game, f)])); if (mods) for (const f of walk(mods)) at.set('IpadMods/' + f, path.join(mods, f));
const files = await Promise.all([...at].map(async ([p, f]) => { const blob = await fs.openAsBlob(f); return { path: p, size: blob.size, blob }; }));
const cache = path.resolve(import.meta.dirname, '../work/sounds'), ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0; if (ffmpeg) fs.mkdirSync(cache, { recursive: true }); else console.log('FFmpeg was not found: sounds stay as they are.');
let free = Math.max(2, Math.min(6, os.cpus().length >> 1)); const line = []; const turn = () => free > 0 ? (free--, null) : new Promise(r => line.push(r)), done = () => { const n = line.shift(); if (n) n(); else free++; };
async function swap(name, size, read) {
  if (!ffmpeg || !name.endsWith('.ogg') || size < 12000) return null; await turn();
  try {
    const src = Buffer.from(await read()), key = path.join(cache, `${zlib.crc32(src).toString(16)}-${size}.ogg`); let b;
    if (fs.existsSync(key)) b = fs.readFileSync(key); else {
      b = await new Promise((ok, no) => { const p = spawn('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-map', '0:a', '-map_metadata', '-1', '-bitexact', '-c:a', 'libvorbis', '-q:a', '0', '-f', 'ogg', 'pipe:1']), o = []; p.stdout.on('data', d => o.push(d)); p.on('error', no); p.stdin.on('error', () => { }); p.on('close', c => ok(c === 0 ? Buffer.concat(o) : Buffer.alloc(0))); p.stdin.end(src); });
      fs.writeFileSync(key + '.part', b); fs.renameSync(key + '.part', key);
    }
    return b.length > 1000 && b.length < size * .9 ? { bytes: b, crc: zlib.crc32(b) } : null;
  } finally { done(); }
}
const light = await lighten(files, { music, swap }), pack = await bundle(light, expansions), o = fs.createWriteStream(out); for await (const c of pack.stream()) if (!o.write(c)) await new Promise(r => o.once('drain', r)); await new Promise(r => o.end(r));
console.log(files.length, 'files', (light.reduce((a, f) => a + f.size, 0) / 1048576).toFixed(0), 'MB on the device, pack', (fs.statSync(out).size / 1048576).toFixed(0), 'MB');
