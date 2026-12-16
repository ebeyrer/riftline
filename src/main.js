import './style.css';
import { STEP, PROTOCOL, WORLD_W, WORLD_H } from './constants.js';
import { BATTLE_LEVELS, COOP_LEVELS } from './levels.js';
import { Game } from './game.js';
import { Renderer, formatTime } from './render.js';
import { Input } from './input.js';
import { TouchPad } from './touch.js';
import { Net, makeCode, cleanCode } from './net.js';
import { unlockAudio, toggleMute, isMuted, sfx } from './audio.js';
import { storedLook, saveLook, stepLook, IDLE_TRACKER } from './look.js';
import { initSolo } from './solo.js';
import { cleanPeerMessage, GAME_TYPES } from './peer-msg.js';
import { initMenu, arrowGrid } from './menu.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#game');
const look = $('#look');
const storage = () => localStorage;
look.value = storedLook(storage);
const renderer = new Renderer(canvas, look.value);
let lookState = { look: look.value, tracker: IDLE_TRACKER };
look.addEventListener('keydown', e => e.stopPropagation());
look.onchange = () => {
  renderer.setStyle(look.value);
  lookState = { look: look.value, tracker: IDLE_TRACKER };
  saveLook(storage, look.value);
  paintSettings();
};

function checkFrameTime(ms) {
  lookState = stepLook(lookState, ms, document.hidden);
  if (lookState.look !== look.value) {
    look.value = lookState.look;
    renderer.setStyle(lookState.look);
    paintSettings();
  }
}
const input = new Input(canvas, renderer);
const pad = new TouchPad(input, { onPause: () => { if (state.game) togglePause(); } });

const params = new URLSearchParams(location.search);
const state = {
  game: null,
  demo: null,
  demoNext: 0,
  net: null,
  session: null, // { role: 'host'|'guest'|'solo', mode, index, partner, total: {time, deaths} }
  paused: false,
  arena: 0,
  level: 0,
  menuBackdrop: null, // { id, seed } of the solo chamber picked in the menu
};

// ---------- name ----------
const nameInput = $('#name');
const defaultName = () => ['Nova', 'Vex', 'Juno', 'Orbit', 'Pixel', 'Echo', 'Kite', 'Flux'][Math.floor(Math.random() * 8)];
nameInput.value = params.get('name') || localStorage.getItem('riftline.name') || defaultName();
nameInput.addEventListener('input', () => { localStorage.setItem('riftline.name', nameInput.value.trim()); paintSettings(); });
const myName = () => (nameInput.value.trim() || 'Player').slice(0, 12);

// ---------- menu sections ----------
// The Settings row shows what is set without opening it.
function paintSettings() {
  $('#settings-meta').textContent = `${myName()} · ${look.options[look.selectedIndex]?.text || ''}`;
}
paintSettings();
const menu = initMenu($('#menu'));
arrowGrid($('#solo-grid'), () => getComputedStyle($('#solo-grid')).gridTemplateColumns.split(' ').length);
// The menu backdrop leans gently toward the pointer (Backdrop.draw skips it under reduced motion).
let menuFocus = null;
window.addEventListener('pointermove', (e) => { if (!state.game && e.pointerType === 'mouse') menuFocus = renderer.toWorld(e.clientX, e.clientY); });
const MENU_CENTRE = { x: WORLD_W / 2, y: WORLD_H / 2 };

// ---------- chips ----------
function chips(el, items, key, cls) {
  el.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (state[key] === i ? ' on' : '');
    b.setAttribute('aria-pressed', String(state[key] === i));
    b.textContent = it.name.replace(/^\d+ · /, (m) => m);
    b.onclick = () => { state[key] = i; sfx('ui'); chips(el, items, key, cls); };
    el.appendChild(b);
  });
}
chips($('#arena-chips'), BATTLE_LEVELS, 'arena');
chips($('#level-chips'), COOP_LEVELS, 'level');

