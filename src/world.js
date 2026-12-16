import { TILE, COLS, ROWS, T, PHYS, COOP, PLAYER_W, PORTAL_LEN } from './constants.js';

export class World {
  constructor(lv) {
    this.lv = lv;
    this.doorOpen = {};
    this.doorAnim = {};
    for (const d of lv.doors) { this.doorOpen[d.key] = false; this.doorAnim[d.key] = 0; }
  }
  tile(tx, ty) {
    if (tx < 0 || tx >= COLS || ty < 0) return T.METAL;
    if (ty >= ROWS) return T.EMPTY;
    return this.lv.grid[ty * COLS + tx];
  }
  keyAt(tx, ty) { return this.lv.key[ty * COLS + tx]; }
  solidAt(tx, ty) {
    const t = this.tile(tx, ty);
    if (t === T.PANEL || t === T.METAL || t === T.PAD || t === T.SWITCH) return true;
    if (t === T.DOOR) return !this.doorOpen[this.keyAt(tx, ty)];
    return false;
  }
  // Air that a portal can open into: never a door cell (doors can close).
  clearCell(tx, ty) {
    const t = this.tile(tx, ty);
    return t === T.EMPTY || t === T.BUTTON || t === T.GOAL || t === T.HAZARD;
  }
  overlapsType(x, y, w, h, type, inset = 0) {
    const x0 = Math.floor((x - w / 2) / TILE), x1 = Math.floor((x + w / 2 - 1e-3) / TILE);
    const y0 = Math.floor((y - h / 2) / TILE), y1 = Math.floor((y + h / 2 - 1e-3) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (this.tile(tx, ty) !== type) continue;
      if (inset) {
        const top = ty * TILE + inset;
        if (y + h / 2 <= top) continue;
      }
      return { tx, ty };
    }
    return null;
  }
  boxOverlapsSolid(x, y, w, h) {
    const x0 = Math.floor((x - w / 2) / TILE), x1 = Math.floor((x + w / 2 - 1e-3) / TILE);
    const y0 = Math.floor((y - h / 2) / TILE), y1 = Math.floor((y + h / 2 - 1e-3) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.solidAt(tx, ty)) return true;
    return false;
  }
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function teleport(b, pin, pout) {
  const tinx = -pin.ny, tiny = pin.nx;
  const toutx = -pout.ny, touty = pout.nx;
  const vn = -(b.vx * pin.nx + b.vy * pin.ny);
  const vt = b.vx * tinx + b.vy * tiny;
  const outN = Math.max(vn, PHYS.portalExitMin);
  b.vx = outN * pout.nx - vt * toutx;
  b.vy = outN * pout.ny - vt * touty;
  const s = (b.x - pin.x) * tinx + (b.y - pin.y) * tiny;
  const halfAlong = Math.abs(toutx) * b.w / 2 + Math.abs(touty) * b.h / 2;
  const maxS = Math.max(0, PORTAL_LEN / 2 - halfAlong);
  const so = clamp(-s, -maxS, maxS);
  const halfN = Math.abs(pout.nx) * b.w / 2 + Math.abs(pout.ny) * b.h / 2;
  b.x = pout.x + toutx * so + pout.nx * (halfN + 0.5);
  b.y = pout.y + touty * so + pout.ny * (halfN + 0.5);
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > PHYS.maxSpeed) { b.vx *= PHYS.maxSpeed / sp; b.vy *= PHYS.maxSpeed / sp; }
  b.tp = (b.tp || 0) + 1;
}

function axisMove(b, isX, d, world, portals, res) {
  if (d === 0) return false;
  const half = isX ? b.w / 2 : b.h / 2;
  const halfO = isX ? b.h / 2 : b.w / 2;
  const pos = isX ? b.x : b.y;
  const other = isX ? b.y : b.x;
  const dir = d > 0 ? 1 : -1;
  const oldLead = pos + dir * half;
  const newLead = oldLead + d;

  for (const p of portals) {
    if (!p || !p.link) continue;
    const pn = isX ? p.nx : p.ny;
    if (pn !== -dir) continue;
    const f = isX ? p.x : p.y;
    const crossing = dir > 0 ? oldLead <= f + 0.5 && newLead > f : oldLead >= f - 0.5 && newLead < f;
    if (!crossing) continue;
    const along = isX ? p.y : p.x;
    const assist = world.lv.mode === 'coop' && b.w === PLAYER_W;
    if (assist && b.exitTime > 0 && b.exitPortal === p) continue;
    if (Math.abs(other - along) <= PORTAL_LEN / 2 - halfO + (assist ? COOP.entrySlack : 3)) {
      res.tp.push({ from: p, to: p.link, x: b.x, y: b.y });
      // Center at the crossing only. Leave both velocity components alone.
      if (assist) {
        if (isX) b.y = along; else b.x = along;
        b.exitPortal = p.link;
        b.exitTime = COOP.exitGrace;
      }
      teleport(b, p, p.link);
      return true;
    }
  }

  let np = pos + d;
  const o0 = Math.floor((other - halfO) / TILE);
  const o1 = Math.floor((other + halfO - 1e-3) / TILE);
  const leadT = Math.floor((dir > 0 ? np + half - 1e-3 : np - half) / TILE);
  for (let o = o0; o <= o1; o++) {
    const tx = isX ? leadT : o, ty = isX ? o : leadT;
    if (!world.solidAt(tx, ty)) continue;
    np = dir > 0 ? leadT * TILE - half : (leadT + 1) * TILE + half;
    if (isX) { res.hitX = dir; res.impact = Math.max(res.impact, Math.abs(b.vx)); b.vx = 0; }
    else {
      if (dir > 0) {
        b.onGround = true;
        res.landSpeed = Math.max(res.landSpeed, b.vy);
        if (world.tile(tx, ty) === T.PAD) res.pad = true;
      }
      res.hitY = dir;
      res.impact = Math.max(res.impact, Math.abs(b.vy));
      b.vy = 0;
    }
    res.hit = true;
    break;
  }
  if (isX) b.x = np; else b.y = np;
  return false;
}

