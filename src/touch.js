// Touch controls for phones and tablets. The pad drives the same key set the
// keyboard does, so the game and the netcode see no difference.
//   left thumb:  move left / right
//   right thumb: jump, fire, rift A, rift B (rifts open toward the aim point)
//   anywhere else on the screen: touch or drag to aim
// On a phone the pad lies over the arena, so a button fades while the player's own
// character is behind it (see TouchPad.uncover).
const BUTTONS = [
  { id: 'left', code: 'KeyA', label: '◀', aria: 'Move left', side: 'l' },
  { id: 'right', code: 'KeyD', label: '▶', aria: 'Move right', side: 'l' },
  { id: 'rift-a', code: 'KeyQ', label: 'A', aria: 'Open rift A', side: 'r' },
  { id: 'rift-b', code: 'KeyE', label: 'B', aria: 'Open rift B', side: 'r' },
  { id: 'fire', code: 'KeyF', label: 'FIRE', aria: 'Fire bolt or grab cube', side: 'r' },
  { id: 'jump', code: 'Space', label: 'JUMP', aria: 'Jump', side: 'r' },
  { id: 'reset', code: 'KeyR', label: '⟲', aria: 'Close your rifts', side: 'r' },
];

export function isTouchDevice() {
  return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
}

// Space kept clear around the character, in CSS pixels, so a button fades just before
// the character walks under it and not when half of it is already hidden.
export const UNCOVER_MARGIN = 10;

// Pure: for each button rectangle, does it lie over `box` (grown by `margin`)? Both are
// in the same screen coordinates as { left, top, right, bottom }. No box, nothing covered.
export function coveredBy(rects, box, margin = UNCOVER_MARGIN) {
  return rects.map((r) => !!box
    && r.left < box.right + margin && r.right > box.left - margin
    && r.top < box.bottom + margin && r.bottom > box.top - margin);
}

// One on-screen button. Several fingers can hold it at once; its key is released
// only when the last one lets go, or when the whole pad is reset. Pure: no DOM.
export class PadButton {
  constructor(input, code, onChange = () => {}) {
    this.input = input;
    this.code = code;
    this.onChange = onChange;
    this.held = new Set();
  }

  down(pointerId) {
    this.held.add(pointerId);
    this.input.press(this.code);
    this.onChange(true);
  }

  up(pointerId) {
    if (!this.held.delete(pointerId)) return;
    if (this.held.size === 0) this.lift();
  }

  // Forget every finger: used when the page loses focus or play stops, since the
  // browser may never send pointerup for those fingers.
  releaseAll() {
    if (this.held.size === 0) return;
    this.held.clear();
    this.lift();
  }

  lift() {
    this.input.release(this.code);
    this.onChange(false);
  }
}

export class TouchPad {
  constructor(input, { onPause } = {}) {
    this.input = input;
    this.buttons = [];
    this.els = [];    // every button on screen, the pause button included
    this.rects = null; // their screen rectangles, measured when first needed
    this.faded = [];
    this.root = document.createElement('div');
    this.root.id = 'touchpad';
    this.root.setAttribute('aria-hidden', 'true'); // keyboard users have real keys
    const left = document.createElement('div');
    left.className = 'tp-cluster tp-pad-l';
    const right = document.createElement('div');
    right.className = 'tp-cluster tp-pad-r';
    for (const b of BUTTONS) {
      const el = document.createElement('button');
      el.className = `tp-btn tp-${b.id}`;
      el.textContent = b.label;
      el.tabIndex = -1;
      el.setAttribute('aria-label', b.aria);
      this.buttons.push(this.bind(el, b.code));
      this.els.push(el);
      (b.side === 'l' ? left : right).appendChild(el);
    }
    const pause = document.createElement('button');
    pause.className = 'tp-pause';
    pause.tabIndex = -1;
    pause.setAttribute('aria-label', 'Menu');
    pause.innerHTML = '<span></span><span></span>';
    pause.addEventListener('pointerdown', (e) => { e.preventDefault(); onPause?.(); });
    this.els.push(pause);
    this.root.append(left, right, pause);
    document.body.appendChild(this.root);

    // Touch anywhere outside the pad to aim; dragging keeps aiming.
    const aim = (e) => {
      if (e.pointerType !== 'touch' || !document.body.classList.contains('playing')) return;
      if (e.target.closest && e.target.closest('#touchpad, button, input')) return;
      e.preventDefault();
      this.input.touchAim(e.clientX, e.clientY);
    };
    window.addEventListener('pointerdown', aim, { passive: false });
    window.addEventListener('pointermove', aim, { passive: false });
    // The first real touch switches the UI into touch mode, even on hybrid laptops.
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.activate(); }, { capture: true });
    if (isTouchDevice()) this.activate();

    // A finger still down when the app is switched away, the screen locks or the tab
    // is hidden may never get its pointerup; without this the player keeps running.
    const reset = () => this.releaseAll();
    window.addEventListener('blur', reset);
    window.addEventListener('pagehide', reset);
    document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
    // Leaving play (pause menu, end screen, back to menu) hides the pad mid-press too.
    // The same class changes show and hide the pad, which moves its buttons.
    new MutationObserver(() => { this.rects = null; if (!document.body.classList.contains('playing')) reset(); })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const moved = () => { this.rects = null; };
    window.addEventListener('resize', moved);
    window.addEventListener('orientationchange', moved);
  }

  // Fade the buttons that lie over `box` (the local character, in screen pixels) and
  // restore the rest. Called once a frame; it touches the DOM only when a button changes.
  uncover(box) {
    const cl = document.body.classList;
    if (!cl.contains('touch') || !cl.contains('playing')) return;
    this.rects ||= this.els.map((el) => el.getBoundingClientRect());
    coveredBy(this.rects, box).forEach((fade, i) => {
      if (fade === !!this.faded[i]) return;
      this.faded[i] = fade;
      this.els[i].classList.toggle('faded', fade);
    });
  }

  releaseAll() { for (const b of this.buttons) b.releaseAll(); }

  activate() { document.body.classList.add('touch'); }

  bind(el, code) {
    const button = new PadButton(this.input, code, (isDown) => el.classList.toggle('down', isDown));
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      button.down(e.pointerId);
      navigator.vibrate?.(8);
    });
    const up = (e) => button.up(e.pointerId);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return button;
  }
}
