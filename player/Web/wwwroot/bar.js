// The buttons beside the map: what a keyboard does on a PC. They change with what is selected in the game.
import { keys } from './input.js';
const KEY = 4, CANCEL = 11, PLACE = 12, $ = id => document.getElementById(id);
const icons = { pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>', speed: '<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z" fill="currentColor"/>', box: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>', add: '<path d="M12 5v14M5 12h14"/>', draft: '<path d="M5 19L19 5M14 5h5v5M5 5l14 14M5 14v5h5"/>', left: '<path d="M4 5v5h5M4.6 10A8 8 0 1 1 5 15"/>', right: '<path d="M20 5v5h-5M19.4 10A8 8 0 1 0 19 15"/>', place: '<path d="M4 12.5l5.5 5.5L20 6.5"/>', cancel: '<path d="M6 6l12 12M18 6L6 18"/>', help: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.1"/>' };
export function buttons(send) {
  const bar = $('bar2'), key = (k, on) => send(KEY, 0, 0, k, on ? 1 : 0), tap = k => { key(k, true); setTimeout(() => key(k, false), 60); }; let state = 0, add = false;
  const me = { box: false, used() { me.box = false; draw(); }, state(s) { state = s; draw(); } };
  const speeds = [0, 1, 2, 3], all = {
    pause: ['Pause', () => tap(keys.Space)], speed: ['Speed', () => tap(keys['Digit' + ((state >> 8) >= 3 ? 1 : Math.max(1, state >> 8) + (state & 2 ? 0 : 1))])],
    box: ['Group', () => { me.box = !me.box; draw(); }], add: ['Add', () => { add = !add; key(keys.ShiftLeft, add); draw(); }], draft: ['Draft', () => tap(keys.KeyR)],
    left: ['Turn', () => tap(keys.KeyQ)], right: ['Turn', () => tap(keys.KeyE)], place: ['Place', () => send(PLACE, 0, 0, 0, 0)], cancel: ['Cancel', () => { if (add) all.add[1](); me.box = false; send(CANCEL, 0, 0, 0, 0); draw(); }], help: ['Help', () => { $('help').hidden = false; }] };
  for (const [name, [label, act]] of Object.entries(all)) { const b = document.createElement('button'); b.dataset.name = name; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg><span>${label}</span>`; b.addEventListener('pointerdown', e => { e.preventDefault(); act(); }); b.addEventListener('keydown', e => { if (e.key === 'Enter') act(); }); all[name].push(b); bar.append(b); }
  const show = (n, on) => { all[n][2].hidden = !on; }, on = (n, v) => all[n][2].setAttribute('aria-pressed', v), text = (n, t) => { const s = all[n][2].lastChild; if (s.textContent !== t) s.textContent = t; }; let small = localStorage.barSmall === '1';
  function draw() {
    const paused = state & 2, tool = state & 4, open = !small; bar.hidden = !(state & 1); bar.classList.toggle('small', small); all.pause[2].firstChild.innerHTML = paused ? icons.play : icons.pause; text('pause', paused ? 'Play' : 'Pause'); on('pause', !!paused);
    text('speed', 'Speed ' + Math.max(1, speeds.includes(state >> 8) ? state >> 8 : 3)); show('speed', open); show('box', open && !tool); on('box', me.box); show('add', open); on('add', add); show('draft', state & 64); on('draft', !!(state & 128)); show('left', state & 8); show('right', state & 8); show('place', tool && state & 16); show('cancel', state & 32 || add || me.box); show('help', open && !tool && !(state & 64));
    clamp();
  }
  // The grip moves the bar to wherever it is out of the way; a tap on it folds the bar.
  const grip = $('grip'); let from = null, pos = JSON.parse(localStorage.barAt || 'null');
  function clamp() { if (!pos || bar.hidden) return; const r = bar.getBoundingClientRect(); bar.style.right = 'auto'; bar.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, pos[0] * innerWidth)) + 'px'; bar.style.top = Math.max(4, Math.min(innerHeight - r.height - 4, pos[1] * innerHeight)) + 'px'; }
  grip.addEventListener('pointerdown', e => { e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch { } const r = bar.getBoundingClientRect(); from = [e.clientX, e.clientY, r.left, r.top, false]; });
  grip.addEventListener('pointermove', e => { if (!from) return; const x = e.clientX - from[0], y = e.clientY - from[1]; if (!from[4] && Math.hypot(x, y) < 8) return; from[4] = true; pos = [(from[2] + x) / innerWidth, (from[3] + y) / innerHeight]; clamp(); });
  grip.addEventListener('pointerup', () => { if (!from) return; if (from[4]) localStorage.barAt = JSON.stringify(pos); else { small = !small; localStorage.barSmall = small ? '1' : '0'; draw(); } from = null; }); addEventListener('resize', clamp);
  $('helpOk').onclick = () => { $('help').hidden = true; localStorage.helpSeen = '1'; };
  me.first = () => { if (!localStorage.helpSeen) $('help').hidden = false; }; return me;
}
