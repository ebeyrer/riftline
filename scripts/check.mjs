// Headless checks: level validity and core physics (portal transit, pads, collisions).
import { BATTLE_LEVELS, COOP_LEVELS, parseLevel } from '../src/levels.js';
import { World, moveBody, raycast, findPortalSpot } from '../src/world.js';
import { PHYS, PLAYER_W, PLAYER_H, TILE, T, PLAYER_STYLE } from '../src/constants.js';
import { pigment } from '../src/watercolor.js';
import { SpriteCache, SPRITE_LIMIT, keys as sprites, legPose, hash } from '../src/watercolor-sprites.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

const sim = (w, b, portals, secs, each) => {
  for (let i = 0; i < secs * 60; i++) {
    b.vy = Math.min(b.vy + PHYS.gravity / 60, PHYS.maxSpeed);
    const r = moveBody(b, 1 / 60, w, portals);
    if (r.pad) b.vy = -PHYS.padVel;
    each?.(r, i);
  }
};

for (const def of [...BATTLE_LEVELS, ...COOP_LEVELS]) {
  let lv;
  try { lv = parseLevel(def); } catch (e) { ok(false, e.message); continue; }
  const w = new World(lv);
  for (const [i, s] of lv.spawns.entries()) {
    const b = { x: s.x, y: s.y - PLAYER_H / 2 - 0.01, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0 };
    ok(!w.boxOverlapsSolid(b.x, b.y, b.w, b.h), `${def.id}: spawn ${i + 1} is free`);
    sim(w, b, [], 1);
    ok(b.onGround && !w.overlapsType(b.x, b.y, b.w, b.h, T.HAZARD, 8), `${def.id}: spawn ${i + 1} lands safely`);
  }
  // count portalable surfaces reachable from spawn 1 by sweeping rays
  const s = lv.spawns[0];
  let spots = 0;
  for (let a = 0; a < 360; a += 3) {
    const hit = raycast(w, s.x, s.y - 25, Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180));
    if (findPortalSpot(w, hit, [])) spots++;
  }
  ok(spots > 10, `${def.id}: ${spots}/120 aim directions from spawn give a legal rift`);
}

// Portal physics on a synthetic box room.
{
  const rows = Array.from({ length: 22 }, (_, y) => (y === 0 || y >= 18 ? '#'.repeat(40) : '#' + '.'.repeat(38) + '#'));
  rows[17] = '#' + '.'.repeat(2) + '1' + '.'.repeat(30) + '2' + '.'.repeat(4) + '#';
  const lv = parseLevel({ id: 'box', mode: 'battle', map: rows });
  const w = new World(lv);
  // floor portal under x=5..6 tiles, wall portal on right wall facing left at rows 10-11
  const floorHit = raycast(w, 6 * TILE, 10 * TILE, 0, 1);
  const A = findPortalSpot(w, floorHit, []);
  const wallHit = raycast(w, 20 * TILE, 10.6 * TILE, 1, 0);
  const B = findPortalSpot(w, wallHit, [A]);
  ok(A && A.ny === -1 && A.y === 18 * TILE, 'floor rift placed on floor face');
  ok(B && B.nx === -1 && B.x === 39 * TILE, 'wall rift placed on right wall face');
  A.link = B; B.link = A;
  const b = { x: A.x, y: 4 * TILE, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0 };
  let tp = 0, speedAtTp = 0, maxVx = 0;
  sim(w, b, [A, B], 0.9, (r) => { if (r.tp.length) { tp++; speedAtTp = -b.vx; } maxVx = Math.max(maxVx, Math.abs(b.vx)); });
  ok(tp === 1, `falling body crosses the floor rift once (tp=${tp})`);
  ok(speedAtTp > 700, `momentum kept: exits wall rift moving left at ${speedAtTp.toFixed(0)} px/s`);

  // floor-to-floor launch
  const C = findPortalSpot(w, raycast(w, 30 * TILE, 10 * TILE, 0, 1), [A]);
  A.link = C; C.link = A;
  const b2 = { x: A.x, y: 3 * TILE, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0 };
  let apex = 1e9, crossed = false;
  sim(w, b2, [A, C], 1.2, (r) => { if (r.tp.length) crossed = true; if (crossed) apex = Math.min(apex, b2.y); });
  ok(crossed && apex < 6 * TILE, `floor-to-floor rift launches high (apex y=${apex.toFixed(0)})`);
  ok(!w.boxOverlapsSolid(b2.x, b2.y, b2.w, b2.h), 'body never ends inside a wall');

  // portal overlap rejection + bad surfaces
  ok(!findPortalSpot(w, raycast(w, 6 * TILE + 10, 10 * TILE, 0, 1), [A]), 'overlapping rift is rejected');
  const D = findPortalSpot(w, raycast(w, 20 * TILE, 10 * TILE, 0, -1), []);
  ok(D && D.ny === 1, 'ceiling rift faces down');
}

