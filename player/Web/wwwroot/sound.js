// Page side of sound: plays what the worker asks for with Web Audio. Long pieces play from <audio> so they are never decoded whole.
export function player(worker) {
  let ctx, master; const live = new Map(), bufs = new Map(), asked = new Map(), players = []; let held = 0, paused = false; const LIMIT = 40 << 20, failed = new Set();
  const spare = () => { let p = players.find(x => !x.voice); if (!p) p = players.sort((a, b) => a.since - b.since)[0]; if (p?.voice) stop(p.voice); return p; };
  const unlock = () => {
    if (ctx) { if (ctx.state !== 'running' && !paused) ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'balanced' }); master = ctx.createGain(); master.connect(ctx.destination); ctx.resume();
    const quiet = URL.createObjectURL(new Blob([new Uint8Array([82, 73, 70, 70, 38, 0, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0, 1, 0, 1, 0, 64, 31, 0, 0, 128, 62, 0, 0, 2, 0, 16, 0, 100, 97, 116, 97, 2, 0, 0, 0, 0, 0])], { type: 'audio/wav' }));
    for (let i = 0; i < 4; i++) { const a = new Audio(quiet); a.preload = 'auto'; a.play().then(() => { if (!players[i].voice) a.pause(); }, () => {}); players.push({ a, node: ctx.createMediaElementSource(a), voice: 0, since: 0 }); }
    for (const [id, v] of live) if (v.loop || v.long) begin(id, v); else live.delete(id);
  };
  for (const k of ['pointerup', 'touchend', 'keydown']) addEventListener(k, unlock, { capture: true, passive: true });
  const fetchSound = v => { let a = asked.get(v.at); if (!a) { a = {}; a.p = new Promise(r => a.done = r); asked.set(v.at, a); worker.postMessage({ sound: [v.at, v.size] }); } return a.p; };
  async function begin(id, v) {
    if (!ctx || v.on || failed.has(v.at)) return; v.on = true; v.g = ctx.createGain(); v.g.gain.value = v.gain; v.p = ctx.createStereoPanner(); v.p.pan.value = v.pan; v.g.connect(v.p).connect(master); const t0 = performance.now();
    if (v.long) {
      const bytes = await fetchSound(v); if (live.get(id) !== v) return; const s = spare(); if (!s) return; s.voice = id; s.since = performance.now(); v.s = s; if (s.url) URL.revokeObjectURL(s.url); s.url = URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' }));
      s.a.src = s.url; s.a.loop = v.loop; s.a.playbackRate = v.rate; s.a.currentTime = v.pos || 0; s.node.connect(v.g); s.a.play().catch(e => { failed.add(v.at); console.warn('music', e.message); }); return;
    }
    let b = bufs.get(v.at); if (b) { bufs.delete(v.at); bufs.set(v.at, b); } else {
      try { b = await ctx.decodeAudioData((await fetchSound(v)).slice(0)); } catch (e) { if (!failed.size) console.warn('This browser cannot decode the game\'s sounds:', e.message); failed.add(v.at); return; }
      bufs.set(v.at, b); held += b.length * b.numberOfChannels * 4; for (const [k, x] of bufs) { if (held < LIMIT || k === v.at) break; held -= x.length * x.numberOfChannels * 4; bufs.delete(k); }
    }
    if (live.get(id) !== v) return; const late = (performance.now() - t0) / 1000, s = v.n = ctx.createBufferSource(); s.buffer = b; s.loop = v.loop; s.playbackRate.value = v.rate; s.connect(v.g); s.onended = () => { if (live.get(id) === v && !v.loop) { v.p.disconnect(); live.delete(id); } }; s.start(ctx.currentTime + Math.max(0, v.delay - late), v.pos % b.duration || 0);
  }
  function stop(id) { const v = live.get(id); if (!v) return; live.delete(id); if (v.s) { v.s.a.pause(); v.s.node.disconnect(); v.s.voice = 0; } if (v.n) try { v.n.stop(); } catch { } v.p?.disconnect(); }
  const ramp = (p, x) => p.setTargetAtTime(x, ctx.currentTime, .03);
  return {
    got(at, bytes) { asked.get(at)?.done(bytes); asked.delete(at); },
    run(list) {
      for (const [op, id, ...a] of list) {
        if (op === 0) { const v = { at: a[0], size: a[1], long: !!a[2], loop: !!a[3], pos: a[4], delay: a[5], rate: a[6], gain: a[7], pan: a[8] }; stop(id); if (!ctx && !v.loop && !v.long) continue; live.set(id, v); begin(id, v); }
        else if (op === 1) { const v = live.get(id); if (!v) continue; [v.gain, v.pan, v.rate] = a; v.loop = !!a[3]; if (v.g) { ramp(v.g.gain, v.gain); ramp(v.p.pan, v.pan); } if (v.n) { v.n.playbackRate.value = v.rate; v.n.loop = v.loop; } if (v.s) { v.s.a.playbackRate = v.rate; v.s.a.loop = v.loop; } }
        else if (op === 2) stop(id);
      }
    },
    hush(on) { paused = on; if (!ctx) return; if (on) { ctx.suspend(); for (const p of players) if (p.voice) p.a.pause(); } else { ctx.resume(); for (const p of players) if (p.voice) p.a.play().catch(() => {}); } },
    state: () => ({ ctx: ctx?.state, live: live.size, decoded: bufs.size, heldMB: held >> 20, failed: failed.size, long: players.filter(p => p.voice).map(p => [+p.a.currentTime.toFixed(1), +p.a.duration.toFixed(1), p.a.paused]) }),
  };
}