// ---------- screens ----------
let shown = '#menu';
function show(id) {
  const keyboard = document.activeElement?.matches?.(':focus-visible');
  // Move keyboard focus into the screen so Tab and screen readers follow along.
  const focusFirst = () => {
    const first = id && $(id).querySelector('.btn.primary, .btn');
    if (first && keyboard) first.focus({ preventScroll: true });
  };
  // Same screen, new content (e.g. the pause menu turning into an end screen): just refocus.
  if (id === shown) { focusFirst(); return; }
  // Track the target screen now: the DOM swap below may run a frame later inside a view transition.
  shown = id;
  const apply = () => {
    for (const s of ['#menu', '#lobby', '#overlay']) $(s).classList.toggle('hidden', s !== id);
    document.body.classList.toggle('playing', id === null);
    focusFirst();
  };
  // Screens morph into each other with the View Transitions API where it exists.
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden) {
    // A newer show() skips an in-flight transition; that rejects .ready, which is expected.
    document.startViewTransition(apply).ready.catch(() => {});
  } else apply();
}
let toastTimer = 0;
function toast(msg, kind = 'error', ms = 4500) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (kind === 'info' ? ' info' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
function overlay(title, text, buttons, color) {
  $('#ov-title').textContent = title;
  $('#ov-title').style.color = color || '';
  $('#ov-text').textContent = text || '';
  const box = $('#ov-buttons');
  box.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn' + (b.primary ? ' primary' : '') + (b.gold ? ' primary gold' : '');
    el.textContent = b.label;
    el.disabled = !!b.disabled;
    el.onclick = () => { sfx('ui'); b.onClick(); };
    box.appendChild(el);
  }
  show('#overlay');
}
// End screens replace whatever overlay is up. Online, the match keeps running under the
// pause menu, so it can end while that menu is open: clear the pause, or the next Esc
// would "resume" and hide the end screen, leaving both players in a finished match.
function endScreen(...args) {
  state.paused = false;
  overlay(...args);
}

// ---------- attract mode ----------
function newDemo() {
  const def = BATTLE_LEVELS[Math.floor(Math.random() * BATTLE_LEVELS.length)];
  state.demo = new Game({ def, bots: [true, true], names: ['CYAN', 'AMBER'], demo: true, onEvent: (e) => { if (e === 'matchOver') state.demoNext = 3; } });
}
newDemo();

// ---------- game lifecycle ----------
function startGame(def, opts) {
  state.paused = false;
  state.game = new Game({ def, input, onEvent: onGameEvent, ...opts });
  input.clear();
  input.enabled = true;
  show(null);
}

function toMenu(msg) {
  if (state.net) { state.net.send({ t: 'leave' }); const n = state.net; setTimeout(() => n.destroy(), 150); }
  state.net = null;
  state.game = null;
  state.session = null;
  state.paused = false;
  show('#menu');
  if (msg) toast(msg);
  history.replaceState(null, '', location.pathname);
}

