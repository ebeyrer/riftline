// Tiny synthesized sound kit (WebAudio, no asset files).
let ctx = null;
let master = null;
let muted = localStorage.getItem('riftline.muted') === '1';
let noiseBuf = null;
const lastPlay = {};

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('riftline.muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}

function tone({ type = 'sine', f0, f1 = f0, dur = 0.15, vol = 0.3, delay = 0, pan = 0 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  node.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise({ dur = 0.2, vol = 0.3, f0 = 2000, f1 = 400, q = 1, type = 'bandpass', delay = 0, pan = 0 }) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = s.connect(f).connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  node.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

const SOUNDS = {
  portalShot: (p, slot) => { tone({ type: 'sawtooth', f0: slot ? 380 : 620, f1: slot ? 120 : 200, dur: 0.18, vol: 0.12, pan: p }); noise({ dur: 0.12, vol: 0.08, f0: 4000, f1: 800, pan: p }); },
  portalOpen: (p, slot) => { tone({ type: 'sine', f0: slot ? 220 : 330, f1: slot ? 440 : 660, dur: 0.35, vol: 0.18, pan: p }); tone({ type: 'triangle', f0: slot ? 110 : 165, f1: slot ? 220 : 330, dur: 0.5, vol: 0.12, pan: p, delay: 0.03 }); },
  fizzle: (p) => { noise({ dur: 0.18, vol: 0.12, f0: 900, f1: 200, q: 4, pan: p }); tone({ type: 'square', f0: 180, f1: 60, dur: 0.12, vol: 0.05, pan: p }); },
  teleport: (p) => { noise({ dur: 0.28, vol: 0.2, f0: 300, f1: 3500, q: 2, pan: p }); tone({ type: 'sine', f0: 200, f1: 900, dur: 0.22, vol: 0.12, pan: p }); },
  jump: (p) => tone({ type: 'square', f0: 220, f1: 420, dur: 0.09, vol: 0.05, pan: p }),
  land: (p, v = 0.5) => noise({ dur: 0.08, vol: 0.06 * v, f0: 500, f1: 150, type: 'lowpass', pan: p }),
  pad: (p) => { tone({ type: 'sawtooth', f0: 120, f1: 720, dur: 0.3, vol: 0.12, pan: p }); noise({ dur: 0.2, vol: 0.1, f0: 600, f1: 3000, pan: p }); },
  fire: (p) => { tone({ type: 'square', f0: 900, f1: 260, dur: 0.11, vol: 0.08, pan: p }); noise({ dur: 0.06, vol: 0.08, f0: 6000, f1: 2000, pan: p }); },
  boltHit: (p) => noise({ dur: 0.15, vol: 0.12, f0: 2500, f1: 300, pan: p }),
  hurt: (p) => { tone({ type: 'sawtooth', f0: 300, f1: 80, dur: 0.25, vol: 0.18, pan: p }); noise({ dur: 0.2, vol: 0.15, f0: 1200, f1: 200, pan: p }); },
  death: (p) => { noise({ dur: 0.7, vol: 0.35, f0: 3000, f1: 60, type: 'lowpass', pan: p }); tone({ type: 'sawtooth', f0: 400, f1: 40, dur: 0.6, vol: 0.18, pan: p }); },
  click: (p) => tone({ type: 'square', f0: 1200, f1: 900, dur: 0.05, vol: 0.06, pan: p }),
  door: (p) => { tone({ type: 'sawtooth', f0: 70, f1: 140, dur: 0.35, vol: 0.08, pan: p }); noise({ dur: 0.3, vol: 0.06, f0: 400, f1: 200, pan: p }); },
  grab: (p) => tone({ type: 'triangle', f0: 500, f1: 800, dur: 0.08, vol: 0.1, pan: p }),
  drop: (p) => tone({ type: 'triangle', f0: 600, f1: 300, dur: 0.08, vol: 0.08, pan: p }),
  count: () => tone({ type: 'square', f0: 660, f1: 660, dur: 0.12, vol: 0.1 }),
  go: () => { tone({ type: 'square', f0: 880, f1: 880, dur: 0.25, vol: 0.12 }); tone({ type: 'sawtooth', f0: 440, f1: 1760, dur: 0.4, vol: 0.06 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f, dur: 0.35, vol: 0.14, delay: i * 0.11 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.98, dur: 0.4, vol: 0.12, delay: i * 0.15 })),
  ui: () => tone({ type: 'sine', f0: 700, f1: 1100, dur: 0.07, vol: 0.06 }),
};

export function sfx(name, x = null, arg) {
  if (!ctx || muted) return;
  const now = performance.now();
  if (lastPlay[name] && now - lastPlay[name] < 30) return;
  lastPlay[name] = now;
  const pan = x == null ? 0 : Math.max(-0.8, Math.min(0.8, (x / 1280) * 2 - 1));
  try { SOUNDS[name]?.(pan, arg); } catch { /* audio is best-effort */ }
}
