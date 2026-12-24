// Fingers, pencil, mouse and keys to game input. The page only says what the fingers did; Touch.cs decides what it means.
// One finger: tap, drag, or hold (a ring appears; lift for orders, or drag to select a group). Two fingers: move and pinch the map, or tap to cancel.
const MOVE = 0, DOWN = 1, UP = 2, WHEEL = 3, KEY = 4, CHAR = 5, FINGER = 6, GRAB = 7, DROP = 8, PAN = 9, TAP = 10, CANCEL = 11, HOLD = 13, STOP = 14, PINCH = 15;
export const keys = { Space: 1, Enter: 2, Tab: 3, Backquote: 4, Quote: 5, Semicolon: 6, Comma: 7, Period: 8, Slash: 9, Backslash: 10, BracketLeft: 11, BracketRight: 12, Minus: 13, Equal: 14, ShiftLeft: 51, ShiftRight: 52, AltLeft: 53, AltRight: 54, ControlLeft: 55, ControlRight: 56, MetaLeft: 57, MetaRight: 58, Escape: 60, ArrowLeft: 61, ArrowRight: 62, ArrowUp: 63, ArrowDown: 64, Backspace: 65, PageDown: 66, PageUp: 67, Home: 68, End: 69, Insert: 70, Delete: 71 };
for (let i = 0; i < 26; i++) keys['Key' + String.fromCharCode(65 + i)] = 15 + i; for (let i = 1; i < 10; i++) keys['Digit' + i] = 40 + i; keys.Digit0 = 50; for (let i = 1; i < 13; i++) keys['F' + i] = 93 + i;
export function listen(view, worker, bar) {
  let out = []; const send = (...e) => { if (!out.length) queueMicrotask(() => { worker.postMessage({ input: out }); out = []; }); out.push(e); };
  const at = e => { const d = devicePixelRatio || 1; return [e.clientX * d, e.clientY * d]; };
  const ring = document.createElement('div'); ring.id = 'ring'; ring.hidden = true; view.after(ring);
  const fingers = new Map(); let hold = 0, state = '', start = [0, 0], last = [0, 0], pinch = 0, began = 0, moved = false;
  const middle = () => { const [a, b] = [...fingers.values()]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
  const far = (p, n) => Math.hypot(p[0] - start[0], p[1] - start[1]) > n * (devicePixelRatio || 1);
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('pointerdown', e => {
    e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch { } const p = at(e);
    if (e.pointerType === 'mouse') { send(DOWN, ...p, [0, 2, 1][e.button] ?? 0, 0); return; }
    fingers.set(e.pointerId, p); clearTimeout(hold); ring.hidden = true; send(FINGER, 0, 0, 1, 1);
    if (fingers.size === 1) {
      state = 'wait'; start = last = p; began = performance.now(); send(MOVE, ...p, 0, 0);
      hold = setTimeout(() => { if (state !== 'wait') return; state = 'held'; ring.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; ring.hidden = false; }, 420);
    } else if (fingers.size === 2) { if (state === 'drag') send(STOP, ...last, 0, 0); const m = middle(); moved = state === 'drag' || state === 'held'; pinch = m.d; start = last = m.c; state = 'two'; }
  });
  view.addEventListener('pointermove', e => {
    const p = at(e); if (e.pointerType === 'mouse' || !fingers.has(e.pointerId)) { if (e.pointerType !== 'touch') { send(FINGER, 0, 0, 1, 0); send(MOVE, ...p, 0, 0); } return; } // a pencil held above the glass points without pressing
    fingers.set(e.pointerId, p);
    if ((state === 'wait' || state === 'held') && far(p, 9)) { clearTimeout(hold); ring.hidden = true; send(state === 'held' ? HOLD : GRAB, ...start, bar?.box ? 1 : 0, 0); state = 'drag'; }
    if (state === 'drag') { last = p; send(MOVE, ...p, 0, 0); }
    if (state === 'two' && fingers.size === 2) {
      const m = middle(); if (!moved && !far(m.c, 8) && Math.abs(m.d - pinch) < 14 * (devicePixelRatio || 1)) return;
      if (!moved) { moved = true; pinch = m.d; last = m.c; return; } send(PAN, m.c[0] - last[0], m.c[1] - last[1], 0, 0); last = m.c; if (Math.abs(m.d / pinch - 1) > .004) { send(PINCH, ...m.c, m.d / pinch, 0); pinch = m.d; }
    }
  });
  const lift = e => {
    const p = at(e), gone = e.type === 'pointercancel'; if (e.pointerType === 'mouse') { send(UP, ...p, [0, 2, 1][e.button] ?? 0, 0); return; }
    if (!fingers.delete(e.pointerId)) return; clearTimeout(hold); ring.hidden = true;
    if (state === 'drag') { send(gone ? STOP : DROP, ...p, 0, 0); if (bar?.box) bar.used(); } else if (!gone && state === 'wait') send(TAP, ...start, 0, 0); else if (!gone && state === 'held') { send(DOWN, ...start, 1, 0); send(UP, ...start, 1, 0); }
    else if (!gone && state === 'two' && !moved && performance.now() - began < 350) send(CANCEL, 0, 0, 0, 0);
    state = 'done'; if (!fingers.size) send(FINGER, 0, 0, 0, 0);
  };
  view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
  view.addEventListener('wheel', e => { e.preventDefault(); send(WHEEL, ...at(e), Math.max(-8, Math.min(8, -e.deltaY / 100)), 0); }, { passive: false });
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; const k = keys[e.code]; if (k && !e.repeat) send(KEY, 0, 0, k, 1); if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) send(CHAR, 0, 0, e.key.charCodeAt(0), 0); if (k) e.preventDefault(); });
  addEventListener('keyup', e => { const k = keys[e.code]; if (k) send(KEY, 0, 0, k, 0); });
  return send;
}
