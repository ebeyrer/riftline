import assert from 'node:assert/strict';
import { COOP_LEVELS, BATTLE_LEVELS, parseLevel } from '../src/levels.js';
import { World, moveBody, raycast, findPortalSpot } from '../src/world.js';
import { PHYS, COOP, PLAYER_W, PLAYER_H, STEP, TILE, T, PORTAL_LEN } from '../src/constants.js';

const level = parseLevel(COOP_LEVELS[0]);
const coop = new World(level);
const duel = new World({ ...level, mode: 'battle' });
const edge = 10 * TILE;
const shoot = (world, x, others = []) =>
  findPortalSpot(world, raycast(world, x, 500, 0, 1), others);
// Placement: a rift opens where the shot hits. The floor strip under handshake's plate is x 320..512.
const strip = [edge, 16 * TILE];
for (const world of [coop, duel]) {
  // Mid-strip: centred exactly on the (rounded) hit point, not on a tile line or a marker.
  for (const x of [400, 417.4, 433, 450]) assert.equal(shoot(world, x)?.x, Math.round(x), `centred on ${x}`);
  // Near an end: slides along the same face just enough to fit, and still covers the hit point.
  for (const x of [edge, edge + 5, edge + 31]) {
    const s = shoot(world, x);
    assert.equal(s.x, edge + PORTAL_LEN / 2, `slides in from ${x}`);
    assert(Math.abs(s.x - x) <= PORTAL_LEN / 2);
  }
  assert.equal(shoot(world, strip[1] - 3)?.x, strip[1] - PORTAL_LEN / 2);
  // Off the strip (metal) it fizzles: no jump onto the nearby panels.
  for (const x of [edge - 1, edge - 20, strip[1] + 1]) assert.equal(shoot(world, x), null, `fizzles at ${x}`);
  // Beside another rift: slides the minimum to sit flush; on top of it: fizzles.
  const other = shoot(world, 470);
  assert.equal(shoot(world, 410, [other])?.x, 470 - PORTAL_LEN);
  assert.equal(shoot(world, 460, [other]), null);
  assert.equal(shoot(world, 430, [other])?.x, 470 - PORTAL_LEN, 'a hit just beside it still fits');
  assert.equal(shoot(world, 445, [other]), null, 'would have to slide past the hit point');
}
const entry = shoot(coop, edge + TILE);
assert.equal(entry.x, edge + TILE);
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
// The painted marks are hints only: aiming beside one does not bend the shot onto it.
{
  const room = new Game({ def: COOP_LEVELS[0], demo: true });
  const p = room.players[0];
  const [mx, my] = room.def.marks[0];
  for (const dx of [-14, -6, 6, 14]) {
    p.aimX = mx * TILE + dx; p.aimY = my * TILE + 4;
    const { ox, oy, hit } = room.portalRay(p);
    const want = raycast(room.world, ox, oy, p.aimX - ox, p.aimY - oy);
    assert.equal(hit.x, want.x, 'ray follows the aim exactly');
    room.shootPortal(p, 0);
    assert.equal(room.portals[0][0].x, Math.round(hit.x), `aim ${dx} px from the mark opens at the hit, not the mark`);
  }
}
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
  runner.aimY = y * TILE + 1; // the top edge of the marked panel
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

