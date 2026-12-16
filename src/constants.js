export const TILE = 32;
export const COLS = 40;
export const ROWS = 22;
export const WORLD_W = TILE * COLS;
export const WORLD_H = TILE * ROWS;

export const T = { EMPTY: 0, PANEL: 1, METAL: 2, HAZARD: 3, PAD: 4, DOOR: 5, BUTTON: 6, GOAL: 7, SWITCH: 8 };

export const PHYS = {
  gravity: 1900,
  runSpeed: 270,
  groundAccel: 3200,
  airAccel: 1800,
  groundFriction: 2600,
  airDrag: 260,
  jumpVel: 640,
  padVel: 1200,
  maxSpeed: 1700,
  coyote: 0.1,
  jumpBuffer: 0.12,
  portalExitMin: 260,
};

export const PORTAL_LEN = 64;
export const PLAYER_W = 22;
export const PLAYER_H = 38;
export const CUBE_S = 26;
export const BOLT_S = 8;
export const BOLT_SPEED = 950;
export const FIRE_COOLDOWN = 0.34;
export const MAX_HP = 3;
export const WIN_SCORE = 5;
export const RESPAWN_TIME = 1.6;
export const INVULN_TIME = 1.3;
export const STEP = 1 / 60;
export const PROTOCOL = 1;

export const PLAYER_STYLE = [
  { main: '#3cf0ff', dark: '#0b5c69', portals: ['#21d9ff', '#8a5cff'], label: 'CYAN' },
  { main: '#ffb020', dark: '#6b4300', portals: ['#ffb020', '#ff3d7f'], label: 'AMBER' },
];

export const COOP = {
  snap: 20,         // pixels beyond the edge of a legal opening
  markerRadius: 18,
  entrySlack: 18,
  exitGrace: 0.32,  // seconds, only at the exit just used
  plateHold: 0.35,
  doorRate: 3.5,
};
