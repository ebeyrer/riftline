import {
  TILE, T, PHYS, COOP, PLAYER_W, PLAYER_H, CUBE_S, BOLT_S, BOLT_SPEED, FIRE_COOLDOWN, MAX_HP,
  WIN_SCORE, RESPAWN_TIME, INVULN_TIME, PLAYER_STYLE, WORLD_H, PORTAL_LEN,
} from './constants.js';
import { parseLevel } from './levels.js';
import { World, moveBody, raycast, findPortalSpot } from './world.js';
import { Particles } from './fx.js';
import { sfx } from './audio.js';
import { Bot } from './bot.js';
import { cleanPeerMessage } from './peer-msg.js';

const NO_INPUT = { left: false, right: false, jump: false, jumpPressed: false, fire: false, portal0: false, portal1: false, grab: false, reset: false };
const approach = (v, target, d) => (v < target ? Math.min(v + d, target) : Math.max(v - d, target));
const r1 = (v) => Math.round(v * 10) / 10;
const boxHit = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

export class Game {
  /**
   * @param {object} o
   * @param {object} o.def      level definition
   * @param {number} o.localIdx which player this client controls (0 host, 1 guest)
   * @param {object|null} o.net  connection wrapper or null for offline
   * @param {boolean[]} o.bots  which slots are AI
   * @param {string[]} o.names
   * @param {object|null} o.input
   * @param {boolean} o.demo    attract mode (no sounds, no HUD prompts)
   */
  constructor({ def, localIdx = 0, net = null, bots = [false, false], names = ['P1', 'P2'], input = null, demo = false, round = 0, onEvent = () => {} }) {
    this.round = round;
    this.def = def;
    this.lv = parseLevel(def);
    this.world = new World(this.lv);
    this.mode = this.lv.mode;
    this.localIdx = localIdx;
    this.net = net;
    this.input = input;
    this.demo = demo;
    this.onEvent = onEvent;
    this.isHost = !net || localIdx === 0;
    this.time = 0;
    this.tick = 0;
    this.particles = new Particles();
    this.portals = [[null, null], [null, null]];
    this.portalList = [];
    this.closing = [];
    this.beams = [];
    this.bolts = [];
    this.boltSeq = 0;
    this.banners = [];
    this.feed = [];
    this.shake = 0;
    this.scores = [0, 0];
    this.deaths = 0;
    this.goalT = 0;
    this.slowmo = 0;
    this.hurtFlash = 0;
    this.winner = -1;
    this.releaseTime = {};
    this.buttonState = this.lv.buttons.map(() => false);
    this.cubes = this.lv.cubes.map((c, i) => ({ i, spawn: { ...c }, body: { x: c.x, y: c.y, w: CUBE_S, h: CUBE_S, vx: 0, vy: 0, onGround: false }, heldBy: -1, spawnT: 0 }));
    this.players = [0, 1].map((i) => this.makePlayer(i, names[i], bots[i]));
    this.ping = null;

    if (this.mode === 'battle') {
      this.state = 'countdown';
      this.countdown = demo ? 0 : 3.2;
      this.lastCount = 4;
      if (!demo) this.banner(this.lv.name, this.lv.hint, '#ffffff', 3.2);
    } else {
      this.state = 'play';
      this.banner(this.lv.name, this.lv.hint, '#ffe27a', 5);
    }
  }

  makePlayer(i, name, isBot) {
    const s = this.lv.spawns[i];
    const local = i === this.localIdx || isBot || !this.net;
    const p = {
      idx: i, name, style: PLAYER_STYLE[i],
      body: { x: s.x, y: s.y - PLAYER_H / 2 - 0.01, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0, onGround: false, tp: 0 },
      alive: true, hp: MAX_HP, respawnT: 0, invuln: this.mode === 'battle' ? INVULN_TIME : 0,
      facing: i === 0 ? 1 : -1, aimX: s.x + (i === 0 ? 200 : -200), aimY: s.y - 40,
      fireCd: 0, coyote: 0, jumpBuf: 0, jumping: false, holding: -1,
      local, bot: null, run: 0, trail: [], squash: 0, hurtT: 0, lastSlot: 0, net: null, spawnFx: 0.6,
    };
    if (isBot) p.bot = new Bot(this, i, this.demo ? 0.75 : 0.55);
    return p;
  }

