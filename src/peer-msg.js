// The one gate for everything the other peer sends. Each message type has a cleaner that either
// returns a fresh, well-typed copy (numbers finite and clamped to the arena, small integers in
// range, strings short) or null. A null message is dropped, so callers never see peer data
// that the renderer or the simulation could choke on. Pure and DOM-free, so node checks run it.
import { WORLD_W, WORLD_H, TILE, PHYS, MAX_HP, BOLT_SPEED, PROTOCOL } from './constants.js';

const MARGIN = 4 * TILE;
const X = [-MARGIN, WORLD_W + MARGIN];
const Y = [-MARGIN, WORLD_H + MARGIN];
const AIM_X = [-WORLD_W, 2 * WORLD_W];
const AIM_Y = [-WORLD_H, 2 * WORLD_H];
const SPEED = 2 * PHYS.maxSpeed;
const BOLT_V = 2 * BOLT_SPEED;
const MAX_COUNT = 1e9;
const CAUSES = ['bolt', 'plasma', 'void'];
const MODES = ['coop', 'battle'];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

// Each reader returns the cleaned value, or throws BAD to reject the whole message.
const BAD = Symbol('bad peer message');
const bad = () => { throw BAD; };
const num = (v, range) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, range) : bad());
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : bad());
const oneOf = (v, list) => (list.includes(v) ? v : bad());
const flag = (v) => (v === 1 || v === true ? 1 : v === 0 || v === false ? 0 : bad());
const text = (v, max, fallback = '') => (v === undefined ? fallback : typeof v === 'string' ? Array.from(v).slice(0, max).join('') : bad());
const id = (v) => (typeof v === 'string' && v.length <= 24 ? v : bad());
const round = (v) => int(v, 0, MAX_COUNT);

/**
 * Who is asking. `role` is 'host' or 'guest'; `round` is the round in play (a game message from
 * another round is dropped); `cubes` is how many cubes the current level has; `levels` maps a
 * mode to its level list, for `start`.
 */
const CLEAN = {
  // ---------- session (main.js) ----------
  // Any other version still gets the host's polite "version mismatch" reply.
  hello: (m, ctx) => (ctx.role === 'host' ? { t: 'hello', name: text(m.name, 12), v: m.v === PROTOCOL ? PROTOCOL : -1 } : bad()),
  welcome: (m, ctx) => (ctx.role === 'guest' ? { t: 'welcome', name: text(m.name, 12) } : bad()),
  start: (m, ctx) => {
    // Only the host starts levels, and only forwards: an old or replayed start is ignored.
    if (ctx.role !== 'guest') bad();
    const mode = oneOf(m.mode, MODES);
    const list = ctx.levels?.[mode];
    const index = int(m.index, 0, MAX_COUNT);
    if (!Array.isArray(list) || !own(list, index)) bad();
    const r = int(m.round, (ctx.round || 0) + 1, MAX_COUNT);
    return { t: 'start', mode, index, round: r };
  },
  pong: (m) => ({ t: 'pong', ts: num(m.ts, [0, Number.MAX_VALUE]) }),
  rematch: (m, ctx) => (ctx.role === 'host' ? { t: 'rematch' } : bad()),
  full: (m, ctx) => (ctx.role === 'guest' ? { t: 'full' } : bad()),
  error: (m, ctx) => (ctx.role === 'guest' ? { t: 'error', msg: text(m.msg, 120) } : bad()),
  leave: () => ({ t: 'leave' }),

  // ---------- in-game (game.js), each tagged with the round ----------
  p: (m, ctx) => ({
    t: 'p', r: m.r,
    x: num(m.x, X), y: num(m.y, Y),
    vx: num(m.vx, [-SPEED, SPEED]), vy: num(m.vy, [-SPEED, SPEED]),
    ax: num(m.ax, AIM_X), ay: num(m.ay, AIM_Y),
    f: Math.sign(num(m.f, [-1, 1])) || 1,
    hp: int(m.hp, 0, MAX_HP),
    al: flag(m.al),
    inv: num(m.inv, [0, 10]),
    h: int(m.h, -1, (ctx.cubes ?? 0) - 1),
    tp: int(m.tp, 0, MAX_COUNT),
    g: flag(m.g),
    ls: m.ls === undefined ? 0 : int(m.ls, 0, 1),
  }),
  portal: (m) => {
    const s = int(m.s, 0, 1);
    if (m.p === null) return { t: 'portal', r: m.r, s, p: null };
    if (!isObj(m.p)) bad();
    const nx = int(m.p.nx, -1, 1), ny = int(m.p.ny, -1, 1);
    if (Math.abs(nx) + Math.abs(ny) !== 1) bad();
    return { t: 'portal', r: m.r, s, p: { x: num(m.p.x, [0, WORLD_W]), y: num(m.p.y, [0, WORLD_H]), nx, ny } };
  },
  bolt: (m) => ({
    t: 'bolt', r: m.r, id: id(m.id),
    x: num(m.x, X), y: num(m.y, Y),
    vx: num(m.vx, [-BOLT_V, BOLT_V]), vy: num(m.vy, [-BOLT_V, BOLT_V]),
  }),
  hit: (m) => ({ t: 'hit', r: m.r, id: id(m.id) }),
  died: (m) => ({ t: 'died', r: m.r, by: m.by === undefined ? -1 : int(m.by, -1, 1), cause: oneOf(m.cause, CAUSES) }),
  cubes: (m, ctx) => {
    // The host owns the cube simulation.
    if (ctx.role !== 'guest' || !Array.isArray(m.c) || m.c.length > (ctx.cubes ?? 0)) bad();
    const c = m.c.map((s) => (Array.isArray(s) && s.length === 4
      ? [num(s[0], X), num(s[1], Y), num(s[2], [-SPEED, SPEED]), num(s[3], [-SPEED, SPEED])]
      : bad()));
    return { t: 'cubes', r: m.r, c };
  },
  complete: (m, ctx) => {
    // Only the host decides a chamber is clear (it runs the goal timer), and only in co-op.
    if (ctx.role !== 'guest' || ctx.mode !== 'coop') bad();
    return { t: 'complete', r: m.r, time: num(m.time, [0, 1e7]), deaths: int(m.deaths, 0, 1e6) };
  },
};

export const GAME_TYPES = new Set(['p', 'portal', 'bolt', 'hit', 'died', 'cubes', 'complete']);
export const PEER_TYPES = Object.freeze(Object.keys(CLEAN));

function warn(m, why) {
  if (import.meta.env?.DEV) console.warn('[riftline] dropped peer message:', why, m);
}

/** Returns a cleaned copy of an untrusted peer message, or null if it must be dropped. */
export function cleanPeerMessage(m, ctx) {
  if (!isObj(m) || typeof m.t !== 'string' || !own(CLEAN, m.t)) { warn(m, 'unknown type'); return null; }
  if (GAME_TYPES.has(m.t) && m.r !== ctx.round) return null; // a late message from an old round: expected, not hostile
  try {
    return CLEAN[m.t](m, ctx);
  } catch (e) {
    if (e !== BAD) throw e;
    warn(m, `invalid ${m.t}`);
    return null;
  }
}
