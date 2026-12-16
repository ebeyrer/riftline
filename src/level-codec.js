// Level codec for the editor: validation, JSON import/export, compact share strings, and the
// conversion to the engine's level definition (see levels.js for the character legend).
// Everything here is pure and DOM-free so it also runs under plain node (scripts/check-editor.mjs).
import { COLS, ROWS } from './constants.js';
import { BACKDROP_IDS } from './backdrops.js';

export const LIMITS = Object.freeze({
  minW: 12, maxW: COLS, minH: 8, maxH: ROWS,
  name: 32, hint: 160,
  cubes: 8, plates: 24, doors: 120,
  json: 64 * 1024, // characters of JSON text accepted by import
  share: 2048, // characters of a share string (the part after #lvl=)
});

export const MODES = Object.freeze(['coop', 'battle']);
// Same legend as levels.js. Spawns and cubes sit on air.
export const CHARS = '.#X~^G12oabAB';
export const CHANNELS = Object.freeze(['A', 'B']);

// Share strings map every tile to a letter so run lengths can be plain digits.
const TO_CODE = { '.': 'e', '#': 'p', X: 'm', '~': 'h', '^': 'j', G: 'g', 1: 's', 2: 't', o: 'c', a: 'a', b: 'b', A: 'A', B: 'B' };
const FROM_CODE = Object.fromEntries(Object.entries(TO_CODE).map(([ch, code]) => [code, ch]));

export class LevelError extends Error {}
const fail = (msg) => { throw new LevelError(msg); };

// Strip control characters so names and hints are always one plain line of text.
const cleanText = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim();

// Cut by code points, not UTF-16 units, so an emoji is never split; then drop a trailing space.
const cutText = (s, n) => Array.from(s).slice(0, n).join('').trim();

const count = (rows, ch) => rows.reduce((n, row) => n + row.split(ch).length - 1, 0);

// A painted backdrop recipe, or '' for the plain wash. Unknown ids (say, from a newer
// version) fall back to the plain wash rather than rejecting the level.
const cleanBackdrop = (id) => (BACKDROP_IDS.includes(id) ? id : '');

/** Validates any untrusted object and returns a frozen level { name, mode, hint, backdrop, rows }. Throws LevelError. */
export function validateLevel(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail('Not a level object.');
  const { name = 'Untitled', mode = 'coop', hint = '', backdrop = '', map } = obj;
  if (typeof backdrop !== 'string') fail('The backdrop must be a name.');
  if (typeof name !== 'string' || name.length > LIMITS.name * 4) fail('The name must be short text.');
  if (typeof hint !== 'string' || hint.length > LIMITS.hint * 4) fail('The hint must be short text.');
  if (!MODES.includes(mode)) fail(`Unknown mode. Use one of: ${MODES.join(', ')}.`);
  if (!Array.isArray(map)) fail('The level needs a "map": a list of rows.');
  const h = map.length;
  if (h < LIMITS.minH || h > LIMITS.maxH) fail(`The map must have ${LIMITS.minH}–${LIMITS.maxH} rows (it has ${h}).`);
  if (typeof map[0] !== 'string') fail('Every map row must be text.');
  const w = map[0].length;
  if (w < LIMITS.minW || w > LIMITS.maxW) fail(`Rows must be ${LIMITS.minW}–${LIMITS.maxW} tiles wide (row 1 has ${w}).`);
  map.forEach((row, y) => {
    if (typeof row !== 'string' || row.length !== w) fail(`Row ${y + 1} must be ${w} tiles wide like the first row.`);
    for (let x = 0; x < w; x++) if (!CHARS.includes(row[x])) fail(`Unknown tile at column ${x + 1}, row ${y + 1}.`);
  });
  const rows = [...map];
  if (count(rows, '1') > 1 || count(rows, '2') > 1) fail('A level has at most one spawn per player.');
  if (count(rows, 'o') > LIMITS.cubes) fail(`At most ${LIMITS.cubes} cubes.`);
  if (count(rows, 'a') + count(rows, 'b') > LIMITS.plates) fail(`At most ${LIMITS.plates} plates.`);
  if (count(rows, 'A') + count(rows, 'B') > LIMITS.doors) fail(`At most ${LIMITS.doors} door tiles.`);
  const cleanName = cutText(cleanText(name), LIMITS.name) || 'Untitled';
  return Object.freeze({ name: cleanName, mode, hint: cutText(cleanText(hint), LIMITS.hint), backdrop: cleanBackdrop(backdrop), rows: Object.freeze(rows) });
}

