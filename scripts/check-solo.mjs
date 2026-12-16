// Headless checks for the solo puzzle chambers.
//  1. Level data: one spawn, an exit, every door has a plate or switch, cubes rest on floor.
//  2. No bypass: the exit is sealed behind each door, standing on a plate gives no rift
//     shot past its door, no straight bolt reaches a switch, and without rifts the exit
//     cannot be walked or jumped to.
//  3. Solvable: the intended solution of each chamber (scripts/solo-solutions.mjs) is
//     replayed against the real simulation and must reach the exit.
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { SOLO_LEVELS } = await import('../src/levels-solo.js');
const { parseLevel } = await import('../src/levels.js');
const { World, raycast, findPortalSpot, moveBody } = await import('../src/world.js');
const { TILE, COLS, ROWS, T, STEP, PLAYER_W, PLAYER_H, BOLT_S, BOLT_SPEED, CUBE_S } = await import('../src/constants.js');
const { SoloGame, parseProgress, formatProgress, withDone, isUnlocked, firstOpen, withFireLabel } = await import('../src/solo.js');
const { SOLUTIONS } = await import('./solo-solutions.mjs');

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };
const NO_INPUT = { left: false, right: false, jump: false, jumpPressed: false, fire: false, portal0: false, portal1: false, grab: false, reset: false };

// ---------- helpers ----------
// Air cells connected to the spawn while the given door keys stay shut. Every rift shot
// and every bolt travels through connected air, so nothing outside this set can be
// reached, seen or shot at without opening one of those doors.
function flood(lv, shut) {
  const w = new World(lv);
  for (const k of Object.keys(w.doorOpen)) w.doorOpen[k] = !shut.includes(k);
  const seen = new Uint8Array(COLS * ROWS);
  const start = [Math.floor(lv.spawns[0].x / TILE), Math.floor((lv.spawns[0].y - 1) / TILE)];
  const todo = [start];
  seen[start[1] * COLS + start[0]] = 1;
  while (todo.length) {
    const [x, y] = todo.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seen[ny * COLS + nx] || w.solidAt(nx, ny)) continue;
      seen[ny * COLS + nx] = 1;
      todo.push([nx, ny]);
    }
  }
  return seen;
}
const goalIn = (lv, seen) => lv.goals.some((g) => seen[g.ty * COLS + g.tx]);

// Runs a solution script. Returns the game and whether the chamber was completed.
function replay(def, solve, opts) {
  const cur = { ...NO_INPUT, aimX: 0, aimY: 0 };
  let complete = false;
  const game = new SoloGame({ def, demo: true, names: ['TEST'], input: { snapshot: () => ({ ...cur }) }, onEvent: (e) => { if (e === 'levelComplete') complete = true; } });
  const script = solve(game, opts);
  let error = null, ticks = 0;
  for (; ticks < 60 * 120 && !complete; ticks++) {
    let step;
    try { step = script.next(); } catch (e) { error = e.message; break; }
    Object.assign(cur, NO_INPUT, step.value || {});
    game.update(STEP);
    if (step.done) break;
  }
  return { game, complete, error, seconds: ticks / 60 };
}

