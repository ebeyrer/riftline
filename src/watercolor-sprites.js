// Painted characters, bolts, cubes and rift stains for the watercolor Look.
// Every sprite is painted once into a small offscreen canvas and then only blitted,
// so the per-frame cost is a handful of drawImage calls per character.
import { pigment } from './watercolor.js';

export const SPRITE_RES = 3; // sprites are painted at 3x world size
export const VARIANTS = 3; // hand-drawn edges "boil" between a few painted takes
export const LEG_STEPS = 4; // run cycle is quantized to 2 * LEG_STEPS + 1 poses
export const SPRITE_LIMIT = 192;

const INK = '#152442';

// ---------- pure helpers (no DOM; covered by scripts/check.mjs) ----------

export function mix(a, b, t) {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const ch = s => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) % 2147483646 + 1;
}

export function random(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// A running pose: the stride snapped to a few painted frames, or the airborne tuck.
export function legPose(onGround, stride) {
  if (!onGround) return 'air';
  const s = Math.max(-1, Math.min(1, stride));
  return Math.round(s * LEG_STEPS);
}

export const keys = {
  body: (main, dark, facing, hurt, pack, variant) => `body/${main}/${dark}/${facing > 0 ? 1 : -1}/${hurt ? 1 : 0}/${pack}/${variant % VARIANTS}`,
  legs: (main, facing, pose) => `legs/${main}/${pose === 'air' ? (facing > 0 ? 1 : -1) : 0}/${pose}`,
  gun: (tip, variant) => `gun/${tip}/${variant % VARIANTS}`,
  ghost: main => `ghost/${main}`,
  bolt: color => `bolt/${color}`,
  drop: color => `drop/${color}`,
  cube: variant => `cube/${variant % VARIANTS}`,
  mark: () => 'mark',
  rift: color => `rift/${color}`,
};

// A bounded map of painted sprites. Oldest entries are dropped past the limit.
export class SpriteCache {
  constructor(make, limit = SPRITE_LIMIT) {
    this.make = make;
    this.limit = limit;
    this.map = new Map();
  }

  get size() { return this.map.size; }

  get(key, ...args) {
    let s = this.map.get(key);
    if (s) return s;
    s = this.make(key, ...args);
    this.map.set(key, s);
    if (this.map.size > this.limit) this.map.delete(this.map.keys().next().value);
    return s;
  }
}

// ---------- painting ----------

// A rounded box whose edge wanders like a loaded brush.
export function blob(g, x, y, w, h, r, rnd, wobble = 0.8) {
  r = Math.min(r, w / 2, h / 2);
  const pts = [];
  const corner = (cx, cy, a0) => { for (let k = 0; k <= 3; k++) { const a = a0 + k * Math.PI / 6; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  const edge = (x0, y0, x1, y1) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3)); for (let k = 1; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]); };
  corner(x + r, y + r, Math.PI); edge(x + r, y, x + w - r, y);
  corner(x + w - r, y + r, -Math.PI / 2); edge(x + w, y + r, x + w, y + h - r);
  corner(x + w - r, y + h - r, 0); edge(x + w - r, y + h, x + r, y + h);
  corner(x + r, y + h - r, Math.PI / 2); edge(x, y + h - r, x, y + r);
  const cx = x + w / 2, cy = y + h / 2, f1 = 0.5 + rnd(), f2 = 1.3 + rnd() * 1.5, p1 = rnd() * 6.3, p2 = rnd() * 6.3;
  const moved = pts.map(([px, py], k) => {
    const dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy) || 1;
    const o = wobble * (Math.sin(k * f1 + p1) * 0.6 + Math.sin(k * f2 + p2) * 0.4 + (rnd() - 0.5) * 0.35);
    return [px + dx / d * o, py + dy / d * o];
  });
  g.beginPath();
  const n = moved.length, mid = i => { const a = moved[i % n], b = moved[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  g.moveTo(...mid(0));
  for (let i = 1; i <= n; i++) g.quadraticCurveTo(moved[i % n][0], moved[i % n][1], ...mid(i));
  g.closePath();
}

function ellipsePath(g, cx, cy, rx, ry, rnd, wobble = 0.5) {
  g.beginPath();
  const p1 = rnd() * 6.3, p2 = rnd() * 6.3;
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 2;
    const o = 1 + wobble * (Math.sin(a * 3 + p1) * 0.06 + Math.sin(a * 7 + p2) * 0.035);
    g.lineTo(cx + Math.cos(a) * rx * o, cy + Math.sin(a) * ry * o);
  }
  g.closePath();
}

