// Brews (item 252, the kind in dmg: collect.js BREWS), brewed at a Cooking Pot or found in witches' huts and
// other places, and hot springs (an explore.js small place):
//   - Mending Brew: 8 health at once
//   - Glowsight Brew: see in the dark for 3 minutes (render.js raises the darkest light)
//   - Swiftfoot Brew: quicker on your feet for 2 minutes (player.js)
//   - Hearthwarm Brew: warm through, so hunger comes half as fast, for 5 minutes
// Drinking takes a moment like eating, even when you're full. What's working shows at the top right.
// A hot spring heals you slowly while you stand or swim in it, and warms you; steam rises off it.
// Effects are the player's own (P.fx, seconds left each, saved with the player); nothing here changes the
// world, so guests drink and bathe on their own phones.

import { S, R, toast } from './state.js';
import { CHUNK, SEA } from './defs.js';
import { BREWS } from './collect.js';
import { smallSite } from './sites.js';

export const BREW_TIME = { sight: 180, swift: 120, warm: 300 };
const NAMES = { sight: 'Glowsight', swift: 'Swiftfoot', warm: 'Warm', well: 'Well fed' };   // (well: a good meal, pastimes/kitchen.js)

// Drink the brew in this (held) slot.
export function drinkBrew(slot, k) {
  const P = S.player, b = BREWS[slot.dmg || 0];
  if (!b) return false;
  P.fx ||= {};
  if (b.key === 'mend') {
    if (P.hp >= 20) { toast('You’re already well'); return false; }
    P.hp = Math.min(20, P.hp + 8);
  } else P.fx[b.key] = BREW_TIME[b.key];
  const i = P.inv.indexOf(slot);
  if (i >= 0 && !--slot.n) P.inv[i] = null;
  toast(`${b.name}: ${b.what}`, b.col);
  k?.sound?.tone?.({ freq: 300, to: 700, dur: 0.3, type: 'sine', vol: 0.06 });
  S.stats.brews = (S.stats.brews || 0) + 1;
  return true;
}

// The hot spring you're in, if any (its pool: an ellipse round the site, explore.js).
export function springAt(x, y, z) {
  const s = smallSite(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  if (s?.kind !== 'spring') return null;
  const e = ((x - s.x - 0.5) / 4.8) ** 2 + ((z - s.z - 0.5) / 3.6) ** 2;
  return e <= 1.1 && y >= s.y - 2 && y < s.y + 1.6 ? s : null;
}

let healT = 0, scanT = 0, near = null, wasIn = false, lastEx = 0;
export function tickBrews(dt, k) {
  const P = S.player;
  P.fx ||= {};
  for (const key of Object.keys(P.fx)) if ((P.fx[key] -= dt) <= 0) { delete P.fx[key]; toast(`${NAMES[key] || key} wears off`, '#9aa3b5'); }
  // warm: half of what you spend in hunger comes back
  if (P.fx.warm && P.exhaust > lastEx) P.exhaust -= (P.exhaust - lastEx) * 0.5;
  lastEx = P.exhaust;
  // a hot spring
  const spring = springAt(P.x, P.y, P.z);
  if (spring && !P.dead) {
    if (!wasIn) toast('The hot water soothes you', '#ffc8d8');
    P.fx.warm = Math.max(P.fx.warm || 0, 60);
    if (P.hp < 20 && (healT += dt) >= 2) { healT = 0; P.hp = Math.min(20, P.hp + 1); }
  } else healT = 0;
  wasIn = !!spring;
  // steam off a spring nearby (looked for once a second)
  if ((scanT -= dt) <= 0) {
    scanT = 1; near = null;
    const cx = Math.floor(P.x / CHUNK), cz = Math.floor(P.z / CHUNK);
    for (let dz = -2; dz <= 2 && !near; dz++) for (let dx = -2; dx <= 2 && !near; dx++) { const s = smallSite(S.seed, cx + dx, cz + dz); if (s?.kind === 'spring') near = s; }
  }
  if (near && R && Math.random() < dt * 14 && Math.hypot(near.x - P.x, near.z - P.z) < 48) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
    R.steam(near.x + 0.5 + Math.cos(a) * r * 4.2, Math.max(near.y, SEA) + 1, near.z + 0.5 + Math.sin(a) * r * 3);
  }
}

// What's working, for the HUD ("Glowsight 2:31 · Warm 0:40"), or ''.
export function fxLine() {
  const fx = S.player?.fx;
  if (!fx) return '';
  return Object.entries(fx).filter(([, t]) => t > 0).map(([key, t]) => `${NAMES[key] || key} ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`).join(' · ');
}
