// Lets you play in WebKit by hand from a script: put lines in work/drive.txt (tap x y, drag x1 y1 x2 y2, hold x y, shot name, js code, end; ftap, fdrag, fhold, ftwo and fpress go through the real touch code). Runs the game in WebKit (Safari's engine) at iPad size, using an already installed Playwright. The Windows build of WebKit has no private file
// storage and no off-screen canvas, so this test stands in for those two and runs the worker's code on the page. Everything else is the real thing.
import { playwright } from './local.mjs'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; os.setPriority(os.constants.priority.PRIORITY_LOW); /* child programs inherit this, so other work on this PC goes first */ const { webkit } = playwright();
const root = path.resolve(import.meta.dirname, '..'), wait = ms => new Promise(r => setTimeout(r, ms)), b = await webkit.launch({ headless: true }), page = await b.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true });
page.on('pageerror', e => console.log('PAGE', e.message)); await page.route('**/shim-expansions', r => r.fulfill({ contentType: 'text/plain', body: process.env.EXPANSIONS ?? '' })); await page.route('**/shim', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><link rel=stylesheet href=/app.css><canvas id=c style="position:fixed;inset:0;width:1180px;height:820px"></canvas>${/<div id="bar2"[\s\S]*?<button id="keys"/.exec(fs.readFileSync(path.join(root, 'player/Web/wwwroot/index.html'), 'utf8'))[0].replace('<button id="keys"', '')}` })); await page.goto('http://localhost:8791/shim');
await page.evaluate(async ({ BC, V }) => {
  window.fonts ??= document.fonts; window.OffscreenCanvas ??= function (w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  window.lines = []; window.bar = null; const list = await (await fetch('/game-list?expansions=' + (await (await fetch('/shim-expansions')).text()))).json(), total = list.reduce((a, f) => a + f[1], 0), pack = new Uint8Array(total), files = []; let at = 0;
  for (const [p, n] of list) { pack.set(new Uint8Array(await (await fetch('/game/' + p.split('/').map(encodeURIComponent).join('/'))).arrayBuffer()), at); files.push([p, at, n]); at += n; }
  const kept = new Map(), access = name => ({ read: (b, { at }) => { b.set(pack.subarray(at, at + b.length)); return b.length; }, write: b => { kept.set(name, b.slice()); return b.length; }, truncate() { }, flush() { }, close() { } }), dir = { removeEntry: async n => kept.delete(n), async *entries() { }, getDirectoryHandle: async () => dir, getFileHandle: async name => ({ getFile: async () => new Blob([JSON.stringify({ total, expansions: [], files })]), createSyncAccessHandle: async () => access(name) }) };
  Object.defineProperty(navigator, 'storage', { value: { getDirectory: async () => dir } }); window.kept = kept; const waiting = new Map(); let id = 0; window.sounds = 0;
  window.postMessage = m => { if (m.log) lines.push(m.log); if (m.alert) lines.push('ALERT ' + m.alert); if ('hand' in m) bar?.state(m.hand); if (m.sounds) sounds += m.sounds.length; if (m.id) { waiting.get(m.id)(m.result); } }; await import('/worker.js'); const handler = window.onmessage; window.onmessage = null;
  window.call = (name, ...args) => new Promise(r => { waiting.set(++id, r); handler({ data: { id, call: name, args } }); }); window.give = data => handler({ data });
  // The real gestures and buttons, with fingers made here.
  const view = document.getElementById('c'), { listen } = await import('/input.js'), { buttons } = await import('/bar.js'); let send; bar = buttons((...e) => send(...e)); send = listen(view, { postMessage: give }, bar); const nap = ms => new Promise(r => setTimeout(r, ms));
  const F = (type, id, x, y) => (document.elementFromPoint(x, y)?.closest('button,#grip,#help') || view).dispatchEvent(new PointerEvent('pointer' + type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
  window.finger = { async tap(x, y) { F('down', 1, x, y); await nap(60); F('up', 1, x, y); }, async hold(x, y, X = x, Y = y) { F('down', 1, x, y); await nap(600); await finger.go(x, y, X, Y); }, async drag(x, y, X, Y) { F('down', 1, x, y); await nap(50); await finger.go(x, y, X, Y); }, async go(x, y, X, Y) { if (X !== x || Y !== y) for (let i = 1; i <= 15; i++) { view.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x + (X - x) * i / 15, clientY: y + (Y - y) * i / 15 })); await nap(25); } if (finger.stay) return; await nap(150); view.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: X, clientY: Y })); },
    async two(x, y, X, Y, from = 100, to = 100) { const e = (t, k, d) => view.dispatchEvent(new PointerEvent('pointer' + t, { pointerId: k, pointerType: 'touch', clientX: x + (X - x) * d + (k === 1 ? -1 : 1) * (from + (to - from) * d), clientY: y + (Y - y) * d })); e('down', 1, 0); e('down', 2, 0); await nap(40); if (X !== x || Y !== y || from !== to) for (let i = 1; i <= 15; i++) { e('move', 1, i / 15); e('move', 2, i / 15); await nap(25); } await nap(100); e('up', 1, 1); e('up', 2, 1); },
    async press(name) { document.querySelector(`#bar2 [data-name=${name}]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); } }; const size = { w: 2360, h: 1640, scale: 2, touch: true }; give({ start: true, ...V, bc: BC, canvas: document.getElementById('c'), first: size });
}, { BC: process.argv.includes('bc'), V: JSON.parse(process.env.PLAYER || '{}') });
const file = path.join(root, 'work/drive.txt'), say = s => fs.appendFileSync(path.join(root, 'work/drive.log'), s + '\n'); if (!fs.existsSync(file)) fs.writeFileSync(file, '');
const window_ = { ftap: 1, fhold: 1, fdrag: 1, ftwo: 1, fpress: 1 }; const send = l => page.evaluate(l => give({ input: l }), l);
for (; ;) {
  await wait(200); const todo = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); if (!todo.length) continue; fs.writeFileSync(file, '');
  for (const line of todo) {
    const [c, ...r] = line.split(' '), [x, y, X, Y] = r.map(v => v * 2);
    try {
      if (c === 'end') { await b.close(); process.exit(); }
      if (c === 'tap') { await send([[6, 0, 0, 1, 0], [0, x, y, 0, 0], [1, x, y, 0, 0], [2, x, y, 0, 0], [6, 0, 0, 0, 0]]); await wait(900); }
      if (c === 'hold') { await send([[6, 0, 0, 1, 0], [0, x, y, 0, 0], [1, x, y, 1, 0], [2, x, y, 1, 0], [6, 0, 0, 0, 0]]); await wait(900); }
      if (c === 'drag') { await send([[6, 0, 0, 1, 0], [0, x, y, 0, 0], [1, x, y, 0, 0]]); for (let i = 1; i <= 12; i++) { await wait(40); await send([[0, x + (X - x) * i / 12, y + (Y - y) * i / 12, 0, 0]]); } await wait(80); await send([[2, X, Y, 0, 0], [6, 0, 0, 0, 0]]); await wait(900); }
      if (window_[c]) { await page.evaluate(([c, r]) => finger[c](...r), [c.slice(1), r.map(v => isNaN(v) ? v : +v)]); await wait(700); }
      if (c === 'look') say('LOOK ' + r.join(' ') + ': ' + await page.evaluate(() => call('Look')));
      if (c === 'ready') { const e = Date.now() + 400000; while (Date.now() < e) { await wait(400); const s = await page.evaluate(() => lines.some(l => /booted/.test(l)) ? call('Status') : ''); if (/loaded=True busy=False/.test(s)) break; } }
      if (c === 'shot') await page.screenshot({ path: path.join(root, 'work/' + r[0] + '.png'), scale: 'css' });
      if (c === 'js') say(String(await page.evaluate(r.join(' ')))); say('ok ' + line.slice(0, 60));
    } catch (e) { say('FAIL ' + line + ' ' + e.message.split('\n')[0]); }
  }
}