// Moves a body through the grid, crossing linked portals. Substeps keep each move under 6px.
export function moveBody(b, dt, world, portals, stopOnHit = false) {
  const res = { hit: false, hitX: 0, hitY: 0, pad: false, tp: [], landSpeed: 0, impact: 0 };
  if (b.exitTime > 0) {
    b.exitTime -= dt;
    if (b.exitTime <= 0) b.exitPortal = null;
  }
  b.onGround = false;
  let remaining = dt;
  let guard = 0;
  while (remaining > 1e-7 && guard++ < 80) {
    const sp = Math.max(Math.abs(b.vx), Math.abs(b.vy));
    const step = sp > 0 ? Math.min(remaining, 6 / sp) : remaining;
    remaining -= step;
    if (axisMove(b, true, b.vx * step, world, portals, res)) continue;
    if (res.hit && stopOnHit) return res;
    if (axisMove(b, false, b.vy * step, world, portals, res)) continue;
    if (res.hit && stopOnHit) return res;
  }
  return res;
}

export function raycast(world, x0, y0, dx, dy, maxDist = 2600) {
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  let tx = Math.floor(x0 / TILE), ty = Math.floor(y0 / TILE);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(TILE / dx) : Infinity;
  const tdy = dy !== 0 ? Math.abs(TILE / dy) : Infinity;
  let tmx = dx !== 0 ? (dx > 0 ? (tx + 1) * TILE - x0 : x0 - tx * TILE) / Math.abs(dx) : Infinity;
  let tmy = dy !== 0 ? (dy > 0 ? (ty + 1) * TILE - y0 : y0 - ty * TILE) / Math.abs(dy) : Infinity;
  let t = 0, nx = 0, ny = 0;
  for (let i = 0; i < 300; i++) {
    if (tmx < tmy) { t = tmx; tmx += tdx; tx += stepX; nx = -stepX; ny = 0; }
    else { t = tmy; tmy += tdy; ty += stepY; nx = 0; ny = -stepY; }
    if (t > maxDist || ty >= ROWS + 2) return { x: x0 + dx * t, y: y0 + dy * t, tx, ty, nx, ny, t, tile: -1, miss: true };
    if (world.solidAt(tx, ty)) return { x: x0 + dx * t, y: y0 + dy * t, tx, ty, nx, ny, t, tile: world.tile(tx, ty) };
  }
  return null;
}

export function portalsOverlap(a, b) {
  if (a.nx !== b.nx || a.ny !== b.ny) return false;
  if (a.nx !== 0) return a.x === b.x && Math.abs(a.y - b.y) < PORTAL_LEN;
  return a.y === b.y && Math.abs(a.x - b.x) < PORTAL_LEN;
}

// Opens a rift where the shot hits. The opening is centred on the hit point, then slid along the
// same face only as far as it must go to fit on its strip of panels and clear of other rifts. It
// never slides so far that it stops covering the point that was hit, so it never jumps to another
// spot. A hit on anything but a usable panel (metal, a door, a panel with no room in front) fizzles.
// Positions are whole pixels so both co-op peers hold exactly the same rift.
export function findPortalSpot(world, hit, others = []) {
  if (!hit || hit.miss || hit.tile !== T.PANEL) return null;
  const { tx, ty, nx, ny } = hit;
  const vert = nx !== 0;
  // Cell k along the struck face: a panel with two clear cells in front of it.
  const usable = (k) => {
    const ax = vert ? tx : k, ay = vert ? k : ty;
    return world.tile(ax, ay) === T.PANEL && world.clearCell(ax + nx, ay + ny) && world.clearCell(ax + 2 * nx, ay + 2 * ny);
  };
  const k0 = vert ? ty : tx;
  if (!usable(k0)) return null;
  let lo = k0, hi = k0;
  while (usable(lo - 1)) lo--;
  while (usable(hi + 1)) hi++;
  const half = PORTAL_LEN / 2;
  const face = vert ? (nx > 0 ? (tx + 1) * TILE : tx * TILE) : (ny > 0 ? (ty + 1) * TILE : ty * TILE);
  // Centres that fit on the strip, minus the stretches other rifts on this face rule out.
  let ranges = [[lo * TILE + half, (hi + 1) * TILE - half]];
  for (const q of others) {
    if (!q || q.nx !== nx || q.ny !== ny || (vert ? q.x : q.y) !== face) continue;
    const c = vert ? q.y : q.x;
    ranges = ranges.flatMap(([a, b]) => [[a, Math.min(b, c - PORTAL_LEN)], [Math.max(a, c + PORTAL_LEN), b]]);
  }
  const at = Math.round(vert ? hit.y : hit.x);
  let best = null;
  for (const [a, b] of ranges) {
    if (a > b) continue;
    const c = Math.min(b, Math.max(a, at));
    if (best === null || Math.abs(c - at) < Math.abs(best - at)) best = c;
  }
  if (best === null || Math.abs(best - at) > half) return null;
  return vert ? { x: face, y: best, nx, ny } : { x: best, y: face, nx, ny };
}
