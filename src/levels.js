import { COLS, ROWS, TILE, T, CUBE_S } from './constants.js';

// Legend:
//  #  rift panel (portals stick here)     X  alloy (no portals)
//  ~  plasma (deadly)                     ^  launch pad
//  .  air      1/2 spawns    o cube       G  exit beacon
//  a/b pressure plates  ->  A/B doors (a door is open while any plate with its letter is pressed)
//  s  bolt switch       ->  S doors (solo chambers: a bolt that hits the switch opens them for good)

const r = (...parts) => parts.map(([c, n]) => c.repeat(n)).join('');
const open = (l = '#', rgt = '#') => r([l, 1], ['.', 38], [rgt, 1]);

export const BATTLE_LEVELS = [
  {
    id: 'crucible',
    name: 'CRUCIBLE',
    mode: 'battle',
    hint: 'Shoot rifts on the pale panels. Fire bolts through them to strike from anywhere.',
    map: [
      r(['X', 8], ['#', 24], ['X', 8]),
      open('X', 'X'),
      open(),
      open(),
      r(['#', 1], ['.', 6], ['X', 4], ['.', 18], ['X', 4], ['.', 6], ['#', 1]),
      open(),
      open(),
      r(['X', 1], ['.', 15], ['#', 8], ['.', 15], ['X', 1]),
      open('X', 'X'),
      open('X', 'X'),
      r(['#', 4], ['.', 8], ['X', 3], ['.', 10], ['X', 3], ['.', 8], ['#', 4]),
      open(),
      open(),
      r(['#', 1], ['.', 6], ['#', 6], ['.', 14], ['#', 6], ['.', 6], ['#', 1]),
      open(),
      open('X', 'X'),
      open('X', 'X'),
      r(['X', 1], ['.', 2], ['1', 1], ['.', 32], ['2', 1], ['.', 2], ['X', 1]),
      r(['#', 4], ['^', 1], ['#', 9], ['~', 12], ['#', 9], ['^', 1], ['#', 4]),
      r(['X', 14], ['~', 12], ['X', 14]),
      r(['X', 40]),
      r(['X', 40]),
    ],
  },
  {
    id: 'foundry',
    name: 'FOUNDRY',
    mode: 'battle',
    hint: 'Two plasma moats. The center block is cover. Go over it, or through it.',
    map: [
      r(['X', 40]),
      r(['X', 1], ['.', 17], ['X', 4], ['.', 17], ['X', 1]),
      r(['#', 1], ['.', 17], ['X', 4], ['.', 17], ['#', 1]),
      r(['#', 1], ['.', 17], ['X', 4], ['.', 17], ['#', 1]),
      open(),
      open(),
      r(['X', 5], ['.', 7], ['#', 5], ['.', 6], ['#', 5], ['.', 7], ['X', 5]),
      open('X', 'X'),
      open('X', 'X'),
      open('X', 'X'),
      r(['X', 1], ['.', 9], ['X', 2], ['.', 16], ['X', 2], ['.', 9], ['X', 1]),
      r(['X', 1], ['.', 9], ['X', 2], ['.', 16], ['X', 2], ['.', 9], ['X', 1]),
      r(['#', 1], ['.', 9], ['X', 2], ['.', 16], ['X', 2], ['.', 9], ['#', 1]),
      open(),
      open(),
      r(['#', 7], ['.', 26], ['#', 7]),
      open('X', 'X'),
      r(['X', 1], ['.', 2], ['1', 1], ['.', 14], ['X', 4], ['.', 14], ['2', 1], ['.', 2], ['X', 1]),
      r(['X', 1], ['.', 17], ['X', 4], ['.', 17], ['X', 1]),
      r(['#', 9], ['^', 1], ['#', 2], ['~', 6], ['X', 4], ['~', 6], ['#', 2], ['^', 1], ['#', 9]),
      r(['X', 12], ['~', 6], ['X', 4], ['~', 6], ['X', 12]),
      r(['X', 40]),
    ],
  },
  {
    id: 'spindle',
    name: 'SPINDLE',
    mode: 'battle',
    hint: 'A tall shaft with a hungry plasma floor. Keep your footing — or never touch the ground.',
    map: [
      r(['X', 4], ['#', 32], ['X', 4]),
      open('X', 'X'),
      open('X', 'X'),
      r(['X', 1], ['.', 4], ['#', 5], ['.', 20], ['#', 5], ['.', 4], ['X', 1]),
      open('#', '#'),
      open('#', '#'),
      open('#', '#'),
      r(['#', 1], ['.', 13], ['X', 4], ['.', 4], ['X', 4], ['.', 13], ['#', 1]),
      open('#', '#'),
      open('#', '#'),
      r(['X', 6], ['.', 28], ['X', 6]),
      open('#', '#'),
      open('#', '#'),
      r(['#', 1], ['.', 7], ['#', 5], ['.', 14], ['#', 5], ['.', 7], ['#', 1]),
      open('#', '#'),
      r(['#', 1], ['.', 2], ['1', 1], ['.', 32], ['2', 1], ['.', 2], ['#', 1]),
      r(['X', 6], ['.', 28], ['X', 6]),
      open('X', 'X'),
      open('X', 'X'),
      r(['X', 1], ['.', 38], ['X', 1]),
      r(['X', 6], ['^', 1], ['~', 26], ['^', 1], ['X', 6]),
      r(['X', 40]),
    ],
  },
];

