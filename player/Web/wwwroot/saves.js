// Keeps saves, settings and scenarios in the browser's private storage. Runs in the worker.
const skip = /(^|\/)(Logs|TextureCache|DevOutput)\/|\.(tmp|new|lock)$|^Player/i, enc = p => encodeURIComponent(p), known = new Map(); let dir, FS, busy = false, say;
export async function restore(fs, log) {
  FS = fs; say = log; dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('saves', { create: true }); let n = 0;
  for await (const [name, h] of dir.entries()) {
    if (h.kind !== 'file') continue; if (name.endsWith('~')) { await dir.removeEntry(name).catch(() => {}); continue; }
    const f = await h.getFile(), path = decodeURIComponent(name), full = '/save/' + path; FS.mkdirTree(full.slice(0, full.lastIndexOf('/'))); FS.writeFile(full, new Uint8Array(await f.arrayBuffer())); FS.utime(full, f.lastModified, f.lastModified); const s = FS.stat(full); known.set(path, s.size + ':' + +s.mtime); n++;
  }
  return n;
}
function* walk(d) { for (const n of FS.readdir(d)) { if (n === '.' || n === '..') continue; const f = d + '/' + n, s = FS.stat(f); if (FS.isDir(s.mode)) { if (!skip.test(f.slice(6) + '/')) yield* walk(f); } else yield [f, s]; } }
async function put(name, bytes) {
  const h = await dir.getFileHandle(name + '~', { create: true }), a = await h.createSyncAccessHandle(); try { a.truncate(0); const n = a.write(bytes, { at: 0 }); if (n !== bytes.length) throw new Error('storage is full'); a.flush(); } finally { a.close(); }
  if (h.move) { try { await h.move(name); return; } catch { await dir.removeEntry(name).catch(() => {}); try { await h.move(name); return; } catch { } } }
  const g = await dir.getFileHandle(name, { create: true }), b = await g.createSyncAccessHandle(); try { b.truncate(0); b.write(bytes, { at: 0 }); b.flush(); } finally { b.close(); } await dir.removeEntry(name + '~').catch(() => {});
}
/// Writes whatever changed since last time. Returns the paths written.
export async function keep() {
  if (busy || !dir) return []; busy = true; const done = [];
  try {
    const seen = new Set(); if (!FS.analyzePath('/save').exists) return done;
    for (const [full, s] of [...walk('/save')]) { const path = full.slice(6); if (skip.test(path)) continue; seen.add(path); const mark = s.size + ':' + +s.mtime; if (known.get(path) === mark) continue; await put(enc(path), FS.readFile(full)); known.set(path, mark); done.push(path); }
    for (const path of [...known.keys()]) if (!seen.has(path)) { await dir.removeEntry(enc(path)).catch(() => {}); known.delete(path); done.push('-' + path); }
  } catch (e) { say('SAVE FAILED', e.stack || e); done.failed = String(e.message || e); } finally { busy = false; }
  return done;
}
