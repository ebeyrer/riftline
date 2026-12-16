// Level editor (editor.html). Paints the same tile legend as levels.js, previews it with the game's
// own Renderer, and test-plays it offline with the game's own Game simulation.
import './editor.css';
import { STEP, TILE, COLS, WORLD_W, WORLD_H, PLAYER_STYLE, T } from './constants.js';
import { BATTLE_LEVELS, COOP_LEVELS } from './levels.js';
import { Game } from './game.js';
import { Renderer, formatTime } from './render.js';
import { Input } from './input.js';
import { unlockAudio, toggleMute } from './audio.js';
import * as C from './level-codec.js';

const $ = (s) => document.querySelector(s);
const STORE = 'riftline.editor';
const LOOK_KEY = 'riftline.look';
const MAX_SLOTS = 24;
const MAX_UNDO = 200;
const KEY_COLOR = { A: '#ff5470', B: '#46ffa8' };

// ---------- rendering and play, reusing the game's classes ----------

// Fits the arena into the stage element instead of the whole window.
class EditorRenderer extends Renderer {
  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    const scale = Math.min(w / WORLD_W, h / WORLD_H);
    this.view = { scale, ox: (w - WORLD_W * scale) / 2, oy: (h - WORLD_H * scale) / 2, dpr };
  }
  toWorld(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    return super.toWorld(cx - r.left, cy - r.top);
  }
}

// One local player: player 2 never enters, the exit needs only you, and deaths do not score.
class SoloTestGame extends Game {
  constructor(opts) {
    super(opts);
    const p2 = this.players[1];
    p2.alive = false;
    p2.respawnT = Infinity;
  }
  updateGoal(dt) {
    if (this.state !== 'play') return;
    const p = this.players[0];
    const inGoal = p.alive && this.world.overlapsType(p.body.x, p.body.y, p.body.w, p.body.h, T.GOAL);
    this.goalT = inGoal ? this.goalT + dt : Math.max(0, this.goalT - dt * 2);
    if (this.goalT >= 0.8) this.completeLevel();
  }
  onDeath(p, by, cause) {
    this.deaths++;
    this.addFeed(`${p.name} ${cause === 'plasma' ? 'dissolved' : 'fell'}`, p.style.main);
  }
}

const has = (level, ch) => level.rows.some((r) => r.includes(ch));
function findAir(level) {
  for (let y = 0; y < level.rows.length; y++) {
    const x = level.rows[y].indexOf('.');
    if (x >= 0) return { x, y };
  }
  return null;
}

// A still Game for the editor view. The engine is strict (both spawns, a plate for every door),
// so the preview fills gaps with hidden stand-ins and removes them again after parsing.
function makePreview(level) {
  let lv = level;
  const phantoms = [];
  for (const ch of ['1', '2']) if (!has(lv, ch)) { const c = findAir(lv); if (c) lv = C.paintCells(lv, [{ ...c, ch }]); }
  for (const k of C.CHANNELS) {
    if (!has(lv, k) || has(lv, k.toLowerCase())) continue;
    const c = findAir(lv);
    if (c) { lv = C.paintCells(lv, [{ ...c, ch: k.toLowerCase() }]); phantoms.push(c); }
    else lv = C.validateLevel({ ...lv, map: lv.rows.map((r) => r.split(k).join('X')) });
  }
  const def = C.toDef(lv, 'preview');
  if (!has(lv, 'G')) def.mode = 'battle';
  const g = new Game({ def, demo: true, names: ['', ''] });
  for (const p of g.players) p.alive = false;
  g.banners = [];
  if (phantoms.length) {
    const { ox, oy } = C.levelOffset(level);
    for (const c of phantoms) {
      const tx = c.x + ox, ty = c.y + oy, i = ty * COLS + tx;
      g.lv.buttons = g.lv.buttons.filter((b) => b.tx !== tx || b.ty !== ty);
      g.lv.grid[i] = T.EMPTY;
      g.lv.key[i] = null;
    }
    g.buttonState = g.lv.buttons.map(() => false);
  }
  return g;
}

// ---------- state ----------
const canvas = $('#game');
const look = $('#look');
try { if (localStorage.getItem(LOOK_KEY) === 'clean') look.value = 'clean'; } catch { /* storage off */ }
const renderer = new EditorRenderer(canvas, look.value);
const input = new Input(canvas, renderer);
input.enabled = false;

