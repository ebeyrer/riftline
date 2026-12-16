// The main menu's expandable sections. One section is open at a time, so the menu
// stays short enough that Play never scrolls away; the last one opened is remembered.
// The state helpers are pure and DOM-free (scripts/check-menu.mjs).

export const MENU_KEY = 'riftline.menu';
export const SECTIONS = Object.freeze(['chambers', 'coop', 'duel', 'join', 'howto', 'settings']);

// Stored as {"open":"coop"}. Anything unreadable or unknown means everything is closed.
export function parseMenu(text) {
  try {
    const open = JSON.parse(text || '{}').open;
    return { open: SECTIONS.includes(open) ? open : null };
  } catch {
    return { open: null };
  }
}
export const formatMenu = (menu) => JSON.stringify({ open: menu.open });
// Opening a section closes the others; opening the open one closes it.
export const toggleSection = (menu, id) => ({ open: menu.open === id || !SECTIONS.includes(id) ? null : id });
export const closeSections = () => ({ open: null });

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Wires every .dis section under `root`: a button with aria-expanded that controls a region.
// Collapsed regions are inert, so Tab and screen readers skip what can't be seen.
export function initMenu(root, { storage = () => localStorage, onToggle = () => {} } = {}) {
  const sections = new Map([...root.querySelectorAll('.dis')].map((el) => [el.dataset.section, {
    el,
    button: el.querySelector('.dis-btn'),
    body: el.querySelector('.dis-body'),
  }]));
  let menu = { open: null };
  try { menu = parseMenu(storage()?.getItem(MENU_KEY)); } catch { /* Storage may be disabled. */ }

  function paint(scroll) {
    for (const [id, s] of sections) {
      const open = menu.open === id;
      s.el.classList.toggle('open', open);
      s.button.setAttribute('aria-expanded', String(open));
      s.body.inert = !open;
    }
    const s = sections.get(menu.open);
    // Bring the opened section into view inside the list once it has grown.
    if (s && scroll) setTimeout(() => s.el.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }), reduced() ? 0 : 240);
  }

  function set(next, { persist = true, scroll = true } = {}) {
    menu = next;
    if (persist) { try { storage()?.setItem(MENU_KEY, formatMenu(menu)); } catch { /* Session only. */ } }
    paint(scroll);
    onToggle(menu.open);
  }

  for (const [id, s] of sections) {
    s.button.addEventListener('click', () => set(toggleSection(menu, id)));
    // Esc inside an open section folds it back and returns focus to its button.
    s.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || menu.open !== id) return;
      e.stopPropagation();
      set(closeSections());
      s.button.focus();
    });
  }
  paint(false);

  return {
    open: (id, opts) => { if (menu.open !== id) set(toggleSection(menu, id), opts); },
    get current() { return menu.open; },
  };
}

// Arrow keys move focus between the enabled buttons of a grid (the chamber list).
export function arrowGrid(el, columns) {
  el.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns(), ArrowUp: -columns() }[e.key];
    if (!step) return;
    const items = [...el.querySelectorAll('button')];
    let i = items.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    for (i += step; i >= 0 && i < items.length; i += step) {
      if (!items[i].disabled) { items[i].focus(); return; }
    }
  });
}
