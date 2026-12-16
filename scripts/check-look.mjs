// Headless checks for the Look option: the saved choice, the slow-frame fallback
// to Clean, and that watercolor's exported helpers paint the same way every time.
import {
  LOOK_KEY, storedLook, saveLook, stepLook, IDLE_TRACKER, FALLBACK_MS, WINDOW_MS,
} from '../src/look.js';
import { pigment, bloom } from '../src/watercolor.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  const s = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  return () => s;
};
const broken = () => { throw new Error('SecurityError: storage disabled'); };

// ---------- saved choice ----------
{
  ok(LOOK_KEY === 'riftline.look', 'the choice is stored under riftline.look');
  ok(storedLook(memory()) === 'watercolor', 'nothing saved: defaults to Watercolor');
  const store = memory();
  saveLook(store, 'clean');
  ok(store().getItem(LOOK_KEY) === 'clean' && storedLook(store) === 'clean', 'choosing Clean is saved and read back');
  saveLook(store, 'watercolor');
  ok(storedLook(store) === 'watercolor', 'switching back to Watercolor is saved and read back');
  for (const bad of ['', 'Clean', 'neon', '{}', 'null']) {
    ok(storedLook(memory({ [LOOK_KEY]: bad })) === 'watercolor', `invalid stored value ${JSON.stringify(bad)} falls back to Watercolor`);
  }
  ok(storedLook(broken) === 'watercolor', 'disabled storage (throws on access) falls back to Watercolor');
  let threw = false;
  try { saveLook(broken, 'clean'); } catch { threw = true; }
  ok(!threw, 'saving with disabled storage does not throw');
}

// ---------- slow-frame fallback ----------
const run = (state, ms, count, hidden = false) => {
  let switchedAt = -1;
  for (let i = 0; i < count; i++) {
    state = stepLook(state, typeof ms === 'function' ? ms(i) : ms, hidden);
    if (switchedAt < 0 && state.look === 'clean') switchedAt = i;
  }
  return { state, switchedAt };
};
const painting = () => ({ look: 'watercolor', tracker: IDLE_TRACKER });

{
  ok(run(painting(), 16.7, 60 * 30).state.look === 'watercolor', '30 s of smooth 60 fps frames stay Watercolor');
  ok(run(painting(), 19.9, 600).state.look === 'watercolor', 'frames just under 20 ms stay Watercolor');
  ok(run(painting(), 400, 1).state.look === 'watercolor', 'a single very slow frame does not switch');
  ok(run(painting(), (i) => (i % 60 === 0 ? 60 : 16.7), 60 * 20).state.look === 'watercolor',
    'a dropped frame or two each second among fast frames does not switch');
  ok(run(painting(), 600, 200).state.look === 'watercolor', 'frames over 500 ms (tab was asleep) are ignored');
  ok(run(painting(), 40, 400, true).state.look === 'watercolor', 'slow frames while the page is hidden are ignored');

  const slow = run(painting(), 25, 400);
  const elapsed = (slow.switchedAt + 1) * 25;
  ok(slow.state.look === 'clean', 'sustained 25 ms frames switch to Clean');
  ok(elapsed >= FALLBACK_MS && elapsed <= FALLBACK_MS + WINDOW_MS,
    `switch happens after about 2 s of slow frames, not before (${elapsed} ms)`);

  // Slow, then a fast patch, then slow again: the clock restarts after recovery.
  let s = run(painting(), 25, 60).state;      // 1.5 s slow
  s = run(s, 10, 60).state;                   // recovers
  const again = run(s, 25, 400);
  const elapsed2 = (again.switchedAt + 1) * 25;
  ok(again.state.look === 'clean' && elapsed2 >= FALLBACK_MS, `a fast patch resets the slow clock (${elapsed2} ms after it)`);

  // One hidden frame resets progress too.
  s = run(painting(), 25, 70).state;
  s = stepLook(s, 16, true);
  ok(run(s, 25, 70).state.look === 'watercolor', 'hiding the page resets the slow clock');

  // No flapping: once Clean, fast frames never bring Watercolor back.
  const after = run(slow.state, 5, 60 * 30).state;
  ok(after.look === 'clean', 'after falling back, fast frames keep Clean (no flapping)');
  ok(run({ look: 'clean', tracker: IDLE_TRACKER }, 40, 600).state.look === 'clean', 'a Clean choice is left alone by the tracker');

  const frozen = painting();
  stepLook(frozen, 30);
  ok(frozen.tracker === IDLE_TRACKER && Object.isFrozen(IDLE_TRACKER), 'stepLook does not mutate its input');
}

// ---------- watercolor helpers ----------
{
  ok(pigment('#3cf0ff') === '#61edec', 'pigment maps a palette colour to its watercolor pigment');
  ok(pigment('#123456') === '#123456', 'pigment passes unknown colours through');
  ok(['#3cf0ff', '#ff3d7f', '#abcdef'].every((c) => pigment(c) === pigment(c)), 'pigment is deterministic');

  const record = () => {
    const calls = [];
    const g = new Proxy({}, {
      get: (_, k) => (...a) => calls.push([k, ...a]),
      set: (_, k, v) => (calls.push(['set', k, v]), true),
    });
    bloom(g, '#ffb948');
    return JSON.stringify(calls);
  };
  const a = record(), b = record();
  ok(a.length > 100 && a === b, 'bloom paints the identical stain every time (seeded, not Math.random)');
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall look checks passed');
process.exit(fails ? 1 : 0);
