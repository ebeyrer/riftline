// Headless checks for the main menu: the section state helpers, the chamber names the
// grid splits, and that index.html wires every section as an accessible disclosure.
import { readFileSync } from 'node:fs';
import { MENU_KEY, SECTIONS, parseMenu, formatMenu, toggleSection, closeSections } from '../src/menu.js';
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { splitName } = await import('../src/solo.js');
const { SOLO_LEVELS } = await import('../src/levels-solo.js');

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

ok(MENU_KEY === 'riftline.menu', 'menu state has its own storage key');
ok(parseMenu(null).open === null && parseMenu('').open === null, 'first visit: every section closed');
ok(parseMenu('{not json').open === null && parseMenu('{"open":"nope"}').open === null && parseMenu('{"open":"__proto__"}').open === null, 'unreadable or unknown state closes everything');
ok(parseMenu(formatMenu({ open: 'coop' })).open === 'coop', 'the last opened section round-trips');
const coop = toggleSection({ open: null }, 'coop');
ok(coop.open === 'coop', 'opening a section');
ok(toggleSection(coop, 'duel').open === 'duel', 'opening another closes the first (one at a time)');
ok(toggleSection(coop, 'coop').open === null, 'opening the open one closes it');
ok(toggleSection(coop, 'bogus').open === null && closeSections().open === null, 'unknown ids and close-all close everything');
ok(Object.isFrozen(SECTIONS), 'section list is fixed');

ok(SOLO_LEVELS.every((lv) => { const [n, t] = splitName(lv.name); return /^\d\d$/.test(n) && t.length > 0; }), 'every chamber name splits into number and title');
ok(splitName('FREE')[0] === '' && splitName('FREE')[1] === 'FREE', 'a name without a number keeps its title');

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
for (const id of SECTIONS) {
  const btn = new RegExp(`<button class="dis-btn" id="dis-${id}" aria-expanded="false" aria-controls="sec-${id}">`).test(html);
  const region = new RegExp(`<div class="dis-body" id="sec-${id}" role="region" aria-labelledby="dis-${id}">`).test(html);
  ok(btn && region && html.includes(`data-section="${id}"`), `section ${id} is a button + region disclosure`);
}
for (const id of ['play-solo', 'solo-grid', 'solo-count', 'host-coop', 'host-battle', 'train', 'join-code', 'join', 'name', 'look', 'arena-chips', 'level-chips'])
  ok(html.includes(`id="${id}"`), `menu still has #${id}`);
ok(html.includes('href="/editor.html"'), 'the level editor is linked');
ok(html.indexOf('id="play-solo"') < html.indexOf('class="menu-list"'), 'Play comes before the section list');

console.log(fails ? `\n${fails} menu check(s) failed` : '\nall menu checks passed');
process.exit(fails ? 1 : 0);
