// Headless checks for the level editor's codec (src/level-codec.js): round trips, strict rejection
// of bad input, and that every built-in level survives export -> import unchanged.
import { BATTLE_LEVELS, COOP_LEVELS, parseLevel } from '../src/levels.js';
import {
  LIMITS, LevelError, validateLevel, levelToJSON, levelFromJSON, levelFromDef, encodeShare, decodeShare,
  blankLevel, paintCells, resizeLevel, toDef, playIssues, levelSize, levelToObject,
} from '../src/level-codec.js';
import { parseStore, serializeStore, saveSlot, MAX_SLOTS } from '../src/level-store.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rejects = (fn, msg) => {
  const t0 = performance.now();
  let err = null;
  try { fn(); } catch (e) { err = e; }
  ok(err instanceof LevelError && performance.now() - t0 < 200, `rejects ${msg}${err && !(err instanceof LevelError) ? ` (threw ${err})` : ''}`);
};

// Every built-in level: def -> level -> JSON -> level, and -> share -> level, unchanged; and back to the same def.
for (const def of [...BATTLE_LEVELS, ...COOP_LEVELS]) {
  const lv = levelFromDef(def);
  ok(same(lv.rows, def.map) && lv.name === def.name && lv.mode === def.mode && lv.hint === (def.hint || ''), `${def.id}: imports as an editor level`);
  ok(same(levelFromJSON(levelToJSON(lv)), lv), `${def.id}: JSON export -> import is unchanged`);
  const share = encodeShare(lv);
  ok(same(decodeShare(share), lv), `${def.id}: share link round trip is unchanged (${share.length} chars)`);
  const back = toDef(lv, def.id);
  ok(same(back.map, def.map), `${def.id}: converts back to the same engine map`);
  ok(playIssues(lv).length === 0, `${def.id}: no play issues`);
  try { parseLevel(back); ok(true, `${def.id}: engine parses the exported level`); } catch (e) { ok(false, `${def.id}: ${e.message}`); }
}

// Editing helpers.
{
  const b = blankLevel();
  ok(playIssues(b).length === 1 && /exit/.test(playIssues(b)[0]), 'blank co-op level only lacks an exit');
  const withExit = paintCells(b, [{ x: 30, y: 18, ch: 'G' }]);
  ok(playIssues(withExit).length === 0, 'adding an exit makes it playable');
  const moved = paintCells(withExit, [{ x: 10, y: 5, ch: '1' }]);
  ok(moved.rows.join('').split('1').length === 2 && moved.rows[5][10] === '1', 'placing spawn 1 again moves it');
  ok(paintCells(moved, [{ x: 99, y: 0, ch: '#' }, { x: 0, y: 0, ch: '<' }]) === moved, 'out-of-range or unknown paints are ignored');
  const small = resizeLevel(moved, 20, 12);
  ok(same(levelSize(small), { w: 20, h: 12 }), 'resize to 20x12');
  ok(same(levelSize(resizeLevel(moved, 500, -3)), { w: LIMITS.maxW, h: LIMITS.minH }), 'resize clamps to the allowed bounds');
  const def = toDef(small);
  ok(def.map.length === 22 && def.map.every((r) => r.length === 40), 'small level pads to the full arena');
  try { parseLevel(toDef(paintCells(small, [{ x: 3, y: 9, ch: 'G' }, { x: 5, y: 9, ch: '2' }]))); ok(true, 'engine parses a padded small level'); } catch (e) { ok(false, e.message); }
  const doorOnly = paintCells(withExit, [{ x: 20, y: 18, ch: 'A' }]);
  ok(playIssues(doorOnly).some((s) => /Door A/.test(s)), 'a door without a plate is reported');
  const s = encodeShare(withMeta(small, 'Tiny · ✓ "quotes" <b>', 'line\nbreak'));
  const d = decodeShare(s);
  ok(d.name === 'Tiny · ✓ "quotes" <b>' && d.hint === 'line break', 'unicode names survive the share link; control characters are removed');
}
function withMeta(level, name, hint) { return validateLevel({ ...level, name, hint, map: level.rows }); }