const TOOLS = [
  { id: 'panel', key: '1', label: 'Pale panel', ch: '#', sw: '#cfdcee' },
  { id: 'alloy', key: '2', label: 'Dark alloy', ch: 'X', sw: '#2a3242' },
  { id: 'air', key: '3', label: 'Air (erase)', ch: '.', sw: 'transparent' },
  { id: 'plasma', key: '4', label: 'Plasma', ch: '~', sw: '#2bd98a' },
  { id: 'pad', key: '5', label: 'Launch pad', ch: '^', sw: '#7dfcff' },
  { id: 'exit', key: '6', label: 'Exit', ch: 'G', sw: '#ffe27a' },
  { id: 'plate', key: '7', label: 'Plate', ch: () => ed.channel.toLowerCase(), sw: () => KEY_COLOR[ed.channel] },
  { id: 'door', key: '8', label: 'Door', ch: () => ed.channel, sw: () => KEY_COLOR[ed.channel] },
  { id: 'cube', key: '9', label: 'Cube', ch: 'o', sw: '#9fffe0', single: true },
  { id: 'spawn1', key: 'Q', label: 'Spawn 1', ch: '1', sw: PLAYER_STYLE[0].main, single: true },
  { id: 'spawn2', key: 'W', label: 'Spawn 2', ch: '2', sw: PLAYER_STYLE[1].main, single: true },
  { id: 'link', key: 'L', label: 'Link plate → door', sw: 'linear-gradient(90deg,#ff5470 50%,#46ffa8 50%)', single: true },
];
const toolById = (id) => TOOLS.find((t) => t.id === id);

const ed = {
  level: C.blankLevel(),
  past: [],
  future: [],
  tool: 'panel',
  channel: 'A',
  link: null, // a selected plate or door cell while linking
  hover: null,
  cursor: { x: 1, y: 1 },
  cursorOn: false,
  stroke: null,
  mode: 'edit',
  game: null,
  preview: null,
  previewFor: null,
};

// ---------- status ----------
let statusTimer = 0;
function status(msg, kind = 'info', ms = 4200) {
  const el = $('#status');
  el.textContent = msg;
  el.className = 'ed-status show' + (kind === 'error' ? ' error' : '');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- history ----------
function commit(next, before = ed.level) {
  if (next === before) return;
  ed.past.push(before);
  if (ed.past.length > MAX_UNDO) ed.past.shift();
  ed.future = [];
  setLevel(next);
}
function setLevel(next) {
  ed.level = next;
  ed.link = null;
  const { w, h } = C.levelSize(next);
  ed.cursor = { x: Math.min(ed.cursor.x, w - 1), y: Math.min(ed.cursor.y, h - 1) };
  syncForm();
  autosave();
}
function undo() {
  if (!ed.past.length) return;
  ed.future.push(ed.level);
  setLevel(ed.past.pop());
  status('Undone.');
}
function redo() {
  if (!ed.future.length) return;
  ed.past.push(ed.level);
  setLevel(ed.future.pop());
  status('Redone.');
}

// ---------- painting ----------
function cellFromEvent(e) {
  const p = renderer.toWorld(e.clientX, e.clientY);
  const { ox, oy } = C.levelOffset(ed.level);
  const { w, h } = C.levelSize(ed.level);
  const x = Math.floor(p.x / TILE) - ox, y = Math.floor(p.y / TILE) - oy;
  return x >= 0 && y >= 0 && x < w && y < h ? { x, y } : null;
}

const toolChar = (tool) => (typeof tool.ch === 'function' ? tool.ch() : tool.ch);

function tryPaint(cells) {
  try {
    ed.level = C.paintCells(ed.level, cells);
    return true;
  } catch (e) {
    if (e instanceof C.LevelError) { status(e.message, 'error'); return false; }
    throw e;
  }
}

// Cells on the straight line between two cells, so fast drags leave no gaps.
function line(a, b) {
  const out = [];
  let { x, y } = a;
  const dx = Math.abs(b.x - x), dy = -Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 200; i++) {
    out.push({ x, y });
    if (x === b.x && y === b.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return out;
}

// One action at a cell outside a drag (click, keyboard): its own undo step.
function applyAt(cell, erase = false) {
  const tool = toolById(ed.tool);
  if (!erase && tool.id === 'link') { linkAt(cell); return; }
  const before = ed.level;
  const ch = erase ? '.' : toolChar(tool);
  if (tryPaint([{ ...cell, ch }])) { const next = ed.level; ed.level = before; commit(next, before); }
}

// Link: pick a plate (or door), then a door (or plate). The door group takes the plate's letter.
function doorGroup(level, start) {
  const k = C.cellAt(level, start.x, start.y);
  const { w, h } = C.levelSize(level);
  const seen = new Set([`${start.x},${start.y}`]);
  const out = [start];
  for (let i = 0; i < out.length; i++) {
    const { x, y } = out[i];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(`${nx},${ny}`)) continue;
      if (C.cellAt(level, nx, ny) !== k) continue;
      seen.add(`${nx},${ny}`);
      out.push({ x: nx, y: ny });
    }
  }
  return out;
}
function linkAt(cell) {
  const ch = C.cellAt(ed.level, cell.x, cell.y);
  const kind = ch === 'a' || ch === 'b' ? 'plate' : ch === 'A' || ch === 'B' ? 'door' : null;
  if (!kind) { ed.link = null; status('Link: click a plate first, then a door.'); return; }
  if (!ed.link || ed.link.kind === kind) {
    ed.link = { ...cell, kind };
    status(kind === 'plate' ? `Plate ${ch.toUpperCase()} selected. Now click the door it should open.` : `Door selected. Now click the plate that should open it.`);
    return;
  }
  const plate = kind === 'plate' ? cell : ed.link;
  const door = kind === 'door' ? cell : ed.link;
  const letter = C.cellAt(ed.level, plate.x, plate.y).toUpperCase();
  const cells = doorGroup(ed.level, door).map((c) => ({ ...c, ch: letter }));
  const before = ed.level;
  if (tryPaint(cells)) { const next = ed.level; ed.level = before; commit(next, before); }
  ed.link = null;
  status(`Linked: plate ${letter} now opens ${cells.length > 1 ? `this ${cells.length}-tile door` : 'this door'}.`);
}

