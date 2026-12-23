// Local test server (this computer only). Serves the built player, and the private game copy for tests.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { needed } from '../player/Web/wwwroot/needed.js';
const root = path.resolve(import.meta.dirname, '..'), web = path.resolve(root, process.argv[2] || 'work/web/wwwroot'), game = path.resolve(root, 'work/game'), port = +(process.argv[3] || 8791);
const walk = (d, b = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (u === '/game-list') { const expansions = (new URL(q.url, 'http://x').searchParams.get('expansions') || '').split(',').filter(Boolean); r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify(walk(game).filter(f => needed(f, { expansions })).map(f => [f, fs.statSync(path.join(game, f)).size]))); }
  const [base, rel] = u.startsWith('/game/') ? [game, u.slice(6)] : [web, u === '/' ? 'index.html' : u.slice(1)], f = path.resolve(base, rel);
  if (!f.startsWith(base + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end('not found'); }
  r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.setHeader('cache-control', 'no-store'); r.setHeader('content-length', fs.statSync(f).size); fs.createReadStream(f).pipe(r);
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
