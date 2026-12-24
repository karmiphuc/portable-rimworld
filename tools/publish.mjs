// Puts the empty player (never game files) on your own Cloudflare Pages account. Build it first: bash tools/build.sh
// node tools/publish.mjs --check   only checks what would be uploaded; contacts nobody
// node tools/publish.mjs --local   serves it on this PC exactly as Cloudflare would, on port 8792
// If tools/private-pack.mjs has made dist-private/download, your own pack goes along, encrypted, behind the password at /download. --new-password asks for another password; --no-private leaves the pack out.
// node tools/publish.mjs --online --name=your-site-name  uploads it to your-site-name.pages.dev; later updates remember the name
import { spawnSync } from 'node:child_process'; import { createHash, createHmac } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { local } from './local.mjs';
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
const secret = path.join(root, 'dist-private/download'), site = path.join(root, 'work/site'), own = !has('no-private') && fs.existsSync(path.join(secret, 'pack.json')), keyFile = path.join(root, 'dist-private/pack-key.txt');
fs.rmSync(site, { recursive: true, force: true }); fs.cpSync(web, site, { recursive: true });
if (own) {
  const key = fs.readFileSync(keyFile, 'utf8').trim(), m = JSON.parse(fs.readFileSync(path.join(secret, 'pack.json'), 'utf8')); fs.cpSync(secret, path.join(site, 'download', createHmac('sha256', key).update('folder').digest('hex').slice(0, 40)), { recursive: true }); fs.copyFileSync(path.join(root, 'cloudflare/_worker.js'), path.join(site, '_worker.js'));
  fs.writeFileSync(path.join(site, '_routes.json'), JSON.stringify({ version: 1, include: ['/download', '/download/*'], exclude: [] }));
  for (const f of walk(path.join(site, 'download'))) if (!/^(pack\.json|[0-9a-f]{16}-\d{3}\.bin)$/.test(path.basename(f)) || fs.readFileSync(f).subarray(0, 8).toString('latin1') === 'OWNPACK1') stop(`NOT UPLOADED: ${path.basename(f)} is not an encrypted part.`);
  for (const f of walk(site)) if (fs.readFileSync(f).includes(key)) stop(`NOT UPLOADED: ${path.basename(f)} contains the key.`);
  console.log(`Private download: ${m.parts.length} encrypted parts, ${(m.size / 1048576).toFixed(0)} MB, behind the password.`);
}
const run = (args, o = {}) => spawnSync(process.execPath, [tool, ...args], { cwd: path.join(root, 'work'), env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: 'inherit', encoding: 'utf8', ...o });
if ((has('local') || has('online')) && !tool) stop('Wrangler not found. Set WRANGLER_JS to its bin/wrangler.js.');
if (has('local')) { if (own) fs.writeFileSync(path.join(root, 'work/.dev.vars'), `PACK_KEY=${fs.readFileSync(keyFile, 'utf8').trim()}\nSITE_PASSWORD=${process.env.TEST_PASSWORD || 'only-for-this-test'}\n`); run(['pages', 'dev', site, '--port', '8792', '--ip', '127.0.0.1', '--compatibility-date', '2026-01-01']); process.exit(); }
if (!has('online')) { console.log('Checked only. Nothing was uploaded.'); process.exit(); }
if (/not authenticated/i.test(run(['whoami'], { stdio: 'pipe' }).stdout) && run(['login']).status) stop('Signing in did not work.');
const name = process.argv.find(a => a.startsWith('--name='))?.slice(7) || (fs.existsSync(keep) ? fs.readFileSync(keep, 'utf8').trim() : '');
if (!/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(name)) stop('Choose a site name of small letters, digits and hyphens: --online --name=your-site-name');
const list = run(['pages', 'project', 'list', '--json'], { stdio: 'pipe' }); if (list.status) stop('Your projects could not be listed.');
if (!list.stdout.includes(`"${name}"`) && run(['pages', 'project', 'create', name, '--production-branch', 'main', '--force']).status) stop('The site could not be made.');
const made = run(['pages', 'project', 'list', '--json'], { stdio: 'pipe' }); if (!made.stdout?.includes(`"${name}.pages.dev"`) && !made.stdout?.includes(`${name}.pages.dev,`)) stop(`${name}.pages.dev belongs to someone else, so Cloudflare gave this site another address. Nothing was uploaded. Choose another name.`);
if (own) {
  // The secrets go first, so there is never a version without them. Wrangler asks for the password itself; this script does not see it.
  if (run(['pages', 'secret', 'put', 'PACK_KEY', '--project-name', name], { stdio: ['pipe', 'inherit', 'inherit'], input: fs.readFileSync(keyFile, 'utf8').trim() }).status) stop('The key could not be stored. Nothing was uploaded.');
  const there = run(['pages', 'secret', 'list', '--project-name', name], { stdio: 'pipe' }); if (there.status) stop('The secrets could not be listed. Nothing was uploaded.');
  if (has('new-password') || !there.stdout.includes('SITE_PASSWORD')) { if (!process.stdin.isTTY) stop('Run publish-player.cmd yourself: it asks for the password. Nothing was uploaded.'); console.log('\nChoose the password for your private download: at least 12 characters, used nowhere else.'); if (run(['pages', 'secret', 'put', 'SITE_PASSWORD', '--project-name', name]).status) stop('The password could not be stored. Nothing was uploaded.'); }
}
if (run(['pages', 'deploy', site, '--project-name', name, '--branch', 'main', '--commit-dirty=true']).status) stop('The upload did not work. Run this again.');
fs.writeFileSync(keep, name);
const url = `https://${name}.pages.dev/`, want = hash(path.join(web, 'sw.js')); let ok = false;
for (let i = 0; i < 20 && !ok; i++) { try { ok = createHash('sha256').update(Buffer.from(await (await fetch(url + 'sw.js', { cache: 'no-store' })).arrayBuffer())).digest('hex') === want; } catch { } if (!ok) await new Promise(r => setTimeout(r, 3000)); }
if (!ok) stop(`Uploaded, but ${url} does not show this version yet.`);
if (own) {
  const m = JSON.parse(fs.readFileSync(path.join(secret, 'pack.json'), 'utf8')), open = []; let unset = false;
  for (const p of ['', '/key', '/pack.json', ...m.parts.map(x => '/' + x.file)]) { let s = 0; for (let i = 0; i < 8; i++) { s = await fetch(url + 'download' + p, { method: 'HEAD', redirect: 'manual', cache: 'no-store' }).then(r => r.status, () => 0); if (s === 401 || s === 503) break; await new Promise(r => setTimeout(r, 3000)); } if (s === 503) unset = true; else if (s !== 401) open.push(s + ' /download' + p); }
  if (open.length) stop('WARNING: these did not ask for the password. Publish again with --no-private until this is understood: ' + open.join(', '));
  if (unset) stop('The private download is closed: the password is shorter than 12 characters. Run this again with --new-password.'); console.log(`Your private download asks for the password: ${url}download`);
} console.log(`Ready. Open this in Safari on the iPad: ${url}`);