canvas.addEventListener('pointerdown', (e) => {
  if (ed.mode !== 'edit') return;
  const cell = cellFromEvent(e);
  ed.cursorOn = false;
  if (!cell) return;
  canvas.focus({ preventScroll: true });
  const erase = e.button === 2 || (e.button === 0 && e.altKey);
  if (e.button !== 0 && !erase) return;
  const tool = toolById(ed.tool);
  if (!erase && tool.single) { applyAt(cell); return; }
  canvas.setPointerCapture(e.pointerId);
  ed.stroke = { before: ed.level, last: cell, ch: erase ? '.' : toolChar(tool), id: e.pointerId };
  tryPaint([{ ...cell, ch: ed.stroke.ch }]);
});
canvas.addEventListener('pointermove', (e) => {
  if (ed.mode !== 'edit') return;
  const cell = cellFromEvent(e);
  ed.hover = cell;
  const s = ed.stroke;
  if (!s || s.id !== e.pointerId || !cell) return;
  if (cell.x === s.last.x && cell.y === s.last.y) return;
  tryPaint(line(s.last, cell).map((c) => ({ ...c, ch: s.ch })));
  s.last = cell;
});
const endStroke = (e) => {
  const s = ed.stroke;
  if (!s || s.id !== e.pointerId) return;
  ed.stroke = null;
  const next = ed.level;
  ed.level = s.before;
  commit(next, s.before);
};
canvas.addEventListener('pointerup', endStroke);
canvas.addEventListener('pointercancel', endStroke);
canvas.addEventListener('pointerleave', () => { ed.hover = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- toolbar ----------
function buildTools() {
  const box = $('#tools');
  box.innerHTML = '';
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.type = 'button';
    b.dataset.tool = t.id;
    b.setAttribute('aria-keyshortcuts', t.key);
    b.title = `${t.label} (${t.key})`;
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = t.label;
    const kbd = document.createElement('kbd');
    kbd.textContent = t.key;
    kbd.setAttribute('aria-hidden', 'true');
    b.append(sw, label, kbd);
    b.onclick = () => selectTool(t.id);
    box.appendChild(b);
  }
  const ch = $('#channels');
  ch.innerHTML = '';
  for (const k of C.CHANNELS) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.type = 'button';
    b.dataset.channel = k;
    b.textContent = k;
    b.style.color = KEY_COLOR[k];
    b.title = `Channel ${k} for new plates and doors (C switches)`;
    b.setAttribute('aria-label', `Channel ${k}`);
    b.onclick = () => selectChannel(k);
    ch.appendChild(b);
  }
  paintToolbar();
}
function paintToolbar() {
  for (const b of document.querySelectorAll('[data-tool]')) {
    const t = toolById(b.dataset.tool);
    b.setAttribute('aria-pressed', String(t.id === ed.tool));
    b.querySelector('.sw').style.background = typeof t.sw === 'function' ? t.sw() : t.sw;
  }
  for (const b of document.querySelectorAll('[data-channel]')) b.setAttribute('aria-pressed', String(b.dataset.channel === ed.channel));
}
function selectTool(id) {
  ed.tool = id;
  ed.link = null;
  paintToolbar();
  if (id === 'link') status('Link: click a plate, then the door it should open.');
}
function selectChannel(k) { ed.channel = k; paintToolbar(); }

