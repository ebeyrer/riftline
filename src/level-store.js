// The editor's saved levels, as stored in localStorage. Slots live in a Map keyed by level name, so
// a name like "__proto__" or "toString" is just a name. Pure and DOM-free (scripts/check-editor.mjs).
import { validateLevel, levelToObject } from './level-codec.js';

export const MAX_SLOTS = 24;
const MAX_RAW = 4 * 1024 * 1024;

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const emptyStore = () => ({ slots: new Map(), current: null });

/** Parses the stored text. Damaged slots are skipped; anything unreadable gives an empty store. */
export function parseStore(raw) {
  const out = emptyStore();
  if (typeof raw !== 'string' || !raw || raw.length > MAX_RAW) return out;
  let obj;
  try { obj = JSON.parse(raw); } catch { return out; }
  if (!obj || typeof obj !== 'object') return out;
  const slots = obj.slots && typeof obj.slots === 'object' && !Array.isArray(obj.slots) ? obj.slots : {};
  for (const name of Object.keys(slots)) {
    if (out.slots.size >= MAX_SLOTS) break;
    if (!own(slots, name)) continue;
    try { const lv = validateLevel(slots[name]); out.slots.set(lv.name, lv); } catch { /* skip a damaged slot */ }
  }
  try { if (obj.current) out.current = validateLevel(obj.current); } catch { /* ignore */ }
  return out;
}

/** The text to store. Built on a null-prototype object so every name round-trips through JSON. */
export function serializeStore(store) {
  const slots = Object.create(null);
  for (const [name, lv] of store.slots) slots[name] = levelToObject(lv);
  return JSON.stringify({ v: 1, slots, current: store.current ? levelToObject(store.current) : null });
}

/** Adds or replaces a slot. Returns { store, existed } or { full: true } when the cap is reached. */
export function saveSlot(store, level) {
  const existed = store.slots.has(level.name);
  if (!existed && store.slots.size >= MAX_SLOTS) return { full: true };
  const slots = new Map(store.slots);
  slots.set(level.name, level);
  return { store: { ...store, slots }, existed };
}

export function deleteSlot(store, name) {
  const slots = new Map(store.slots);
  slots.delete(name);
  return { ...store, slots };
}
