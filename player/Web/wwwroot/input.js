// Touch and mouse to game input. One finger is the left button; hold still for the right button;
// two fingers move the camera (middle button) and pinch to zoom.
const MOVE = 0, DOWN = 1, UP = 2, WHEEL = 3, KEY = 4, CHAR = 5, FINGER = 6;
const keys = { Space: 1, Enter: 2, Tab: 3, Backquote: 4, Quote: 5, Semicolon: 6, Comma: 7, Period: 8, Slash: 9, Backslash: 10, BracketLeft: 11, BracketRight: 12, Minus: 13, Equal: 14, ShiftLeft: 51, ShiftRight: 52, AltLeft: 53, AltRight: 54, ControlLeft: 55, ControlRight: 56, MetaLeft: 57, MetaRight: 58, Escape: 60, ArrowLeft: 61, ArrowRight: 62, ArrowUp: 63, ArrowDown: 64, Backspace: 65, PageDown: 66, PageUp: 67, Home: 68, End: 69, Insert: 70, Delete: 71 };
for (let i = 0; i < 26; i++) keys['Key' + String.fromCharCode(65 + i)] = 15 + i; for (let i = 1; i < 10; i++) keys['Digit' + i] = 40 + i; keys.Digit0 = 50; for (let i = 1; i < 13; i++) keys['F' + i] = 93 + i;
export function listen(view, worker) {
  let out = []; const send = (...e) => { if (!out.length) queueMicrotask(() => { worker.postMessage({ input: out }); out = []; }); out.push(e); };
  const at = e => { const d = devicePixelRatio || 1; return [e.clientX * d, e.clientY * d]; };
  const fingers = new Map(); let hold = 0, state = '', start = [0, 0], last = [0, 0], pinch = 0;
  const middle = () => { const [a, b] = [...fingers.values()]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
  const press = () => { if (state !== 'wait') return; state = 'left'; send(DOWN, ...start, 0, 0); };
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('pointerdown', e => {
    e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch { } const p = at(e);
    if (e.pointerType === 'mouse') { send(DOWN, ...p, [0, 2, 1][e.button] ?? 0, 0); return; }
    fingers.set(e.pointerId, p); clearTimeout(hold); send(FINGER, 0, 0, 1, 0);
    if (fingers.size === 1) { state = 'wait'; start = last = p; send(MOVE, ...p, 0, 0); hold = setTimeout(() => { if (state !== 'wait') return; state = 'done'; send(DOWN, ...start, 1, 0); send(UP, ...start, 1, 0); }, 450); }
    else if (fingers.size === 2) { if (state === 'left') send(UP, ...last, 0, 0); const m = middle(); pinch = m.d; last = m.c; state = 'two'; send(DOWN, ...m.c, 2, 0); }
  });
  view.addEventListener('pointermove', e => {
    const p = at(e); if (e.pointerType === 'mouse') { send(FINGER, 0, 0, 1, 0); send(MOVE, ...p, 0, 0); return; }
    if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, p); const slack = 9 * (devicePixelRatio || 1);
    if (state === 'wait' && Math.hypot(p[0] - start[0], p[1] - start[1]) > slack) { clearTimeout(hold); press(); }
    if (state === 'left') { last = p; send(MOVE, ...p, 0, 0); }
    if (state === 'two' && fingers.size >= 2) { const m = middle(); last = m.c; send(MOVE, ...m.c, 0, 0); const z = Math.log(m.d / pinch); if (Math.abs(z) > .01) { send(WHEEL, ...m.c, z * 12, 0); pinch = m.d; } }
  });
  const lift = e => {
    const p = at(e); if (e.pointerType === 'mouse') { send(UP, ...p, [0, 2, 1][e.button] ?? 0, 0); return; }
    if (!fingers.delete(e.pointerId)) return; clearTimeout(hold); if (!fingers.size) send(FINGER, 0, 0, 0, 0);
    if (state === 'wait') { press(); send(UP, ...start, 0, 0); state = 'done'; } else if (state === 'left') { send(UP, ...p, 0, 0); state = 'done'; } else if (state === 'two') { send(UP, ...last, 2, 0); state = 'done'; }
  };
  view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
  view.addEventListener('wheel', e => { e.preventDefault(); send(WHEEL, ...at(e), Math.max(-8, Math.min(8, -e.deltaY / 100)), 0); }, { passive: false });
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; const k = keys[e.code]; if (k && !e.repeat) send(KEY, 0, 0, k, 1); if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) send(CHAR, 0, 0, e.key.charCodeAt(0), 0); if (k) e.preventDefault(); });
  addEventListener('keyup', e => { const k = keys[e.code]; if (k) send(KEY, 0, 0, k, 0); });
  return send;
}
