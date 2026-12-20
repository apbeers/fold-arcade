// Cragmoor's frame scheduler: every system the game runs each frame (creatures, villagers, fire, weather,
// crops…) is registered here with a name, an order, a budget in ms and whether it may wait. `runSystems`
// runs a phase's systems in order, times each one (k.perf: the stats overlay and the Performance report),
// and keeps the main thread's work within a budget: when a frame has already spent its share, systems
// marked `defer` wait for the next frame and get the time they missed then (their `dt` adds up, so nothing
// is lost, it only arrives a frame later). Systems with their own queues (fire, world loading) read
// `left()` to stop when the frame is spent. Device tiers (`tier()`) scale how much the world simulates.
//
//   system(name, { order, phase: 'host' | 'frame', budget, defer, eco, ecoEvery, when, tick(dt, k) })
//
// `eco` (every system declares it: bots/cragmoor-eco.mjs checks) is what it does while battery saver is on
// (eco.js): 'run' (as always: the player, physics, anything exact each step or cheap), 'slower' (every
// `ecoEvery` steps with the time added up: 2 for 'frame' systems, so once per drawn frame at 30 fps, 4 for
// 'host'), 'summary' (the same, and the system reads ecoOn() to catch up by a summary, not in detail: towns),
// 'off' (looks only, skipped: speech bubbles). Only what a slow step can't change may be 'slower'.
//
// Phases: 'frame' runs once a frame on every phone; 'host' runs on the host (the world's owner), once per
// fast-forward step. A new feature registers its system from its own file (systems.js lists the game's
// own) and adds its numbers to the perf tests (bots/cragmoor-perf.mjs): AGENTS.md → "Performance".

import { kk } from './state.js';
import { ecoOn } from './eco.js';

export const ECO_POLICIES = ['run', 'slower', 'summary', 'off'];
const ECO_EVERY = { frame: 2, host: 4 };

const SYSTEMS = { host: [], frame: [] };
// The main thread's budget for simulation a frame (ms): rendering and the browser need the rest of 16.7.
export const MAIN_BUDGET = { low: 5, mid: 6, high: 8 };
const OWED_MAX = 2;             // a deferred system never waits for more than 2 s of game time

let frameStart = 0;
// Deferring only happens in a browser by default: bots in Node run every system every step (deterministic);
// `setSlicing(true)` turns it on for a test.
let slicing = typeof window !== 'undefined';
export const setSlicing = (on) => { slicing = !!on; };
let forcedBudget = null;        // tests: a main budget to pretend (0: everything deferrable waits)
export const forceBudget = (ms) => { forcedBudget = ms; };

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function system(name, opts) {
  const s = { name, order: 1000, phase: 'host', budget: 1, defer: false, when: null, owed: 0, ecoOwed: 0, ecoN: 0, ...opts };
  s.ecoEvery ||= ECO_EVERY[s.phase] || 4;
  const list = SYSTEMS[s.phase];
  const old = list.findIndex((x) => x.name === name);
  if (old >= 0) list.splice(old, 1);
  list.push(s);
  list.sort((a, b) => a.order - b.order);
  return s;
}
export const systems = (phase) => SYSTEMS[phase].slice();

// The frame begins (game.js's update, before anything else).
export function beginFrame() { frameStart = now(); }
// ms left of the main budget this frame (systems with queues stop at 0)
export function left() { return (forcedBudget ?? MAIN_BUDGET[tier()]) - (now() - frameStart); }

export const ecoStats = { skipped: 0, ran: 0 };
let lastEco = null;
export function runSystems(phase, dt, k) {
  const perf = k?.perf, eco = ecoOn();
  if (perf && phase === 'frame' && eco !== !!lastEco && (eco || lastEco)) { lastEco = eco; perf.note('eco', eco ? 'on (battery saver)' : 'off'); }
  for (const s of SYSTEMS[phase]) {
    if (s.when && !s.when()) continue;
    if (eco && s.eco === 'off') { ecoStats.skipped++; continue; }
    let extra = 0;
    if (eco && (s.eco === 'slower' || s.eco === 'summary')) {
      s.ecoOwed += dt;
      if (++s.ecoN % s.ecoEvery !== 0) { ecoStats.skipped++; continue; }
      extra = s.ecoOwed - dt; s.ecoOwed = 0;
    } else if (s.ecoOwed) { extra = s.ecoOwed; s.ecoOwed = 0; }   // battery saver just went off: what was owed
    if (s.defer && slicing && left() <= 0) { s.owed = Math.min(OWED_MAX, s.owed + dt + extra); s.waited = (s.waited || 0) + 1; continue; }
    const t0 = now(), d = dt + s.owed + extra;
    s.owed = 0;
    if (eco) ecoStats.ran++;
    s.tick(d, k);
    const ms = now() - t0;
    if (perf) perf.add(s.name, ms, s.budget);
  }
}

// ---------------------------------------------------------------- device tiers
// low: small phones and old computers; mid: most phones; high: computers and big phones. From the CPU
// count and memory the browser reports, then the frame times measured in play (`noteFrame`): a device
// that keeps missing frames steps down a tier (never up again in a session, so it doesn't flicker).
let measured = null, slow = 0, frames = 0;
export function baseTier() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high';   // Node: bots and the online server
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (cores <= 2 || mem <= 2) return 'low';
  if (kk?.desktop && cores >= 6) return 'high';
  return cores >= 8 && mem >= 8 ? 'high' : 'mid';
}
export function tier() { return measured || baseTier(); }
export const setTier = (t) => { measured = t; };
// each drawn frame's length (ms): 4 seconds mostly over 24 ms (under ~40 fps) steps down a tier
export function noteFrame(ms) {
  if (typeof window === 'undefined') return;
  frames++; if (ms > 24) slow++;
  if (frames < 240) return;
  if (slow > 160) measured = { high: 'mid', mid: 'low', low: 'low' }[tier()];
  frames = 0; slow = 0;
}
// What a tier allows: how many people a town shows at once, creatures in all, effects' density.
export const TIERS = {
  low: { villagers: 14, mobs: 90, effects: 0.5 },
  mid: { villagers: 24, mobs: 160, effects: 1 },
  high: { villagers: 24, mobs: 220, effects: 1 },
};
// Battery saver (eco.js): a town shows as many people as on a low phone, and effects are halved.
export const limits = () => { const l = TIERS[tier()]; return ecoOn() ? { ...l, villagers: Math.min(l.villagers, TIERS.low.villagers), effects: Math.min(l.effects, TIERS.low.effects) } : l; };