// Where can the player get with no rifts at all? Breadth-first over standing positions,
// trying walks, walk-offs and many jump shapes in the real simulation.
function exploreWithoutRifts(def) {
  const cur = { ...NO_INPUT, aimX: 0, aimY: 0 };
  const game = new SoloGame({ def, demo: true, names: ['TEST'], input: { snapshot: () => ({ ...cur }) } });
  const p = game.players[0], b = p.body, w = game.world;
  const set = (inp) => Object.assign(cur, NO_INPUT, inp);
  for (let i = 0; i < 60; i++) game.update(STEP);
  const moves = [];
  for (const d of [-1, 1]) for (const n of [2, 6, 14]) for (const air of [-1, 0, 1]) moves.push({ run: d, runTicks: n, jump: false, air0: air, sw: 999, air1: air });
  for (const run of [-1, 0, 1]) for (const hold of [4, 60]) for (const air0 of [-1, 0, 1]) {
    moves.push({ run, runTicks: run ? 12 : 0, jump: true, hold, air0, sw: 999, air1: air0 });
    for (const sw of [8, 16, 24]) for (const air1 of [-1, 0, 1]) if (air1 !== air0) moves.push({ run, runTicks: run ? 12 : 0, jump: true, hold, air0, sw, air1 });
  }
  const dirInput = (d) => (d < 0 ? { left: true } : d > 0 ? { right: true } : {});
  const key = () => `${Math.round(b.x / 6)},${Math.round(b.y / 4)}`;
  const start = { x: b.x, y: b.y };
  const seen = new Set([key()]);
  const todo = [start];
  let reached = null;
  const tick = (inp) => {
    set(inp);
    game.update(STEP);
    if (p.alive && w.overlapsType(b.x, b.y, b.w, b.h, T.GOAL)) reached = { x: b.x, y: b.y };
    return p.alive;
  };
  while (todo.length && !reached) {
    const from = todo.shift();
    for (const m of moves) {
      // Every move starts from rest at a standing spot, with the doors as that spot leaves them
      // (shut, unless the spot is on a plate), not as the previous move left them.
      for (const k of Object.keys(w.doorOpen)) { w.doorOpen[k] = false; game.releaseTime[k] = 0; }
      Object.assign(b, { x: from.x, y: from.y, vx: 0, vy: 0, onGround: true });
      Object.assign(p, { alive: true, coyote: 0.1, jumpBuf: 0, jumping: false });
      let alive = true;
      for (let i = 0; i < m.runTicks && alive; i++) alive = tick(dirInput(m.run));
      if (alive && m.jump) alive = tick({ ...dirInput(m.air0), jump: true, jumpPressed: true });
      for (let i = 1; alive && i < 240; i++) {
        if (b.onGround && (i > 2 || !m.jump)) break;
        alive = tick({ ...dirInput(i < m.sw ? m.air0 : m.air1), jump: m.jump && i < m.hold });
      }
      for (let i = 0; alive && i < 30 && Math.abs(b.vx) > 1; i++) alive = tick({});
      if (!alive || !b.onGround) continue;
      const k = key();
      if (seen.has(k)) continue;
      seen.add(k);
      todo.push({ x: b.x, y: b.y });
    }
  }
  return { reached, spots: seen.size };
}

// Is there any place a living player could stand, fall or fly from which a straight bolt
// hits a switch? Rays are cast back from the switch faces to find every point with a
// clear line; each such point is then tried as a real gun position with a real bolt.
function directSwitchShot(lv) {
  const w = new World(lv);
  const tried = new Set();
  for (const s of lv.switches) {
    for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (w.solidAt(s.tx + nx, s.ty + ny)) continue;
      for (let k = 1; k < TILE; k += 2) {
        const fx = s.tx * TILE + (nx > 0 ? TILE + 0.01 : nx < 0 ? -0.01 : k);
        const fy = s.ty * TILE + (ny > 0 ? TILE + 0.01 : ny < 0 ? -0.01 : k);
        for (let a = -89.75; a < 90; a += 0.25) {
          const base = Math.atan2(ny, nx) + a * Math.PI / 180;
          const dx = Math.cos(base), dy = Math.sin(base);
          const hit = raycast(w, fx, fy, dx, dy);
          const len = hit ? hit.t : 0;
          for (let t = 6; t < len; t += 2) {
            const gx = Math.round((fx + dx * t) / 2) * 2, gy = Math.round((fy + dy * t) / 2) * 2;
            const id = `${gx},${gy},${Math.round(a * 4)},${k},${nx},${ny}`;
            if (tried.has(id)) continue;
            tried.add(id);
            for (const facing of [-1, 1]) {
              const bx = gx - facing * 5, by = gy + 6;
              if (w.boxOverlapsSolid(bx, by, PLAYER_W, PLAYER_H)) continue;
              if (w.overlapsType(bx, by, PLAYER_W, PLAYER_H, T.HAZARD, 8)) continue; // already dissolved
              // Same steps as Game.fireBolt + SoloGame.updateBolts.
              const bolt = { x: gx - dx * 12, y: gy - dy * 12, w: BOLT_S, h: BOLT_S, vx: -dx * BOLT_SPEED, vy: -dy * BOLT_SPEED };
              if (w.solidAt(Math.floor(bolt.x / TILE), Math.floor(bolt.y / TILE))) continue;
              for (let i = 0; i < 150; i++) {
                if (!moveBody(bolt, STEP, w, [], true).hit) continue;
                if (w.overlapsType(bolt.x, bolt.y, bolt.w + 4, bolt.h + 4, T.SWITCH)) return { x: bx, y: by, facing };
                break;
              }
            }
          }
        }
      }
    }
  }
  return null;
}

