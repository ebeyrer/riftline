import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BACKDROP_IDS, LAYER_IDS, recipeFor, parallax, paintLayer, Backdrop } from '../src/backdrops.js';
import { SOLO_LEVELS } from '../src/levels-solo.js';
import { COOP_LEVELS, BATTLE_LEVELS, parseLevel } from '../src/levels.js';
import { WORLD_W, WORLD_H } from '../src/constants.js';
import { blankLevel, withMeta, encodeShare, decodeShare, levelToJSON, levelFromJSON, levelFromDef, toDef } from '../src/level-codec.js';

// Record paths, gradient stops, transforms and style changes without a DOM.
function fingerprint(spec, seed) {
  const hash = createHash('sha256');
  const record = (...args) => hash.update(JSON.stringify(args));
  const g = new Proxy({}, {
    set(_, key, value) { record(key, value); return true; },
    get(_, key) {
      return (...args) => {
        record(key, ...args);
        if (key.includes('Gradient')) return { addColorStop: record };
      };
    },
  });
  paintLayer(g, spec, seed, null);
  return hash.digest('hex');
}

assert.equal(BACKDROP_IDS.length, 8);
const used = new Set();
for (const def of [...SOLO_LEVELS, ...COOP_LEVELS]) {
  const { backdrop } = parseLevel(def);
  assert.ok(recipeFor(backdrop), def.id);
  used.add(backdrop);
}
assert.deepEqual(used, new Set(BACKDROP_IDS));
for (const id of [undefined, 'missing', 'constructor', parseLevel(BATTLE_LEVELS[0]).backdrop])
  assert.equal(recipeFor(id), null);

const tested = new Set();
for (const id of BACKDROP_IDS) {
  assert.match(id, /^[a-z-]+$/);
  for (const spec of recipeFor(id)) {
    assert.ok(LAYER_IDS.includes(spec.id));
    assert.match(spec.tint, /^#[a-f0-9]{6}$/);
    if (tested.has(spec.id)) continue;
    tested.add(spec.id);
    const digest = fingerprint(spec, 'link');
    assert.equal(digest, fingerprint(spec, 'link'));
    assert.notEqual(digest, fingerprint(spec, 'courier'));
  }
}
assert.deepEqual(tested, new Set(LAYER_IDS));

const centre = { x: 0, y: 0 };
const extreme = { x: -1e6, y: 1e6 };
const first = parallax(centre, extreme, 1/60, false);
assert.ok(first.x > 0 && first.x < 1 && first.y === -first.x);
assert.deepEqual(parallax(first, extreme, 1/60, true), centre);
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, {
  get: () => () => ({ addColorStop() {} }),
}) }) };
const scene = new Backdrop(recipeFor('dawn-cliffs'), 'link', null, 1);
delete globalThis.document;
let draws = 0;
const ctx = { drawImage(_, x, y, w, h) {
  assert.ok(x < 0 && y < 0 && x+w > WORLD_W && y+h > WORLD_H);
  draws++;
} };
for (let i = 0; i < 300; i++) {
  scene.draw(ctx, i < 150 ? extreme : { x: 1e6, y: -1e6 }, i/30, false);
  assert.ok(Math.abs(scene.offset.x) <= 1 && Math.abs(scene.offset.y) <= 1);
}
assert.equal(draws, 1200);
scene.draw(ctx, extreme, 10, true);
assert.deepEqual(scene.offset, centre);

let nativeDraws = 0;
scene.draw({
  save() {}, resetTransform() {}, restore() {},
  drawImage(canvas, x, y, ...size) {
    assert.equal(size.length, 0);
    assert.ok(Number.isInteger(x) && Number.isInteger(y));
    assert.ok(x < 0 && y < 0 && x+canvas.width > WORLD_W && y+canvas.height > WORLD_H);
    nativeDraws++;
  },
}, extreme, 11, false, 1, 0.4, 0.7);
assert.equal(nativeDraws, 4);
// Every recipe has a far wash, at least one mid layer and an edge glaze that never
// travels more than the canvas padding.
for (const id of BACKDROP_IDS) {
  const recipe = recipeFor(id);
  assert.ok(recipe.length >= 3, id);
  assert.ok(['mist', 'shade'].includes(recipe.at(-1).id), `${id} ends with an edge glaze`);
}

// The editor keeps a chosen backdrop through JSON, share links and test play, and
// drops unknown ids to the plain wash.
const picked = withMeta(blankLevel(), { backdrop: 'aurora-night' });
assert.equal(picked.backdrop, 'aurora-night');
assert.equal(levelFromJSON(levelToJSON(picked)).backdrop, 'aurora-night');
assert.equal(decodeShare(encodeShare(picked)).backdrop, 'aurora-night');
assert.equal(decodeShare(encodeShare(blankLevel())).backdrop, '');
assert.equal(encodeShare(blankLevel()).split('.').length, 7);
assert.equal(toDef(picked).backdrop, 'aurora-night');
assert.equal(withMeta(blankLevel(), { backdrop: 'constructor' }).backdrop, '');
assert.equal(levelFromDef(COOP_LEVELS[0]).backdrop, COOP_LEVELS[0].backdrop);
assert.throws(() => decodeShare(encodeShare(blankLevel()) + '.<b>'));
console.log('Backdrop checks passed');
