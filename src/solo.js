// Solo puzzle mode: one player, offline, no network. A SoloGame is a Game with a
// single player, a fire-or-grab button and bolt switches; initSolo wires the menu card,
// progress (localStorage) and the end screens.
import { TILE, T, WORLD_H, PLAYER_STYLE } from './constants.js';
import { Game } from './game.js';
import { moveBody } from './world.js';
import { drawGlow, hexA } from './fx.js';
import { sfx, unlockAudio } from './audio.js';
import { SOLO_LEVELS } from './levels-solo.js';

export const SOLO_KEY = 'riftline.solo';
const GRAB_REACH = 60; // same reach as Game.toggleGrab
const SWITCH_COLOR = '#ffffff'; // the renderer draws S doors white (no entry in KEY_COLOR)

// ---------- progress (pure) ----------
// Stored as {"done":["link","momentum"]}. Anything unreadable counts as no progress.
export function parseProgress(text, levels = SOLO_LEVELS) {
  try {
    const done = JSON.parse(text || '{}').done;
    return new Set((Array.isArray(done) ? done : []).filter((id) => levels.some((l) => l.id === id)));
  } catch {
    return new Set();
  }
}
export const formatProgress = (done) => JSON.stringify({ done: [...done] });
export const withDone = (done, id) => new Set([...done, id]);
// Chambers unlock in order: the first is always open, the rest open when the one before is solved.
export const isUnlocked = (done, index, levels = SOLO_LEVELS) => index === 0 || done.has(levels[index - 1].id);
export const firstOpen = (done, levels = SOLO_LEVELS) => {
  const i = levels.findIndex((l) => !done.has(l.id));
  return i < 0 ? 0 : i;
};
export const withFireLabel = (def, label) => ({ ...def, hint: def.hint.replaceAll('{fire}', label) });
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// ---------- the game ----------
export class SoloGame extends Game {
  constructor(opts) {
    super({ ...opts, net: null, localIdx: 0, bots: [false, false] });
    this.players = this.players.filter(Boolean);
    this.latched = {}; // door keys a bolt switch has opened; read by Game.updateButtons
    this.addFeed('Stuck? T or the pause menu restarts the chamber.', '#9fb3d1');
  }

  makePlayer(i, name) { return i === 0 ? super.makePlayer(0, name, false) : null; }

  syncHolding() {
    const p = this.players[0];
    for (const c of this.cubes) c.heldBy = p.alive && p.holding === c.i ? 0 : -1;
  }

  // One button: drop the cube you hold, else grab a cube in reach, else fire a bolt.
  toggleGrab(p) {
    const b = p.body;
    const inReach = this.cubes.some((c) => Math.hypot(c.body.x - b.x, c.body.y - b.y) < GRAB_REACH);
    if (p.holding >= 0 || inReach) super.toggleGrab(p);
    else if (p.fireCd <= 0) this.fireBolt(p);
  }

  updateBolts(dt) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      const b = bolt.body;
      bolt.trail.push({ x: b.x, y: b.y });
      if (bolt.trail.length > 8) bolt.trail.shift();
      bolt.life -= dt;
      const res = moveBody(b, dt, this.world, this.portalList, true);
      if (res.tp.length) { bolt.trail = []; for (const tp of res.tp) this.particles.ring(tp.to.x, tp.to.y, bolt.color, 26, 0.25); }
      if (!res.hit && bolt.life > 0 && b.y <= WORLD_H + 50) continue;
      this.bolts.splice(i, 1);
      this.boltBurst(bolt);
      if (res.hit) this.hitSwitch(b);
    }
  }

  // A stopped bolt rests against the tile it hit, so a slightly larger box finds it.
  hitSwitch(b) {
    const at = this.world.overlapsType(b.x, b.y, b.w + 4, b.h + 4, T.SWITCH);
    if (!at) return;
    const key = this.world.keyAt(at.tx, at.ty);
    if (this.latched[key]) return;
    this.latched[key] = true;
    const x = at.tx * TILE + TILE / 2, y = at.ty * TILE + TILE / 2;
    this.particles.burst(x, y, SWITCH_COLOR, 26, { speed: 300, life: 0.6, size: 3, shape: 'shard' });
    this.particles.ring(x, y, SWITCH_COLOR, 60, 0.5);
    this.shake = Math.max(this.shake, 5);
    this.sound('click', x);
    this.addFeed(`Switch hit. Door ${key} is open.`, SWITCH_COLOR);
  }

  ambientFx(dt) {
    super.ambientFx(dt);
    for (const s of this.lv.switches) {
      if (this.latched[s.key] || Math.random() > 0.06) continue;
      this.particles.add({
        x: s.tx * TILE + Math.random() * TILE, y: s.ty * TILE + Math.random() * TILE,
        vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30,
        color: PLAYER_STYLE[0].main, life: 0.6, size: 2,
      });
    }
  }

  // Called by Renderer.draw between the doors and the plates, in world coordinates.
  drawExtras(ctx, r, time) {
    for (const s of this.lv.switches) {
      const on = !!this.latched[s.key];
      const x = s.tx * TILE, y = s.ty * TILE, cx = x + TILE / 2, cy = y + TILE / 2;
      const col = on ? SWITCH_COLOR : PLAYER_STYLE[0].main;
      ctx.fillStyle = '#1b2130';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = '#2b3245';
      r.box(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 5);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = on ? col : hexA(col, 0.75);
      ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeStyle = SWITCH_COLOR;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, col, cx, cy, on ? 30 : 20 + 3 * Math.sin(time * 4 + s.ty), on ? 0.9 : 0.55, r.paint);
      ctx.restore();
    }
  }
}

