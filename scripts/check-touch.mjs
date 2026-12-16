// Headless checks for the touch pad: a held on-screen button must never get stuck.
// Uses the real Input class with a stub window, so it checks what the game reads.
const listeners = {};
globalThis.window = { addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } };
const { Input } = await import('../src/input.js');
const { PadButton, coveredBy, UNCOVER_MARGIN } = await import('../src/touch.js');
const { Renderer } = await import('../src/render.js');
const { WORLD_W, WORLD_H, TILE, PLAYER_W, PLAYER_H } = await import('../src/constants.js');

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

const canvas = { addEventListener() {} };
const renderer = { toWorld: (x, y) => ({ x, y }) };
const fresh = () => {
  for (const k of Object.keys(listeners)) delete listeners[k];
  return new Input(canvas, renderer);
};
const blur = () => listeners.blur?.forEach((fn) => fn());

{
  const input = fresh();
  const left = new PadButton(input, 'KeyA');
  left.down(1);
  ok(input.snapshot().left, 'holding the left button moves left');
  left.up(1);
  ok(!input.snapshot().left, 'lifting the finger stops');
}

{
  const input = fresh();
  const jump = new PadButton(input, 'Space');
  jump.down(1);
  ok(input.snapshot().jumpPressed, 'a tap on jump registers once');
  jump.down(2);
  ok(!input.snapshot().jumpPressed, 'a second finger on a held button is not a new press');
  jump.up(1);
  ok(input.snapshot().jump, 'still held while one finger stays down');
  jump.up(2);
  ok(!input.snapshot().jump, 'released when the last finger lifts');
  jump.up(2);
  ok(!input.snapshot().jump, 'a stray pointerup is ignored');
}

{
  // The bug: the page loses focus mid-press (app switch, notification, screen lock).
  // Input drops its keys, but the button still remembers the old finger, so the
  // next press is never released and the player keeps running.
  const input = fresh();
  const states = [];
  const right = new PadButton(input, 'KeyD', (d) => states.push(d));
  right.down(1);
  blur();
  right.releaseAll(); // what TouchPad does on blur / pagehide / hidden tab / leaving play
  right.down(2);
  right.up(2);
  ok(!input.snapshot().right, 'no stuck movement after the page loses focus mid-press');
  ok(states.at(-1) === false, 'the button is drawn released again');

  const input2 = fresh();
  const stale = new PadButton(input2, 'KeyD');
  stale.down(1);
  blur(); // without releaseAll
  stale.down(2);
  stale.up(2);
  ok(input2.snapshot().right, 'control: without a reset the key does stick (the bug this guards)');
}

{
  const input = fresh();
  const fire = new PadButton(input, 'KeyF');
  let calls = 0;
  const quiet = new PadButton(input, 'KeyQ', () => calls++);
  quiet.releaseAll();
  ok(calls === 0, 'resetting an idle button does nothing');
  fire.down(7);
  fire.releaseAll();
  fire.releaseAll();
  ok(!input.snapshot().fire, 'reset releases a held button');
}

// ---------- the pad must not hide the player ----------
// Rectangles as the browser reports them: { left, top, right, bottom } in CSS pixels.
const rect = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h });
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

{
  const btn = [rect(100, 300, 76, 76)];
  ok(same(coveredBy(btn, rect(120, 320, 12, 21)), [true]), 'a button over the character is marked');
  ok(same(coveredBy(btn, rect(400, 100, 12, 21)), [false]), 'a button far from the character is not');
  ok(same(coveredBy(btn, null), [false]) && same(coveredBy([], rect(0, 0, 1, 1)), []), 'no character (dead, or no game) marks nothing');
  const gap = UNCOVER_MARGIN - 1;
  ok(same(coveredBy(btn, rect(100 - 12 - gap, 320, 12, 21)), [true]), 'a button fades just before the character reaches it');
  ok(same(coveredBy(btn, rect(100 - 12 - UNCOVER_MARGIN - 1, 320, 12, 21)), [false]), 'but not from further away than the margin');
  ok(same(coveredBy(btn, rect(120, 300 - 21 - UNCOVER_MARGIN - 1, 12, 21)), [false]), 'the margin applies above the button too');
}

{
  // A 844 x 390 phone held sideways, with the pad where style.css puts it there.
  // Solo chamber 1 spawns the player at column 4, standing on the floor at row 18.
  const w = 844, h = 390;
  const scale = Math.min(w / WORLD_W, h / WORLD_H);
  const view = { scale, ox: (w - WORLD_W * scale) / 2, oy: (h - WORLD_H * scale) / 2, dpr: 2 };
  const toScreenBox = (body) => Renderer.prototype.toScreenBox.call({ view }, body);
  const pad = [rect(14, 300, 76, 76), rect(100, 300, 76, 76), rect(692, 238, 64, 64), rect(766, 238, 64, 64), rect(618, 312, 138, 64), rect(766, 312, 64, 64), rect(618, 258, 64, 44), rect(400, 340, 44, 36)];
  const body = (x, y) => ({ x, y, w: PLAYER_W, h: PLAYER_H });
  const spawn = toScreenBox(body(4.5 * TILE, 18 * TILE - PLAYER_H / 2));
  ok(Math.abs(spawn.bottom - (18 * TILE) * scale) < 0.01 && Math.abs((spawn.left + spawn.right) / 2 - (view.ox + 4.5 * TILE * scale)) < 0.01, 'toScreenBox maps a body to the pixels the renderer draws it at');
  ok(same(coveredBy(pad, spawn), [false, true, false, false, false, false, false, false]), 'phone, chamber 1 spawn: only the move-right button fades');
  ok(coveredBy(pad, toScreenBox(body(20 * TILE, 10 * TILE))).every((v) => !v), 'phone, middle of the arena: the whole pad stays solid');
  const right = coveredBy(pad, toScreenBox(body(34 * TILE, 18 * TILE - PLAYER_H / 2)));
  ok(right[4] && !right[0] && !right[1] && !right[7], 'phone, floor on the right: FIRE fades, the move buttons and pause do not');
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall touch checks passed');
process.exit(fails ? 1 : 0);
