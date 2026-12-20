// Battery saver ("eco"): a global setting (Settings → Battery saver: Off, On, or Auto: on while the battery
// is low and not charging, where the browser tells: navigator.getBattery; iOS doesn't, so Auto stays off
// there), and a per-game override from each game's pause menu that lasts until the global setting changes
// (the same counter scheme as the stats overlay, stats.js). Every game gets `k.eco`; the kit itself, while
// it's on, draws at most 30 frames a second (the game still steps 60 times a second, so it runs at the
// right speed), draws the 3D view at one pixel per screen point, stops redrawing a paused game, updates the
// stats overlay less often, and the home screen leaves downloads that can wait (the helper's model, update
// checks on coming back) until the player starts them. A game turns its own costly extras down by reading
// `k.eco.on` (Cragmoor: games/cragmoor/eco.js).
//
//   k.eco.on                 true while battery saver is on for this game
//   k.eco.source             'off' | 'global' | 'battery' | 'game' (why it's on or off)
//   k.eco.fps                the frame rate the kit aims for: 30 in eco, else 60 (k.quality reads it)
//   k.eco.quality            the highest graphics level eco allows, 0..1 (0.4: low-medium), else 1
//   k.eco.onChange(fn)       fn(on) whenever it turns on or off; returns an unsubscribe function
//   k.eco.set(on | null)     this game's override (the pause menu's Battery saver); null: follow Settings
//
// Pages without a game: ecoActive() (sync, from the last known battery state) and waitForBattery().
// Stored: fold-arcade.settings { eco: 'off' | 'on' | 'auto', ecoGen }, fold-arcade.<id>.eco-override { on, gen }.

import { settings } from './storage.js';

export const ECO_FPS = 30;
export const ECO_QUALITY = 0.4;
export const ECO_PIXEL_RATIO = 1;   // the 3D view's pixels per CSS pixel in eco (2D HUD: at most 2)
const LOW = 0.2;                    // Auto: on at or under 20% battery, not charging

const KEY = (id) => `fold-arcade.${id}.eco-override`;
const readOverride = (id) => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };

export const ecoSetting = () => { const v = settings.get('eco'); return v === 'on' || v === 'auto' ? v : 'off'; };
// Settings → Battery saver: sets it everywhere, ending every game's own override.
export function setGlobalEco(v) {
  settings.set('eco', v === 'on' || v === 'auto' ? v : 'off');
  settings.set('ecoGen', (settings.get('ecoGen') || 0) + 1);
  emit();
}
export function gameOverride(id) {
  const o = id && readOverride(id);
  return o && o.gen === (settings.get('ecoGen') || 0) ? !!o.on : null;
}
export function setGameEco(id, on) {
  try {
    if (on == null) localStorage.removeItem(KEY(id));
    else localStorage.setItem(KEY(id), JSON.stringify({ on: !!on, gen: settings.get('ecoGen') || 0 }));
  } catch { /* blocked */ }
  emit();
}

// ---------------------------------------------------------------- the battery (Auto)
let battery = { known: false, low: false, level: null, charging: null };
let batteryWatch = null;
export const batteryAvailable = () => typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function';
export function waitForBattery() {
  if (batteryWatch) return batteryWatch;
  if (!batteryAvailable()) return (batteryWatch = Promise.resolve(battery));
  batteryWatch = navigator.getBattery().then((b) => {
    const read = () => {
      const low = !b.charging && b.level <= LOW;
      const changed = !battery.known || low !== battery.low;
      battery = { known: true, low, level: b.level, charging: b.charging };
      if (changed) emit();
    };
    read();
    b.addEventListener?.('levelchange', read);
    b.addEventListener?.('chargingchange', read);
    return battery;
  }).catch(() => battery);
  return batteryWatch;
}
export const batteryState = () => ({ ...battery });

// Is battery saver on (for a game, or for the arcade's pages without one)? → { on, source }
export function ecoState(id) {
  const o = gameOverride(id);
  if (o != null) return { on: o, source: o ? 'game' : 'off' };
  const s = ecoSetting();
  if (s === 'on') return { on: true, source: 'global' };
  if (s === 'auto' && battery.low) return { on: true, source: 'battery' };
  return { on: false, source: 'off' };
}
export const ecoActive = (id) => ecoState(id).on;

const listeners = new Set();
function emit() { for (const fn of listeners) { try { fn(); } catch { /* a listener's problem */ } } }
export function onEcoChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// k.eco for one game. Pure apart from localStorage: Node bots get it from the kit stub too.
export function createEco(id) {
  let state = ecoState(id);
  const subs = new Set();
  const update = () => {
    const next = ecoState(id);
    const changed = next.on !== state.on;
    state = next;
    if (changed) for (const fn of subs) { try { fn(state.on); } catch (e) { console.warn('eco listener', e); } }
  };
  onEcoChange(update);
  if (ecoSetting() === 'auto') waitForBattery();
  // another tab or Settings changed it
  if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (!e.key || e.key.startsWith('fold-arcade.')) update(); });
  return {
    get on() { return state.on; },
    get source() { return state.source; },
    get fps() { return state.on ? ECO_FPS : 60; },
    get quality() { return state.on ? ECO_QUALITY : 1; },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    set(on) { setGameEco(id, on); update(); },
    refresh: update,
  };
}