export const levelSize = (level) => ({ w: level.rows[0].length, h: level.rows.length });

// ---------- JSON ----------
export function levelToObject(level) {
  const obj = { riftline: 1, name: level.name, mode: level.mode, hint: level.hint, map: [...level.rows] };
  if (level.backdrop) obj.backdrop = level.backdrop;
  return obj;
}

export const levelToJSON = (level) => JSON.stringify(levelToObject(level), null, 2);

/** Parses untrusted JSON text (an exported level or a built-in definition). Throws LevelError. */
export function levelFromJSON(text) {
  if (typeof text !== 'string') fail('Nothing to import.');
  if (text.length > LIMITS.json) fail(`That text is too long (over ${LIMITS.json / 1024} KB) to be a level.`);
  let obj;
  try { obj = JSON.parse(text); } catch { fail('That is not valid JSON.'); }
  if (obj && typeof obj === 'object' && 'riftline' in obj && obj.riftline !== 1) fail('This level was made by a newer editor.');
  return validateLevel(obj);
}

/** A built-in definition from levels.js as an editor level. */
export const levelFromDef = (def) => validateLevel(def);

// ---------- share strings ----------
const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder('utf-8', { fatal: true });
const b64url = (s) => btoa(String.fromCharCode(...utf8.encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64url(s) {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return fromUtf8.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch { return fail('The link text is damaged.'); }
}

function rle(rows) {
  const flat = rows.join('');
  let out = '';
  for (let i = 0; i < flat.length;) {
    let j = i;
    while (j < flat.length && flat[j] === flat[i]) j++;
    out += TO_CODE[flat[i]] + (j - i > 1 ? j - i : '');
    i = j;
  }
  return out;
}

/** Compact, URL-safe text for a level: r1.<mode>.<w>.<h>.<tiles>.<name>.<hint>[.<backdrop>]. Throws if too long. */
export function encodeShare(level) {
  const { w, h } = levelSize(level);
  const parts = ['r1', level.mode === 'coop' ? 'c' : 'd', w, h, rle(level.rows), b64url(level.name), b64url(level.hint)];
  if (level.backdrop) parts.push(level.backdrop);
  const s = parts.join('.');
  if (s.length > LIMITS.share) fail(`This level is too detailed for a link (${s.length} of ${LIMITS.share} characters). Use Export instead.`);
  return s;
}

/** Decodes untrusted share text. Bounded work: never expands more than w*h tiles. Throws LevelError. */
export function decodeShare(text) {
  if (typeof text !== 'string' || !text) fail('The link has no level in it.');
  if (text.length > LIMITS.share) fail('That link is too long to be a level.');
  const parts = text.split('.');
  if ((parts.length !== 7 && parts.length !== 8) || parts[0] !== 'r1') fail('The link is not a Riftline level, or it is from a newer version.');
  const [, m, ws, hs, tiles, name, hint, backdrop = ''] = parts;
  if (!/^[a-z-]{0,32}$/.test(backdrop)) fail('The link text is damaged.');
  if (m !== 'c' && m !== 'd') fail('The link has an unknown mode.');
  if (!/^\d{1,2}$/.test(ws) || !/^\d{1,2}$/.test(hs)) fail('The link has a bad size.');
  const w = +ws, h = +hs;
  if (w < LIMITS.minW || w > LIMITS.maxW || h < LIMITS.minH || h > LIMITS.maxH) fail('The level size in the link is out of range.');
  if (!/^[A-Za-z0-9]*$/.test(tiles) || !/^[A-Za-z0-9_-]*$/.test(name) || !/^[A-Za-z0-9_-]*$/.test(hint)) fail('The link text is damaged.');
  const total = w * h;
  let flat = '';
  const re = /([A-Za-z])(\d{0,4})/y;
  let mt;
  while (re.lastIndex < tiles.length) {
    mt = re.exec(tiles);
    if (!mt) fail('The link text is damaged.');
    const ch = FROM_CODE[mt[1]];
    const n = mt[2] ? +mt[2] : 1;
    if (!ch || n < 1 || flat.length + n > total) fail('The tiles in the link do not fit the level size.');
    flat += ch.repeat(n);
  }
  if (flat.length !== total) fail('The tiles in the link do not fit the level size.');
  const map = Array.from({ length: h }, (_, y) => flat.slice(y * w, y * w + w));
  return validateLevel({ name: unb64url(name), mode: m === 'c' ? 'coop' : 'battle', hint: unb64url(hint), backdrop, map });
}

// ---------- editing (pure; every function returns a new level) ----------
export function blankLevel(w = COLS, h = ROWS, mode = 'coop') {
  const rows = Array.from({ length: h }, (_, y) => (y === 0 || y === h - 1 ? 'X'.repeat(w) : y === h - 2 ? '#'.repeat(w) : '#' + '.'.repeat(w - 2) + '#'));
  const floor = h - 3;
  rows[floor] = '#.' + '1' + '.2' + '.'.repeat(w - 6) + '#';
  return validateLevel({ name: 'Untitled', mode, hint: '', map: rows });
}

export const cellAt = (level, x, y) => level.rows[y][x];

/** Paints cells [{x, y, ch}], keeping spawns unique (a new spawn replaces the old one). */
export function paintCells(level, cells) {
  const grid = level.rows.map((r) => r.split(''));
  const { w, h } = levelSize(level);
  for (const { x, y, ch } of cells) {
    if (x < 0 || y < 0 || x >= w || y >= h || !CHARS.includes(ch)) continue;
    if (ch === '1' || ch === '2') for (const row of grid) for (let i = 0; i < w; i++) if (row[i] === ch) row[i] = '.';
    grid[y][x] = ch;
  }
  const rows = grid.map((r) => r.join(''));
  return rows.every((r, i) => r === level.rows[i]) ? level : validateLevel({ ...level, map: rows });
}

/** Resizes from the top-left corner; new cells are air, cut-off spawns and entities vanish. */
export function resizeLevel(level, w, h) {
  w = Math.max(LIMITS.minW, Math.min(LIMITS.maxW, Math.round(w)));
  h = Math.max(LIMITS.minH, Math.min(LIMITS.maxH, Math.round(h)));
  const rows = Array.from({ length: h }, (_, y) => {
    const src = level.rows[y] || '';
    return (src.slice(0, w) + '.'.repeat(w)).slice(0, w);
  });
  return validateLevel({ ...level, map: rows });
}

export const withMeta = (level, meta) => validateLevel({ ...level, ...meta, map: level.rows });

// ---------- play ----------
/** Where the level sits inside the engine's fixed COLS x ROWS arena (smaller levels are centred in alloy). */
export function levelOffset(level) {
  const { w, h } = levelSize(level);
  return { ox: Math.floor((COLS - w) / 2), oy: Math.floor((ROWS - h) / 2) };
}

/** Engine definition for parseLevel(): padded to the full arena with dark alloy. */
export function toDef(level, id = 'custom') {
  const { w } = levelSize(level);
  const { ox, oy } = levelOffset(level);
  const map = Array.from({ length: ROWS }, (_, y) => {
    const row = level.rows[y - oy];
    return row === undefined ? 'X'.repeat(COLS) : 'X'.repeat(ox) + row + 'X'.repeat(COLS - ox - w);
  });
  return { id, name: level.name.toUpperCase(), mode: level.mode, hint: level.hint, backdrop: level.backdrop || undefined, map };
}

/** Problems that stop a solo test run, as plain sentences (empty when playable). */
export function playIssues(level) {
  const issues = [];
  const has = (ch) => level.rows.some((r) => r.includes(ch));
  if (!has('1')) issues.push('Place spawn 1 (tool Q) so there is somewhere to start.');
  if (level.mode === 'coop' && !has('G')) issues.push('Add an exit (tool 6): co-op chambers end at the exit.');
  for (const k of CHANNELS) {
    if (has(k) && !has(k.toLowerCase())) issues.push(`Door ${k} has no plate ${k}. Add one, or link the door to a plate.`);
  }
  return issues;
}