  // ---------- helpers ----------
  banner(text, sub = '', color = '#fff', dur = 2) { this.banners.push({ text, sub, color, dur, t: 0 }); }
  addFeed(text, color) { this.feed.push({ text, color, t: 0 }); if (this.feed.length > 4) this.feed.shift(); }
  sound(name, x, arg) { if (!this.demo) sfx(name, x, arg); }
  // Every in-game message carries the round number, so a late message from an old round is ignored.
  send(msg) { if (this.net) { msg.r = this.round; this.net.send(msg); } }
  canAct() { return this.state === 'play'; }

  relink() {
    const list = [];
    for (const pair of this.portals) {
      const [a, b] = pair;
      if (a) a.link = b || null;
      if (b) b.link = a || null;
      if (a) list.push(a);
      if (b) list.push(b);
    }
    this.portalList = list;
  }

  gunOrigin(p) { return { x: p.body.x + p.facing * 5, y: p.body.y - 6 }; }

  // ---------- main update ----------
  update(dt) {
    this.time += dt;
    this.tick++;
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const c = Math.ceil(this.countdown);
      if (c < this.lastCount && c > 0 && c <= 3) { this.lastCount = c; this.sound('count'); }
      if (this.countdown <= 0) {
        this.state = 'play';
        if (!this.demo) { this.banner('RIFT!', '', '#ffffff', 1); this.sound('go'); }
      }
    }

    for (const p of this.players) {
      if (p.local) this.updateLocal(p, dt); else this.updateRemote(p, dt);
      if (p.trail.length) for (const t of p.trail) t.t += dt;
      p.trail = p.trail.filter((t) => t.t < 0.18);
      p.squash *= Math.exp(-12 * dt);
      p.spawnFx = Math.max(0, p.spawnFx - dt);
    }
    this.syncHolding();
    this.updateCubes(dt);
    this.updateBolts(dt);
    this.updateButtons(dt);
    if (this.mode === 'coop') this.updateGoal(dt);
    this.ambientFx(dt);

    this.particles.update(dt);
    for (const b of this.beams) b.t += dt;
    this.beams = this.beams.filter((b) => b.t < 0.25);
    for (const c of this.closing) c.t += dt;
    this.closing = this.closing.filter((c) => c.t < 0.3);
    for (const b of this.banners) b.t += dt;
    this.banners = this.banners.filter((b) => b.t < b.dur);
    for (const f of this.feed) f.t += dt;
    this.feed = this.feed.filter((f) => f.t < 5);
    this.shake *= Math.exp(-10 * dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    if (this.net && this.tick % 2 === 0) this.sendState();
    if (this.net && this.isHost && this.cubes.length && this.tick % 4 === 0) {
      this.send({ t: 'cubes', c: this.cubes.map((c) => [r1(c.body.x), r1(c.body.y), r1(c.body.vx), r1(c.body.vy)]) });
    }
  }

  readInput(p, dt) {
    if (p.bot) return p.bot.think(dt);
    if (this.input) return this.input.snapshot();
    return NO_INPUT;
  }

