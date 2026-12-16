// The intended solution of every solo chamber, written as a script of inputs.
// Each solution is a generator: every `yield` is the input for one 60 Hz tick, in the
// same shape Input.snapshot() returns (aimX/aimY stay where they were last put).
// scripts/check-solo.mjs replays them headless against the real simulation.
import { TILE } from '../src/constants.js';

const T = TILE;
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

export function helpers(g) {
  const p = g.players[0];
  const b = p.body;
  const h = {
    p, b,
    *wait(ticks, input = {}) { for (let i = 0; i < ticks; i++) yield input; },
    *until(pred, input = {}, timeout = 600, what = 'condition') {
      for (let i = 0; !pred(); i++) {
        if (i >= timeout) throw new Error(`timed out waiting for ${what} at ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
        yield typeof input === 'function' ? input() : input;
      }
    },
    *settle() { yield* h.until(() => b.onGround && Math.abs(b.vx) < 5, {}, 300, 'standing still'); },
    // Open rift `slot` by aiming at a world point. `want` pins down where it must land:
    // a missing panel or a blocked line of sight fails the replay here.
    *rift(slot, x, y, want = {}) {
      yield { aimX: x, aimY: y, [slot ? 'portal1' : 'portal0']: true };
      const r = g.portals[0][slot];
      const ok = r && Object.entries(want).every(([k, v]) => near(r[k], v));
      if (!ok) throw new Error(`rift ${slot ? 'B' : 'A'} aimed at ${x},${y} ${r ? `opened at ${r.x},${r.y} facing ${r.nx},${r.ny}` : 'did not open'}; wanted ${JSON.stringify(want)}`);
    },
    // Walk to x and stop there (within a few pixels).
    *runTo(x, timeout = 900) {
      const dir = Math.sign(x - b.x);
      yield* h.until(() => (x - b.x) * dir <= 14, dir > 0 ? { right: true } : { left: true }, timeout, `walking to x=${x}`);
      yield* h.settle();
    },
    // In the air: steer toward x until `pred` holds.
    *steer(x, pred, timeout = 300, what = 'landing') {
      yield* h.until(pred, () => (b.x < x - 3 ? { right: true } : b.x > x + 3 ? { left: true } : {}), timeout, what);
    },
    // Shuffle to an exact x with single-tick taps (for standing right on an edge).
    *creepTo(x) {
      yield* h.runTo(x);
      for (let i = 0; i < 80 && Math.abs(x - b.x) > 1.5; i++) {
        yield x > b.x ? { right: true } : { left: true };
        yield* h.settle();
      }
    },
    // A condition that turns true once the player has gone through a rift, counted from now.
    throughRift() { const n = b.tp; return () => b.tp > n; },
    *finish() { yield* h.until(() => g.state === 'over', {}, 180, 'the exit to register'); },
  };
  return h;
}

// Chambers 2 and 5 start on a high shelf. A player who drops off it without rifts is
// not stuck: a rift on the floor panel and one on the ceiling panel lead back up.
function* fallThenClimbBack(g, h, { edge, floorY, standX, ceilX, floorAimX, shelfY }) {
  yield* h.settle();
  yield* h.until(() => h.b.x > edge * T + 40, { right: true }, 300, 'walking off the shelf');
  yield* h.steer(standX, () => h.b.onGround, 300, 'landing on the floor');
  yield* h.runTo(standX);
  yield* h.rift(0, ceilX, 20, { y: T, ny: 1 });
  yield* h.rift(1, floorAimX, floorY * T, { y: floorY * T, ny: -1 });
  yield* h.until(h.throughRift(), { left: true }, 300, 'stepping into the floor rift');
  yield* h.until(() => h.b.onGround, { left: true }, 240, 'landing back on the shelf');
  yield* h.settle();
  if (h.b.y > shelfY * T) throw new Error(`did not get back onto the shelf (at ${h.b.x.toFixed(0)},${h.b.y.toFixed(0)})`);
  yield { reset: true }; // close both rifts (R): a new rift cannot overlap your other one
}

export const SOLUTIONS = {
  // 01 LINK: rift A on the wall above the ledge, rift B on the wall beside the spawn, walk in.
  *link(g) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.rift(0, 39 * T - 2, 150, { x: 39 * T, nx: -1 });
    yield* h.rift(1, 4, h.b.y - 6, { x: T, y: 17 * T, nx: 1 });
    yield* h.until(h.throughRift(), { left: true }, 300, 'walking into rift B');
    yield* h.until(() => h.b.onGround, {}, 120, 'landing on the ledge');
    yield* h.runTo(35.5 * T);
    yield* h.finish();
  },

  // 02 MOMENTUM: from the shelf, rift A on the floor panel below, rift B on the hanging
  // block. Step off, fall 16 tiles into A, fly out of B to the left onto the exit island.
  *momentum(g, { fromShelf = true, fallFirst = false } = {}) {
    const h = helpers(g);
    if (fallFirst) yield* fallThenClimbBack(g, h, { edge: 13, floorY: 20, standX: 17.5 * T, ceilX: 12 * T + 10, floorAimX: 15 * T + 10, shelfY: 4 });
    yield* h.settle();
    yield* h.creepTo(13 * T + 4); // toes over the edge, to see the floor below
    yield* h.rift(0, 14 * T + 2, 20 * T, { x: 14 * T, y: 20 * T, ny: -1 });
    yield* h.rift(1, 20 * T, 7 * T - 6, { x: 20 * T, y: 7 * T, nx: -1 });
    if (fromShelf) {
      yield* h.until(() => h.b.x > 13 * T + 12, { right: true }, 120, 'stepping off the shelf');
      yield* h.steer(14 * T, h.throughRift(), 300, 'falling into rift A');
    } else {
      // Control run: drop to the floor first, then jump into the floor rift. Too slow to cross.
      yield* h.until(() => h.b.x > 16 * T + 24, { right: true }, 240, 'walking off, past the rift');
      yield* h.steer(17 * T + 16, () => h.b.onGround, 300, 'landing beside rift A');
      yield* h.settle();
      yield { jump: true, jumpPressed: true, left: true };
      yield* h.until(h.throughRift(), () => ({ jump: true, left: h.b.x > 14 * T + 3, right: h.b.x < 14 * T - 3 }), 120, 'jumping into rift A');
    }
    yield* h.until(() => h.b.onGround, { left: true }, 240, 'landing after the fling');
    yield* h.settle();
    if (h.b.y > 14 * T) throw new Error(`fell short of the exit island (landed at ${h.b.x.toFixed(0)},${h.b.y.toFixed(0)})`);
    yield* h.runTo(2.5 * T);
    yield* h.finish();
  },

  // 03 COURIER: rift A on the ceiling over the ledge, rift B on the wall by the spawn.
  // Pick up the cube, carry it through, set it on plate a, walk through door A.
  *courier(g, { useCube = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.rift(0, 25.5 * T, 20, { y: T, ny: 1 });
    yield* h.rift(1, 4, h.b.y - 6, { x: T, y: 17 * T, nx: 1 });
    if (useCube) {
      yield* h.runTo(9.5 * T - 30);
      yield { aimX: 12 * T, aimY: h.b.y, grab: true };
      if (h.p.holding < 0) throw new Error('did not pick up the cube');
    }
    yield* h.until(h.throughRift(), { left: true, aimX: 0, aimY: h.b.y }, 400, 'walking into rift B');
    yield* h.until(() => h.b.onGround, {}, 120, 'landing on the ledge');
    yield* h.runTo(24.5 * T - 56);
    if (useCube) {
      yield* h.wait(3, { aimX: 30 * T, aimY: h.b.y }); // face the plate, cube in front
      yield { grab: true };
      yield* h.wait(40);
      if (!g.world.doorOpen.A) throw new Error('the cube is not holding plate a down');
    }
    yield* h.runTo(36.5 * T, 400);
    yield* h.finish();
  },

  // 04 BLIND SHOT: rift A on the left wall at floor level, rift B on the pale wall down
  // the hole. A level bolt into A comes out of B under the floor and runs to the switch.
  *blindshot(g, { fire = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.rift(0, 4, h.b.y - 6, { x: T, y: 15 * T, nx: 1 });
    yield* h.runTo(3 * T + 14);
    yield* h.rift(1, T + 2, 18 * T + 14, { x: T, y: 18 * T, nx: 1 });
    yield* h.runTo(8 * T);
    if (fire) {
      yield { aimX: T, aimY: h.b.y - 6, grab: true };
      yield* h.until(() => g.latched.S, {}, 120, 'the bolt to reach the switch');
    }
    yield* h.runTo(35.5 * T, 600);
    yield* h.finish();
  },

  // 05 FULL CIRCUIT: fling from the shelf onto the bunker roof (floor panel -> hanging
  // block), carry the cube down to plate a (door A), then rift A on the right wall and
  // rift B down the hole, fire a level bolt into A (door S), and walk into the bunker.
  *circuit(g, { fallFirst = false } = {}) {
    const h = helpers(g);
    if (fallFirst) yield* fallThenClimbBack(g, h, { edge: 14, floorY: 16, standX: 18.5 * T, ceilX: 13 * T + 14, floorAimX: 15 * T + 10, shelfY: 3 });
    yield* h.settle();
    yield* h.creepTo(14 * T + 4); // toes over the edge, to see the floor below
    yield* h.rift(0, 15 * T - 10, 16 * T, { x: 15 * T, y: 16 * T, ny: -1 });
    yield* h.rift(1, 19 * T, 6 * T - 6, { x: 19 * T, y: 6 * T, nx: -1 });
    yield* h.until(() => h.b.x > 14 * T + 12, { right: true }, 120, 'stepping off the shelf');
    yield* h.steer(15 * T, h.throughRift(), 300, 'falling into rift A');
    yield* h.until(() => h.b.onGround, { left: true }, 240, 'landing after the fling');
    yield* h.settle();
    if (h.b.y > 12 * T) throw new Error(`fell short of the bunker roof (landed at ${h.b.x.toFixed(0)},${h.b.y.toFixed(0)})`);
    yield* h.runTo(2.5 * T + 30);
    yield { aimX: 0, aimY: h.b.y, grab: true };
    if (h.p.holding < 0) throw new Error('did not pick up the cube');
    yield { reset: true, aimX: 40 * T, aimY: h.b.y }; // close the floor rift: it is in the way back
    yield* h.runTo(24.5 * T - 56, 1200);
    yield* h.wait(3, { aimX: 40 * T, aimY: h.b.y }); // face the plate, cube in front
    yield { grab: true };
    yield* h.wait(40);
    if (!g.world.doorOpen.A) throw new Error('the cube is not holding plate a down');
    yield* h.runTo(31 * T);
    yield* h.rift(0, 39 * T + 4, h.b.y - 6, { x: 39 * T, y: 15 * T, nx: -1 });
    yield* h.runTo(37 * T - 14);
    yield* h.rift(1, 39 * T - 2, 18 * T + 14, { x: 39 * T, y: 18 * T, nx: -1 });
    yield* h.runTo(31 * T);
    yield { aimX: 39 * T, aimY: h.b.y - 6, grab: true };
    yield* h.until(() => g.latched.S, {}, 120, 'the bolt to reach the switch');
    yield* h.runTo(2.5 * T, 1500);
    yield* h.finish();
  },

  // 06 UPDRAFT: rift B on the floor strip by the ledge, rift A on the roof over the pad. Walk
  // onto the pad: it throws you into A, out of B and up past the ledge. Hold right to land.
  *updraft(g, { roof = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.runTo(23 * T);
    yield* h.rift(1, 26 * T, 18 * T + 8, { x: 26 * T, y: 18 * T, ny: -1 });
    yield* h.runTo(11 * T);
    if (roof) yield* h.rift(0, 6 * T, 14 * T + 16, { x: 6 * T, y: 15 * T, ny: 1 });
    yield* h.until(h.throughRift(), { left: true }, 300, 'riding the pad into rift A');
    yield* h.until(() => h.b.onGround && h.b.vy >= 0 && h.b.y < 10 * T, { right: true }, 300, 'landing on the ledge');
    yield* h.runTo(35 * T);
    yield* h.finish();
  },

  // 07 KEYHOLE: stand on plate a, shoot rift A through the open door onto the back wall,
  // step off (the door shuts), open rift B on the left wall and walk into it.
  *keyhole(g, { onPlate = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    if (onPlate) {
      yield* h.runTo(6.5 * T);
      yield* h.until(() => g.world.doorOpen.A, {}, 60, 'door A to open');
    }
    yield* h.rift(0, 39 * T + 4, 17 * T, { x: 39 * T, y: 17 * T, nx: -1 });
    yield* h.runTo(3 * T);
    yield* h.wait(30);
    if (g.world.doorOpen.A) throw new Error('door A should have shut once the plate was empty');
    yield* h.rift(1, 4, h.b.y - 6, { x: T, nx: 1 });
    yield* h.until(h.throughRift(), { left: true }, 300, 'walking into rift B');
    yield* h.until(() => h.b.onGround, {}, 120, 'landing in the exit room');
    yield* h.runTo(34.5 * T);
    yield* h.finish();
  },

  // 08 AIRMAIL: rift B on the left wall, rift A on the roof over the pad. Drop the cube into
  // the pad pit: it rides A to B, flies out along the trench and slides down the slot onto plate a.
  *airmail(g, { roof = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.runTo(10 * T);
    yield* h.rift(1, 4, 16 * T, { x: T, y: 16 * T, nx: 1 });
    yield* h.runTo(15.5 * T - 30);
    yield { aimX: 20 * T, aimY: h.b.y, grab: true };
    if (h.p.holding < 0) throw new Error('did not pick up the cube');
    yield* h.runTo(19 * T + 8);
    if (roof) yield* h.rift(0, 21 * T, 12 * T + 16, { x: 21 * T, y: 13 * T, ny: 1 });
    yield* h.wait(3, { aimX: 30 * T, aimY: h.b.y }); // face the pit, cube in front
    yield { grab: true };
    yield* h.until(() => g.world.doorOpen.A, {}, 240, 'the cube to reach plate a');
    yield* h.runTo(19 * T);
    yield { reset: true }; // close the rifts so the pad only bumps
    yield* h.until(() => h.b.x > 25.5 * T, () => ({ right: true, jump: h.b.onGround, jumpPressed: h.b.onGround }), 300, "hopping the pit into the exit room");
    yield* h.runTo(26 * T);
    yield* h.finish();
  },

  // 09 HANDOFF: on plate a, rift A through door A onto the storeroom wall. Step off, rift B on
  // the post. Walk into B, pick up the cube, walk back out through A, hop the post, set the
  // cube on plate b and walk through door B.
  *handoff(g, { keyhole = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.runTo(keyhole ? 16.5 * T : 14 * T); // control run: shoot from beside the plate
    if (keyhole) yield* h.until(() => g.world.doorOpen.A, {}, 60, 'door A to open');
    yield* h.rift(0, 4, 17 * T, { x: T, y: 17 * T, nx: 1 });
    yield* h.runTo(14 * T);
    yield* h.rift(1, 19 * T + 4, 17 * T, { x: 19 * T, y: 17 * T, nx: -1 });
    yield* h.until(h.throughRift(), { right: true }, 300, 'walking into rift B on the post');
    yield* h.until(() => h.b.onGround, {}, 120, 'landing in the storeroom');
    yield* h.runTo(3.5 * T + 30);
    yield { aimX: 0, aimY: h.b.y, grab: true };
    if (h.p.holding < 0) throw new Error('did not pick up the cube');
    yield* h.until(h.throughRift(), { left: true, aimX: 0, aimY: h.b.y }, 300, 'carrying the cube into rift A');
    yield* h.settle();
    yield* h.until(() => h.b.x > 21 * T, () => ({ right: true, jump: true, jumpPressed: h.b.onGround, aimX: 40 * T, aimY: h.b.y }), 300, 'hopping over the post');
    yield* h.runTo(25.5 * T - 56);
    yield* h.wait(3, { aimX: 40 * T, aimY: h.b.y });
    yield { grab: true };
    yield* h.wait(40);
    if (!g.world.doorOpen.B) throw new Error('the cube is not holding plate b down');
    yield* h.runTo(35 * T);
    yield* h.finish();
  },

  // 10 FREEFALL: rift B on the shaft floor, rift A on the shaft roof: you drop in and fall
  // forever. After the second fall, move rift A to the pit floor: the next time through you
  // come out of it going up at full speed, past the ledge. Hold right to land on it.
  *freefall(g, { falls = 2 } = {}) {
    const h = helpers(g);
    yield* h.settle();
    yield* h.rift(1, 3 * T, 18 * T + 8, { x: 3 * T, y: 18 * T, ny: -1 });
    const tp0 = h.b.tp;
    yield* h.rift(0, 3 * T, 8 * T + 16, { x: 3 * T, y: 9 * T, ny: 1 });
    yield* h.until(() => h.b.tp > tp0, {}, 60, 'dropping into rift B under your feet');
    yield* h.until(() => h.b.tp >= tp0 + falls, {}, 300, 'falling through the shaft');
    yield* h.rift(0, 9 * T, 20 * T + 8, { x: 9 * T, y: 20 * T, ny: -1 });
    const n = h.b.tp;
    yield* h.until(() => h.b.tp > n, {}, 120, 'shooting up out of rift A');
    yield* h.until(() => h.b.onGround && h.b.vy >= 0, { right: true }, 240, 'landing');
    if (h.b.y > 5 * T) throw new Error(`fell short of the ledge (at ${h.b.x.toFixed(0)},${h.b.y.toFixed(0)})`);
    yield* h.runTo(34.5 * T);
    yield* h.finish();
  },

  // 11 CATAPULT: from the trench, rift B under the cube and rift A on the roof above it. The
  // cube falls forever. Once it has gone in twice, move rift A to the low wall:
  // the cube shoots along the trench and down the slot onto plate a.
  *catapult(g, { falls = 2 } = {}) {
    const h = helpers(g);
    const cube = g.cubes[0].body;
    yield* h.settle();
    yield* h.until(() => h.b.x < 7 * T, () => ({ left: true }), 300, 'walking down into the trench');
    yield* h.runTo(6 * T);
    yield* h.rift(1, 3 * T, 18 * T + 8, { x: 3 * T, y: 18 * T, ny: -1 });
    yield* h.rift(0, 3 * T, 4 * T - 8, { x: 3 * T, y: 4 * T, ny: 1 });
    yield* h.until(() => (cube.tp || 0) >= falls, {}, 300, 'the cube to fall through the roof rift');
    yield* h.rift(0, 2 * T - 4, 17 * T, { x: 2 * T, y: 17 * T, nx: 1 });
    yield* h.until(() => g.world.doorOpen.A, {}, 240, 'the cube to reach plate a');
    yield* h.until(() => h.b.x > 24 * T, () => ({ right: true, jump: true, jumpPressed: h.b.onGround }), 300, 'climbing out of the trench');
    yield* h.runTo(37 * T);
    yield* h.finish();
  },

  // 12 OVERDRIVE: pick up the cube in the pit, climb back into the shaft and loop holding it
  // (rift B on the shaft floor, rift A on the roof). After two falls move A to the pit floor and
  // ride up onto the shelf. Set the cube on plate a (door A), jump the hole, rift A on the hole's
  // pale wall, hop the post, rift B on its pale face and fire a level bolt into it: it comes out
  // in the plasma channel and hits the switch (door S).
  *overdrive(g, { falls = 2, cube = true } = {}) {
    const h = helpers(g);
    yield* h.settle();
    if (cube) {
      yield* h.until(() => h.b.x > 5 * T + 20, { right: true }, 200, 'walking down into the pit');
      yield* h.settle();
      yield* h.runTo(5.5 * T + 32);
      yield { aimX: 0, aimY: h.b.y, grab: true };
      if (h.p.holding < 0) throw new Error('did not pick up the cube');
    }
    yield* h.until(() => h.b.x < 3 * T, () => ({ left: true, jump: true, jumpPressed: h.b.onGround }), 300, 'climbing back into the shaft');
    yield* h.settle();
    yield* h.rift(1, 3 * T, 18 * T + 8, { x: 3 * T, y: 18 * T, ny: -1 });
    const tp0 = h.b.tp;
    yield* h.rift(0, 3 * T, 8 * T + 16, { x: 3 * T, y: 9 * T, ny: 1 });
    yield* h.until(() => h.b.tp >= tp0 + falls, {}, 300, 'falling through the shaft');
    yield* h.rift(0, 9 * T, 20 * T + 8, { x: 9 * T, y: 20 * T, ny: -1 });
    const n = h.b.tp;
    yield* h.until(() => h.b.tp > n, {}, 120, 'shooting up out of rift A');
    yield* h.until(() => h.b.onGround && h.b.vy >= 0, { right: true, aimX: 40 * T, aimY: 0 }, 240, 'landing');
    if (h.b.y > 7 * T) throw new Error(`fell short of the shelf (at ${h.b.x.toFixed(0)},${h.b.y.toFixed(0)})`);
    yield* h.runTo(12.5 * T - 56);
    yield* h.wait(3, { aimX: 40 * T, aimY: h.b.y });
    yield { grab: true };
    yield* h.wait(40);
    if (!g.world.doorOpen.A) throw new Error('the cube is not holding plate a down');
    yield* h.runTo(21 * T);
    yield* h.until(() => h.b.x > 24.5 * T && h.b.onGround, () => ({ right: h.b.x < 25 * T, jump: true, jumpPressed: h.b.onGround && h.b.x < 22 * T }), 200, 'jumping the hole');
    yield* h.settle();
    yield* h.runTo(24 * T + 12); // at the lip of the hole, to see its pale wall
    yield* h.rift(0, 22 * T - 2, 10 * T, { x: 22 * T, y: 10 * T, nx: 1 });
    yield* h.until(() => h.b.x > 30 * T && h.b.onGround, () => ({ right: true, jump: true, jumpPressed: h.b.onGround }), 200, 'hopping the post');
    yield* h.runTo(31 * T);
    yield* h.rift(1, 29 * T - 4, h.b.y - 6, { x: 29 * T, y: 6 * T, nx: 1 });
    yield { aimX: 0, aimY: h.b.y - 6, grab: true };
    yield* h.until(() => g.latched.S, {}, 120, 'the bolt to reach the switch');
    yield* h.runTo(37.5 * T);
    yield* h.finish();
  },
};
