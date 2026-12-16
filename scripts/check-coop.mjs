import assert from 'node:assert/strict';
import { COOP_LEVELS, parseLevel } from '../src/levels.js';
import { World, moveBody, raycast, findPortalSpot } from '../src/world.js';
import { PHYS, COOP, PLAYER_W, PLAYER_H, STEP, TILE, T } from '../src/constants.js';

const level = parseLevel(COOP_LEVELS[0]);
const coop = new World(level);
const duel = new World({ ...level, mode: 'battle' });
const edge = 10 * TILE;
const shoot = (world, x, others = []) =>
  findPortalSpot(world, raycast(world, x, 500, 0, 1), others);
const entry = shoot(coop, edge - COOP.snap);
assert.equal(entry.x, edge + TILE);
for (const dx of [-16, 16]) assert.equal(coop.tile(Math.floor((entry.x + dx) / TILE), 19), T.PANEL);
assert.equal(shoot(coop, edge - COOP.snap - 1), null);
assert.equal(shoot(coop, edge - 1, [entry]), null);
assert.equal(shoot(duel, edge - 1), null);
assert.equal(PHYS.portalExitMin, 260);
assert.equal(PHYS.runSpeed, 270);
assert.equal(PHYS.gravity, 1900);

const exit = shoot(coop, 15 * TILE);
entry.link = exit;
exit.link = entry;
const body = (offset) => ({
  x: entry.x + offset, y: entry.y - PLAYER_H / 2, vx: 0, vy: 500,
  w: PLAYER_W, h: PLAYER_H, tp: 0,
});
const cross = (world, b) => moveBody(b, STEP, world, [entry, exit]);
const player = body(34);
cross(coop, player);
assert.equal(player.x, exit.x);
assert.equal(player.vy, -500);
for (let i = 0; i < Math.floor(COOP.exitGrace / STEP); i++) {
  player.vy = 100;
  cross(coop, player);
  assert.equal(player.tp, 1);
}
player.vy = 100;
cross(coop, player);
assert.equal(player.tp, 2);
const wide = body(34);
cross(duel, wide);
assert.equal(wide.tp, 0);
const direct = body(0);
cross(duel, direct);
direct.vy = 500;
cross(duel, direct);
assert.equal(direct.tp, 2);

// Audio reads the mute preference at import time.
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => '1' } });
const { Game } = await import('../src/game.js');
const game = new Game({ def: COOP_LEVELS[1], demo: true });
const [holder, runner] = game.players;
holder.body.x = 2 * TILE;
game.updateButtons(STEP);
assert(game.world.doorOpen.A);
holder.body.x = TILE * 4;
game.updateButtons(STEP);
assert(game.world.doorOpen.A);
for (let i = 0; i < 30; i++) game.updateButtons(STEP);
assert(!game.world.doorOpen.A);
holder.body.x = 2 * TILE;
game.updateButtons(STEP);
const b = runner.body;
// Shoot both marked panels through the open doorway, then simply hold right.
runner.facing = 1;
game.def.marks.forEach(([x, y], slot) => {
  runner.aimX = x * TILE;
  runner.aimY = y * TILE - 10;
  game.shootPortal(runner, slot);
  assert.equal(game.portals[1][slot]?.x, x * TILE);
});
game.readInput = () => ({ right: true });
for (let i = 0; i < 210; i++) game.updateLocal(runner, STEP);
assert.equal(b.tp, 1);
assert(b.onGround && b.x > 32 * TILE && b.y < 12 * TILE);
b.x = 33 * TILE;
for (let i = 0; i < 240; i++) {
  game.updateButtons(STEP);
  game.updateLocal(holder, STEP);
}
assert.equal(holder.body.tp, 1);
assert(holder.body.onGround && holder.body.x > 32 * TILE && holder.body.y < 12 * TILE);

for (const def of [COOP_LEVELS[0], COOP_LEVELS[2]]) {
  const room = new Game({ def, demo: true });
  const p = room.players[0];
  for (const slot of [1, 0]) {
    const [x, y] = def.marks[slot];
    p.aimX = x * TILE;
    p.aimY = y * TILE;
    p.facing = Math.sign(p.aimX - p.body.x);
    room.shootPortal(p, slot);
    assert.equal(room.portals[0][slot]?.x, p.aimX, def.id);
  }
  for (let i = 0; i < 90; i++) room.updateLocal(p, STEP);
  assert.equal(p.body.tp, 1);
  assert(p.body.onGround);
  if (def.id === 'handshake') assert(p.body.x > 21 * TILE);
  else assert(p.body.y < 9 * TILE);
}
// A peer's state message can carry any lastSlot; the painted renderer indexes portal colours with it.
const { pigment } = await import('../src/watercolor.js');
const { mix } = await import('../src/watercolor-sprites.js');
const { PLAYER_STYLE } = await import('../src/constants.js');
for (const ls of [2, -1, 'constructor', '__proto__', null, 1, 0]) {
  const online = new Game({ def: COOP_LEVELS[0], net: { send() {} }, localIdx: 0, round: 1 });
  online.onNet({ t: 'p', r: 1, x: 100, y: 100, vx: 0, vy: 0, ax: 0, ay: 0, f: 1, hp: 3, al: 1, inv: 0, h: -1, tp: 0, g: 1, ls });
  const remote = online.players[1];
  assert(remote.lastSlot === 0 || remote.lastSlot === 1, `lastSlot ${String(ls)}`);
  assert.equal(typeof mix(pigment(PLAYER_STYLE[1].portals[remote.lastSlot]), '#152442', 0.4), 'string');
}
console.log('Co-op placement, transit, duel isolation, plate delay and chamber routes, peer lastSlot clamp passed');