// One wash: bleed past the edge, a pigment body, darker pigment pooled at the rim,
// granulation and a few lifted specks where the paper shows, then a loose ink line.
function wash(g, shape, color, rnd, { area = [-8, -8, 16, 16], rim = mix(color, INK, 0.55), grain, ink = 0.72, inkWidth = 1.1, bleed = 0.16, body = 0.9 } = {}) {
  const [ax, ay, aw, ah] = area;
  g.save();
  g.fillStyle = color;
  for (let k = 0; k < 3; k++) {
    g.save();
    g.translate((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6);
    g.globalAlpha = bleed;
    shape(1.1);
    g.fill();
    g.restore();
  }
  g.globalAlpha = body;
  shape(0.6);
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = rim;
  g.globalAlpha = 0.48;
  g.lineWidth = 3.6;
  g.stroke();
  g.globalAlpha = 0.55;
  g.lineWidth = 1.3;
  g.stroke();
  // a lifted, lighter pool where the wash dried slowest
  const lift = g.createRadialGradient(ax + aw * 0.4, ay + ah * 0.35, 0, ax + aw * 0.4, ay + ah * 0.35, Math.max(aw, ah) * 0.55);
  lift.addColorStop(0, 'rgba(255,246,226,0.22)');
  lift.addColorStop(1, 'rgba(255,246,226,0)');
  g.globalAlpha = 1;
  g.fillStyle = lift;
  g.fillRect(ax, ay, aw, ah);
  if (grain) {
    g.globalAlpha = 0.55;
    g.drawImage(grain, rnd() * 180, rnd() * 180, 64, 64, ax - 4, ay - 4, aw + 8, ah + 8);
  }
  g.fillStyle = '#fff6e2';
  const specks = Math.round(aw * ah / 40);
  for (let k = 0; k < specks; k++) {
    g.globalAlpha = 0.1 + rnd() * 0.16;
    g.beginPath();
    g.arc(ax + rnd() * aw, ay + rnd() * ah, 0.3 + rnd() * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  if (ink) {
    g.translate((rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7);
    shape(0.7);
    g.strokeStyle = INK;
    g.globalAlpha = ink;
    g.lineWidth = inkWidth;
    g.stroke();
  }
  g.restore();
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SPRITE_RES);
  c.height = Math.ceil(h * SPRITE_RES);
  return c;
}

// A sprite covers world box (x, y, w, h) relative to its anchor.
function sprite(x, y, w, h, paint) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.scale(SPRITE_RES, SPRITE_RES);
  g.translate(-x, -y);
  g.lineCap = g.lineJoin = 'round';
  paint(g);
  return { c, x, y, w, h };
}

export class PaintedSprites {
  constructor(grain) {
    this.grain = grain; // the watercolor granulation texture
    this.cache = new SpriteCache((key, paint) => paint(random(hash(key))));
  }

  get(key, paint) { return this.cache.get(key, paint); }

  // Anchor: player's feet. Pack, torso, head and visor in one painted pass.
  body(main, dark, f, hurt, pack, variant) {
    return this.get(keys.body(main, dark, f, hurt, pack, variant), rnd => sprite(-24, -50, 48, 42, g => {
      const suit = hurt ? '#fff4e4' : mix(main, dark, 0.5);
      const helm = hurt ? '#fff8ee' : '#33405e';
      wash(g, w => blob(g, -f * 13 - 4, -30, 8, 13, 2, rnd, w), '#46506b', rnd, { area: [-f * 13 - 4, -30, 8, 13], grain: this.grain });
      g.fillStyle = pack;
      g.globalAlpha = 0.9;
      blob(g, -f * 13 - 1.2, -27, 2.4, 7, 1, rnd, 0.3);
      g.fill();
      g.globalAlpha = 1;
      wash(g, w => blob(g, -9, -31, 18, 19, 5, rnd, w), suit, rnd, { area: [-9, -31, 18, 19], grain: this.grain, rim: hurt ? '#e9b9b0' : mix(dark, INK, 0.3), ink: 0.8, inkWidth: 1.25 });
      // belt: one dry stroke
      g.strokeStyle = hurt ? '#e0a49a' : mix(dark, INK, 0.35);
      g.globalAlpha = 0.75;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(-6, -20 + rnd() * 0.6); g.quadraticCurveTo(0, -21 + rnd(), 6, -20 + rnd() * 0.6); g.stroke();
      g.globalAlpha = 1;
      wash(g, w => blob(g, -8, -44, 16, 14, 5, rnd, w), helm, rnd, { area: [-8, -44, 16, 14], grain: this.grain, rim: hurt ? '#e9b9b0' : '#141b2c', ink: 0.8, inkWidth: 1.25 });
      // visor: bright pigment with a lifted highlight so the eyes stay obvious
      const vx = f > 0 ? -1 : -8;
      wash(g, w => blob(g, vx, -40, 9, 5, 2, rnd, w * 0.4), mix(main, '#ffffff', 0.15), rnd, { area: [vx, -40, 9, 5], rim: mix(main, dark, 0.45), ink: 0.55, inkWidth: 0.8, bleed: 0.25 });
      g.fillStyle = '#ffffff';
      g.globalAlpha = 0.75;
      g.beginPath(); g.ellipse(vx + (f > 0 ? 6.3 : 2.7), -38.6, 1.3, 0.9, 0, 0, Math.PI * 2); g.fill();
    }));
  }

  // Anchor: player's feet.
  legs(main, f, pose) {
    return this.get(keys.legs(main, f, pose), rnd => sprite(-14, -18, 28, 20, g => {
      const air = pose === 'air';
      const ph = air ? 0 : pose / LEG_STEPS;
      const l1 = air ? -4 * f : ph * 7, l2 = air ? 5 * f : -ph * 7;
      const y1 = air ? -6 : -2, y2 = air ? -3 : -2;
      const leg = (x0, x1, y) => {
        const bend = (rnd() - 0.5) * 1.4;
        g.strokeStyle = '#1b2234';
        g.globalAlpha = 0.3; g.lineWidth = 6.5;
        g.beginPath(); g.moveTo(x0, -14); g.quadraticCurveTo((x0 + x1) / 2 + bend, (y - 14) / 2, x1, y); g.stroke();
        g.globalAlpha = 0.85; g.lineWidth = 4.2;
        g.beginPath(); g.moveTo(x0, -14); g.quadraticCurveTo((x0 + x1) / 2 + bend, (y - 14) / 2, x1, y); g.stroke();
        g.strokeStyle = main;
        g.globalAlpha = 0.9; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x1 - 2.2, y + 0.2); g.quadraticCurveTo(x1 + 0.5, y - 0.6 + rnd() * 0.5, x1 + 3.2, y); g.stroke();
      };
      leg(-3, -3 + l1, y1);
      leg(3, 3 + l2, y2);
    }));
  }

  // Anchor: gun origin, pointing along +x.
  gun(tip, variant) {
    return this.get(keys.gun(tip, variant), rnd => sprite(-3, -7, 25, 14, g => {
      wash(g, w => blob(g, 0, -3.5, 16, 7, 2, rnd, w * 0.6), '#c9d3e4', rnd, { area: [0, -3.5, 16, 7], rim: '#7d8aa3', ink: 0.75 });
      g.fillStyle = '#3a4560';
      g.globalAlpha = 0.8;
      blob(g, 4, -2, 6, 4, 1, rnd, 0.3); g.fill();
      g.globalAlpha = 1;
      wash(g, w => blob(g, 14, -2.5, 4.5, 5, 1.5, rnd, w * 0.4), tip, rnd, { area: [14, -2.5, 4.5, 5], rim: mix(tip, INK, 0.4), ink: 0.5, inkWidth: 0.8, bleed: 0.3 });
    }));
  }

  // Anchor: player's centre. A pale, soft silhouette for afterimages.
  ghost(main) {
    return this.get(keys.ghost(main), rnd => sprite(-18, -26, 36, 52, g => {
      wash(g, w => blob(g, -10, -19, 20, 36, 8, rnd, w * 1.8), main, rnd, { area: [-10, -19, 20, 36], ink: 0, bleed: 0.22, body: 0.55, rim: mix(main, INK, 0.25) });
    }));
  }

  // Anchor: bolt centre.
  bolt(color) {
    return this.get(keys.bolt(color), rnd => sprite(-9, -9, 18, 18, g => {
      wash(g, w => ellipsePath(g, 0, 0, 5.2, 5.2, rnd, w), color, rnd, { area: [-5, -5, 10, 10], rim: mix(color, INK, 0.45), ink: 0.55, inkWidth: 0.9, bleed: 0.28 });
      g.fillStyle = '#ffffff';
      g.globalAlpha = 0.95;
      g.beginPath(); g.arc(-0.6, -0.6, 2.3, 0, Math.PI * 2); g.fill();
    }));
  }

  // A small pigment drop for bolt trails. Anchor: centre.
  drop(color) {
    return this.get(keys.drop(color), rnd => sprite(-5, -5, 10, 10, g => {
      wash(g, w => ellipsePath(g, 0, 0, 3, 3, rnd, w * 2), color, rnd, { area: [-3, -3, 6, 6], ink: 0, bleed: 0.25, body: 0.7, rim: mix(color, INK, 0.3) });
    }));
  }

  // Anchor: cube centre (size s).
  cube(s, variant) {
    return this.get(keys.cube(variant), rnd => sprite(-s / 2 - 3, -s / 2 - 3, s + 6, s + 6, g => {
      wash(g, w => blob(g, -s / 2, -s / 2, s, s, 2, rnd, w), pigment('#3a4357'), rnd, { area: [-s / 2, -s / 2, s, s], grain: this.grain, rim: '#1c2230', ink: 0.8, inkWidth: 1.3 });
      g.lineWidth = 2.4;
      g.globalAlpha = 0.45;
      g.strokeStyle = '#b6c1d6';
      g.beginPath(); g.moveTo(-s / 2 + 2, s / 2 - 4); g.quadraticCurveTo(-s / 2 + 1.5, -s / 2 + 1.5, s / 2 - 4, -s / 2 + 2); g.stroke();
      g.strokeStyle = '#141925';
      g.beginPath(); g.moveTo(-s / 2 + 4, s / 2 - 1.8); g.quadraticCurveTo(s / 2 - 1.5, s / 2 - 1.5, s / 2 - 1.8, -s / 2 + 4); g.stroke();
    }));
  }

  // The diamond mark on a cube. Anchor: centre.
  mark() {
    return this.get(keys.mark(), rnd => sprite(-10, -10, 20, 20, g => {
      blob(g, -6, -6, 12, 12, 1, rnd, 0.4);
      g.strokeStyle = '#9fffe0';
      g.globalAlpha = 0.35; g.lineWidth = 3.4; g.stroke();
      g.globalAlpha = 0.95; g.lineWidth = 1.7; g.stroke();
    }));
  }

  // A pooled ring of pigment around a rift mouth. Anchor: rift centre, long axis local y.
  rift(color) {
    return this.get(keys.rift(color), rnd => sprite(-14, -40, 28, 80, g => {
      for (let k = 0; k < 3; k++) {
        ellipsePath(g, (rnd() - 0.5), (rnd() - 0.5) * 2, 9 + rnd() * 1.5, 33 + rnd() * 2, rnd, 1.6);
        g.strokeStyle = color;
        g.globalAlpha = 0.16;
        g.lineWidth = 6;
        g.stroke();
      }
      ellipsePath(g, 0, 0, 8, 32.5, rnd, 1);
      g.strokeStyle = mix(color, INK, 0.45);
      g.globalAlpha = 0.5;
      g.lineWidth = 2;
      g.stroke();
    }));
  }
}

export function blit(g, s, x = 0, y = 0, scale = 1) {
  g.drawImage(s.c, x + s.x * scale, y + s.y * scale, s.w * scale, s.h * scale);
}
