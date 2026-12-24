// The private download at /download. Only addresses under it come through here (_routes.json); the player itself stays open to everyone.
// The game is stored as encrypted parts. Their key and the password are Cloudflare secrets, and the key is given only to a visitor who has signed in.
const COOKIE = '__Secure-pass', HOURS = 24, MIN = 12, enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function sign(env, text) { const k = await crypto.subtle.importKey('raw', enc.encode(`${env.PACK_KEY}\n${env.SITE_PASSWORD}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text))); }
// Oddly spelled addresses (//download, /%64ownload) can miss this gate, so the parts lie in a folder whose name only the key gives.
async function folder(env) { const k = await crypto.subtle.importKey('raw', enc.encode(env.PACK_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return hex(await crypto.subtle.sign('HMAC', k, enc.encode('folder'))).slice(0, 40); }
const same = async (env, a, b) => await sign(env, 'compare ' + a) === await sign(env, 'compare ' + b); // comparing signatures gives nothing away through timing
async function signedIn(req, env) {
  const c = (req.headers.get('cookie') || '').split(/;\s*/).find(p => p.startsWith(COOKIE + '=')) || '', [until, s] = c.slice(COOKIE.length + 1).split('.');
  return /^\d+$/.test(until) && !!s && +until > Date.now() && same(env, s, await sign(env, 'pass ' + until));
}
const reply = (body, status, h = {}) => new Response(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', ...h } });
const page = (message, status) => reply(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Private download</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#12181b;color:#e6ebe8;font:18px/1.5 ui-rounded,system-ui,sans-serif}form{width:min(340px,calc(100vw - 48px));display:grid;gap:12px}h1{font-size:24px;margin:0}input,button{font:inherit;padding:12px 14px;border-radius:10px;border:1px solid #33424a}input{background:#1c2529;color:inherit}button{background:#d99a4e;color:#1d1305;font-weight:600;border:0}a{color:#9db0b3}p{margin:0;color:#ffb4a3}</style></head>
<body><form method="post" action="/download"><h1>Private download</h1><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required autofocus><button>Sign in</button><p role="alert">${message}</p><a href="/">Back to the player</a></form></body></html>`,
  status, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
export default { async fetch(req, env) {
  const p = new URL(req.url).pathname; if (p !== '/download' && !p.startsWith('/download/')) return env.ASSETS.fetch(req);
  if ((env.SITE_PASSWORD || '').length < MIN || !/^[0-9a-f]{64}$/.test(env.PACK_KEY || '')) return reply('The private download is not set up.', 503);
  if (req.method === 'POST' && p === '/download') {
    if (+(req.headers.get('content-length') || 0) > 4096) return reply('Too large', 413); let given; try { given = (await req.formData()).get('password'); } catch { }
    if (typeof given !== 'string' || !await same(env, given, env.SITE_PASSWORD)) { await new Promise(r => setTimeout(r, 1000)); return page('That password is not right.', 401); }
    const until = String(Date.now() + HOURS * 3600e3); return reply(null, 303, { location: '/', 'set-cookie': `${COOKIE}=${until}.${await sign(env, 'pass ' + until)}; Path=/download; Max-Age=${HOURS * 3600}; Secure; HttpOnly; SameSite=Lax` });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply('Not allowed', 405);
  const ok = await signedIn(req, env); if (p === '/download/state') return reply(JSON.stringify({ privatePack: true, signedIn: ok }), 200, { 'content-type': 'application/json' });
  if (p === '/download' || p === '/download/') return ok ? reply(null, 303, { location: '/' }) : page('', 401);
  if (!ok) return reply('Sign in first', 401);
  if (p === '/download/key') return reply(env.PACK_KEY, 200, { 'content-type': 'text/plain' });
  if (!/^\/download\/(pack\.json|[0-9a-f]{16}-\d{3}\.bin)$/.test(p)) return reply('Not found', 404);
  const a = await env.ASSETS.fetch(new Request(new URL(`/download/${await folder(env)}/${p.slice(10)}`, req.url), { method: req.method })), r = new Response(a.body, a); r.headers.set('cache-control', 'private, no-store'); return r;
} };
