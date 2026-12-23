// Runs the game off the page's main thread. Files are read from the pack only when the game asks for them.
import { dotnet } from './_framework/dotnet.js';
const t0 = performance.now(), say = (...a) => postMessage({ log: `${((performance.now() - t0) / 1000).toFixed(1)}s ${a.join(' ').slice(0, 1200)}` });
for (const k of ['error', 'warn', 'log', 'info']) console[k] = (...a) => say(...a);
self.addEventListener('unhandledrejection', e => say('REJECTED', e.reason?.stack || e.reason));
let P, rt, run = true, n = 0, bytesRead = 0;
async function mount(FS) {
  const d = await navigator.storage.getDirectory(), index = JSON.parse(await (await (await d.getFileHandle('game.json')).getFile()).text());
  const file = await d.getFileHandle('game.pack'), dirs = new Set(); let pack;
  for (let i = 0; !pack; i++) try { pack = await file.createSyncAccessHandle(); } catch (e) { if (i > 40) throw new Error('The game is still open in another tab. Close it and try again.'); await new Promise(r => setTimeout(r, 250)); }
  for (const [path, at, size] of index.files) {
    const full = '/game/' + path, parent = full.slice(0, full.lastIndexOf('/'));
    if (!dirs.has(parent)) { FS.mkdirTree(parent); dirs.add(parent); }
    FS.writeFile(full, new Uint8Array(0)); const node = FS.lookupPath(full).node, ops = node.stream_ops;
    const read = (buf, off, len, pos) => { const k = Math.min(len, size - pos); if (k <= 0) return 0; bytesRead += k; return pack.read(new Uint8Array(buf.buffer, buf.byteOffset + off, k), { at: at + pos }); };
    node.usedBytes = size; node.mode = (node.mode & ~0o777) | 0o444;
    node.stream_ops = { ...ops, read: (s, buf, off, len, pos) => read(buf, off, len, pos),
      mmap: (s, len, pos) => { const ptr = rt.Module._malloc(len); if (!ptr) throw new FS.ErrnoError(48); if (len > 4e6) say('mapped', path, (len / 1048576).toFixed(1), 'MB'); read(rt.Module.HEAPU8, ptr, len, pos); return { ptr, allocated: true }; } };
  }
  return index.files.length;
}
const frame = () => { if (!run) return; const t = performance.now(); try { P.Frame(); } catch (e) { return say('FRAME FAILED', e.stack || e); } const ms = performance.now() - t; if (ms > 1000 || n % 6000 === 0) say('frame', n, ms.toFixed(0) + ' ms', P.Status(), 'heap', (rt.Module.HEAPU8.length / 1048576).toFixed(0) + 'MB', 'read', (bytesRead / 1048576).toFixed(0) + 'MB'); n++; setTimeout(frame, 0); };
onmessage = async ({ data }) => {
  if (data.call) { let r; try { r = await P[data.call](...(data.args || [])); } catch (e) { r = 'ERR ' + (e.stack || e); } return postMessage({ id: data.id, result: r }); }
  if ('run' in data) { run = data.run; if (run) frame(); return; }
  try {
    rt = await dotnet.create(); P = (await rt.getAssemblyExports('Web.dll')).Player.Program; say('runtime ready');
    say('Module.FS functions:', ['mkdirTree', 'writeFile', 'lookupPath', 'createNode'].map(k => k + '=' + typeof rt.Module.FS?.[k]).join(' '));
    say(await mount(rt.Module.FS), 'files mounted'); if (data.trace) P.Trace(); P.Boot('/game', '/save'); say('booted'); if (data.trace) { P.Frame(); P.Verbose(); } frame();
  } catch (e) { say('FAILED', e.stack || e); }
};
