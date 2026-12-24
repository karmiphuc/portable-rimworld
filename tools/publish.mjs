// Puts the empty player (never game files) on your own Cloudflare Pages account. Build it first: bash tools/build.sh
// node tools/publish.mjs --check   only checks what would be uploaded; contacts nobody
// node tools/publish.mjs --local   serves it on this PC exactly as Cloudflare would, on port 8792
// node tools/publish.mjs --online --name=your-site-name  uploads it to your-site-name.pages.dev; later updates remember the name
import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { local } from './local.mjs';
const root = path.resolve(import.meta.dirname, '..'), web = path.join(root, 'work/web/wwwroot'), game = path.join(root, 'work/game'), keep = path.join(root, 'work/site-name.txt'), has = k => process.argv.includes('--' + k), stop = t => { console.error(t); process.exit(1); };
const tool = local('WRANGLER_JS');
const walk = d => fs.readdirSync(d, { recursive: true }).map(f => path.join(d, f)).filter(f => fs.statSync(f).isFile()), hash = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
if (!fs.existsSync(path.join(web, 'sw.js'))) stop('The player is not built yet: bash tools/build.sh');
const files = walk(web), sizes = new Map(); if (!fs.existsSync(path.join(game, 'Assets.zip'))) stop('work/game is needed to prove that no game file is in the upload.'); for (const f of walk(game)) { const s = fs.statSync(f).size; if (s) sizes.set(s, [...sizes.get(s) ?? [], f]); }
for (const f of files) {
  const n = path.basename(f), s = fs.statSync(f).size; if (s > 25 * 1048576) stop(`${n} is over Cloudflare's 25 MB limit.`);
  if (/\.(ownpack|dds|rws|zip)$|^(Assembly-CSharp|UnityStubs|Waylith|Brutal|Assets)/i.test(n) || sizes.get(s)?.some(g => hash(g) === hash(f))) stop(`NOT UPLOADED: ${n} is a game file.`);
}
fs.writeFileSync(path.join(web, '_headers'), '/*\n  X-Robots-Tag: noindex\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/sw.js\n  Cache-Control: no-cache\n');
console.log(`${files.length} files, ${(files.reduce((a, f) => a + fs.statSync(f).size, 0) / 1048576).toFixed(1)} MB, no game files.`);
const run = (args, o = {}) => spawnSync(process.execPath, [tool, ...args], { cwd: path.join(root, 'work'), env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: 'inherit', encoding: 'utf8', ...o });
if ((has('local') || has('online')) && !tool) stop('Wrangler not found. Set WRANGLER_JS to its bin/wrangler.js.');
if (has('local')) { run(['pages', 'dev', web, '--port', '8792', '--ip', '127.0.0.1', '--compatibility-date', '2026-01-01']); process.exit(); }
if (!has('online')) { console.log('Checked only. Nothing was uploaded.'); process.exit(); }
if (/not authenticated/i.test(run(['whoami'], { stdio: 'pipe' }).stdout) && run(['login']).status) stop('Signing in did not work.');
const name = process.argv.find(a => a.startsWith('--name='))?.slice(7) || (fs.existsSync(keep) ? fs.readFileSync(keep, 'utf8').trim() : '');
if (!/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(name)) stop('Choose a site name of small letters, digits and hyphens: --online --name=your-site-name');
const list = run(['pages', 'project', 'list', '--json'], { stdio: 'pipe' }); if (list.status) stop('Your projects could not be listed.');
if (!list.stdout.includes(`"${name}"`) && run(['pages', 'project', 'create', name, '--production-branch', 'main', '--force']).status) stop('The site could not be made.');
const made = run(['pages', 'project', 'list', '--json'], { stdio: 'pipe' }); if (!made.stdout?.includes(`"${name}.pages.dev"`) && !made.stdout?.includes(`${name}.pages.dev,`)) stop(`${name}.pages.dev belongs to someone else, so Cloudflare gave this site another address. Nothing was uploaded. Choose another name.`);
if (run(['pages', 'deploy', web, '--project-name', name, '--branch', 'main', '--commit-dirty=true']).status) stop('The upload did not work. Run this again.');
fs.writeFileSync(keep, name);
const url = `https://${name}.pages.dev/`, want = hash(path.join(web, 'sw.js')); let ok = false;
for (let i = 0; i < 20 && !ok; i++) { try { ok = createHash('sha256').update(Buffer.from(await (await fetch(url + 'sw.js', { cache: 'no-store' })).arrayBuffer())).digest('hex') === want; } catch { } if (!ok) await new Promise(r => setTimeout(r, 3000)); }
if (!ok) stop(`Uploaded, but ${url} does not show this version yet.`); console.log(`Ready. Open this in Safari on the iPad: ${url}`);