  updateLocal(p, dt) {
    const b = p.body;
    p.fireCd -= dt;
    p.invuln -= dt;
    p.hurtT -= dt;
    if (!p.alive) {
      p.respawnT -= dt;
      if (p.respawnT <= 0 && this.state !== 'over') this.respawn(p);
      return;
    }
    const raw = this.readInput(p, dt);
    const act = this.canAct();
    const inp = act ? raw : { ...NO_INPUT, aimX: raw.aimX, aimY: raw.aimY };
    if (raw.aimX != null) { p.aimX = raw.aimX; p.aimY = raw.aimY; }
    if (Math.abs(p.aimX - b.x) > 2) p.facing = p.aimX >= b.x ? 1 : -1;

    // Horizontal control. Speed above run speed is kept (that is the whole point of a fling).
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const run = PHYS.runSpeed;
    if (dir !== 0) {
      if (Math.sign(b.vx) === dir && Math.abs(b.vx) > run) {
        if (b.onGround) b.vx = approach(b.vx, dir * run, PHYS.groundFriction * 0.6 * dt);
      } else {
        b.vx = approach(b.vx, dir * run, (b.onGround ? PHYS.groundAccel : PHYS.airAccel) * dt);
      }
    } else {
      b.vx = approach(b.vx, 0, (b.onGround ? PHYS.groundFriction : PHYS.airDrag) * dt);
    }

    // Jump with coyote time, buffering and variable height.
    p.coyote = b.onGround ? PHYS.coyote : p.coyote - dt;
    p.jumpBuf = inp.jumpPressed ? PHYS.jumpBuffer : p.jumpBuf - dt;
    if (p.jumpBuf > 0 && p.coyote > 0) {
      b.vy = -PHYS.jumpVel;
      p.coyote = 0; p.jumpBuf = 0; p.jumping = true;
      this.sound('jump', b.x);
      this.particles.burst(b.x, b.y + b.h / 2, '#9fb3d1', 6, { speed: 120, angle: Math.PI / 2, spread: 2.4, life: 0.3, size: 2, g: 300 });
    }
    if (p.jumping && !inp.jump && b.vy < 0) { b.vy *= 0.5; p.jumping = false; }
    if (b.vy >= 0) p.jumping = false;

    b.vy = Math.min(b.vy + PHYS.gravity * dt, PHYS.maxSpeed);
    const res = moveBody(b, dt, this.world, this.portalList);
    this.afterMove(p, res);
    if (!p.alive) return;

    if (inp.portal0) this.shootPortal(p, 0);
    if (inp.portal1) this.shootPortal(p, 1);
    if (inp.reset) this.closePortals(p.idx, true);
    if (this.mode === 'battle' && inp.fire && p.fireCd <= 0) this.fireBolt(p);
    if (this.mode === 'coop' && inp.grab) this.toggleGrab(p);

    p.run += Math.abs(b.vx) * dt * 0.045;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 620 && this.tick % 2 === 0) p.trail.push({ x: b.x, y: b.y, t: 0, f: p.facing });
  }

  afterMove(p, res) {
    const b = p.body;
    for (const tp of res.tp) this.teleportFx(tp, p.style.main, b);
    if (res.pad) {
      b.vy = -PHYS.padVel; b.onGround = false; p.jumping = false;
      this.sound('pad', b.x);
      this.particles.burst(b.x, b.y + b.h / 2, '#7dfcff', 18, { speed: 380, angle: -Math.PI / 2, spread: 1.2, life: 0.5, size: 3 });
      this.particles.ring(b.x, b.y + b.h / 2, '#7dfcff', 36);
    }
    if (res.landSpeed > 450) {
      p.squash = Math.min(0.35, res.landSpeed / 3000);
      this.sound('land', b.x, Math.min(1, res.landSpeed / 1200));
      this.particles.burst(b.x, b.y + b.h / 2, '#8a9bb8', 8, { speed: 160, angle: -Math.PI / 2, spread: 3, life: 0.35, size: 2, g: 500 });
    }
    if (this.world.overlapsType(b.x, b.y, b.w, b.h, T.HAZARD, 8)) this.kill(p, -1, 'plasma');
    else if (b.y > WORLD_H + 80) this.kill(p, -1, 'void');
  }

  teleportFx(tp, color, b) {
    const a = tp.from, c = tp.to;
    this.particles.burst(tp.x, tp.y, color, 10, { speed: 220, life: 0.35, size: 2.5 });
    this.particles.burst(b.x, b.y, c.color || color, 16, { speed: 320, angle: Math.atan2(c.ny, c.nx), spread: 1.6, life: 0.45, size: 3 });
    this.particles.ring(a.x, a.y, a.color || color, 30, 0.3);
    this.particles.ring(c.x, c.y, c.color || color, 44, 0.4);
    this.sound('teleport', c.x);
  }

  updateRemote(p, dt) {
    const n = p.net;
    if (!n) return;
    const b = p.body;
    const age = Math.min(this.time - n.recv, 0.12);
    const tx = n.x + n.vx * age, ty = n.y + n.vy * age;
    const k = 1 - Math.exp(-24 * dt);
    b.x += (tx - b.x) * k;
    b.y += (ty - b.y) * k;
    b.vx = n.vx; b.vy = n.vy;
    b.onGround = n.g;
    p.run += Math.abs(b.vx) * dt * 0.045;
    if (Math.hypot(b.vx, b.vy) > 620 && this.tick % 2 === 0) p.trail.push({ x: b.x, y: b.y, t: 0, f: p.facing });
  }

  // ---------- portals ----------
  portalRay(p) {
    const o = this.gunOrigin(p);
    let dx = p.aimX - o.x, dy = p.aimY - o.y;
    if (Math.hypot(dx, dy) < 4) { dx = p.facing; dy = 0; }
    const ox = this.world.solidAt(Math.floor(o.x / TILE), Math.floor(o.y / TILE)) ? p.body.x : o.x;
    // At a shallow angle a few vertical pixels can miss the floor by several
    // tiles. Aim at the painted target, still stopping at the first solid.
    if (this.mode === 'coop') {
      for (const [tx, ty] of this.def.marks || []) {
        const x = tx * TILE, y = ty * TILE;
        if (Math.hypot(p.aimX - x, p.aimY - y) <= COOP.markerRadius) {
          dx = x - ox;
          dy = y - o.y;
          break;
        }
      }
    }
    return { ox, oy: o.y, hit: raycast(this.world, ox, o.y, dx, dy) };
  }

  portalSpot(p, slot, hit) {
    const others = this.portalList.filter((q) => !(q.owner === p.idx && q.slot === slot));
    return findPortalSpot(this.world, hit, others);
  }

  shootPortal(p, slot) {
    const { ox, oy, hit } = this.portalRay(p);
    if (!hit) return;
    p.lastSlot = slot;
    const color = p.style.portals[slot];
    const spot = this.portalSpot(p, slot, hit);
    const end = this.mode === 'coop' && spot ? spot : hit;
    this.beams.push({ x0: ox, y0: oy, x1: end.x, y1: end.y, color, t: 0 });
    this.sound('portalShot', p.body.x, slot);
    if (spot) {
      this.placePortal(p.idx, slot, spot);
      this.send({ t: 'portal', s: slot, p: { x: spot.x, y: spot.y, nx: spot.nx, ny: spot.ny } });
    } else {
      this.particles.burst(hit.x, hit.y, color, 12, { speed: 200, angle: Math.atan2(hit.ny, hit.nx), spread: 2.2, life: 0.3, size: 2 });
      this.particles.burst(hit.x, hit.y, '#ffffff', 4, { speed: 120, life: 0.2, size: 2 });
      this.sound('fizzle', hit.x);
    }
  }

  placePortal(owner, slot, spot) {
    const old = this.portals[owner][slot];
    if (old) this.closing.push({ ...old, t: 0 });
    const color = PLAYER_STYLE[owner].portals[slot];
    this.portals[owner][slot] = { ...spot, owner, slot, color, born: this.time, link: null };
    this.relink();
    this.particles.burst(spot.x, spot.y, color, 26, { speed: 260, angle: Math.atan2(spot.ny, spot.nx), spread: 2.4, life: 0.55, size: 3 });
    this.particles.ring(spot.x, spot.y, color, 48, 0.45);
    this.sound('portalOpen', spot.x, slot);
  }

  closePortals(owner, sendIt) {
    let any = false;
    for (let s = 0; s < 2; s++) {
      const p = this.portals[owner][s];
      if (!p) continue;
      any = true;
      this.closing.push({ ...p, t: 0 });
      this.portals[owner][s] = null;
      if (sendIt) this.send({ t: 'portal', s, p: null });
    }
    if (any) { this.relink(); this.sound('fizzle', null); }
  }

  // ---------- combat ----------
  fireBolt(p) {
    const o = this.gunOrigin(p);
    let dx = p.aimX - o.x, dy = p.aimY - o.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const x = o.x + dx * 12, y = o.y + dy * 12;
    if (this.world.solidAt(Math.floor(x / TILE), Math.floor(y / TILE))) return;
    p.fireCd = FIRE_COOLDOWN;
    const id = `${p.idx}.${++this.boltSeq}`;
    this.spawnBolt(id, p.idx, x, y, dx * BOLT_SPEED, dy * BOLT_SPEED);
    this.send({ t: 'bolt', id, x: r1(x), y: r1(y), vx: r1(dx * BOLT_SPEED), vy: r1(dy * BOLT_SPEED) });
    p.body.vx -= dx * 40;
  }

  spawnBolt(id, owner, x, y, vx, vy) {
    const color = PLAYER_STYLE[owner].main;
    this.bolts.push({ id, owner, color, body: { x, y, w: BOLT_S, h: BOLT_S, vx, vy, onGround: false }, life: 2.5, trail: [] });
    this.particles.burst(x, y, color, 8, { speed: 220, angle: Math.atan2(vy, vx), spread: 0.9, life: 0.2, size: 2 });
    this.sound('fire', x);
  }

  removeBolt(id, spark = true) {
    const i = this.bolts.findIndex((b) => b.id === id);
    if (i < 0) return;
    const bolt = this.bolts[i];
    this.bolts.splice(i, 1);
    if (spark) this.boltBurst(bolt);
  }

  boltBurst(bolt) {
    const b = bolt.body;
    this.particles.burst(b.x, b.y, bolt.color, 14, { speed: 260, life: 0.35, size: 2.5, shape: 'streak' });
    this.particles.ring(b.x, b.y, bolt.color, 22, 0.25);
    this.sound('boltHit', b.x);
  }

  updateBolts(dt) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      const b = bolt.body;
      bolt.trail.push({ x: b.x, y: b.y });
      if (bolt.trail.length > 8) bolt.trail.shift();
      bolt.life -= dt;
      const res = moveBody(b, dt, this.world, this.portalList, true);
      if (res.tp.length) { bolt.trail = []; for (const tp of res.tp) this.particles.ring(tp.to.x, tp.to.y, bolt.color, 26, 0.25); }
      if (res.hit || bolt.life <= 0 || b.y > WORLD_H + 50) { this.bolts.splice(i, 1); this.boltBurst(bolt); continue; }
      for (const q of this.players) {
        if (q.idx === bolt.owner || !q.alive || !boxHit(b, q.body)) continue;
        if (q.local) {
          if (q.invuln > 0) continue;
          this.bolts.splice(i, 1);
          this.boltBurst(bolt);
          this.send({ t: 'hit', id: bolt.id });
          const sp = Math.hypot(b.vx, b.vy) || 1;
          this.damage(q, bolt.owner, b.vx / sp, b.vy / sp);
        } else if (!q.net || q.net.inv <= 0) {
          this.bolts.splice(i, 1);
          this.boltBurst(bolt);
        }
        break;
      }
    }
  }

  damage(q, by, dx, dy) {
    q.hp -= 1;
    q.hurtT = 0.25;
    q.body.vx += dx * 380;
    q.body.vy += dy * 300 - 160;
    this.shake = Math.max(this.shake, 6);
    this.particles.burst(q.body.x, q.body.y, '#ffffff', 10, { speed: 260, life: 0.3, size: 2.5 });
    this.particles.burst(q.body.x, q.body.y, q.style.main, 14, { speed: 300, life: 0.45, size: 3, shape: 'shard', g: 600 });
    this.sound('hurt', q.body.x);
    if (q.idx === this.localIdx && !q.bot && !this.demo) this.hurtFlash = 0.35;
    if (q.hp <= 0) this.kill(q, by, 'bolt');
  }

  kill(p, by, cause) {
    if (!p.alive) return;
    p.alive = false;
    p.respawnT = this.mode === 'coop' ? 1.0 : RESPAWN_TIME;
    p.holding = -1;
    this.deathFx(p);
    if (this.mode === 'battle') this.closePortals(p.idx, p.local && !!this.net);
    if (p.local) this.send({ t: 'died', by, cause });
    this.onDeath(p, by, cause);
  }

  deathFx(p) {
    const b = p.body;
    this.particles.burst(b.x, b.y, p.style.main, 40, { speed: 520, life: 0.9, size: 4, shape: 'shard', g: 700, drag: 1.5 });
    this.particles.burst(b.x, b.y, '#ffffff', 16, { speed: 340, life: 0.5, size: 3 });
    this.particles.ring(b.x, b.y, p.style.main, 80, 0.5);
    this.particles.ring(b.x, b.y, '#ffffff', 50, 0.35);
    this.shake = Math.max(this.shake, 14);
    this.sound('death', b.x);
  }

  onDeath(p, by, cause) {
    if (this.mode === 'coop') {
      this.deaths++;
      this.addFeed(`${p.name} ${cause === 'plasma' ? 'dissolved' : 'fell'}`, p.style.main);
      return;
    }
    const k = 1 - p.idx;
    this.scores[k]++;
    const killer = this.players[k];
    if (by === k) this.addFeed(`${killer.name} ⟶ ${p.name}`, killer.style.main);
    else this.addFeed(`${p.name} ${cause === 'plasma' ? 'took a plasma bath' : 'fell out of reality'}`, p.style.main);
    if (this.scores[k] >= WIN_SCORE && this.state !== 'over') {
      this.state = 'over';
      this.winner = k;
      this.slowmo = this.demo ? 0 : 1.4;
      if (!this.demo) {
        const iWon = this.net ? k === this.localIdx : !this.players[k].bot;
        this.banner(`${killer.name} WINS`, `${this.scores[0]} — ${this.scores[1]}`, killer.style.main, 99);
        this.sound(iWon ? 'win' : 'lose');
      }
      this.onEvent('matchOver', { winner: k, scores: [...this.scores] });
    }
  }

  respawn(p) {
    const s = this.lv.spawns[p.idx];
    const b = p.body;
    b.x = s.x; b.y = s.y - PLAYER_H / 2 - 0.01; b.vx = 0; b.vy = 0;
    p.alive = true; p.hp = MAX_HP;
    p.invuln = this.mode === 'battle' ? INVULN_TIME : 0;
    p.spawnFx = 0.6;
    this.particles.ring(b.x, b.y, p.style.main, 50, 0.5);
    this.particles.burst(b.x, b.y, p.style.main, 18, { speed: 200, life: 0.5, size: 2.5 });
  }

  // ---------- co-op objects ----------
  toggleGrab(p) {
    if (p.holding >= 0) {
      const c = this.cubes[p.holding];
      p.holding = -1;
      if (c) { c.body.vx = p.body.vx + p.facing * 140; c.body.vy = p.body.vy - 120; c.heldBy = -1; }
      this.sound('drop', p.body.x);
      return;
    }
    let best = null, bd = 60;
    for (const c of this.cubes) {
      if (c.heldBy >= 0 && c.heldBy !== p.idx) continue;
      const d = Math.hypot(c.body.x - p.body.x, c.body.y - p.body.y);
      if (d < bd) { bd = d; best = c; }
    }
    if (best) { p.holding = best.i; best.heldBy = p.idx; this.sound('grab', p.body.x); }
  }

  syncHolding() {
    const [a, b] = this.players;
    // Both claim the same cube: the host (player 0) keeps it.
    if (a.holding >= 0 && a.holding === b.holding && b.local) b.holding = -1;
    for (const c of this.cubes) {
      c.heldBy = a.alive && a.holding === c.i ? 0 : b.alive && b.holding === c.i ? 1 : -1;
    }
  }

  updateCubes(dt) {
    for (const c of this.cubes) {
      const b = c.body;
      c.spawnT = Math.max(0, c.spawnT - dt);
      if (c.heldBy >= 0) {
        const h = this.players[c.heldBy].body;
        const f = this.players[c.heldBy].facing;
        const tx = h.x + f * (h.w / 2 + CUBE_S / 2 + 2);
        const ty = h.y - 2;
        b.x = this.world.boxOverlapsSolid(tx, ty, b.w, b.h) ? h.x : tx;
        b.y = ty;
        b.vx = h.vx; b.vy = h.vy;
        continue;
      }
      b.vy = Math.min(b.vy + PHYS.gravity * dt, PHYS.maxSpeed);
      if (b.onGround) b.vx = approach(b.vx, 0, 1600 * dt);
      const res = moveBody(b, dt, this.world, this.portalList);
      for (const tp of res.tp) { this.particles.ring(tp.to.x, tp.to.y, '#9fffe0', 30, 0.3); this.sound('teleport', tp.to.x); }
      if (res.pad) { b.vy = -PHYS.padVel; this.sound('pad', b.x); }
      if (res.landSpeed > 500) this.sound('land', b.x, 0.6);
      if (this.world.overlapsType(b.x, b.y, b.w, b.h, T.HAZARD, 8) || b.y > WORLD_H + 80) this.respawnCube(c);
    }
  }

  respawnCube(c) {
    const b = c.body;
    this.particles.burst(b.x, b.y, '#9fffe0', 24, { speed: 260, life: 0.5, size: 3, shape: 'shard', g: 400 });
    b.x = c.spawn.x; b.y = c.spawn.y; b.vx = 0; b.vy = 0;
    c.spawnT = 0.6;
    this.particles.ring(b.x, b.y, '#9fffe0', 40, 0.5);
    this.sound('fizzle', b.x);
  }

  updateButtons(dt) {
    const pressedKeys = { ...this.latched }; // solo chambers: doors a bolt switch has opened for good
    const bodies = [];
    for (const p of this.players) if (p.alive) bodies.push(p.body);
    for (const c of this.cubes) bodies.push(c.body);
    this.lv.buttons.forEach((btn, i) => {
      const rect = { x: btn.tx * TILE + TILE / 2, y: (btn.ty + 1) * TILE - 6, w: TILE - 4, h: 12 };
      const on = bodies.some((b) => boxHit(b, rect));
      if (on !== this.buttonState[i]) { this.buttonState[i] = on; this.sound('click', rect.x); }
      if (on) pressedKeys[btn.key] = true;
    });
    const w = this.world;
    for (const key of Object.keys(w.doorOpen)) {
      let want = !!pressedKeys[key];
      if (this.mode === 'coop') {
        this.releaseTime[key] = want ? COOP.plateHold : Math.max(0, (this.releaseTime[key] || 0) - dt);
        want = this.releaseTime[key] > 0;
      }
      let open = want;
      if (!want && w.doorOpen[key]) {
        open = this.lv.doors.some((d) => d.key === key && bodies.some((b) => boxHit(b, { x: d.tx * TILE + 16, y: d.ty * TILE + 16, w: TILE, h: TILE })));
      }
      if (open !== w.doorOpen[key]) {
        w.doorOpen[key] = open;
        const d = this.lv.doors.find((dd) => dd.key === key);
        this.sound('door', d ? d.tx * TILE : null);
      }
      w.doorAnim[key] = approach(w.doorAnim[key], open ? 1 : 0, dt * (this.mode === 'coop' ? COOP.doorRate : 5));
    }
  }

  updateGoal(dt) {
    if (this.state !== 'play') return;
    const inGoal = this.players.every((p) => p.alive && this.world.overlapsType(p.body.x, p.body.y, p.body.w, p.body.h, T.GOAL));
    this.goalT = inGoal ? this.goalT + dt : Math.max(0, this.goalT - dt * 2);
    if (this.isHost && this.goalT >= 0.8) {
      this.completeLevel();
      this.send({ t: 'complete', time: this.time, deaths: this.deaths });
    }
  }

  completeLevel() {
    if (this.state === 'over') return;
    this.state = 'over';
    this.banner('CHAMBER CLEAR', `${this.time.toFixed(1)}s · ${this.deaths} deaths`, '#ffe27a', 99);
    this.sound('win');
    for (const g of this.lv.goals) this.particles.burst(g.tx * TILE + 16, g.ty * TILE + 16, '#ffe27a', 6, { speed: 300, life: 0.8, size: 3, g: -200 });
    this.onEvent('levelComplete', { time: this.time, deaths: this.deaths });
  }

  ambientFx() {
    for (const p of this.portalList) {
      if (Math.random() < 0.35) {
        const tnx = -p.ny, tny = p.nx;
        const s = (Math.random() - 0.5) * PORTAL_LEN;
        this.particles.add({
          x: p.x + tnx * s, y: p.y + tny * s,
          vx: p.nx * (40 + Math.random() * 80) + tnx * (Math.random() - 0.5) * 40,
          vy: p.ny * (40 + Math.random() * 80) + tny * (Math.random() - 0.5) * 40,
          color: p.color, life: 0.5 + Math.random() * 0.4, size: 2, drag: 1,
        });
      }
    }
    if (this.mode === 'coop' && Math.random() < 0.5 && this.lv.goals.length) {
      const g = this.lv.goals[(Math.random() * this.lv.goals.length) | 0];
      this.particles.add({ x: g.tx * TILE + Math.random() * TILE, y: (g.ty + 1) * TILE, vy: -40 - Math.random() * 60, color: '#ffe27a', life: 1.2, size: 2 });
    }
  }

  // ---------- networking ----------
  sendState() {
    const p = this.players[this.localIdx];
    const b = p.body;
    this.send({
      t: 'p', x: r1(b.x), y: r1(b.y), vx: r1(b.vx), vy: r1(b.vy), ax: Math.round(p.aimX), ay: Math.round(p.aimY),
      f: p.facing, hp: p.hp, al: p.alive ? 1 : 0, inv: r1(Math.max(0, p.invuln)), h: p.holding, tp: b.tp || 0, g: b.onGround ? 1 : 0, ls: p.lastSlot,
    });
  }

  /** Context the peer-message cleaner checks against: who we are and what this level holds. */
  peerContext() {
    return { role: this.isHost ? 'host' : 'guest', round: this.round, mode: this.mode, cubes: this.cubes.length };
  }

  onNet(raw) {
    const m = cleanPeerMessage(raw, this.peerContext());
    if (!m) return;
    const ri = 1 - this.localIdx;
    const rp = this.players[ri];
    switch (m.t) {
      case 'p': {
        const prev = rp.net;
        const b = rp.body;
        const snap = !prev || m.tp !== prev.tp || (m.al && !prev.al) || Math.hypot(m.x - b.x, m.y - b.y) > 220;
        if (prev && m.tp !== prev.tp) {
          this.particles.burst(b.x, b.y, rp.style.main, 10, { speed: 220, life: 0.35, size: 2.5 });
          this.particles.burst(m.x, m.y, rp.style.main, 16, { speed: 300, life: 0.45, size: 3 });
          this.sound('teleport', m.x);
        }
        if (prev && m.al && !prev.al) { b.x = m.x; b.y = m.y; this.respawnFxOnly(rp); }
        if (snap) { b.x = m.x; b.y = m.y; }
        rp.net = { ...m, recv: this.time };
        rp.aimX = m.ax; rp.aimY = m.ay; rp.facing = m.f; rp.hp = m.hp; rp.invuln = m.inv;
        rp.lastSlot = m.ls; // 0 or 1: the watercolor renderer paints st.portals[lastSlot]
        rp.alive = !!m.al; // the death effect itself comes with the 'died' message
        rp.holding = m.h;
        b.tp = m.tp;
        break;
      }
      case 'portal':
        if (m.p) this.placePortal(ri, m.s, m.p);
        else if (this.portals[ri][m.s]) { this.closing.push({ ...this.portals[ri][m.s], t: 0 }); this.portals[ri][m.s] = null; this.relink(); }
        if (m.p) {
          const o = this.gunOrigin(rp);
          this.beams.push({ x0: o.x, y0: o.y, x1: m.p.x, y1: m.p.y, color: PLAYER_STYLE[ri].portals[m.s], t: 0 });
        }
        break;
      case 'bolt':
        this.spawnBolt(m.id, ri, m.x, m.y, m.vx, m.vy);
        break;
      case 'hit':
        this.removeBolt(m.id, true);
        break;
      case 'died':
        // Each death is reported exactly once, by the player who died.
        rp.alive = false;
        if (rp.net) rp.net.al = 0;
        this.deathFx(rp);
        if (this.mode === 'battle') { this.portals[ri] = [null, null]; this.relink(); }
        this.onDeath(rp, m.by, m.cause);
        break;
      case 'cubes':
        if (this.isHost) break;
        m.c.forEach((s, i) => {
          const c = this.cubes[i];
          if (!c || c.heldBy >= 0) return;
          const b = c.body;
          if (Math.hypot(s[0] - b.x, s[1] - b.y) > 120) this.particles.ring(s[0], s[1], '#9fffe0', 30, 0.3);
          b.x = s[0]; b.y = s[1]; b.vx = s[2]; b.vy = s[3];
        });
        break;
      case 'complete':
        this.deaths = m.deaths;
        this.completeLevel();
        break;
      default:
        break;
    }
  }

  respawnFxOnly(p) {
    this.particles.ring(p.body.x, p.body.y, p.style.main, 50, 0.5);
    this.particles.burst(p.body.x, p.body.y, p.style.main, 18, { speed: 200, life: 0.5, size: 2.5 });
  }
}
