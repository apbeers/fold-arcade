// Distance tiers for the world's slow work: what's far from every player (all of them, when playing
// together: each one's surroundings get full detail) is summarised, worked in bigger, rarer steps that add
// up to the same time, so the host spends its frames where someone can see. Crops, saplings and leaves
// (farm.js growers) far off count down once a second instead of every frame; fires far off take one turn in
// four (fire.js: a fire's turn always covers the time since its last). Creatures have their own tiers
// (mobs.js farTiers). On in a browser; off in Node unless a test turns them on (bots stay frame-exact).

import { S, T } from '../state.js';
import { ecoOn } from '../eco.js';

export const FAR = 64;                   // blocks (across, from every player) past which work is summarised
export const ECO_FAR = 32;               // the same with battery saver on (eco.js): summarised from nearer
export const farRadius = () => (ecoOn() ? ECO_FAR : FAR);
export const tiers = { on: typeof window !== 'undefined' };
export const setTiers = (on) => { tiers.on = !!on; };

// where the players are (the online server has no player of its own)
export function watchers() {
  const out = T?.dedicated ? [] : [S.player];
  for (const o of S.others || []) if (!o.dead) out.push(o);
  return out;
}
// (x, z) is more than `far` blocks from every player
export function farFromAll(x, z, who = watchers(), far = farRadius()) {
  for (const p of who) if (Math.abs(p.x - x) < far && Math.abs(p.z - z) < far) return false;
  return true;
}
