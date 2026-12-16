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
    backdrop: 'storm-sky',
    name: '01 · HANDSHAKE',
    mode: 'coop',
    hint: 'Hold A. Link the floor to the ceiling beyond the wall. Cross and hold the far A.',
    marks: [[13, 19, -1], [25, 1, 1]],
    map: [
      'XXXXXXXXXXXXXXXXXXXXXX######XXXXXXXXXXXX',
      ...Array(10).fill('X.............................X........X'),
      ...Array(5).fill('X...................X.........X........X'),
      ...Array(2).fill('X...................X.........A...GGGGGX'),
      'X..2....aa..1.......X.........A.aaGGGGGX',
      'XXXXXXXXXX######XXXXXXXXXXXXXXXXXXXXXXXX',
      ...Array(2).fill('XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'),
    ],
  },
  {
    id: 'slingshot',
    backdrop: 'dusk-canyon',
    name: '02 · SLINGSHOT',
    mode: 'coop',
    hint: 'Hold A. Link both marked floors through the door. Run right over the pad and shelf. Hold high A.',
    marks: [[23, 19, -1], [29, 19, -1]],
    map: [
      'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      ...Array(8).fill('X......X...............................X'),
      'X......X......XXXX................GGGGGX',
      'X......X..........................GGGGGX',
      'X......X........................aaGGGGGX',
      ...Array(4).fill('X......X........................XXXXXXXX'),
      ...Array(2).fill('X......A........................XXXXXXXX'),
      'Xaa.1.2A........................XXXXXXXX',
      'X####XXX^^XXX##XXXXXXX##XXXX##XXXXXXXXXX',
      ...Array(2).fill('XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'),
    ],
  },
  {
    id: 'freight',
    backdrop: 'aurora-night',
    name: '03 · FREIGHT',
    mode: 'coop',
    hint: 'Rift up for the cube. Close rifts. Shift or FIRE to grab. Cube on A, partner on B, then hold far B.',
    marks: [[14, 19, -1], [7, 1, 1]],
    map: [
      'XXX######XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      ...Array(7).fill('X...................X.......X..........X'),
      'X...o...............X.......X..........X',
      'XXXXXXXXXX..........X.......X..........X',
      ...Array(6).fill('X...................X.......X..........X'),
      ...Array(2).fill('X...................A.......B.....GGGGGX'),
      'X........aaaa.1.2bb.A.......B..bbbGGGGGX',
      'XXXXXXXXXXXXX###XXXXXXXXXXXXXXXXXXXXXXXX',
      ...Array(2).fill('XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'),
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
    id: def.id, backdrop: def.backdrop, name: def.name, mode: def.mode, hint: def.hint || '',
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
