import { listen } from './input.js';
import { readIndex, writePack } from './store.js';
const o = document.getElementById('o'), log = s => { o.textContent = (o.textContent + s + '\n').slice(-20000); }; window.o = o;
const q = new URLSearchParams(location.search), expansions = (q.get('expansions') || '').split(',').filter(Boolean);
if (q.has('import') || !await readIndex()) { // test route: this computer's private copy, through the local test server
  const t = performance.now(), list = await (await fetch('/game-list?expansions=' + expansions)).json();
  const r = await writePack(list.map(([path, size]) => ({ path, size, blob: async () => (await fetch('/game/' + path.split('/').map(encodeURIComponent).join('/'))).blob() })), { expansions });
  log(`imported ${r.count} files, ${(r.total / 1048576).toFixed(0)} MB in ${((performance.now() - t) / 1000).toFixed(1)}s`);
}
const w = window.w = new Worker('./worker.js', { type: 'module' }), waiting = new Map(); let id = 0;
w.onmessage = ({ data }) => { if (data.log?.includes('[step]')) { window.lastStep = data.log; const top = data.log.split(' < ').slice(-2).join(' < '); if (top !== window.lastTop) { window.lastTop = top; log('step ' + data.log.split('s ')[0] + 's ' + top); } } else if (data.log) log(data.log); else if (data.id) { waiting.get(data.id)?.(data.result); waiting.delete(data.id); } };
w.onerror = e => log('WORKER ERROR ' + e.message);
window.call = (name, ...args) => new Promise(r => { waiting.set(++id, r); w.postMessage({ id, call: name, args }); });
const view = document.getElementById('view'), off = view.transferControlToOffscreen();
const measure = () => { const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr); return { w, h, scale: Math.max(.75, Math.min(dpr, w / 1024, h / 700)), dpr }; };
w.postMessage({ start: true, trace: q.has('trace'), canvas: off, first: measure() }, [off]);
addEventListener('resize', () => w.postMessage({ size: measure() })); listen(view, w);
addEventListener('pagehide', () => w.terminate());