function onGameEvent(type, data) {
  const s = state.session;
  const g = state.game;
  if (!s || !g) return;
  if (type === 'matchOver') {
    setTimeout(() => {
      if (state.game !== g) return;
      const winner = g.players[data.winner];
      const title = `${winner.name} wins`;
      const text = `${data.scores[0]} — ${data.scores[1]} on ${g.lv.name}`;
      if (s.role === 'solo') {
        endScreen(winner.bot ? 'The drone wins' : 'You win', text, [
          { label: 'Again', primary: true, onClick: () => startSolo(s.index) },
          { label: 'Next arena', onClick: () => startSolo((s.index + 1) % BATTLE_LEVELS.length) },
          { label: 'Menu', onClick: () => toMenu() },
        ], winner.style.main);
      } else if (s.role === 'host') {
        endScreen(title, text + (s.rematchAsked ? `\n${s.partner} wants a rematch.` : ''), [
          { label: 'Rematch', primary: true, onClick: () => hostStart(s.index) },
          { label: 'Next arena', onClick: () => hostStart((s.index + 1) % BATTLE_LEVELS.length) },
          { label: 'Leave', onClick: () => toMenu() },
        ], winner.style.main);
      } else {
        endScreen(title, text + '\nWaiting for the host to start the next round…', [
          { label: 'Ask for rematch', primary: true, onClick: () => { state.net?.send({ t: 'rematch' }); toast('Rematch request sent.', 'info', 2000); } },
          { label: 'Leave', onClick: () => toMenu() },
        ], winner.style.main);
      }
    }, 2200);
  } else if (type === 'levelComplete') {
    s.total.time += data.time;
    s.total.deaths += data.deaths;
    const last = s.index >= COOP_LEVELS.length - 1;
    setTimeout(() => {
      if (state.game !== g) return;
      if (!last) {
        if (s.role === 'host') hostStart(s.index + 1);
        return;
      }
      endScreen('Campaign complete', `All ${COOP_LEVELS.length} chambers cleared together.\nTotal time ${formatTime(s.total.time)} · ${s.total.deaths} deaths`, s.role === 'host' ? [
        { label: 'Play again', gold: true, onClick: () => { s.total = { time: 0, deaths: 0 }; hostStart(0); } },
        { label: 'Leave', onClick: () => toMenu() },
      ] : [{ label: 'Leave', onClick: () => toMenu() }], '#ffe27a');
    }, 3200);
  }
}

function levelsFor(mode) { return mode === 'battle' ? BATTLE_LEVELS : COOP_LEVELS; }

function startSolo(index) {
  state.session = { role: 'solo', mode: 'battle', index, total: { time: 0, deaths: 0 } };
  startGame(BATTLE_LEVELS[index], { localIdx: 0, bots: [false, true], names: [myName(), 'DRONE'] });
}

function startNet(mode, index) {
  const s = state.session;
  s.index = index;
  s.mode = mode;
  s.rematchAsked = false;
  const host = s.role === 'host';
  startGame(levelsFor(mode)[index], {
    round: s.round,
    localIdx: host ? 0 : 1,
    net: state.net,
    names: host ? [myName(), s.partner] : [s.partner, myName()],
  });
}

function hostStart(index) {
  const s = state.session;
  s.round = (s.round || 0) + 1;
  state.net.send({ t: 'start', mode: s.mode, index, round: s.round });
  startNet(s.mode, index);
}

// ---------- networking ----------
function wireNet(net) {
  net.onMessage = (raw) => {
    const s = state.session;
    if (!s) return;
    // In-game messages are cleaned by the game against its own level and round.
    if (GAME_TYPES.has(raw?.t)) { state.game?.onNet(raw); return; }
    const m = cleanPeerMessage(raw, { role: s.role, round: s.round, levels: { coop: COOP_LEVELS, battle: BATTLE_LEVELS } });
    if (!m) return;
    switch (m.t) {
      case 'hello':
        if (m.v !== PROTOCOL) { net.send({ t: 'error', msg: 'Version mismatch. Both players should reload the page.' }); return; }
        s.partner = String(m.name || 'Guest').slice(0, 12);
        net.send({ t: 'welcome', name: myName(), v: PROTOCOL });
        $('#lobby-text').textContent = `${s.partner} joined!`;
        setTimeout(() => { if (state.session === s) hostStart(s.index); }, 600);
        break;
      case 'welcome':
        s.partner = String(m.name || 'Host').slice(0, 12);
        $('#lobby-text').textContent = `Connected to ${s.partner}. Waiting for the match to start…`;
        break;
      case 'start':
        if (m.mode === 'coop' && m.index === 0) s.total = { time: 0, deaths: 0 };
        s.round = m.round;
        startNet(m.mode, m.index);
        break;
      case 'pong':
        if (state.game) state.game.ping = performance.now() - m.ts;
        break;
      case 'rematch':
        s.rematchAsked = true;
        toast(`${s.partner} wants a rematch.`, 'info', 3000);
        break;
      case 'full':
        toMenu('That room already has two players.');
        break;
      case 'error':
        toMenu(m.msg || 'The host refused the connection.');
        break;
      case 'leave':
        toMenu(`${s.partner || 'Your partner'} left the game.`);
        break;
      default:
        break;
    }
  };
  net.onClose = (reason) => { if (state.net === net) toMenu(reason); };
}

