import { TILE, T, BOLT_SPEED } from './constants.js';
import { raycast } from './world.js';

// A simple duel AI: keeps a fighting distance, avoids plasma, leads its shots and
// sometimes opens rifts to stir things up.
export class Bot {
  constructor(game, idx, skill = 0.6) {
    this.game = game;
    this.idx = idx;
    this.skill = skill;
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 1;
    this.stuckT = 0;
    this.fireT = 1;
    this.portalT = 2 + Math.random() * 3;
    this.portalSlot = 0;
    this.aimNoise = { x: 0, y: 0 };
    this.noiseT = 0;
    this.prevJump = false;
  }

  think(dt) {
    const g = this.game, w = g.world;
    const me = g.players[this.idx], foe = g.players[1 - this.idx];
    const b = me.body;
    const out = { left: false, right: false, jump: false, jumpPressed: false, fire: false, portal0: false, portal1: false, grab: false, reset: false, aimX: b.x + me.facing * 100, aimY: b.y };
    const fb = foe.body;
    const dx = fb.x - b.x, dy = fb.y - b.y;
    const dist = Math.hypot(dx, dy);

    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = 0.8 + Math.random() * 1.6; }
    let move = this.strafe;
    if (foe.alive) {
      if (Math.abs(dx) > 380) move = Math.sign(dx);
      else if (Math.abs(dx) < 150) move = -Math.sign(dx) || 1;
    }

    // Plasma / ledge check in the walking direction.
    const feetY = b.y + b.h / 2 + 4;
    const aheadX = b.x + move * (b.w / 2 + 10);
    const below = w.tile(Math.floor(aheadX / TILE), Math.floor(feetY / TILE));
    const below2 = w.tile(Math.floor(aheadX / TILE), Math.floor(feetY / TILE) + 1);
    const danger = below === T.HAZARD || (below === T.EMPTY && (below2 === T.HAZARD || below2 === T.EMPTY));
    if (b.onGround && danger) { move = -move; this.strafe = move; this.strafeT = 1 + Math.random(); }
    // Mid-air: steer away from plasma underneath.
    if (!b.onGround) {
      for (let k = 1; k < 6; k++) {
        const ty = Math.floor((b.y + b.h / 2) / TILE) + k;
        const t = w.tile(Math.floor(b.x / TILE), ty);
        if (t === T.HAZARD) { move = b.x < 640 ? -1 : 1; break; }
        if (w.solidAt(Math.floor(b.x / TILE), ty)) break;
      }
    }
    if (move < 0) out.left = true; else out.right = true;

    // Jump when blocked or when the foe is above.
    if (b.onGround && Math.abs(b.vx) < 15) this.stuckT += dt; else this.stuckT = 0;
    let wantJump = this.stuckT > 0.2 || (foe.alive && dy < -90 && Math.random() < 0.03);
    const wallAhead = w.solidAt(Math.floor((b.x + move * (b.w / 2 + 4)) / TILE), Math.floor(b.y / TILE));
    if (wallAhead && b.onGround) wantJump = true;
    if (wantJump && !this.prevJump) { out.jump = true; out.jumpPressed = true; }
    else if (!b.onGround && b.vy < 0) out.jump = true;
    this.prevJump = out.jumpPressed;

    // Aim with lead + noise.
    this.noiseT -= dt;
    if (this.noiseT <= 0) {
      const spread = 60 * (1.2 - this.skill);
      this.aimNoise = { x: (Math.random() - 0.5) * spread, y: (Math.random() - 0.5) * spread };
      this.noiseT = 0.3;
    }
    if (foe.alive) {
      const tLead = dist / BOLT_SPEED * this.skill;
      out.aimX = fb.x + fb.vx * tLead + this.aimNoise.x;
      out.aimY = fb.y + fb.vy * tLead * 0.5 + this.aimNoise.y;
      this.fireT -= dt;
      if (this.fireT <= 0 && g.state === 'play') {
        const gx = b.x + me.facing * 6, gy = b.y - 6;
        const hit = raycast(w, gx, gy, out.aimX - gx, out.aimY - gy);
        if (hit && hit.t >= Math.hypot(out.aimX - gx, out.aimY - gy) - 10) {
          out.fire = true;
          this.fireT = 0.4 + Math.random() * 0.6 * (1.3 - this.skill);
        } else this.fireT = 0.1;
      }
    }

    // Occasionally open a rift somewhere interesting.
    this.portalT -= dt;
    if (g.demo && this.portalT <= 0) {
      this.portalT = 3 + Math.random() * 4;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      out.aimX = b.x + Math.cos(a) * 300;
      out.aimY = b.y + Math.sin(a) * 300;
      out.fire = false;
      if (this.portalSlot === 0) out.portal0 = true; else out.portal1 = true;
      this.portalSlot ^= 1;
    }
    return out;
  }
}