// Standing on a plate holds its door open. From there, can a rift be opened past the door?
function riftPastDoor(lv, plate, sealed) {
  const w = new World(lv);
  w.doorOpen[plate.key] = true;
  const floorY = (plate.ty + 1) * TILE;
  for (let x = plate.tx * TILE - 10; x <= (plate.tx + 1) * TILE + 10; x += 4) {
    for (let lift = 0; lift <= 12; lift += 4) {
      for (const facing of [-1, 1]) {
        const ox = x + facing * 5, oy = floorY - lift - PLAYER_H / 2 - 6;
        for (let a = 0; a < 360; a += 0.5) {
          const hit = raycast(w, ox, oy, Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180));
          const spot = findPortalSpot(w, hit, []);
          if (!spot) continue;
          const cx = Math.floor((spot.x + spot.nx * 8) / TILE), cy = Math.floor((spot.y + spot.ny * 8) / TILE);
          if (!sealed[cy * COLS + cx]) return spot;
        }
      }
    }
  }
  return null;
}

// ---------- 1 + 2: level data and bypasses ----------
ok(SOLO_LEVELS.length === 12, `${SOLO_LEVELS.length} solo chambers`);
ok(SOLO_LEVELS.every((d, i) => d.name.startsWith(String(i + 1).padStart(2, '0') + ' · ')), 'chambers are numbered 01-12 in order');
ok(new Set(SOLO_LEVELS.map((d) => d.id)).size === SOLO_LEVELS.length, 'chamber ids are unique');
for (const def of SOLO_LEVELS) {
  let lv;
  try { lv = parseLevel(def); } catch (e) { ok(false, e.message); continue; }
  const id = def.id;
  const w = new World(lv);
  ok(def.solo && lv.mode === 'coop' && lv.spawns[0] && !lv.spawns[1], `${id}: one spawn, runs on the co-op rules`);
  ok(lv.hint.length > 20 && lv.hint.length <= 110 && !lv.hint.includes('\n'), `${id}: has a one-line hint (${lv.hint.length} chars)`);
  ok(SOLUTIONS[id], `${id}: has a scripted solution`);

  const s = lv.spawns[0];
  const body = { x: s.x, y: s.y - PLAYER_H / 2 - 0.01, w: PLAYER_W, h: PLAYER_H, vx: 0, vy: 0 };
  ok(!w.boxOverlapsSolid(body.x, body.y, body.w, body.h), `${id}: spawn is free`);
  for (let i = 0; i < 60; i++) { body.vy += 1900 / 60; moveBody(body, STEP, w, []); }
  ok(body.onGround && !w.overlapsType(body.x, body.y, body.w, body.h, T.HAZARD, 8), `${id}: spawn lands safely`);

  ok(lv.goals.length > 0 && goalIn(lv, flood(lv, [])), `${id}: has an exit, connected to the spawn once every door is open`);
  const openers = [...lv.buttons, ...lv.switches];
  ok(openers.every((o) => lv.doors.some((d) => d.key === o.key)), `${id}: every plate and switch has a door`);
  ok(lv.doors.every((d) => openers.some((o) => o.key === d.key)), `${id}: every door has a plate or a switch`);
  // A keyhole plate is meant to be stood on: its door only has to stay open while you shoot a rift through it.
  const keyhole = def.keyhole || [];
  ok(lv.buttons.every((b) => keyhole.includes(b.key)) || lv.cubes.length > 0, `${id}: a chamber with cube plates has a cube`);
  for (const c of lv.cubes) {
    const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE);
    // A cube that falls into plasma or out of the world reappears here (Game.respawnCube).
    ok(w.tile(tx, ty) === T.EMPTY && w.solidAt(tx, ty + 1) && w.tile(tx, ty + 1) !== T.PAD, `${id}: the cube's home (${tx},${ty}) is open floor, so a lost cube comes back in reach of the same route`);
    ok(c.y + CUBE_S / 2 <= (ty + 1) * TILE, `${id}: the cube rests on the floor`);
  }

  const keys = [...new Set(lv.doors.map((d) => d.key))];
  for (const k of keys) {
    // A door either seals the exit or locks away the cube the exit needs.
    const seen = flood(lv, [k]);
    const cubeLocked = lv.cubes.length > 0 && lv.cubes.every((c) => !seen[Math.floor(c.y / TILE) * COLS + Math.floor(c.x / TILE)]);
    ok(!goalIn(lv, seen) || cubeLocked, `${id}: with door ${k} shut the ${goalIn(lv, seen) ? 'cube' : 'exit'} is sealed off (no rift, shot or jump gets around it)`);
  }
  for (const plate of lv.buttons) {
    const sealed = flood(lv, [plate.key]);
    const spot = riftPastDoor(lv, plate, sealed);
    if (keyhole.includes(plate.key)) ok(!!spot, `${id}: keyhole: standing on plate ${plate.key.toLowerCase()} gives a rift shot past door ${plate.key} (the intended trick)`);
    else ok(!spot, `${id}: standing on plate ${plate.key.toLowerCase()} gives no rift shot past door ${plate.key}${spot ? ` (found ${spot.x},${spot.y})` : ''}`);
    const door = lv.doors.filter((d) => d.key === plate.key).map((d) => Math.hypot(d.tx - plate.tx, d.ty - plate.ty));
    ok(Math.min(...door) >= 6, `${id}: plate ${plate.key.toLowerCase()} is ${Math.min(...door).toFixed(0)} tiles from its door (too far to dash through)`);
  }
  if (lv.switches.length) {
    const shot = directSwitchShot(lv);
    ok(!shot, `${id}: no straight bolt reaches the switch from anywhere a living player can be${shot ? ` (found body at ${shot.x},${shot.y} facing ${shot.facing})` : ''}`);
  }
  const ex = exploreWithoutRifts(def);
  ok(!ex.reached, `${id}: without rifts the exit is out of reach (${ex.spots} standing spots explored)`);
}