// ---------- menu card, progress and end screens ----------
// `app` is the handful of things main.js already has: its state object, the Input, the
// screen helpers and the player's name. `onSelect` hears which chamber is picked (the menu
// paints that chamber's backdrop behind itself).
const CHECK = '<svg class="tile-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOCK = '<svg class="tile-mark" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
// '04 · BLIND SHOT' -> ['04', 'BLIND SHOT']
export const splitName = (name) => { const m = /^(\d+) · (.*)$/.exec(name); return m ? [m[1], m[2]] : ['', name]; };

export function initSolo({ state, input, show, endScreen, toMenu, myName, onSelect = () => {} }) {
  const $ = (s) => document.querySelector(s);
  const gridEl = $('#solo-grid');
  const last = SOLO_LEVELS.length - 1;
  const load = () => { try { return parseProgress(localStorage.getItem(SOLO_KEY)); } catch { return new Set(); } };
  const save = (done) => { try { localStorage.setItem(SOLO_KEY, formatProgress(done)); } catch { /* This session only. */ } };
  let done = load();
  let selected = firstOpen(done);

  function paint() {
    const focused = gridEl.contains(document.activeElement) ? [...gridEl.children].indexOf(document.activeElement) : -1;
    gridEl.replaceChildren(...SOLO_LEVELS.map((lv, i) => {
      const open = isUnlocked(done, i), solved = done.has(lv.id);
      const [num, title] = splitName(lv.name);
      const b = document.createElement('button');
      b.className = 'tile' + (selected === i ? ' on' : '') + (solved ? ' done' : '');
      b.disabled = !open;
      b.innerHTML = `<span class="tile-num"></span><span class="tile-name"></span>${solved ? CHECK : open ? '' : LOCK}`;
      b.children[0].textContent = num;
      b.children[1].textContent = title;
      b.title = lv.name;
      b.setAttribute('aria-pressed', String(selected === i));
      b.setAttribute('aria-label', `${lv.name}${solved ? ', solved' : open ? '' : ', locked'}`);
      b.onclick = () => { selected = i; sfx('ui'); paint(); };
      return b;
    }));
    if (focused >= 0) gridEl.children[focused]?.focus();
    $('#solo-count').textContent = `${done.size} of ${SOLO_LEVELS.length} solved`;
    // "Continue" when the pick is where the player left off, "Play" otherwise.
    $('#play-verb').textContent = done.size && selected === firstOpen(done) && done.size < SOLO_LEVELS.length ? 'Continue' : 'Play';
    $('#play-chamber').textContent = `Solo chamber ${SOLO_LEVELS[selected].name}`;
    $('#play-solo').setAttribute('aria-label', `${$('#play-verb').textContent} solo chamber ${SOLO_LEVELS[selected].name}`);
    onSelect(SOLO_LEVELS[selected]);
  }

  function start(index) {
    const touch = document.body.classList.contains('touch');
    state.paused = false;
    state.session = { role: 'puzzle', mode: 'solo', index };
    state.game = new SoloGame({ def: withFireLabel(SOLO_LEVELS[index], touch ? 'FIRE' : 'Shift'), input, names: [myName()], onEvent });
    input.clear();
    input.enabled = true;
    show(null);
  }

  const restart = () => { if (state.session?.role === 'puzzle') start(state.session.index); };

  function onEvent(type, data) {
    const s = state.session, g = state.game;
    if (type !== 'levelComplete' || !s || s.role !== 'puzzle') return;
    const lv = SOLO_LEVELS[s.index];
    done = withDone(done, lv.id);
    save(done);
    selected = s.index < last ? s.index + 1 : s.index;
    paint();
    const stats = `${clock(data.time)} · ${data.deaths} ${data.deaths === 1 ? 'death' : 'deaths'}`;
    setTimeout(() => {
      if (state.game !== g) return;
      if (s.index < last) {
        endScreen('Chamber clear', `${lv.name}\n${stats}`, [
          { label: 'Next chamber', primary: true, onClick: () => start(s.index + 1) },
          { label: 'Replay', onClick: () => start(s.index) },
          { label: 'Menu', onClick: () => toMenu() },
        ], '#46ffa8');
      } else {
        endScreen('All chambers clear', `You solved all ${SOLO_LEVELS.length} solo chambers. That was the last one.\n${lv.name}: ${stats}`, [
          { label: 'Play again from 01', primary: true, onClick: () => start(0) },
          { label: 'Menu', onClick: () => toMenu() },
        ], '#46ffa8');
      }
    }, 1800);
  }

  paint();
  $('#play-solo').onclick = () => { unlockAudio(); sfx('ui'); start(selected); };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyT' || e.repeat || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (state.session?.role === 'puzzle' && state.game?.state === 'play' && !state.paused) restart();
  });

  // ?solo=3 opens chamber 3 (or the furthest one unlocked so far).
  const params = new URLSearchParams(location.search);
  if (params.has('solo') && !params.has('room') && !params.has('host') && !params.has('train')) {
    let i = Math.max(0, Math.min(last, (parseInt(params.get('solo'), 10) || 1) - 1));
    while (!isUnlocked(done, i)) i--;
    start(i);
  }

  return {
    // Extra pause-menu entries while a solo chamber is running.
    pauseButtons: () => (state.session?.role === 'puzzle' ? [{ label: 'Restart chamber', onClick: restart }] : []),
  };
}
