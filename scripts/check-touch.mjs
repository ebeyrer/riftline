// Headless checks for the touch pad: a held on-screen button must never get stuck.
// Uses the real Input class with a stub window, so it checks what the game reads.
const listeners = {};
globalThis.window = { addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); } };
const { Input } = await import('../src/input.js');
const { PadButton } = await import('../src/touch.js');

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

console.log(fails ? `\n${fails} check(s) failed` : '\nall touch checks passed');
process.exit(fails ? 1 : 0);