// The two bypass detectors must themselves work: each is run on a broken chamber.
{
  const byId = (id) => SOLO_LEVELS.find((d) => d.id === id);
  const open = byId('blindshot').map.map((row, y) => (y === 16 ? 'X' + '.'.repeat(9) + row.slice(10) : row));
  ok(!!directSwitchShot(parseLevel({ ...byId('blindshot'), map: open })), 'control: with the channel roof removed, the straight-bolt check does find a shot');
  const low = byId('link').map.map((row, y) => (y >= 9 && y <= 15 ? row.slice(0, 30) + '.'.repeat(9) + row.slice(39) : y >= 6 && y <= 8 ? row.replaceAll('G', '.') : row));
  for (const y of [15, 16, 17]) low[y] = low[y].slice(0, 34) + 'GGG' + low[y].slice(37);
  ok(!!exploreWithoutRifts({ ...byId('link'), map: low }).reached, 'control: with the ledge lowered to a jumpable step, the no-rift explorer does reach the exit');
  const near = byId('handoff').map.map((row, y) => (y === 17 ? row.slice(0, 25) + '.' + row.slice(26, 31) + 'b' + row.slice(32) : row));
  ok(!!exploreWithoutRifts({ ...byId('handoff'), map: near }).reached, 'control: with plate b next to door B, the no-rift explorer does dash through');
}