async function hostRoom(mode, index) {
  unlockAudio();
  const net = new Net();
  state.net = net;
  state.session = { role: 'host', mode, index, partner: 'Guest', total: { time: 0, deaths: 0 } };
  wireNet(net);
  $('#lobby-mode').textContent = mode === 'battle' ? `DUEL · ${BATTLE_LEVELS[index].name}` : 'CO-OP CAMPAIGN';
  $('#lobby-mode').classList.toggle('gold', mode !== 'battle');
  $('#room-code').textContent = '·····';
  $('#lobby-text').textContent = 'Opening room…';
  show('#lobby');
  let code = cleanCode(params.get('code')) || makeCode();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await net.host(code);
      break;
    } catch (e) {
      if (state.net !== net) return;
      if (e.message === 'taken' && attempt < 3) { net.destroy(); net.closed = false; code = makeCode(); continue; }
      toMenu(e.message === 'taken' ? 'Could not open a room. Try again.' : e.message);
      return;
    }
  }
  if (state.net !== net) return;
  state.session.code = code;
  $('#room-code').textContent = code;
  $('#lobby-text').textContent = 'Waiting for your friend to join…';
  net.onConnect = () => { $('#lobby-text').textContent = 'Friend connecting…'; };
}

async function joinRoom(code) {
  code = cleanCode(code);
  if (code.length !== 5) { toast('Room codes have 5 characters.'); return; }
  unlockAudio();
  const net = new Net();
  state.net = net;
  state.session = { role: 'guest', mode: null, index: 0, partner: 'Host', total: { time: 0, deaths: 0 } };
  wireNet(net);
  $('#lobby-mode').textContent = 'JOINING';
  $('#lobby-mode').classList.remove('gold');
  $('#room-code').textContent = code;
  $('#lobby-text').textContent = 'Connecting…';
  show('#lobby');
  try {
    await net.join(code);
  } catch (e) {
    if (state.net === net) toMenu(e.message);
    return;
  }
  if (state.net !== net) return;
  $('#lobby-text').textContent = 'Connected. Saying hello…';
  net.send({ t: 'hello', name: myName(), v: PROTOCOL });
}

// ---------- buttons ----------
$('#host-battle').onclick = () => { sfx('ui'); hostRoom('battle', state.arena); };
$('#host-coop').onclick = () => { sfx('ui'); hostRoom('coop', state.level); };
$('#train').onclick = () => { unlockAudio(); sfx('ui'); startSolo(state.arena); };
$('#join').onclick = () => joinRoom($('#join-code').value);
$('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom($('#join-code').value); });
$('#join-code').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });
$('#lobby-cancel').onclick = () => toMenu();
// Solo puzzle chambers live in solo.js: menu card, progress, restart, end screens.
const solo = initSolo({ state, input, show, endScreen, toMenu, myName, onSelect: (lv) => { state.menuBackdrop = { id: lv.backdrop, seed: lv.id }; } });
const inviteLink = () => `${location.origin}${location.pathname}?room=${state.session?.code || ''}`;
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied.`, 'info', 1800); }
  catch { toast(text, 'info', 8000); }
}
$('#copy-link').onclick = () => copy(inviteLink(), 'Invite link');
$('#copy-code').onclick = () => copy(state.session?.code || '', 'Code');
// Phones get the native share sheet (Messages, WhatsApp, AirDrop...) for the invite.
if (navigator.share) {
  const share = $('#share-link');
  share.classList.remove('hidden');
  share.onclick = () => navigator.share({ title: 'RIFTLINE', text: `Join my RIFTLINE room: ${state.session?.code}`, url: inviteLink() }).catch(() => {});
}

const muteBtn = $('#mute');
const SPEAKER = '<path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/>';
const paintMute = () => {
  const m = isMuted();
  muteBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${SPEAKER}${m
    ? '<path d="M16 9l5 6M21 9l-5 6"/>'
    : '<path d="M16 8.5a5 5 0 0 1 0 7M18.8 6a8.5 8.5 0 0 1 0 12"/>'}</svg>`;
  muteBtn.setAttribute('aria-pressed', String(m));
  muteBtn.classList.toggle('muted', m);
};
paintMute();
muteBtn.onclick = () => { unlockAudio(); toggleMute(); paintMute(); muteBtn.blur(); };

