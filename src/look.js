// Look choice (Watercolor / Clean) and the slow-frame fallback, kept free of DOM
// and canvas so scripts/check-look.mjs can test them headlessly.

export const LOOK_KEY = 'riftline.look';
export const LOOKS = ['watercolor', 'clean'];
export const DEFAULT_LOOK = 'watercolor';

// Storage is passed as a getter: merely touching window.localStorage can throw
// when storage is disabled, so it is read inside the try.
// Only an explicit 'clean' is honoured; anything else (missing, old, garbage) paints.
export function storedLook(storage) {
  try {
    return storage()?.getItem(LOOK_KEY) === 'clean' ? 'clean' : DEFAULT_LOOK;
  } catch {
    return DEFAULT_LOOK; // Storage may be disabled.
  }
}

export function saveLook(storage, look) {
  try { storage()?.setItem(LOOK_KEY, look); } catch { /* Session only. */ }
}

export const SLOW_FRAME_MS = 20;   // average frame time that counts as slow
export const WINDOW_MS = 500;      // frames are averaged over windows this long
export const FALLBACK_MS = 2000;   // sustained slow time before switching to Clean

export const IDLE_TRACKER = Object.freeze({ sampleMs: 0, frames: 0, slowMs: 0 });

// Average short windows so an occasional missed refresh doesn't mask sustained load.
// Pure: returns the next tracker and whether to fall back to Clean.
export function trackFrame(tracker, ms, hidden = false) {
  if (hidden || ms > 500) return { tracker: IDLE_TRACKER, fallback: false };
  const sampleMs = tracker.sampleMs + ms, frames = tracker.frames + 1;
  if (sampleMs < WINDOW_MS) return { tracker: { ...tracker, sampleMs, frames }, fallback: false };
  const slowMs = sampleMs / frames > SLOW_FRAME_MS ? tracker.slowMs + sampleMs : 0;
  return { tracker: { sampleMs: 0, frames: 0, slowMs }, fallback: slowMs >= FALLBACK_MS };
}

// One frame of the look state. Only Watercolor is watched, and the fallback
// only ever goes to Clean, so it can't flap back.
export function stepLook(state, ms, hidden = false) {
  if (state.look !== 'watercolor') return state;
  const { tracker, fallback } = trackFrame(state.tracker, ms, hidden);
  return { look: fallback ? 'clean' : state.look, tracker };
}