// ---------- 3: replays ----------
for (const def of SOLO_LEVELS) {
  const solve = SOLUTIONS[def.id];
  if (!solve) continue;
  const r = replay(def, solve);
  ok(r.complete && !r.error, `${def.id}: the scripted solution reaches the exit${r.complete ? ` in ${r.seconds.toFixed(1)}s, ${r.game.deaths} deaths` : `: ${r.error || 'ran out of script'}`}`);
}
// No softlock on the shelf chambers: fall off with no rifts, climb back, then solve.
for (const id of ['momentum', 'circuit']) {
  const r = replay(SOLO_LEVELS.find((d) => d.id === id), SOLUTIONS[id], { fallFirst: true });
  ok(r.complete && !r.error, `${id}: after falling off the shelf with no rifts, the ceiling panel leads back up and the chamber is still solvable${r.error ? `: ${r.error}` : ''}`);
}
// The fling must be forgiving: whatever sideways drift (up to full run speed) and offset
// the player has when they hit the floor rift, falling from the shelf lands them on the
// target. In chamber 2 the same sweep at jump speed must never get there.
function flingSweep(def, floorRift, faceRift, speed, targetY) {
  let good = 0, runs = 0;
  for (const vx of [-270, -180, -90, 0, 90, 180, 270]) for (const off of [-22, -11, 0, 11, 22]) for (const hold of [true, false]) {
    const cur = { ...NO_INPUT, aimX: 0, aimY: 0, left: hold };
    const game = new SoloGame({ def, demo: true, names: ['TEST'], input: { snapshot: () => ({ ...cur }) } });
    game.portals[0] = [floorRift, faceRift].map((r, slot) => ({ ...r, owner: 0, slot, color: '#fff', born: 0, link: null }));
    game.relink();
    const b = game.players[0].body;
    Object.assign(b, { x: floorRift.x + off, y: floorRift.y - PLAYER_H / 2 - 4, vx, vy: speed, onGround: false });
    for (let i = 0; i < 240 && !(b.tp > 0 && b.onGround); i++) game.update(STEP);
    runs++;
    if (b.tp > 0 && b.onGround && b.y < targetY) good++;
  }
  return { good, runs };
}
{
  const byId = (id) => SOLO_LEVELS.find((d) => d.id === id);
  const fall = (tiles) => Math.sqrt(2 * 1900 * tiles * TILE); // speed after falling that far
  const m = { floor: { x: 14 * TILE, y: 20 * TILE, nx: 0, ny: -1 }, face: { x: 20 * TILE, y: 7 * TILE, nx: -1, ny: 0 } };
  const c = { floor: { x: 15 * TILE, y: 16 * TILE, nx: 0, ny: -1 }, face: { x: 19 * TILE, y: 6 * TILE, nx: -1, ny: 0 } };
  const a = flingSweep(byId('momentum'), m.floor, m.face, fall(16), 14 * TILE);
  ok(a.good === a.runs, `momentum: the fling from the shelf reaches the exit island for every entry drift and offset tried (${a.good}/${a.runs})`);
  const j = flingSweep(byId('momentum'), m.floor, m.face, 640, 14 * TILE);
  ok(j.good === 0, `momentum: at jump speed no entry drift or offset reaches the exit island (${j.good}/${j.runs})`);
  const f = flingSweep(byId('circuit'), c.floor, c.face, fall(13), 12 * TILE);
  ok(f.good === f.runs, `circuit: the fling from the shelf reaches the bunker roof for every entry drift and offset tried (${f.good}/${f.runs})`);
}
// Control runs: the same solutions with their key step left out must fail.
{
  const byId = (id) => SOLO_LEVELS.find((d) => d.id === id);
  const slow = replay(byId('momentum'), SOLUTIONS.momentum, { fromShelf: false });
  ok(!slow.complete && /fell short/.test(slow.error || ''), `momentum: a jump into the floor rift is too slow to cross (${slow.error || 'completed'})`);
  const noCube = replay(byId('courier'), SOLUTIONS.courier, { useCube: false });
  ok(!noCube.complete, `courier: without the cube door A stays shut (${noCube.error || 'completed'})`);
  const noBolt = replay(byId('blindshot'), SOLUTIONS.blindshot, { fire: false });
  ok(!noBolt.complete, `blindshot: without the bolt door S stays shut (${noBolt.error || 'completed'})`);
}