window.addEventListener('pointerdown', unlockAudio, { once: false });
window.addEventListener('keydown', (e) => {
  unlockAudio();
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyM') { toggleMute(); paintMute(); }
  if (e.code === 'Escape' && state.game) togglePause();
});

function togglePause() {
  if (shown === '#overlay' && !state.paused) return; // an end screen is up
  if (state.paused) {
    state.paused = false;
    input.enabled = true;
    show(null);
    return;
  }
  state.paused = true;
  input.enabled = false;
  const online = !!state.net;
  overlay(online ? 'Menu' : 'Paused', online ? 'The match keeps running while this is open.' : '', [
    { label: 'Resume', primary: true, onClick: togglePause },
    ...solo.pauseButtons(),
    { label: online ? 'Leave match' : 'Quit to menu', onClick: () => toMenu() },
  ]);
}

window.addEventListener('resize', () => renderer.resize());

// ---------- main loop ----------
let last = performance.now();
let acc = 0;
function frame(now) {
  checkFrameTime(now - last);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  const g = state.game;
  const sim = g || state.demo;
  const frozen = g && state.paused && !state.net;
  if (g && g.slowmo > 0) {
    // Final blow plays in slow motion. Only the leftover real time is scaled.
    g.slowmo -= dt;
    acc -= dt * 0.7;
    if (acc < 0) acc = 0;
  }
  let steps = 0;
  while (acc >= STEP && steps < 6) {
    if (!frozen) sim.update(STEP);
    acc -= STEP;
    steps++;
  }
  if (steps >= 6) acc = 0;
  if (!g) {
    if (state.demoNext > 0) { state.demoNext -= dt; if (state.demoNext <= 0) newDemo(); }
    renderer.draw(state.demo, { showAim: false, hud: false, backdrop: state.menuBackdrop, focus: menuFocus || MENU_CENTRE });
  } else {
    renderer.draw(g, { showAim: !state.paused, hud: true });
    // On a phone the pad lies over the arena: fade any button the player is behind.
    const me = g.players[g.localIdx];
    pad.uncover(me?.alive ? renderer.toScreenBox(me.body) : null);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- deep links ----------
const room = params.get('room');
const hostParam = params.get('host');
if (room) {
  // Open the Join section for this visit, so the code is there if the join fails.
  menu.open('join', { persist: false, scroll: false });
  $('#join-code').value = cleanCode(room);
  joinRoom(room);
} else if (hostParam === 'battle' || hostParam === 'coop') {
  const idx = Math.max(0, Math.min(levelsFor(hostParam).length - 1, parseInt(params.get('level') || '0', 10) || 0));
  hostRoom(hostParam, idx);
} else if (params.has('train')) {
  startSolo(Math.max(0, Math.min(BATTLE_LEVELS.length - 1, parseInt(params.get('train') || '0', 10) || 0)));
}

// expose for debugging in dev only
if (import.meta.env.DEV) {
  window.__rift = state;
  window.__riftRenderer = renderer;
  // Advance the simulation by hand (a hidden tab gets no animation frames).
  window.__riftStep = (n = 60) => {
    const sim = state.game || state.demo;
    for (let i = 0; i < n; i++) sim.update(STEP);
    renderer.draw(sim, { showAim: !!state.game, hud: !!state.game });
    return { t: sim.time.toFixed(2), state: sim.state, scores: sim.scores, players: sim.players.map((p) => ({ x: Math.round(p.body.x), y: Math.round(p.body.y), alive: p.alive, hp: p.hp })) };
  };
}
