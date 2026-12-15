// Touch controls for phones and tablets. The pad drives the same key set the
// keyboard does, so the game and the netcode see no difference.
//   left thumb:  move left / right
//   right thumb: jump, fire, rift A, rift B (rifts open toward the aim point)
//   anywhere else on the screen: touch or drag to aim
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

export class TouchPad {
  constructor(input, { onPause } = {}) {
    this.input = input;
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
      this.bind(el, b.code);
      (b.side === 'l' ? left : right).appendChild(el);
    }
    const pause = document.createElement('button');
    pause.className = 'tp-pause';
    pause.tabIndex = -1;
    pause.setAttribute('aria-label', 'Menu');
    pause.innerHTML = '<span></span><span></span>';
    pause.addEventListener('pointerdown', (e) => { e.preventDefault(); onPause?.(); });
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
  }

  activate() { document.body.classList.add('touch'); }

  bind(el, code) {
    const held = new Set();
    const down = (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      held.add(e.pointerId);
      el.classList.add('down');
      this.input.press(code);
      navigator.vibrate?.(8);
    };
    const up = (e) => {
      if (!held.delete(e.pointerId)) return;
      if (held.size === 0) { el.classList.remove('down'); this.input.release(code); }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