// ---------- level form ----------
function syncForm() {
  const lv = ed.level;
  const { w, h } = C.levelSize(lv);
  if (document.activeElement !== $('#lv-name')) $('#lv-name').value = lv.name;
  if (document.activeElement !== $('#lv-hint')) $('#lv-hint').value = lv.hint;
  $('#lv-mode').value = lv.mode;
  $('#lv-w').value = w;
  $('#lv-h').value = h;
  $('#save-name').textContent = lv.name;
  $('#undo').disabled = !ed.past.length;
  $('#redo').disabled = !ed.future.length;
}
const metaChange = (meta) => { try { commit(C.withMeta(ed.level, meta)); } catch (e) { status(e.message, 'error'); } };
$('#lv-name').addEventListener('change', (e) => metaChange({ name: e.target.value }));
$('#lv-hint').addEventListener('change', (e) => metaChange({ hint: e.target.value }));
$('#lv-mode').addEventListener('change', (e) => metaChange({ mode: e.target.value }));
$('#lv-resize').onclick = () => {
  const w = parseInt($('#lv-w').value, 10), h = parseInt($('#lv-h').value, 10);
  if (!Number.isFinite(w) || !Number.isFinite(h)) { status('Enter a width and a height.', 'error'); return; }
  const next = C.resizeLevel(ed.level, w, h);
  const s = C.levelSize(next);
  commit(next);
  status(`Resized to ${s.w} × ${s.h}.${s.w !== w || s.h !== h ? ' (Kept within 12–40 × 8–22.)' : ''}`);
};
$('#new').onclick = () => { commit(C.blankLevel()); status('New blank level. Undo brings the old one back.'); };
const BUILTINS = [...BATTLE_LEVELS, ...COOP_LEVELS];
for (const [i, def] of BUILTINS.entries()) {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = `${def.mode === 'coop' ? 'Co-op' : 'Duel'}: ${def.name}`;
  $('#builtin').appendChild(o);
}
$('#open-builtin').onclick = () => {
  const def = BUILTINS[+$('#builtin').value];
  if (!def) return;
  const lv = C.levelFromDef(def);
  commit(C.withMeta(lv, { name: `${lv.name} (copy)`.slice(0, C.LIMITS.name) }));
  status(`Opened a copy of ${def.name}.`);
};

