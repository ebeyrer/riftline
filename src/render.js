import { Backdrop, recipeFor } from './backdrops.js';
import { Watercolor, pigment } from './watercolor.js';
import { PaintedSprites, blit, legPose } from './watercolor-sprites.js';
import { TILE, COLS, ROWS, T, WORLD_W, WORLD_H, PORTAL_LEN, MAX_HP, WIN_SCORE, PLAYER_STYLE } from './constants.js';
import { drawGlow, hexA } from './fx.js';
import { raycast, findPortalSpot } from './world.js';

const KEY_COLOR = { A: '#ff5470', B: '#46ffa8' };
const RES = 2; // static layers render at 2x for crisp scaling
const MENU_BACKDROPS = 3; // painted menu backdrops kept for quick switching

export class Renderer {
  constructor(canvas, style = 'watercolor') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = { scale: 1, ox: 0, oy: 0, dpr: 1 };
    this.setStyle(style);
    this.layerFor = null;
    this.layer = null;
    this.motes = Array.from({ length: 70 }, () => ({ x: Math.random() * WORLD_W, y: Math.random() * WORLD_H, s: Math.random() * 1.8 + 0.4, v: Math.random() * 12 + 4, p: Math.random() * 6.28 }));
    this.resize();
  }

  setStyle(style) {
    this.paint = style === 'watercolor' ? (this.brushes ??= new Watercolor(this.ctx)) : null;
    this.bg = this.backdrop = null;
    this.menuBackdrops = new Map();
    this.layerFor = null;
  }

  box(ctx, x, y, w, h, radius = 0, stampHeight = h) {
    if (this.paint) this.paint.box(ctx, x, y, w, h, radius || 1, this.paint.phase, stampHeight);
    else if (radius) {
      roundRect(ctx, x, y, w, h, radius);
      ctx.fill();
    } else ctx.fillRect(x, y, w, h);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const scale = Math.min(w / WORLD_W, h / WORLD_H);
    this.view = { scale, ox: (w - WORLD_W * scale) / 2, oy: (h - WORLD_H * scale) / 2, dpr };
    this.rescaleBackdrop();
  }

  backdropScale() {
    return Math.min(RES, Math.max(0.5, this.view.scale * this.view.dpr));
  }

  // After a resize, repaint the backdrop at the new pixel scale once resizing settles.
  // Until then the old layers are drawn scaled.
  rescaleBackdrop() {
    clearTimeout(this.rescaleTimer);
    // Menu backdrops are drawn scaled while resizing, then repainted once it settles.
    clearTimeout(this.rescaleMenuTimer);
    if (this.menuBackdrops?.size) this.rescaleMenuTimer = setTimeout(() => this.menuBackdrops.clear(), 250);
    if (!this.backdrop) return;
    this.rescaleTimer = setTimeout(() => {
      const b = this.backdrop;
      const lv = this.layerFor?.lv;
      if (!b || !lv || b.scale === this.backdropScale()) return;
      const fresh = new Backdrop(recipeFor(lv.backdrop), lv.id, this.paint.wash, this.backdropScale());
      fresh.key = `${lv.backdrop}/${lv.id}/${fresh.scale}`;
      fresh.offset = b.offset;
      this.backdrop = fresh;
    }, 250);
  }

  toWorld(cx, cy) {
    const v = this.view;
    return { x: (cx - v.ox) / v.scale, y: (cy - v.oy) / v.scale };
  }

  // A world box given by its centre and size (a body), as a rectangle in CSS pixels.
  toScreenBox({ x, y, w, h }) {
    const v = this.view;
    return {
      left: v.ox + (x - w / 2) * v.scale, right: v.ox + (x + w / 2) * v.scale,
      top: v.oy + (y - h / 2) * v.scale, bottom: v.oy + (y + h / 2) * v.scale,
    };
  }

  // ---------- static layers ----------
  makeBackground() {
    const c = document.createElement('canvas');
    c.width = WORLD_W * RES; c.height = WORLD_H * RES;
    const g = c.getContext('2d');
    g.scale(RES, RES);
    if (this.paint) {
      this.paint.background(g);
      return c;
    }
    const grad = g.createLinearGradient(0, 0, 0, WORLD_H);
    grad.addColorStop(0, '#0a1024');
    grad.addColorStop(0.6, '#0b1430');
    grad.addColorStop(1, '#060914');
    g.fillStyle = grad;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    // distant structures
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let layer = 0; layer < 2; layer++) {
      g.fillStyle = layer ? 'rgba(30,48,92,0.35)' : 'rgba(20,32,66,0.45)';
      for (let i = 0; i < 18; i++) {
        const w = 30 + rnd() * 90, h = 120 + rnd() * 420;
        const x = rnd() * WORLD_W;
        g.fillRect(x, WORLD_H - h, w, h);
        g.fillStyle = layer ? 'rgba(80,140,255,0.08)' : 'rgba(80,140,255,0.05)';
        for (let k = 0; k < 6; k++) g.fillRect(x + 4 + rnd() * (w - 10), WORLD_H - h + 10 + rnd() * (h - 20), 3, 3);
        g.fillStyle = layer ? 'rgba(30,48,92,0.35)' : 'rgba(20,32,66,0.45)';
      }
    }
    // fine grid
    g.strokeStyle = 'rgba(90,140,255,0.06)';
    g.lineWidth = 1;
    for (let x = 0; x <= WORLD_W; x += TILE) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, WORLD_H); g.stroke(); }
    for (let y = 0; y <= WORLD_H; y += TILE) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(WORLD_W, y + 0.5); g.stroke(); }
    // vignette
    const v = g.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.3, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    return c;
  }

  makeLayer(game) {
    const lv = game.lv, w = game.world;
    const c = document.createElement('canvas');
    c.width = WORLD_W * RES; c.height = WORLD_H * RES;
    const g = c.getContext('2d');
    g.scale(RES, RES);
    const isStatic = (tx, ty) => { const t = w.tile(tx, ty); return t === T.PANEL || t === T.METAL || t === T.PAD; };

    // soft drop shadow from all static solids
    const mask = document.createElement('canvas');
    mask.width = WORLD_W; mask.height = WORLD_H;
    const m = mask.getContext('2d');
    m.fillStyle = '#000';
    for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) if (isStatic(tx, ty)) m.fillRect(tx * TILE, ty * TILE, TILE, TILE);
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.75)';
    g.shadowBlur = 18;
    g.shadowOffsetX = 5 * RES; g.shadowOffsetY = 8 * RES;
    g.drawImage(mask, 0, 0);
    g.restore();

    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) {
        const t = w.tile(tx, ty);
        const x = tx * TILE, y = ty * TILE;
        if (t === T.PANEL) this.drawPanel(g, x, y, tx, ty, isStatic);
        else if (t === T.METAL || t === T.PAD) this.drawMetal(g, x, y, tx, ty, isStatic);
      }
    }
    // glowing rims on panel faces that touch air
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
      if (w.tile(tx, ty) !== T.PANEL) continue;
      const x = tx * TILE, y = ty * TILE;
      g.fillStyle = 'rgba(150,220,255,0.22)';
      if (!isStatic(tx, ty - 1) && ty > 0) g.fillRect(x, y - 2, TILE, 2);
      if (!isStatic(tx, ty + 1) && ty < ROWS - 1) g.fillRect(x, y + TILE, TILE, 2);
      if (!isStatic(tx - 1, ty) && tx > 0) g.fillRect(x - 2, y, 2, TILE);
      if (!isStatic(tx + 1, ty) && tx < COLS - 1) g.fillRect(x + TILE, y, 2, TILE);
    }
    g.restore();
    this.layer = c;
    const recipe = this.paint && recipeFor(lv.backdrop);
    if (recipe) {
      this.bg = null;
      // Painting the layers is slow; reuse them while the chamber, recipe and scale stay put
      // (the editor rebuilds its preview game on every edit).
      const key = `${lv.backdrop}/${lv.id}/${this.backdropScale()}`;
      if (this.backdrop?.key !== key) {
        this.backdrop = new Backdrop(recipe, lv.id, this.paint.wash, this.backdropScale());
        this.backdrop.key = key;
      }
    } else {
      this.backdrop = null;
      this.bg ??= this.makeBackground();
    }
    this.layerFor = game;
  }

  drawPanel(g, x, y, tx, ty, isStatic) {
    if (this.paint) return this.paint.tile(g, x, y, true);
    const n = ((tx * 73856093) ^ (ty * 19349663)) & 255;
    const shade = 196 + (n % 14);
    const grad = g.createLinearGradient(x, y, x, y + TILE);
    grad.addColorStop(0, `rgb(${shade + 20},${shade + 30},${shade + 42})`);
    grad.addColorStop(1, `rgb(${shade - 22},${shade - 12},${shade})`);
    g.fillStyle = grad;
    g.fillRect(x, y, TILE, TILE);
    g.strokeStyle = 'rgba(70,90,120,0.55)';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.moveTo(x + 2, y + TILE - 3); g.lineTo(x + 2, y + 2); g.lineTo(x + TILE - 3, y + 2); g.stroke();
    if (n % 5 === 0) { g.fillStyle = 'rgba(90,110,140,0.25)'; g.fillRect(x + 8, y + 8, TILE - 16, 2); }
    // exposed edges get a bright lip
    g.fillStyle = '#f4fbff';
    if (!isStatic(tx, ty - 1)) g.fillRect(x, y, TILE, 2);
    if (!isStatic(tx - 1, ty)) g.fillRect(x, y, 2, TILE);
    if (!isStatic(tx + 1, ty)) g.fillRect(x + TILE - 2, y, 2, TILE);
    g.fillStyle = 'rgba(40,60,90,0.6)';
    if (!isStatic(tx, ty + 1)) g.fillRect(x, y + TILE - 2, TILE, 2);
  }

  drawMetal(g, x, y, tx, ty, isStatic) {
    if (this.paint) return this.paint.tile(g, x, y, false);
    g.fillStyle = '#232a37';
    g.fillRect(x, y, TILE, TILE);
    g.save();
    g.beginPath(); g.rect(x, y, TILE, TILE); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 4;
    for (let k = -TILE; k < TILE * 2; k += 10) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k - TILE, y + TILE); g.stroke(); }
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
    g.fillStyle = '#4b5569';
    if (!isStatic(tx, ty - 1)) g.fillRect(x, y, TILE, 2);
    if (!isStatic(tx - 1, ty)) g.fillRect(x, y, 2, TILE);
    if (!isStatic(tx + 1, ty)) g.fillRect(x + TILE - 2, y, 2, TILE);
    g.fillStyle = '#566178';
    g.fillRect(x + 4, y + 4, 2, 2); g.fillRect(x + TILE - 6, y + 4, 2, 2);
    g.fillRect(x + 4, y + TILE - 6, 2, 2); g.fillRect(x + TILE - 6, y + TILE - 6, 2, 2);
  }

  // The menu paints a chamber's backdrop behind the demo match. Painting takes a moment,
  // so the last few are kept (each is four large canvases) until the window is resized.
  // Device-pixel transform that fills the canvas with the world, cropping the overflow.
  cover() {
    const { width: w, height: h } = this.canvas;
    const scale = Math.max(w / WORLD_W, h / WORLD_H);
    return { scale, x: Math.round((w - WORLD_W * scale) / 2), y: Math.round((h - WORLD_H * scale) / 2) };
  }

  menuBackdrop({ id, seed }) {
    const recipe = this.paint && recipeFor(id);
    if (!recipe) return null;
    const key = `${id}/${seed}`;
    let b = this.menuBackdrops.get(key);
    if (!b) {
      b = new Backdrop(recipe, seed, this.paint.wash, Math.min(RES, this.cover().scale));
      const prev = this.lastMenuBackdrop;
      if (prev) b.offset = prev.offset;
    }
    if (b !== this.lastMenuBackdrop) {
      this.menuBackdrops.delete(key); // most recent last
      this.menuBackdrops.set(key, b);
      while (this.menuBackdrops.size > MENU_BACKDROPS) this.menuBackdrops.delete(this.menuBackdrops.keys().next().value);
      this.lastMenuBackdrop = b;
    }
    return b;
  }

  // ---------- per frame ----------
  // `backdrop` ({ id, seed }) swaps in a painted backdrop (the menu); `focus` is the world
  // point the parallax leans toward instead of the local player.
  draw(game, { showAim = true, hud = true, backdrop = null, focus = null } = {}) {
    const ctx = this.ctx, v = this.view;
    if (this.layerFor !== game) this.makeLayer(game);
    this.paint?.begin();
    const time = game.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#03050b';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // The menu's painting covers the whole screen (no letterbox); the match sits on top of it.
    const menuScene = backdrop && this.menuBackdrop(backdrop);
    if (menuScene) {
      const { scale, x, y } = this.cover();
      ctx.setTransform(scale, 0, 0, scale, x, y);
      menuScene.draw(ctx, focus, time, this.paint.motion.matches, scale, x, y);
    }
    const sx = (Math.random() - 0.5) * game.shake, sy = (Math.random() - 0.5) * game.shake;
    const pixelScale = v.dpr * v.scale;
    const originX = v.dpr * v.ox + sx * pixelScale, originY = v.dpr * v.oy + sy * pixelScale;
    ctx.setTransform(pixelScale, 0, 0, pixelScale, originX, originY);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, WORLD_W, WORLD_H); ctx.clip();

    if (menuScene) { /* already painted, full screen */ }
    else if (this.backdrop) this.backdrop.draw(ctx, focus || game.players[game.localIdx]?.body, time, this.paint.motion.matches,
      pixelScale, originX, originY);
    else ctx.drawImage(this.bg, 0, 0, WORLD_W, WORLD_H);
    this.drawMotes(ctx, time);
    this.drawGoals(ctx, game, time);
    ctx.drawImage(this.layer, 0, 0, WORLD_W, WORLD_H);
    this.drawHazards(ctx, game, time);
    this.drawPads(ctx, game, time);
    this.drawDoors(ctx, game, time);
    game.drawExtras?.(ctx, this, time); // solo chambers draw their bolt switches
    this.drawButtons(ctx, game);
    if (game.mode === 'coop') {
      for (const [x, y, ny] of game.def.marks || []) {
        if (!game.portalList.some(p => p.y === y * TILE && Math.abs(p.x - x * TILE) <= PORTAL_LEN / 2)) {
          this.arrow(ctx, x * TILE, y * TILE + ny * 9, 0, -ny, '#ffe27a');
        }
      }
      for (const p of game.portalList) {
        if (!p.link) continue;
        const d = 22 + 5 * Math.sin(time * 5);
        this.arrow(ctx, p.x + p.nx * d, p.y + p.ny * d, p.nx, p.ny, p.color);
      }
    }
    for (const c of game.closing) this.drawPortal(ctx, c, time, false, 1 - c.t / 0.3);
    for (const p of game.portalList) this.drawPortal(ctx, p, time, !!p.link, Math.min(1, (time - p.born) / 0.25));
    for (const c of game.cubes) this.drawCube(ctx, c, time);
    for (const b of game.bolts) this.drawBolt(ctx, b);
    for (const p of game.players) this.drawPlayer(ctx, game, p, time);
    game.particles.draw(ctx, this.paint);
    this.drawBeams(ctx, game);
    const me = game.players[game.localIdx];
    if (showAim && me && me.alive && !me.bot) this.drawAim(ctx, game, me, time);
    this.paint?.finish(ctx);
    ctx.restore();
    if (hud) this.drawHud(ctx, game, time);
  }

  drawMotes(ctx, time) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const y = (m.y - time * m.v + WORLD_H * 10) % WORLD_H;
      const x = m.x + Math.sin(time * 0.5 + m.p) * 14;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(time * 2 + m.p);
      ctx.fillStyle = '#7fb6ff';
      ctx.fillRect(x, y, m.s, m.s);
    }
    ctx.restore();
  }

  drawGoals(ctx, game, time) {
    if (!game.lv.goals.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.55 + 0.25 * Math.sin(time * 3);
    for (const g of game.lv.goals) {
      const x = g.tx * TILE, y = g.ty * TILE;
      const grad = ctx.createLinearGradient(0, y + TILE, 0, y);
      grad.addColorStop(0, hexA('#ffd35a', 0.32 * pulse));
      grad.addColorStop(1, hexA('#ffd35a', 0.08 * pulse));
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, TILE, TILE);
      this.paint?.glaze(ctx, x, y, TILE, TILE);
    }
    // a frame around the exit zone
    const xs = game.lv.goals.map((g) => g.tx), ys = game.lv.goals.map((g) => g.ty);
    const x0 = Math.min(...xs) * TILE, x1 = (Math.max(...xs) + 1) * TILE, y0 = Math.min(...ys) * TILE, y1 = (Math.max(...ys) + 1) * TILE;
    ctx.strokeStyle = hexA('#ffe27a', 0.5 + 0.3 * pulse);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -time * 20;
    ctx.strokeRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe27a';
    ctx.font = '700 11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', (x0 + x1) / 2, y0 - 6);
    if (game.goalT > 0) {
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc((x0 + x1) / 2, (y0 + y1) / 2, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, game.goalT / 0.8));
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHazards(ctx, game, time) {
    const w = game.world;
    for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
      if (w.tile(tx, ty) !== T.HAZARD) continue;
      const x = tx * TILE, y = ty * TILE;
      const surface = w.tile(tx, ty - 1) !== T.HAZARD;
      const grad = ctx.createLinearGradient(0, y, 0, y + TILE);
      grad.addColorStop(0, surface ? (this.paint ? '#79edab' : '#3dff9e') : '#0f6b48');
      grad.addColorStop(1, '#073b2a');
      ctx.fillStyle = grad;
      if (surface) {
        ctx.beginPath();
        ctx.moveTo(x, y + TILE);
        for (let k = 0; k <= 8; k++) {
          const px = x + (k / 8) * TILE;
          ctx.lineTo(px, y + 6 + Math.sin(time * 3 + px * 0.08) * 2.5 + Math.sin(time * 5.3 + px * 0.21) * 1.2);
        }
        ctx.lineTo(x + TILE, y + TILE);
        ctx.closePath();
        ctx.fill();
        if (this.paint) {
          ctx.strokeStyle = '#245758';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#2bff8a', x + 16, y + 6, 26, 0.35 + 0.1 * Math.sin(time * 4 + tx), this.paint);
        ctx.restore();
      } else ctx.fillRect(x, y, TILE, TILE);
      this.paint?.glaze(ctx, x, y + (surface ? 10 : 0), TILE, surface ? TILE - 10 : TILE);
      const bub = (Math.sin(tx * 12.9898 + ty * 78.233) * 43758.5453) % 1;
      const by = y + TILE - ((time * 18 + Math.abs(bub) * 40) % TILE);
      ctx.fillStyle = 'rgba(180,255,210,0.35)';
      ctx.fillRect(x + 6 + Math.abs(bub) * 18, by, 2, 2);
    }
  }

  drawPads(ctx, game, time) {
    const w = game.world;
    ctx.save();
    for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
      if (w.tile(tx, ty) !== T.PAD) continue;
      const x = tx * TILE, y = ty * TILE;
      ctx.fillStyle = '#10333d';
      this.box(ctx, x + 3, y, TILE - 6, 6);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        const ph = (time * 1.6 + k / 3) % 1;
        ctx.strokeStyle = hexA('#7dfcff', 1 - ph);
        ctx.lineWidth = 2;
        const cy = y - ph * 26;
        ctx.beginPath(); ctx.moveTo(x + 8, cy + 4); ctx.lineTo(x + 16, cy - 2); ctx.lineTo(x + 24, cy + 4); ctx.stroke();
      }
      drawGlow(ctx, '#7dfcff', x + 16, y + 2, 22, 0.5, this.paint);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  drawDoors(ctx, game) {
    const w = game.world;
    for (const d of game.lv.doors) {
      const a = w.doorAnim[d.key];
      const x = d.tx * TILE, y = d.ty * TILE;
      const col = KEY_COLOR[d.key] || '#fff';
      ctx.fillStyle = '#1b2130';
      ctx.fillRect(x, y, 4, TILE); ctx.fillRect(x + TILE - 4, y, 4, TILE);
      const h = TILE * (1 - a);
      if (h > 0.5) {
        ctx.fillStyle = '#2b3245';
        this.box(ctx, x + 4, y, TILE - 8, h, 0, TILE);
        ctx.save();
        ctx.beginPath(); ctx.rect(x + 4, y, TILE - 8, h); ctx.clip();
        ctx.fillStyle = hexA(col, 0.65);
        for (let k = -TILE; k < TILE * 2; k += 12) { ctx.beginPath(); ctx.moveTo(x + k, y); ctx.lineTo(x + k + 6, y); ctx.lineTo(x + k + 6 - TILE, y + TILE); ctx.lineTo(x + k - TILE, y + TILE); ctx.fill(); }
        ctx.restore();
        ctx.fillStyle = col;
        ctx.fillRect(x + 4, y + h - 2, TILE - 8, 2);
      } else {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = hexA(col, 0.08);
        ctx.fillRect(x + 4, y, TILE - 8, TILE);
        ctx.restore();
      }
      if (w.tile(d.tx, d.ty - 1) !== T.DOOR) {
        ctx.fillStyle = col;
        ctx.font = '700 10px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(d.key, x + 16, y - 4);
      }
    }
  }

  drawButtons(ctx, game) {
    game.lv.buttons.forEach((b, i) => {
      const on = game.buttonState[i];
      const col = KEY_COLOR[b.key] || '#fff';
      const x = b.tx * TILE, y = (b.ty + 1) * TILE;
      ctx.fillStyle = '#20283a';
      this.box(ctx, x + 1, y - 5, TILE - 2, 5);
      ctx.fillStyle = on ? col : hexA(col, 0.55);
      this.box(ctx, x + 4, y - (on ? 7 : 10), TILE - 8, on ? 3 : 5);
      if (on) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, col, x + 16, y - 6, 28, 0.8, this.paint);
        ctx.restore();
      }
      ctx.fillStyle = col;
      ctx.font = '700 9px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.key.toLowerCase(), x + 16, y - 14);
    });
  }

  drawPortal(ctx, p, time, linked, open) {
    const color = this.paint ? pigment(p.color) : p.color;
    if (open <= 0) return;
    const e = open < 1 ? 1 + 2.2 * Math.pow(open - 1, 3) + 1.2 * Math.pow(open - 1, 2) : 1; // ease-out-back
    const vert = p.nx !== 0;
    const half = (PORTAL_LEN / 2) * e;
    const depth = 7;
    // A rift that had to slide to fit its strip eases from the hit point to its centre (~0.12 s).
    const k = p.slide ? Math.max(0, 1 - (time - p.born) / 0.12) ** 2 : 0;
    const off = p.slide * k || 0;
    const cx = p.x + p.nx * 4 + (vert ? 0 : off), cy = p.y + p.ny * 4 + (vert ? off : 0);
    ctx.save();
    ctx.translate(cx, cy);
    if (!vert) ctx.rotate(Math.PI / 2);
    // here the portal's long axis is local Y and its normal is local +/-X
    ctx.globalCompositeOperation = 'lighter';
    ctx.save();
    ctx.scale(0.55, 1.5);
    drawGlow(ctx, color, 0, 0, half * 1.1, linked ? 0.9 : 0.5, this.paint);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    // inner well
    ctx.beginPath();
    ctx.ellipse(0, 0, depth, half, 0, 0, Math.PI * 2);
    if (linked) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, half);
      g.addColorStop(0, '#02030a');
      g.addColorStop(0.65, hexA(color, 0.35));
      g.addColorStop(1, hexA(color, 0.9));
      ctx.fillStyle = g;
    } else ctx.fillStyle = hexA(color, 0.35);
    ctx.fill();
    // swirl
    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = hexA(color, linked ? 0.7 : 0.3);
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const ph = (time * (linked ? 1.4 : 0.5) + k / 4) % 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, depth * (1 - ph), half * (1 - ph), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    if (this.paint) {
      ctx.globalCompositeOperation = 'source-over';
      blit(ctx, this.painted.rift(color), 0, 0, e);
    }
    // Keep the rift pigment visible against pale panels.
    ctx.globalCompositeOperation = this.paint ? 'source-over' : 'lighter';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    if (this.paint) this.paint.rim(ctx, depth, half);
    else { ctx.beginPath(); ctx.ellipse(0, 0, depth, half, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = linked ? 0.85 : 0.45;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(0, 0, depth, half, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    // orbiting sparks
    for (let k = 0; k < 3; k++) {
      const a = time * 4 + (k * Math.PI * 2) / 3;
      drawGlow(ctx, color, Math.cos(a) * depth, Math.sin(a) * half, 6, 0.9, this.paint);
    }
    ctx.restore();
  }

  drawCube(ctx, c, time) {
    if (this.paint) return this.drawPaintedCube(ctx, c, time);
    const b = c.body;
    const s = b.w;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (c.spawnT > 0) ctx.globalAlpha = 1 - c.spawnT / 0.6;
    ctx.fillStyle = '#3a4357';
    this.box(ctx, -s / 2, -s / 2, s, s);
    ctx.fillStyle = '#9aa6bd';
    ctx.fillRect(-s / 2, -s / 2, s, 3); ctx.fillRect(-s / 2, -s / 2, 3, s);
    ctx.fillStyle = '#1c2230';
    ctx.fillRect(-s / 2, s / 2 - 3, s, 3); ctx.fillRect(s / 2 - 3, -s / 2, 3, s);
    ctx.strokeStyle = '#9fffe0';
    ctx.lineWidth = 2;
    ctx.save();
    ctx.rotate(Math.PI / 4 + Math.sin(time * 2 + c.i) * 0.1);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '#9fffe0', 0, 0, 16, c.heldBy >= 0 ? 0.9 : 0.55, this.paint);
    ctx.restore();
  }

  drawBolt(ctx, bolt) {
    if (this.paint) return this.drawPaintedBolt(ctx, bolt);
    const color = this.paint ? pigment(bolt.color) : bolt.color;
    const b = bolt.body;
    ctx.save();
    ctx.globalCompositeOperation = this.paint ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    const t = bolt.trail;
    for (let i = 1; i < t.length; i++) {
      ctx.strokeStyle = hexA(color, (i / t.length) * 0.6);
      ctx.lineWidth = (i / t.length) * 6;
      ctx.beginPath(); ctx.moveTo(t[i - 1].x, t[i - 1].y); ctx.lineTo(t[i].x, t[i].y); ctx.stroke();
    }
    if (t.length) { ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(t[t.length - 1].x, t[t.length - 1].y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    drawGlow(ctx, color, b.x, b.y, 18, 1, this.paint);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, game, p, time) {
    if (this.paint) return this.drawPaintedPlayer(ctx, game, p, time);
    const st = p.style;
    const main = this.paint ? pigment(st.main) : st.main;
    if (!p.alive) return;
    const b = p.body;
    // afterimages
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const tr of p.trail) {
      ctx.globalAlpha = (1 - tr.t / 0.18) * 0.35;
      ctx.fillStyle = main;
      this.box(ctx, tr.x - b.w / 2, tr.y - b.h / 2, b.w, b.h);
    }
    ctx.restore();

    const blink = p.invuln > 0 && Math.floor(time * 16) % 2 === 0;
    ctx.save();
    ctx.translate(b.x, b.y + b.h / 2);
    const sq = p.squash;
    ctx.scale(1 + sq, 1 - sq);
    if (blink) ctx.globalAlpha = 0.4;
    if (p.spawnFx > 0) ctx.globalAlpha *= 1 - p.spawnFx / 0.6;
    const f = p.facing;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, main, 0, -20, 34, 0.22, this.paint);
    ctx.globalCompositeOperation = 'source-over';

    // legs
    const moving = b.onGround && Math.abs(b.vx) > 25;
    const ph = moving ? Math.sin(p.run) : 0;
    ctx.strokeStyle = '#141a27';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    const legY = -14;
    const l1 = b.onGround ? ph * 7 : -4 * f, l2 = b.onGround ? -ph * 7 : 5 * f;
    const lift = b.onGround ? 0 : 4;
    ctx.beginPath(); ctx.moveTo(-3, legY); ctx.lineTo(-3 + l1, -2 - lift); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, legY); ctx.lineTo(3 + l2, -2 - (b.onGround ? 0 : 1)); ctx.stroke();
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-3 + l1 - 2, -2 - lift); ctx.lineTo(-3 + l1 + 3, -2 - lift); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3 + l2 - 2, -2); ctx.lineTo(3 + l2 + 3, -2); ctx.stroke();

    // pack
    ctx.fillStyle = '#2a3348';
    this.box(ctx, -f * 13 - 4, -30, 8, 13, 2);
    ctx.fillStyle = st.portals[p.lastSlot];
    ctx.fillRect(-f * 13 - 1, -27, 2, 7);

    // torso
    ctx.fillStyle = p.hurtT > 0 ? '#ffffff' : '#1d2436';
    this.box(ctx, -9, -31, 18, 19, 5);
    ctx.strokeStyle = main;
    ctx.lineWidth = 1.5;
    roundRect(ctx, -9, -31, 18, 19, 5); ctx.stroke();
    ctx.fillStyle = main;
    ctx.fillRect(-6, -21, 12, 2);

    // head + visor
    ctx.fillStyle = p.hurtT > 0 ? '#ffffff' : '#262f45';
    this.box(ctx, -8, -44, 16, 14, 5);
    ctx.fillStyle = main;
    this.box(ctx, f > 0 ? -1 : -8, -40, 9, 5, 2);
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, main, f * 3, -38, 10, 0.8, this.paint);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // arm + rift gun (unscaled, follows the aim)
    const ox = b.x + f * 5, oy = b.y - 6;
    const ang = Math.atan2(p.aimY - oy, p.aimX - ox);
    ctx.save();
    if (blink) ctx.globalAlpha = 0.4;
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    ctx.fillStyle = '#c7d3e6';
    this.box(ctx, 0, -3.5, 16, 7, 2);
    ctx.fillStyle = '#3a4560';
    ctx.fillRect(4, -2, 6, 4);
    const tipCol = game.mode === 'battle' ? main : st.portals[p.lastSlot];
    ctx.fillStyle = tipCol;
    ctx.fillRect(14, -2.5, 4, 5);
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, tipCol, 18, 0, 9, 0.9, this.paint);
    ctx.restore();

    // name + hp
    if (game.net || game.mode === 'battle') {
      ctx.save();
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = hexA(main, 0.9);
      ctx.fillText(p.name, b.x, b.y - b.h / 2 - 16);
      if (game.mode === 'battle') {
        for (let i = 0; i < MAX_HP; i++) {
          ctx.fillStyle = i < p.hp ? main : 'rgba(255,255,255,0.15)';
          ctx.fillRect(b.x - 13 + i * 9, b.y - b.h / 2 - 12, 7, 3);
        }
      }
      ctx.restore();
    }
  }

  // ---------- watercolor characters (pre-painted sprites, blitted) ----------
  get painted() {
    return (this.sprites ??= new PaintedSprites(this.paint.wash));
  }

  drawPaintedPlayer(ctx, game, p, time) {
    if (!p.alive) return;
    const st = p.style, b = p.body, f = p.facing, sp = this.painted;
    const main = pigment(st.main), variant = this.paint.phase;
    // Wash-like motion: afterimages and a smear of pigment trailing a fast body.
    const ghost = sp.ghost(main);
    for (const tr of p.trail) {
      ctx.globalAlpha = (1 - tr.t / 0.18) * 0.4;
      blit(ctx, ghost, tr.x, tr.y);
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 380) {
      const k = Math.min(1, (speed - 380) / 600);
      ctx.globalAlpha = 0.22 * k;
      blit(ctx, ghost, b.x - b.vx * 0.03, b.y - b.vy * 0.03);
      drawGlow(ctx, main, b.x - b.vx * 0.05, b.y - b.vy * 0.05, 22, 0.35 * k, this.paint);
    }
    ctx.globalAlpha = 1;

    const blink = p.invuln > 0 && Math.floor(time * 16) % 2 === 0;
    const alpha = (blink ? 0.4 : 1) * (p.spawnFx > 0 ? 1 - p.spawnFx / 0.6 : 1);
    ctx.save();
    ctx.translate(b.x, b.y + b.h / 2);
    ctx.scale(1 + p.squash, 1 - p.squash);
    drawGlow(ctx, main, 0, -20, 34, 0.22 * alpha, this.paint);
    ctx.globalAlpha = alpha;
    const moving = b.onGround && Math.abs(b.vx) > 25;
    blit(ctx, sp.legs(main, f, legPose(b.onGround, moving ? Math.sin(p.run) : 0)));
    const hurt = p.hurtT > 0;
    blit(ctx, sp.body(main, st.dark, f, hurt, pigment(st.portals[p.lastSlot]), variant));
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, main, f * 3, -38, 10, 0.55 * alpha, this.paint);
    ctx.restore();

    // arm + rift gun (unscaled, follows the aim)
    const ox = b.x + f * 5, oy = b.y - 6;
    const tipCol = pigment(game.mode === 'battle' ? st.main : st.portals[p.lastSlot]);
    ctx.save();
    ctx.globalAlpha = blink ? 0.4 : 1;
    ctx.translate(ox, oy);
    ctx.rotate(Math.atan2(p.aimY - oy, p.aimX - ox));
    blit(ctx, sp.gun(tipCol, variant));
    drawGlow(ctx, tipCol, 18, 0, 9, 0.75, this.paint);
    ctx.restore();

    if (game.net || game.mode === 'battle') {
      ctx.save();
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = hexA(main, 0.9);
      ctx.fillText(p.name, b.x, b.y - b.h / 2 - 16);
      if (game.mode === 'battle') {
        for (let i = 0; i < MAX_HP; i++) {
          ctx.fillStyle = i < p.hp ? main : 'rgba(255,255,255,0.15)';
          ctx.fillRect(b.x - 13 + i * 9, b.y - b.h / 2 - 12, 7, 3);
        }
      }
      ctx.restore();
    }
  }

  drawPaintedBolt(ctx, bolt) {
    const color = pigment(bolt.color), b = bolt.body, t = bolt.trail, sp = this.painted;
    const drop = sp.drop(color);
    for (let i = 0; i < t.length; i++) {
      const k = (i + 1) / t.length;
      ctx.globalAlpha = k * 0.65;
      blit(ctx, drop, t[i].x, t[i].y, 0.5 + k * 0.8);
    }
    ctx.globalAlpha = 1;
    drawGlow(ctx, color, b.x, b.y, 18, 0.8, this.paint);
    blit(ctx, sp.bolt(color), b.x, b.y);
  }

  drawPaintedCube(ctx, c, time) {
    const b = c.body, sp = this.painted;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (c.spawnT > 0) ctx.globalAlpha = 1 - c.spawnT / 0.6;
    const alpha = ctx.globalAlpha;
    blit(ctx, sp.cube(b.w, this.paint.phase));
    // A pigment stain rather than added light, under the mark, so the diamond stays legible.
    drawGlow(ctx, '#9fffe0', 0, 0, 16, (c.heldBy >= 0 ? 0.45 : 0.25) * alpha, this.paint);
    ctx.globalAlpha = alpha;
    ctx.rotate(Math.PI / 4 + Math.sin(time * 2 + c.i) * 0.1);
    blit(ctx, sp.mark());
    ctx.restore();
  }

  drawBeams(ctx, game) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of game.beams) {
      const f = 1 - b.t / 0.25;
      ctx.strokeStyle = hexA(b.color, f * 0.8);
      ctx.lineWidth = 3 * f + 1;
      ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
      ctx.strokeStyle = hexA('#ffffff', f * 0.7);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
      drawGlow(ctx, b.color, b.x1, b.y1, 24 * f + 6, f, this.paint);
    }
    ctx.restore();
  }

  arrow(ctx, x, y, nx, ny, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ny, nx));
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 0); ctx.lineTo(9, 0);
    ctx.moveTo(1, -8); ctx.lineTo(9, 0); ctx.lineTo(1, 8);
    ctx.lineWidth = 7; ctx.strokeStyle = '#142034'; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.stroke();
    ctx.restore();
  }

  drawPlacement(ctx, game, me, hit) {
    const spots = [0, 1].map(slot => game.portalSpot(me, slot, hit));
    const [a, b] = spots;
    const shared = a && b && a.x === b.x && a.y === b.y;
    for (const [slot, spot] of spots.entries()) {
      if (!spot || (slot && shared)) continue;
      ctx.save();
      ctx.translate(spot.x + spot.nx * 4, spot.y + spot.ny * 4);
      ctx.rotate(Math.atan2(spot.ny, spot.nx));
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, PORTAL_LEN / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
      ctx.strokeStyle = '#142034'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = shared ? '#fff' : me.style.portals[slot];
      ctx.setLineDash([7, 3]); ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    if (!a && !b && !hit.miss) {
      ctx.beginPath(); ctx.arc(hit.x, hit.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#491526'; ctx.fill();
      ctx.strokeStyle = '#ff7885'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hit.x - 5, hit.y - 5); ctx.lineTo(hit.x + 5, hit.y + 5);
      ctx.moveTo(hit.x + 5, hit.y - 5); ctx.lineTo(hit.x - 5, hit.y + 5);
      ctx.stroke();
    }
  }

  drawAim(ctx, game, me, time) {
    const o = game.gunOrigin(me);
    const dx = me.aimX - o.x, dy = me.aimY - o.y;
    if (Math.hypot(dx, dy) < 4) return;
    const coop = game.mode === 'coop';
    const hit = coop ? game.portalRay(me).hit : raycast(game.world, o.x, o.y, dx, dy);
    if (!hit) return;
    const others = game.portalList;
    const spot = !coop && findPortalSpot(game.world, hit, others.filter((q) => q.owner !== me.idx)) ;
    ctx.save();
    ctx.setLineDash([3, 7]);
    ctx.lineDashOffset = -time * 30;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(hit.x, hit.y); ctx.stroke();
    ctx.setLineDash([]);
    if (coop) {
      this.drawPlacement(ctx, game, me, hit);
    } else if (spot) {
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      const t1x = -spot.ny * PORTAL_LEN / 2, t1y = spot.nx * PORTAL_LEN / 2;
      ctx.beginPath();
      ctx.moveTo(spot.x - t1x + spot.nx * 3, spot.y - t1y + spot.ny * 3);
      ctx.lineTo(spot.x + t1x + spot.nx * 3, spot.y + t1y + spot.ny * 3);
      ctx.stroke();
    } else if (!hit.miss) {
      ctx.strokeStyle = 'rgba(255,90,110,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hit.x - 4, hit.y - 4); ctx.lineTo(hit.x + 4, hit.y + 4);
      ctx.moveTo(hit.x + 4, hit.y - 4); ctx.lineTo(hit.x - 4, hit.y + 4);
      ctx.stroke();
    }
    // reticle: left half = rift A (LMB), right half = rift B (RMB)
    const [ca, cb] = me.style.portals;
    const rx = me.aimX, ry = me.aimY;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ca;
    ctx.beginPath(); ctx.arc(rx, ry, 10, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
    ctx.strokeStyle = cb;
    ctx.beginPath(); ctx.arc(rx, ry, 10, -Math.PI * 0.4, Math.PI * 0.4); ctx.stroke();
    ctx.fillStyle = game.portals[me.idx][0] ? ca : 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(rx - 15, ry, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = game.portals[me.idx][1] ? cb : 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(rx + 15, ry, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(rx - 1, ry - 1, 2, 2);
    ctx.restore();
  }

  drawHud(ctx, game, time) {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    if (game.mode === 'battle') {
      for (const p of game.players) {
        const left = p.idx === 0;
        const x = left ? 24 : WORLD_W - 24;
        ctx.textAlign = left ? 'left' : 'right';
        ctx.font = '800 15px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = p.style.main;
        ctx.shadowColor = p.style.main; ctx.shadowBlur = this.paint ? 0 : 10;
        ctx.fillText(p.name.toUpperCase() + (p.idx === game.localIdx && game.net ? '  (YOU)' : ''), x, 30);
        ctx.shadowBlur = 0;
        for (let i = 0; i < WIN_SCORE; i++) {
          const px = left ? x + i * 18 : x - i * 18 - 12;
          ctx.fillStyle = i < game.scores[p.idx] ? p.style.main : 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.moveTo(px + 6, 38); ctx.lineTo(px + 12, 44); ctx.lineTo(px + 6, 50); ctx.lineTo(px, 44); ctx.closePath();
          ctx.fill();
        }
      }
      ctx.textAlign = 'center';
      ctx.font = '700 11px ui-monospace, Menlo, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText(`${game.lv.name} · FIRST TO ${WIN_SCORE}`, WORLD_W / 2, 26);
    } else {
      ctx.textAlign = 'center';
      ctx.font = '800 14px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#ffe27a';
      ctx.fillText(game.lv.name, WORLD_W / 2, 28);
      ctx.font = '600 11px ui-monospace, Menlo, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(`${formatTime(game.time)}   ·   deaths ${game.deaths}`, WORLD_W / 2, 44);
    }

    // red edge flash when the local player is hit
    if (game.hurtFlash > 0) {
      const v = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.35, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.7);
      v.addColorStop(0, 'rgba(255,40,70,0)');
      v.addColorStop(1, `rgba(255,40,70,${(game.hurtFlash / 0.35) * 0.45})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // co-op: keep the chamber hint on screen after its banner fades
    if (game.mode === 'coop' && game.lv.hint && game.time > 5 && game.state === 'play') {
      ctx.textAlign = 'center';
      ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,226,122,0.55)';
      ctx.fillText(game.lv.hint, WORLD_W / 2, WORLD_H - 12);
    }

    // kill feed
    ctx.textAlign = 'left';
    ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
    game.feed.forEach((f, i) => {
      ctx.globalAlpha = Math.min(1, (5 - f.t) / 0.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 24, WORLD_H - 24 - (game.feed.length - 1 - i) * 18);
    });
    ctx.globalAlpha = 1;

    if (game.ping != null) {
      ctx.textAlign = 'right';
      ctx.font = '600 11px ui-monospace, Menlo, monospace';
      ctx.fillStyle = game.ping < 90 ? '#6dff9e' : game.ping < 180 ? '#ffd35a' : '#ff5a6e';
      ctx.fillText(`${Math.round(game.ping)} ms`, WORLD_W - 20, WORLD_H - 18);
    }

    // respawn timer for the local player
    const me = game.players[game.localIdx];
    if (me && !me.alive && !me.bot && game.state !== 'over') {
      ctx.textAlign = 'center';
      ctx.font = '700 14px ui-monospace, Menlo, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(`RECONSTITUTING ${Math.max(0, me.respawnT).toFixed(1)}`, WORLD_W / 2, WORLD_H / 2 + 80);
    }

    // countdown digits
    if (game.state === 'countdown' && game.countdown <= 3) {
      const c = Math.ceil(game.countdown);
      const fr = game.countdown - Math.floor(game.countdown);
      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(90 + fr * 40)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + fr * 0.7})`;
      ctx.shadowColor = '#7fd8ff'; ctx.shadowBlur = this.paint ? 0 : 30;
      ctx.fillText(String(c), WORLD_W / 2, WORLD_H / 2 + 30);
      ctx.shadowBlur = 0;
    }

    // banners
    for (const b of game.banners) {
      const inT = Math.min(1, b.t / 0.25);
      const outT = Math.min(1, (b.dur - b.t) / 0.4);
      const a = Math.min(inT, outT);
      if (a <= 0) continue;
      const big = b.text.length < 10 && !b.sub;
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      const y = big ? WORLD_H / 2 : WORLD_H * 0.36;
      ctx.font = `900 ${big ? 84 : 48}px ui-sans-serif, system-ui, sans-serif`;
      ctx.save();
      ctx.translate(WORLD_W / 2, y);
      const s = 0.85 + 0.15 * easeOut(inT);
      ctx.scale(s, s);
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color; ctx.shadowBlur = this.paint ? 0 : 28;
      ctx.fillText(b.text, 0, 0);
      ctx.shadowBlur = 0;
      if (b.sub) {
        ctx.font = '600 16px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        wrapText(ctx, b.sub, 0, 36, 720, 22);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const formatTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;
export { PLAYER_STYLE };
