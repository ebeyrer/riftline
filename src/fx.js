import { bloom, pigment } from './watercolor.js';

const glowCache = new Map();

export function glowSprite(color, paint) {
  const key = paint ? `wet:${color}` : color;
  let c = glowCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, color);
  grad.addColorStop(0.25, hexA(color, 0.55));
  grad.addColorStop(1, hexA(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  if (paint) bloom(g, color);
  glowCache.set(key, c);
  return c;
}

export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function drawGlow(ctx, color, x, y, r, alpha = 1, paint = null) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(glowSprite(color, paint), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

export class Particles {
  constructor() { this.list = []; }
  add(p) {
    if (this.list.length > 1400) this.list.shift();
    this.list.push({ vx: 0, vy: 0, g: 0, drag: 0, size: 3, life: 0.5, glow: true, shape: 'dot', rot: 0, vr: 0, ...p, t: 0 });
  }
  burst(x, y, color, n, { speed = 300, spread = Math.PI * 2, angle = 0, life = 0.5, size = 3, g = 0, drag = 2, shape = 'dot' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color, life: life * (0.5 + Math.random() * 0.8), size: size * (0.6 + Math.random() * 0.8), g, drag, shape, vr: (Math.random() - 0.5) * 20 });
    }
  }
  ring(x, y, color, r = 40, life = 0.35) { this.add({ x, y, color, life, size: r, shape: 'ring' }); }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) { L.splice(i, 1); continue; }
      p.vy += p.g * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }
  draw(ctx, paint) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      const color = paint ? pigment(p.color) : p.color;
      const f = 1 - p.t / p.life;
      if (p.shape === 'ring') {
        ctx.strokeStyle = color;
        ctx.globalAlpha = f * 0.9;
        ctx.lineWidth = 3 * f + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - f * f * 0.85), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = f;
        ctx.fillStyle = color;
        ctx.fillRect(-p.size, -p.size * 0.35, p.size * 2, p.size * 0.7);
        ctx.restore();
      } else if (p.shape === 'streak') {
        ctx.globalAlpha = f;
        ctx.strokeStyle = color;
        ctx.lineWidth = p.size * f;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else {
        const s = p.size * (0.4 + f * 0.6);
        if (p.glow) drawGlow(ctx, color, p.x, p.y, s * 3, f * 0.7, paint);
        ctx.globalAlpha = f;
        ctx.fillStyle = color;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