// Jump pads reach their intended ledges.
{
  const lv = parseLevel(COOP_LEVELS[1]);
  const w = new World(lv);
  const padX = 8 * TILE + 16;
  const b = { x: padX, y: 18 * TILE, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0 };
  let minY = 1e9;
  sim(w, b, [], 1.2, () => { minY = Math.min(minY, b.y + PLAYER_H / 2); });
  ok(minY < 10 * TILE - 20, `slingshot pad launches above the shelf (feet reach y=${minY.toFixed(0)}, shelf top ${10 * TILE})`);
  // The intended solution: step off the shelf into a floor rift, fly out of the far floor rift onto the ledge.
  const A = { x: 14 * TILE, y: 19 * TILE, nx: 0, ny: -1 }, B = { x: 29 * TILE, y: 19 * TILE, nx: 0, ny: -1 };
  A.link = B; B.link = A;
  const p = { x: 13 * TILE + 20, y: 10 * TILE - PLAYER_H / 2, w: PLAYER_W, h: PLAYER_H, vx: 120, vy: 0, tp: 0 };
  let landed = false;
  for (let i = 0; i < 240; i++) {
    if (p.tp > 0) p.vx = Math.min(p.vx + PHYS.airAccel / 60, PHYS.runSpeed); else if (p.y > 11 * TILE) p.vx = 0;
    p.vy = Math.min(p.vy + PHYS.gravity / 60, PHYS.maxSpeed);
    moveBody(p, 1 / 60, w, [A, B]);
    if (p.onGround && p.tp > 0 && p.y < 12 * TILE && p.x > 32 * TILE) { landed = true; break; }
  }
  ok(landed, `slingshot fling lands on the exit ledge (end ${p.x.toFixed(0)},${p.y.toFixed(0)})`);
}

// Co-op routes: the intended rift shots must be possible.
{
  const hs = new World(parseLevel(COOP_LEVELS[0]));
  const from = { x: 12 * TILE + 16, y: 17 * TILE + 6 };
  let best = null;
  for (let tx = 21; tx < 38 && !best; tx++) {
    const hit = raycast(hs, from.x, from.y, tx * TILE + 16 - from.x, 16 - from.y);
    const sp = findPortalSpot(hs, hit, []);
    if (sp && sp.x > 21 * TILE) best = sp;
  }
  ok(!!best, `handshake: plate-holder can rift over the wall (${best ? best.x + ',' + best.y : 'none'})`);

  const fr = new World(parseLevel(COOP_LEVELS[2]));
  let shelf = null;
  for (let fx = 12; fx < 20 && !shelf; fx++) for (let tx = 1; tx < 10 && !shelf; tx++) {
    const ox = fx * TILE + 16, oy = 18 * TILE + 6;
    const sp = findPortalSpot(fr, raycast(fr, ox, oy, tx * TILE + 16 - ox, 16 - oy), []);
    if (sp && sp.ny === 1 && sp.y === TILE && sp.x <= 9 * TILE) shelf = sp;
  }
  ok(!!shelf, `freight: a ceiling rift above the cube shelf is reachable from the floor (${shelf ? shelf.x : 'none'})`);
  if (shelf) {
    const floor = findPortalSpot(fr, raycast(fr, 14 * TILE, 15 * TILE, 0, 1), [shelf]);
    shelf.link = floor; floor.link = shelf;
    const p = { x: floor.x, y: 17 * TILE, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0, tp: 0 };
    sim(fr, p, [shelf, floor], 1.5);
    ok(p.tp === 1 && p.onGround && p.y < 9 * TILE, `freight: dropping through lands on the cube shelf (${p.x.toFixed(0)},${p.y.toFixed(0)})`);
  }
}

// Watercolor character sprites: cache keys are deterministic and the set stays small.
{
  let built = 0;
  const cache = new SpriteCache((key) => ({ key, n: ++built }));
  const seen = new Set();
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 20000; i++) {
    const st = PLAYER_STYLE[i % 2], f = rnd() < 0.5 ? 1 : -1, variant = Math.floor(rnd() * 6);
    const main = pigment(st.main), pose = legPose(rnd() < 0.8, Math.sin(rnd() * 40));
    const k = [
      sprites.body(main, st.dark, f, rnd() < 0.2, pigment(st.portals[i % 2 ? 0 : 1]), variant),
      sprites.body(main, st.dark, f, false, pigment(st.portals[(i >> 1) % 2]), variant),
      sprites.legs(main, f, pose), sprites.gun(main, variant), sprites.gun(pigment(st.portals[i % 2]), variant),
      sprites.ghost(main), sprites.bolt(main), sprites.drop(main), sprites.cube(variant), sprites.mark(),
      sprites.rift(pigment(st.portals[(i >> 2) % 2])),
    ];
    for (const key of k) { seen.add(key); cache.get(key); }
  }
  ok(seen.size <= SPRITE_LIMIT, `watercolor sprites: ${seen.size} distinct painted sprites fit the cache (${SPRITE_LIMIT})`);
  ok(built === seen.size && cache.size === seen.size, `watercolor sprites: each sprite is painted once (${built} paints)`);
  ok(hash('body/x') === hash('body/x') && hash('body/x') !== hash('body/y'), 'watercolor sprites: paint seeds are stable per sprite');
  const small = new SpriteCache((key) => key, 4);
  for (let i = 0; i < 50; i++) small.get(`k${i}`);
  ok(small.size === 4, 'watercolor sprites: cache never grows past its limit');
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