export const COOP_LEVELS = [
  {
    id: 'handshake',
    name: '01 · HANDSHAKE',
    mode: 'coop',
    hint: 'One of you holds the plate. The other walks through. Then rift over the wall to follow.',
    map: [
      r(['X', 4], ['#', 32], ['X', 4]),
      open(), open(), open(), open(), open(), open(), open(), open(),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 18], ['#', 1]),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 14], ['G', 3], ['.', 1], ['#', 1]),
      r(['#', 1], ['.', 19], ['A', 1], ['.', 14], ['G', 3], ['.', 1], ['#', 1]),
      r(['#', 1], ['.', 2], ['1', 1], ['.', 2], ['2', 1], ['.', 5], ['a', 1], ['.', 7], ['A', 1], ['.', 14], ['G', 3], ['.', 1], ['#', 1]),
      r(['#', 40]),
      r(['X', 40]), r(['X', 40]), r(['X', 40]),
    ],
  },
  {
    id: 'slingshot',
    name: '02 · SLINGSHOT',
    mode: 'coop',
    hint: 'Fall far, fly high. A rift keeps your speed. Whoever reaches the ledge holds the door.',
    map: [
      r(['X', 1], ['#', 29], ['X', 10]),
      ...Array.from({ length: 9 }, () => r(['#', 1], ['.', 6], ['X', 1], ['.', 31], ['X', 1])),
      r(['#', 1], ['.', 6], ['X', 1], ['.', 1], ['#', 4], ['.', 22], ['G', 4], ['X', 1]),
      r(['#', 1], ['.', 6], ['X', 1], ['.', 25], ['a', 1], ['.', 1], ['G', 4], ['X', 1]),
      r(['#', 1], ['.', 6], ['X', 1], ['.', 24], ['X', 8]),
      ...Array.from({ length: 4 }, () => r(['#', 1], ['.', 6], ['X', 1], ['.', 31], ['X', 1])),
      r(['#', 1], ['.', 6], ['A', 1], ['.', 31], ['X', 1]),
      r(['#', 1], ['1', 1], ['.', 1], ['a', 1], ['.', 1], ['2', 1], ['.', 1], ['A', 1], ['.', 31], ['X', 1]),
      r(['#', 8], ['^', 1], ['#', 6], ['~', 12], ['#', 12], ['X', 1]),
      r(['X', 15], ['~', 12], ['X', 13]),
      r(['X', 40]),
    ],
  },
  {
    id: 'freight',
    name: '03 · FREIGHT',
    mode: 'coop',
    hint: 'Fetch the cube from the high shelf (E to grab). Plate A + plate B open the way. Hold the far plate for your partner.',
    map: [
      r(['X', 1], ['#', 19], ['X', 20]),
      ...Array.from({ length: 7 }, () => r(['#', 1], ['.', 19], ['X', 1], ['.', 7], ['X', 1], ['.', 10], ['X', 1])),
      r(['#', 1], ['.', 2], ['o', 1], ['.', 16], ['X', 1], ['.', 7], ['X', 1], ['.', 10], ['X', 1]),
      r(['#', 10], ['.', 10], ['X', 1], ['.', 7], ['X', 1], ['.', 10], ['X', 1]),
      ...Array.from({ length: 6 }, () => r(['#', 1], ['.', 19], ['X', 1], ['.', 7], ['X', 1], ['.', 10], ['X', 1])),
      r(['#', 1], ['.', 19], ['X', 1], ['.', 7], ['X', 1], ['.', 4], ['G', 5], ['.', 1], ['X', 1]),
      r(['#', 1], ['.', 19], ['A', 1], ['.', 7], ['B', 1], ['.', 4], ['G', 5], ['.', 1], ['X', 1]),
      r(['#', 1], ['.', 1], ['1', 1], ['.', 1], ['2', 1], ['.', 7], ['a', 1], ['.', 2], ['b', 1], ['.', 4], ['A', 1], ['.', 7], ['B', 1], ['.', 4], ['G', 2], ['b', 1], ['G', 2], ['.', 1], ['X', 1]),
      r(['#', 39], ['X', 1]),
      r(['X', 40]), r(['X', 40]),
    ],
  },
];

