// Keyboard + mouse state. Presses are latched until the next snapshot so no tap is lost.
export class Input {
  constructor(canvas, renderer) {
    this.renderer = renderer;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 640, y: 300, cx: 0, cy: 0 };
    this.enabled = true;
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      // Keep Space and the arrows from scrolling the page, but let them work on a focused
      // button, link or list (Space presses a menu button, arrows scroll a menu list).
      const control = e.target?.closest?.('button, a, select, .menu-list');
      if (!control && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (e) => { this.mouse.cx = e.clientX; this.mouse.cy = e.clientY; });
    this.lastTouch = -1e9;
    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      // Browsers replay a tap as a mouse click; on touch the pad opens rifts instead.
      if (performance.now() - this.lastTouch < 1000) return;
      this.mouse.cx = e.clientX; this.mouse.cy = e.clientY;
      this.pressed.add('Mouse' + e.button);
      this.keys.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', (e) => this.keys.delete('Mouse' + e.button));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Virtual buttons (touch pad) feed the same key set as the keyboard.
  press(code) {
    if (!this.keys.has(code)) this.pressed.add(code);
    this.keys.add(code);
  }

  release(code) { this.keys.delete(code); }

  touchAim(cx, cy) {
    this.lastTouch = performance.now();
    this.mouse.cx = cx; this.mouse.cy = cy;
  }

  aim() {
    const w = this.renderer.toWorld(this.mouse.cx, this.mouse.cy);
    return w;
  }

  clear() { this.pressed.clear(); }

  snapshot() {
    const k = (c) => this.keys.has(c);
    const p = (c) => this.pressed.has(c);
    const a = this.aim();
    const s = {
      left: k('KeyA') || k('ArrowLeft'),
      right: k('KeyD') || k('ArrowRight'),
      jump: k('KeyW') || k('Space') || k('ArrowUp'),
      jumpPressed: p('KeyW') || p('Space') || p('ArrowUp'),
      portal0: p('Mouse0') || p('KeyQ'),
      portal1: p('Mouse2') || p('KeyE'),
      fire: k('KeyF') || k('ShiftLeft') || k('ShiftRight') || k('Mouse1'),
      grab: p('KeyF') || p('ShiftLeft') || p('ShiftRight') || p('Mouse1'),
      reset: p('KeyR'),
      aimX: a.x, aimY: a.y,
    };
    if (!this.enabled) Object.assign(s, { left: false, right: false, jump: false, jumpPressed: false, portal0: false, portal1: false, fire: false, grab: false, reset: false });
    this.pressed.clear();
    return s;
  }
}