// Strict rejection of bad, huge and out-of-bounds input.
const good = levelToJSON(blankLevel());
const mutate = (f) => { const o = JSON.parse(good); f(o); return JSON.stringify(o); };
rejects(() => levelFromJSON('not json'), 'non-JSON text');
rejects(() => levelFromJSON('null'), 'null');
rejects(() => levelFromJSON('[1,2,3]'), 'an array');
rejects(() => levelFromJSON('x'.repeat(LIMITS.json + 1)), 'text over the size limit');
rejects(() => levelFromJSON(mutate((o) => { o.riftline = 2; })), 'a newer format version');
rejects(() => levelFromJSON(mutate((o) => { o.mode = 'eval'; })), 'an unknown mode');
rejects(() => levelFromJSON(mutate((o) => { o.map = 'XXXX'; })), 'a map that is not a list');
rejects(() => levelFromJSON(mutate((o) => { o.map = o.map.slice(0, 5); })), 'too few rows');
rejects(() => levelFromJSON(mutate((o) => { o.map.push(o.map[1]); })), 'too many rows');
rejects(() => levelFromJSON(mutate((o) => { o.map = o.map.map((r) => r + '.'); })), 'rows wider than the arena');
rejects(() => levelFromJSON(mutate((o) => { o.map = o.map.map((r) => r.slice(0, 6)); })), 'rows narrower than the minimum');
rejects(() => levelFromJSON(mutate((o) => { o.map[3] = o.map[3].slice(1); })), 'ragged rows');
rejects(() => levelFromJSON(mutate((o) => { o.map[3] = 'Z' + o.map[3].slice(1); })), 'an unknown tile id');
rejects(() => levelFromJSON(mutate((o) => { o.map[3] = 7; })), 'a row that is not text');
rejects(() => levelFromJSON(mutate((o) => { o.map[3] = '1' + o.map[3].slice(1); })), 'two spawn-1 tiles');
rejects(() => levelFromJSON(mutate((o) => { o.map[3] = '#' + 'o'.repeat(LIMITS.cubes + 1) + o.map[3].slice(LIMITS.cubes + 2); })), 'too many cubes');
rejects(() => levelFromJSON(mutate((o) => { o.name = 'n'.repeat(5000); })), 'a huge name');
rejects(() => levelFromJSON(mutate((o) => { o.hint = { toString: 1 }; })), 'a hint that is not text');
rejects(() => decodeShare(''), 'an empty share link');
rejects(() => decodeShare('r1.c.40.22.e999999999.AA.'), 'a share run length that would expand forever');
rejects(() => decodeShare('r1.c.40.22.e9999.AA.'), 'share tiles that overflow the level size');
rejects(() => decodeShare('r1.c.40.22.e100.AA.'), 'share tiles that do not fill the level');
rejects(() => decodeShare('r1.c.99.22.e2178.AA.'), 'a share size out of bounds');
rejects(() => decodeShare('r1.c.40.22.z880.AA.'), 'an unknown share tile code');
rejects(() => decodeShare('r1.x.40.22.e880.AA.'), 'an unknown share mode');
rejects(() => decodeShare('r2.c.40.22.e880.AA.'), 'a newer share version');
rejects(() => decodeShare('r1.c.40.22.e880.%%%.'), 'damaged share name text');
rejects(() => decodeShare('r1.c.40.22.e880..' + 'A'.repeat(LIMITS.share)), 'a share link over the size limit');
rejects(() => decodeShare('r1.c.40.22.s2e878..'), 'a share link with two spawn-1 tiles');
rejects(() => decodeShare('r1.c.40.22.e880.' + Buffer.from([0xff, 0xfe]).toString('base64url') + '.'), 'a share name that is not UTF-8');
{
  // The most detailed level possible still fits a link or is refused cleanly.
  const rows = Array.from({ length: 22 }, (_, y) => Array.from({ length: 40 }, (_, x) => ((x + y) % 2 ? '#' : 'X')).join(''));
  const busy = validateLevel({ name: '✓'.repeat(32), hint: '✓'.repeat(160), mode: 'coop', map: rows });
  let r;
  try { r = decodeShare(encodeShare(busy)); } catch (e) { r = e; }
  ok(r instanceof LevelError || same(r, busy), 'a worst-case level either round-trips or is refused with a clear message');
}

// Saved slots: any name is just a name, and the cap counts every slot.
{
  const named = (name) => validateLevel({ ...levelToObject(blankLevel()), name });
  let store = parseStore(null);
  for (const name of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) {
    const r = saveSlot(store, named(name));
    ok(!r.full && !r.existed, `a level named ${name} is saved as new`);
    store = r.store;
  }
  const back = parseStore(serializeStore(store));
  ok(same([...back.slots.keys()].sort(), ['__proto__', 'constructor', 'hasOwnProperty', 'toString']), 'names like __proto__ survive storage');
  ok(back.slots.get('__proto__').name === '__proto__' && back.slots.size === 4, '__proto__ slot is data, not a prototype');
  ok(saveSlot(back, named('toString')).existed, 'saving toString again updates it');
  let full = parseStore(null);
  for (let i = 0; i < MAX_SLOTS; i++) full = saveSlot(full, named(`L${i}`)).store;
  for (const name of ['toString', '__proto__', 'valueOf', 'new']) ok(saveSlot(full, named(name)).full === true, `the ${MAX_SLOTS}-slot cap refuses ${name}`);
  ok(saveSlot(full, named('L3')).existed, 'a full store still updates an existing save');
  const huge = { v: 1, slots: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`S${i}`, levelToObject(named(`S${i}`))])) };
  ok(parseStore(JSON.stringify(huge)).slots.size === MAX_SLOTS, 'loading keeps at most the cap');
  ok(parseStore('{"slots":[1,2]}').slots.size === 0 && parseStore('nope').slots.size === 0, 'damaged storage loads empty');
}
// Long names are cut by code points and trimmed.
{
  const emoji = validateLevel({ ...levelToObject(blankLevel()), name: 'a'.repeat(LIMITS.name - 1) + '🌀🌀' });
  ok(emoji.name === 'a'.repeat(LIMITS.name - 1) + '🌀' && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emoji.name), 'a long name never splits an emoji');
  const spaced = validateLevel({ ...levelToObject(blankLevel()), name: 'b'.repeat(LIMITS.name - 1) + ' tail' });
  ok(spaced.name === 'b'.repeat(LIMITS.name - 1), 'a cut name has no trailing space');
  const hint = validateLevel({ ...levelToObject(blankLevel()), hint: 'h'.repeat(LIMITS.hint - 1) + '🌀🌀' });
  ok([...hint.hint].length === LIMITS.hint && hint.hint.endsWith('🌀'), 'a long hint never splits an emoji');
}

if (fails) { console.error(`\n${fails} editor check(s) failed`); process.exit(1); }
console.log('\nall editor checks passed');