// ---------- local storage ----------
function readStore() {
  const empty = { slots: {}, current: null };
  let raw;
  try { raw = localStorage.getItem(STORE); } catch { return empty; }
  if (!raw || raw.length > 4 * 1024 * 1024) return empty;
  let obj;
  try { obj = JSON.parse(raw); } catch { return empty; }
  if (!obj || typeof obj !== 'object') return empty;
  const out = { slots: {}, current: null };
  const slots = obj.slots && typeof obj.slots === 'object' ? obj.slots : {};
  for (const name of Object.keys(slots).slice(0, MAX_SLOTS)) {
    try { const lv = C.validateLevel(slots[name]); out.slots[lv.name] = lv; } catch { /* skip a damaged slot */ }
  }
  try { if (obj.current) out.current = C.validateLevel(obj.current); } catch { /* ignore */ }
  return out;
}
function writeStore(store) {
  const obj = { v: 1, slots: {}, current: store.current ? C.levelToObject(store.current) : null };
  for (const [name, lv] of Object.entries(store.slots)) obj.slots[name] = C.levelToObject(lv);
  try { localStorage.setItem(STORE, JSON.stringify(obj)); return true; } catch { return false; }
}
let autosaveTimer = 0;
function autosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => { const s = readStore(); s.current = ed.level; writeStore(s); }, 300);
}
function renderSlots() {
  const list = $('#slots');
  list.innerHTML = '';
  const names = Object.keys(readStore().slots).sort((a, b) => a.localeCompare(b));
  if (!names.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No saved levels yet.';
    list.appendChild(li);
    return;
  }
  for (const name of names) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.className = 'slot-name';
    span.textContent = name;
    const load = document.createElement('button');
    load.className = 'btn';
    load.textContent = 'Load';
    load.setAttribute('aria-label', `Load ${name}`);
    load.onclick = () => {
      const lv = readStore().slots[name];
      if (!lv) { status('That save is gone.', 'error'); renderSlots(); return; }
      commit(lv);
      status(`Loaded “${name}”.`);
    };
    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'Delete';
    del.setAttribute('aria-label', `Delete ${name}`);
    let armed = 0;
    del.onclick = () => {
      if (!armed) {
        del.textContent = 'Confirm?';
        del.setAttribute('aria-label', `Confirm deleting ${name}`);
        armed = setTimeout(() => { armed = 0; del.textContent = 'Delete'; del.setAttribute('aria-label', `Delete ${name}`); }, 3000);
        return;
      }
      clearTimeout(armed);
      const s = readStore();
      delete s.slots[name];
      writeStore(s);
      renderSlots();
      status(`Deleted “${name}”.`);
    };
    li.append(span, load, del);
    list.appendChild(li);
  }
}
$('#save').onclick = () => {
  const s = readStore();
  const name = ed.level.name;
  if (!(name in s.slots) && Object.keys(s.slots).length >= MAX_SLOTS) { status(`You can keep ${MAX_SLOTS} saves. Delete one first.`, 'error'); return; }
  const existed = name in s.slots;
  s.slots[name] = ed.level;
  if (!writeStore(s)) { status('Could not save: this browser blocks or has filled local storage.', 'error'); return; }
  renderSlots();
  status(existed ? `Updated the save “${name}”.` : `Saved as “${name}”.`);
};

// ---------- export, import, share ----------
async function copyText(text, what) {
  try { await navigator.clipboard.writeText(text); status(`${what} copied.`); return true; }
  catch { status(`${what} is ready to copy below.`); return false; }
}
$('#export').onclick = () => {
  const json = C.levelToJSON(ed.level);
  $('#json').value = json;
  copyText(json, 'Level JSON');
};
$('#download').onclick = () => {
  const json = C.levelToJSON(ed.level);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = `${ed.level.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'level'}.riftline.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  status('Downloaded the level file.');
};
function importText(text, from) {
  try {
    commit(C.levelFromJSON(text));
    status(`Imported “${ed.level.name}” from ${from}.`);
  } catch (e) {
    if (!(e instanceof C.LevelError)) throw e;
    status(`Could not import: ${e.message}`, 'error', 7000);
  }
}
$('#import').onclick = () => importText($('#json').value, 'the text box');
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > C.LIMITS.json) { status('That file is too big to be a level.', 'error'); return; }
  importText(await f.text(), f.name);
});
const shareUrl = () => `${location.origin}${location.pathname}#lvl=${C.encodeShare(ed.level)}`;
$('#share').onclick = () => {
  let url;
  try { url = shareUrl(); } catch (e) { status(e.message, 'error', 7000); return; }
  $('#share-out').value = url;
  copyText(url, `Share link (${url.length} characters)`);
};
$('#share-out').addEventListener('focus', (e) => e.target.select());

function loadFromHash() {
  const m = /^#lvl=(.*)$/s.exec(location.hash);
  if (!m) return false;
  try {
    commit(C.decodeShare(m[1]));
    status(`Opened the shared level “${ed.level.name}”. Press Play to try it.`, 'info', 6000);
    return true;
  } catch (e) {
    if (!(e instanceof C.LevelError)) throw e;
    status(`This link has no usable level: ${e.message}`, 'error', 8000);
    return false;
  }
}
window.addEventListener('hashchange', loadFromHash);

// ---------- play ----------
function play() {
  if (ed.mode !== 'edit') return;
  const issues = C.playIssues(ed.level);
  if (issues.length) { status(issues.join(' '), 'error', 7000); return; }
  let lv = ed.level;
  if (!has(lv, '2')) {
    const c = findAir(lv);
    if (!c) { status('Leave at least one air tile so the level has room to play.', 'error'); return; }
    lv = C.paintCells(lv, [{ ...c, ch: '2' }]);
  }
  unlockAudio();
  try {
    ed.game = new SoloTestGame({ def: C.toDef(lv), input, names: ['YOU', ''], onEvent: onGameEvent });
  } catch (e) {
    status(`Cannot start: ${e.message}`, 'error');
    return;
  }
  ed.mode = 'play';
  ed.stroke = null;
  document.body.classList.add('playing');
  renderer.resize();
  input.clear();
  input.enabled = true;
  canvas.focus({ preventScroll: true });
}
function stopPlay() {
  if (ed.mode !== 'play') return;
  ed.mode = 'edit';
  ed.game = null;
  input.enabled = false;
  closeDialog();
  document.body.classList.remove('playing');
  renderer.resize();
  $('#play').focus({ preventScroll: true });
  status('Back in the editor.');
}
function onGameEvent(type, data) {
  if (type !== 'levelComplete') return;
  const g = ed.game;
  setTimeout(() => {
    if (ed.game !== g) return;
    openDialog('Exit reached', `${formatTime(data.time)} · ${data.deaths} ${data.deaths === 1 ? 'death' : 'deaths'}`, [
      { label: 'Back to editor', primary: true, onClick: stopPlay },
      { label: 'Play again', onClick: () => { stopPlay(); play(); } },
    ]);
  }, 1400);
}
$('#play').onclick = play;
$('#undo').onclick = undo;
$('#redo').onclick = redo;

function openDialog(title, text, buttons) {
  $('#dialog-title').textContent = title;
  $('#dialog-text').textContent = text;
  const box = $('#dialog-buttons');
  box.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn' + (b.primary ? ' primary' : '');
    el.textContent = b.label;
    el.onclick = b.onClick;
    box.appendChild(el);
  }
  input.enabled = false;
  $('#dialog').hidden = false;
  box.querySelector('button')?.focus();
}
function closeDialog() { $('#dialog').hidden = true; }