// Chambers 06-12: the same solutions with their key step left out must fail.
{
  const byId = (id) => SOLO_LEVELS.find((d) => d.id === id);
  const fails = (id, opts, what) => {
    const r = replay(byId(id), SOLUTIONS[id], opts);
    ok(!r.complete, `${id}: ${what} (${r.error || 'completed'})`);
    return r;
  };
  fails('updraft', { roof: false }, 'without the roof rift the pad only bumps your head');
  fails('keyhole', { onPlate: false }, 'off the plate, door A is shut and no rift gets past it');
  fails('airmail', { roof: false }, 'without the roof rift the cube never reaches plate a');
  fails('handoff', { keyhole: false }, 'without standing on plate a there is no rift into the storeroom');
  fails('freefall', { falls: 1 }, 'one fall down the shaft is too slow to reach the ledge');
  fails('overdrive', { falls: 1 }, 'one fall down the shaft is too slow to reach the shelf');
  fails('overdrive', { cube: false }, 'without the cube carried up, door A stays shut');
  const weak = fails('catapult', { falls: 1 }, 'a cube launched after one fall stops short of plate a');
  const c = weak.game.cubes[0].body;
  ok(c.x + CUBE_S / 2 < 23 * TILE && c.y > 16 * TILE, `catapult: that weak cube stops in the open trench, where you can pick it up again (x ${c.x.toFixed(0)})`);
}
// AIRMAIL: wherever the cube sits in the pad pit, the pad and the two rifts deliver it onto
// plate a. Thrown by hand at a run it barely gets into the slot.
{
  const def = SOLO_LEVELS.find((d) => d.id === 'airmail');
  const roof = { x: 21 * TILE, y: 13 * TILE, nx: 0, ny: 1 }, wall = { x: TILE, y: 16 * TILE, nx: 1, ny: 0 };
  let good = 0, runs = 0;
  for (let off = -19; off <= 19; off += 4) {
    const game = new SoloGame({ def, demo: true, names: ['TEST'], input: { snapshot: () => ({ ...NO_INPUT }) } });
    game.portals[0] = [roof, wall].map((r, slot) => ({ ...r, owner: 0, slot, color: '#fff', born: 0, link: null }));
    game.relink();
    game.players[0].body.x = 5 * TILE;
    Object.assign(game.cubes[0].body, { x: 21 * TILE + off, y: 17 * TILE, vx: 0, vy: 0 });
    for (let i = 0; i < 300; i++) game.update(STEP);
    runs++;
    if (game.world.doorOpen.A) good++;
  }
  ok(good === runs, `airmail: from every spot in the pad pit the cube lands on plate a (${good}/${runs})`);
  const cur = { ...NO_INPUT, aimX: 0, aimY: 0 };
  const game = new SoloGame({ def, demo: true, names: ['TEST'], input: { snapshot: () => ({ ...cur }) } });
  const b = game.players[0].body;
  Object.assign(b, { x: 8 * TILE, y: 18 * TILE - PLAYER_H / 2 - 1 });
  game.players[0].holding = 0;
  for (let i = 0; i < 40; i++) { Object.assign(cur, NO_INPUT, { right: true, aimX: 40 * TILE, aimY: b.y }); game.update(STEP); }
  Object.assign(cur, NO_INPUT, { grab: true, aimX: 40 * TILE, aimY: b.y });
  game.update(STEP);
  for (let i = 0; i < 180; i++) { Object.assign(cur, NO_INPUT); game.update(STEP); }
  ok(game.players[0].holding < 0 && !game.world.doorOpen.A, `airmail: a cube thrown at a run stops short of plate a (at x ${game.cubes[0].body.x.toFixed(0)})`);
}
// FREEFALL and OVERDRIVE: moving rift A to the pit floor while you fall is not a timing trick.
// Aiming at the panel from anywhere in the shaft opens the rift almost every time.
for (const id of ['freefall', 'overdrive']) {
  const w = new World(parseLevel(SOLO_LEVELS.find((d) => d.id === id)));
  let hits = 0, n = 0;
  for (let x = 75; x <= 117; x += 4) for (let y = 300; y <= 557; y += 4) for (const ax of [-12, 0, 12]) for (const ay of [0, 10, 24]) {
    n++;
    const gx = x + 5, gy = y - 6;
    if (findPortalSpot(w, raycast(w, gx, gy, 9 * TILE + ax - gx, 20 * TILE + ay - gy), [])) hits++;
  }
  ok(hits / n > 0.9, `${id}: aiming at the pit floor from anywhere in the shaft opens the rift ${(100 * hits / n).toFixed(0)}% of the time`);
}

// ---------- progress ----------
{
  const ids = SOLO_LEVELS.map((d) => d.id);
  const none = parseProgress(null);
  ok(none.size === 0 && isUnlocked(none, 0) && !isUnlocked(none, 1), 'progress: a new player has only chamber 1 unlocked');
  ok(parseProgress('not json').size === 0 && parseProgress('{"done":"x"}').size === 0 && parseProgress('{"done":["nope"]}').size === 0, 'progress: unreadable or unknown saved data counts as no progress');
  const one = parseProgress(formatProgress(withDone(none, ids[0])));
  ok(one.has(ids[0]) && isUnlocked(one, 1) && !isUnlocked(one, 2) && firstOpen(one) === 1, 'progress: solving a chamber unlocks the next one, and survives a save and load');
  const all = ids.reduce(withDone, none);
  ok(ids.every((_, i) => isUnlocked(all, i)) && firstOpen(all) === 0, 'progress: everything is unlocked once all are solved');
  ok(withFireLabel({ hint: 'Press {fire}.' }, 'FIRE').hint === 'Press FIRE.', 'hints name the fire control for the device');
}

console.log(fails ? `\n${fails} solo check(s) failed` : '\nall solo checks passed');
process.exit(fails ? 1 : 0);