// Hostile peer messages: every field is untrusted, and only the host may end a chamber.
const { cleanPeerMessage } = await import('../src/peer-msg.js');
const { WORLD_W, WORLD_H } = await import('../src/constants.js');
const online = (localIdx, def = COOP_LEVELS[2]) => new Game({ def, net: { send() {} }, localIdx, round: 1 });
const goodP = { t: 'p', r: 1, x: 100, y: 100, vx: 0, vy: 0, ax: 0, ay: 0, f: 1, hp: 3, al: 1, inv: 0, h: -1, tp: 0, g: 1, ls: 0 };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const remoteSane = (g) => {
  const r = g.players[1 - g.localIdx];
  const b = r.body;
  return finite(b.x) && finite(b.y) && finite(b.vx) && finite(b.vy) && finite(r.aimX) && finite(r.aimY)
    && b.x >= -WORLD_W && b.x <= 2 * WORLD_W && b.y >= -WORLD_H && b.y <= 2 * WORLD_H
    && Number.isInteger(r.hp) && r.hp >= 0 && r.hp <= 3 && (r.facing === 1 || r.facing === -1)
    && Number.isInteger(r.holding) && r.holding >= -1 && r.holding < g.cubes.length;
};
const hostileP = [
  { x: 'abc' }, { y: NaN }, { x: {} }, { y: null }, { x: Infinity }, { vx: '1e999' }, { ax: [] },
  { x: 1e12, y: -1e12 }, { hp: 'lots' }, { hp: 99 }, { hp: -4 }, { h: '__proto__' }, { h: 7 }, { h: 0.5 },
  { f: 'left' }, { f: 1e9 }, { inv: 'x' }, { tp: -1 }, { al: 'yes' },
];
for (const bad of hostileP) {
  const g = online(0);
  g.onNet({ ...goodP, ...bad });
  assert(remoteSane(g), `state message ${JSON.stringify(bad)}`);
  for (let i = 0; i < 3; i++) g.update(STEP);
  assert(remoteSane(g), `state message ${JSON.stringify(bad)} after a tick`);
}
{
  const g = online(0);
  g.onNet({ ...goodP, x: 1e12, y: -1e12, tp: 1 });
  assert(remoteSane(g), 'a huge position is clamped, not dropped');
  g.onNet({ ...goodP, h: 0, tp: 2 });
  assert.equal(g.players[1].holding, 0, 'a real cube index is accepted');
}
for (const bad of [
  { s: 'constructor', p: { x: 100, y: 100, nx: 0, ny: -1 } }, { s: 2, p: null }, { s: 0, p: { x: 'a', y: 1, nx: 0, ny: -1 } },
  { s: 0, p: { x: 100, y: 100, nx: 1, ny: 1 } }, { s: 0, p: 'here' },
]) {
  const g = online(0);
  g.onNet({ t: 'portal', r: 1, ...bad });
  assert.deepEqual(Object.keys(g.portals[1]), ['0', '1'], `portal ${JSON.stringify(bad)}`);
  assert(g.portals[1].every((q) => q === null), `portal ${JSON.stringify(bad)} placed nothing`);
}
{
  const g = online(0);
  g.onNet({ t: 'portal', r: 1, s: 1, p: { x: 1e9, y: 100, nx: 0, ny: -1 } });
  assert(g.portals[1][1] && g.portals[1][1].x <= WORLD_W, 'a portal off the map is clamped into it');
}
for (const bad of [{ id: 'b', x: 1, y: 1, vx: Infinity, vy: 0 }, { id: {}, x: 1, y: 1, vx: 0, vy: 0 }, { id: 'b', x: 'a', y: 1, vx: 0, vy: 0 }]) {
  const g = online(0);
  g.onNet({ t: 'bolt', r: 1, ...bad });
  assert.equal(g.bolts.length, 0, `bolt ${JSON.stringify(bad)}`);
}
{
  const g = online(1);
  const before = g.cubes.map((c) => c.body.x);
  for (const c of [[['a', 1, 0, 0]], [[NaN, 1, 0, 0]], 'cubes', Array(50).fill([1, 1, 0, 0])]) g.onNet({ t: 'cubes', r: 1, c });
  assert.deepEqual(g.cubes.map((c) => c.body.x), before, 'bad cube snapshots are dropped');
  const host = online(0);
  const hostBefore = host.cubes.map((c) => c.body.x);
  host.onNet({ t: 'cubes', r: 1, c: [[5, 5, 0, 0]] });
  assert.deepEqual(host.cubes.map((c) => c.body.x), hostBefore, 'the host ignores cube snapshots');
}
{
  const g = online(0);
  g.onNet({ t: 'died', r: 1, by: 'x', cause: { toString: 1 } });
  g.onNet({ t: 'nope', r: 1 });
  g.onNet(null);
  g.onNet('p');
  g.onNet({ ...goodP, r: 2, x: 'abc' });
  assert.equal(g.deaths, 0, 'a malformed death is ignored');
  assert(remoteSane(g), 'unknown, non-object and old-round messages are ignored');
}
{
  // A guest cannot end the level on the host, whatever it claims.
  let events = 0;
  const host = new Game({ def: COOP_LEVELS[0], net: { send() {} }, localIdx: 0, round: 1, onEvent: () => events++ });
  host.onNet({ t: 'complete', r: 1, time: 1, deaths: 0 });
  assert.equal(host.state, 'play', 'the host ignores complete from the guest');
  assert.equal(events, 0, 'the host does not advance on a guest complete');
  const guest = online(1, COOP_LEVELS[0]);
  for (const deaths of ['many', -3, 1.5, NaN, Infinity, { valueOf: () => 1 }]) guest.onNet({ t: 'complete', r: 1, time: 3, deaths });
  assert.equal(guest.state, 'play', 'a complete with bad deaths is dropped');
  guest.onNet({ t: 'complete', r: 1, time: 3, deaths: 2 });
  assert.equal(guest.state, 'over', 'the guest accepts the host complete');
  assert.equal(guest.deaths, 2);
  const duel = online(1, BATTLE_LEVELS[0]);
  duel.onNet({ t: 'complete', r: 1, time: 3, deaths: 0 });
  assert.notEqual(duel.state, 'over', 'complete means nothing in a duel');
}
{
  // Session messages (main.js): only a host may start a level, with a real index, in a later round.
  const levels = { coop: COOP_LEVELS, battle: BATTLE_LEVELS };
  const guest = { role: 'guest', round: 3, levels };
  for (const bad of [
    { mode: 'coop', index: 'constructor', round: 4 }, { mode: 'coop', index: '__proto__', round: 4 }, { mode: 'coop', index: '0', round: 4 },
    { mode: 'coop', index: -1, round: 4 }, { mode: 'coop', index: 1.5, round: 4 }, { mode: 'coop', index: COOP_LEVELS.length, round: 4 },
    { mode: 'toString', index: 0, round: 4 }, { mode: 'coop', index: 0, round: 3 }, { mode: 'coop', index: 0, round: 'x' },
  ]) assert.equal(cleanPeerMessage({ t: 'start', ...bad }, guest), null, `start ${JSON.stringify(bad)}`);
  assert.deepEqual(cleanPeerMessage({ t: 'start', mode: 'battle', index: 1, round: 4 }, guest), { t: 'start', mode: 'battle', index: 1, round: 4 });
  assert.equal(cleanPeerMessage({ t: 'start', mode: 'coop', index: 0, round: 9 }, { role: 'host', round: 3, levels }), null, 'a guest cannot start a level');
  assert.equal(cleanPeerMessage({ t: 'constructor' }, guest), null);
  assert.equal(cleanPeerMessage({ t: 'hello', name: 'x', v: 1 }, guest), null, 'only a host takes hello');
  assert.equal(cleanPeerMessage({ t: 'hello', name: { a: 1 }, v: 1 }, { role: 'host' }), null);
  assert.equal(cleanPeerMessage({ t: 'hello', name: 'n', v: 'old' }, { role: 'host' }).v, -1, 'a bad version still gets the mismatch reply');
  assert.equal(cleanPeerMessage({ t: 'error', msg: 'x'.repeat(5000) }, guest).msg.length, 120);
}
{
  // Sync: a rift placed off the tile grid reaches the partner, through the peer-message gate,
  // at exactly the same position (positions are whole pixels).
  const wire = [[], []];
  const peers = [0, 1].map((i) => new Game({ def: COOP_LEVELS[0], net: { send: (m) => wire[i].push(JSON.parse(JSON.stringify(m))) }, localIdx: i, round: 1 }));
  const shots = [[0, 0, 417.3, 609], [0, 1, 830.6, 31], [1, 0, 333, 609], [1, 1, 709, 31]];
  for (const [i, slot, x, y] of shots) {
    const p = peers[i].players[i];
    p.body.x = 15 * TILE; p.facing = 1;
    p.aimX = x; p.aimY = y;
    peers[i].shootPortal(p, slot);
  }
  for (const i of [0, 1]) for (const m of wire[i]) if (m.t === 'portal') peers[1 - i].onNet(m);
  const where = (g) => g.portalList.map((q) => [q.owner, q.slot, q.x, q.y, q.nx, q.ny]).sort().join(' ');
  assert.equal(peers[0].portalList.length, 4, where(peers[0]));
  assert.equal(where(peers[0]), where(peers[1]), 'both peers hold the same rifts');
  for (const q of peers[0].portalList) assert(Number.isInteger(q.x) && Number.isInteger(q.y));
  console.log('synced rifts:', where(peers[1]));
}
console.log('Co-op placement, transit, duel isolation, plate delay and chamber routes, peer message validation passed');