// ---------- keyboard ----------
// Runs first (capture). While editing it owns the keyboard, so the game's Input never sees editor keys
// and never blocks Space or arrows on buttons and fields.
window.addEventListener('keydown', (e) => {
  if (ed.mode === 'play') {
    if (e.code === 'Escape') { e.preventDefault(); stopPlay(); }
    else if (e.code === 'KeyM' && $('#dialog').hidden) toggleMute();
    return;
  }
  e.stopImmediatePropagation();
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
    if (e.key === 'Escape') t.blur();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (mod && k === 'Z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && k === 'Y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;
  if (k === 'Escape') { ed.link = null; ed.cursorOn = false; return; }
  if (k === 'P') { e.preventDefault(); play(); return; }
  if (k === 'C') { selectChannel(ed.channel === 'A' ? 'B' : 'A'); status(`Channel ${ed.channel}.`); return; }
  const tool = TOOLS.find((x) => x.key === k || (e.code === `Digit${x.key}`));
  if (tool) { selectTool(tool.id); return; }
  if (t !== canvas) return;
  const { w, h } = C.levelSize(ed.level);
  const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (mv) {
    e.preventDefault();
    const step = e.shiftKey ? 4 : 1;
    ed.cursor = { x: Math.max(0, Math.min(w - 1, ed.cursor.x + mv[0] * step)), y: Math.max(0, Math.min(h - 1, ed.cursor.y + mv[1] * step)) };
    ed.cursorOn = true;
    return;
  }
  if (k === ' ' || k === 'Enter') { e.preventDefault(); ed.cursorOn = true; applyAt(ed.cursor); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); ed.cursorOn = true; applyAt(ed.cursor, true); }
}, true);
canvas.addEventListener('focus', () => { if (ed.mode === 'edit' && canvas.matches(':focus-visible')) ed.cursorOn = true; });
canvas.addEventListener('blur', () => { ed.cursorOn = false; });

// ---------- look ----------
look.addEventListener('change', () => {
  renderer.setStyle(look.value);
  try { localStorage.setItem(LOOK_KEY, look.value); } catch { /* session only */ }
});