const CHAR_TILE = {
  '.': T.EMPTY, '#': T.PANEL, X: T.METAL, '~': T.HAZARD, '^': T.PAD, G: T.GOAL,
  '1': T.EMPTY, '2': T.EMPTY, o: T.EMPTY,
  a: T.BUTTON, b: T.BUTTON, A: T.DOOR, B: T.DOOR,
  s: T.SWITCH, S: T.DOOR,
};

export function parseLevel(def) {
  const rows = def.map;
  if (rows.length !== ROWS) throw new Error(`${def.id}: expected ${ROWS} rows, got ${rows.length}`);
  const grid = new Uint8Array(COLS * ROWS);
  const key = new Array(COLS * ROWS).fill(null);
  const lv = {
    id: def.id, name: def.name, mode: def.mode, hint: def.hint || '',
    grid, key, spawns: [null, null], cubes: [], buttons: [], switches: [], doors: [], goals: [],
  };
  rows.forEach((row, ty) => {
    if (row.length !== COLS) throw new Error(`${def.id}: row ${ty} has ${row.length} cols`);
    for (let tx = 0; tx < COLS; tx++) {
      const ch = row[tx];
      const t = CHAR_TILE[ch];
      if (t === undefined) throw new Error(`${def.id}: bad char '${ch}' at ${tx},${ty}`);
      const i = ty * COLS + tx;
      grid[i] = t;
      if (ch === '1' || ch === '2') lv.spawns[+ch - 1] = { x: tx * TILE + TILE / 2, y: (ty + 1) * TILE };
      else if (ch === 'o') lv.cubes.push({ x: tx * TILE + TILE / 2, y: (ty + 1) * TILE - CUBE_S / 2 });
      else if (t === T.BUTTON) { key[i] = ch.toUpperCase(); lv.buttons.push({ tx, ty, key: key[i] }); }
      else if (t === T.SWITCH) { key[i] = ch.toUpperCase(); lv.switches.push({ tx, ty, key: key[i] }); }
      else if (t === T.DOOR) { key[i] = ch; lv.doors.push({ tx, ty, key: ch }); }
      else if (t === T.GOAL) lv.goals.push({ tx, ty });
    }
  });
  // Solo chambers have one player, so they need only the first spawn.
  if (!lv.spawns[0] || (!lv.spawns[1] && !def.solo)) throw new Error(`${def.id}: missing spawn`);
  for (const d of lv.doors) if (![...lv.buttons, ...lv.switches].some((b) => b.key === d.key)) throw new Error(`${def.id}: door ${d.key} has no plate`);
  if (def.mode === 'coop' && !lv.goals.length) throw new Error(`${def.id}: no exit`);
  return lv;
}
