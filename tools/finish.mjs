// Lists the built files for offline use, and refuses to finish if anything from the game got in.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const web = path.resolve(import.meta.dirname, '../work/web/wwwroot'), game = path.resolve(import.meta.dirname, '../work/game'), walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]);
const drop = /\.(pdb|map|symbols)$|private-shaders|shader-check/; for (const f of walk(web)) if (drop.test(f)) fs.rmSync(path.join(web, f));
// Browser memory never shrinks, so it grows in small steps: 4% at a time instead of 20%.
const native = path.join(web, '_framework/dotnet.native.js'), grow = fs.readFileSync(native, 'utf8'); if (grow.split('(1+.2/cutDown)').length !== 2) { console.error('The memory growth rule was not found in dotnet.native.js.'); process.exit(1); } fs.writeFileSync(native, grow.replace('(1+.2/cutDown)', '(1+.04/cutDown)'));
const files = walk(web).filter(f => f !== 'sw.js' && f !== '_headers'), sum = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'), own = /^(Assembly-CSharp|UnityStubs|Waylith|Brutal|Assets)/, bad = files.filter(f => own.test(path.basename(f)));
const theirs = new Map(walk(game).map(f => [fs.statSync(path.join(game, f)).size, f])); for (const f of files) { const g = theirs.get(fs.statSync(path.join(web, f)).size); if (g && sum(path.join(web, f)) === sum(path.join(game, g))) bad.push(f + ' = ' + g); }
if (bad.length) { console.error('GAME FILES IN THE BUILD:', bad); process.exit(1); }
const v = crypto.createHash('sha256').update(files.map(f => f + sum(path.join(web, f))).join()).digest('hex').slice(0, 12), sw = path.join(web, 'sw.js');
fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__BUILD__', v).replace('/*__FILES__*/', ['./', ...files].map(f => JSON.stringify(f)).join(',')));
console.log(v, files.length, 'files', (files.reduce((a, f) => a + fs.statSync(path.join(web, f)).size, 0) / 1048576).toFixed(1), 'MB, no game files');