// ---------- overlay drawn over the game's renderer ----------
function drawOverlay(time) {
  const ctx = renderer.ctx, v = renderer.view;
  ctx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, v.dpr * v.ox, v.dpr * v.oy);
  const lv = ed.level;
  const { w, h } = C.levelSize(lv);
  const { ox, oy } = C.levelOffset(lv);
  const X0 = ox * TILE, Y0 = oy * TILE, W = w * TILE, H = h * TILE;
  ctx.save();
  // shade the arena outside a smaller level
  ctx.fillStyle = 'rgba(3,5,11,0.72)';
  ctx.beginPath();
  ctx.rect(0, 0, WORLD_W, WORLD_H);
  ctx.rect(X0 + W, Y0, -W, H);
  ctx.fill('evenodd');
  // grid
  ctx.strokeStyle = 'rgba(160,200,255,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x++) { ctx.moveTo(X0 + x * TILE + 0.5, Y0); ctx.lineTo(X0 + x * TILE + 0.5, Y0 + H); }
  for (let y = 0; y <= h; y++) { ctx.moveTo(X0, Y0 + y * TILE + 0.5); ctx.lineTo(X0 + W, Y0 + y * TILE + 0.5); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,200,255,0.45)';
  ctx.strokeRect(X0 + 0.5, Y0 + 0.5, W - 1, H - 1);

  // links: every plate to every door group with its letter
  const cells = { a: [], b: [], A: [], B: [] };
  const extra = [];
  lv.rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (cells[ch]) cells[ch].push({ x, y });
      else if (ch === '1' || ch === '2') extra.push({ x, y, ch });
    }
  });
  const center = (c) => ({ x: X0 + c.x * TILE + TILE / 2, y: Y0 + c.y * TILE + TILE / 2 });
  ctx.setLineDash([6, 5]);
  ctx.lineDashOffset = -time * 20;
  ctx.lineWidth = 1.5;
  for (const k of C.CHANNELS) {
    const plates = cells[k.toLowerCase()], doors = cells[k];
    ctx.strokeStyle = KEY_COLOR[k] + 'aa';
    const tops = doors.filter((d) => !doors.some((o) => o.x === d.x && o.y === d.y - 1));
    for (const p of plates) for (const d of tops) {
      const a = center(p), b = center(d);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    if (!plates.length) {
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff5470';
      ctx.font = '800 16px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const d of tops) { const c = center(d); ctx.fillText('!', c.x, c.y + 6); }
      ctx.restore();
    }
  }
  ctx.setLineDash([]);

  // spawns
  for (const s of extra) {
    const st = PLAYER_STYLE[+s.ch - 1];
    const c = center(s);
    ctx.fillStyle = st.main + '55';
    ctx.strokeStyle = st.main;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(c.x - 11, c.y - 14, 22, 28, 6); else ctx.rect(c.x - 11, c.y - 14, 22, 28);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.ch, c.x, c.y + 1);
    ctx.textBaseline = 'alphabetic';
  }

  // link selection, hover and keyboard cursor
  const outline = (c, color, width = 2) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.strokeRect(X0 + c.x * TILE + 1, Y0 + c.y * TILE + 1, TILE - 2, TILE - 2);
  };
  if (ed.link) outline(ed.link, '#ffffff', 3);
  if (ed.hover) outline(ed.hover, 'rgba(255,255,255,0.7)');
  if (ed.cursorOn) outline(ed.cursor, '#61edec', 3);
  ctx.restore();
}

// ---------- loop ----------
new ResizeObserver(() => renderer.resize()).observe($('#stage'));
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ed.mode === 'play' && ed.game) {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 6) { if ($('#dialog').hidden || ed.game.state === 'over') ed.game.update(STEP); acc -= STEP; steps++; }
    if (steps >= 6) acc = 0;
    renderer.draw(ed.game, { showAim: $('#dialog').hidden, hud: true });
  } else {
    if (ed.previewFor !== ed.level) {
      try {
        ed.preview = makePreview(ed.level);
        ed.previewFor = ed.level;
      } catch (e) {
        ed.previewFor = ed.level; // keep the last good preview; the level itself is valid, so this is rare
        console.warn('preview failed', e);
      }
    }
    if (ed.preview) {
      ed.preview.time += dt;
      renderer.draw(ed.preview, { showAim: false, hud: false });
      drawOverlay(ed.preview.time);
    }
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------
buildTools();
if (!loadFromHash()) {
  const saved = readStore().current;
  if (saved) setLevel(saved);
  else syncForm();
}
renderSlots();
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) $('#touch-note').hidden = false;
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__editor = { ed, C, play, stopPlay };
