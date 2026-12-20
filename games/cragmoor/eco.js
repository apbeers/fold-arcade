// Battery saver in Cragmoor: while the kit's battery saver is on (k.eco, kit/eco.js: Settings, the pause
// menu's Eco, or a low battery), this phone's side of the game does less: a player-side layer over the
// phone's options and the systems, never a change to the world, its recipe or the saved options.
//
//   - Looks (effOpts): Shadows and Shaders off (no bloom, no glow), Weather effects Light, Distant land at
//     most Near, View distance at most Normal; the sky's little wonders (meteors, glints, dust devils) aren't
//     drawn; clouds are worked out less often. The player's own Options stay as they set them.
//   - Systems (sched.js `eco` policy, declared by every system): 'off' ones (speech bubbles) stop, 'slower'
//     ones run every 2nd step ('frame': once per drawn frame, so nothing looks different at 30 fps) or 4th
//     ('host') with the time added up, 'summary' ones also read ecoOn() and catch up by a summary instead of
//     in detail (towns: builders don't walk, what they'd build goes up as it's earned; villagers' daily
//     rounds pause; gossip spreads in bigger steps).
//   - Creatures and crops far off are summarised from nearer (mobs.js farTiers, sim/tiers.js farRadius);
//     towns show fewer people at once (sched.js limits()); villagers' replies use the game's own lines,
//     not the on-device model (talk/model.js); voices are quiet; the kit's music plays leaner.
// Gameplay results are the same: time adds up, only the detail between is coarser
// (tools/tests/bots/cragmoor-eco.mjs checks crops, fire and towns; browser/cragmoor-eco.cjs the savings).

import { kk, S, T } from './state.js';

let forced = null;                        // tests: setEco(true | false | null)
export const setEco = (on) => { forced = on == null ? null : !!on; };
// Is battery saver on for this phone? (never on an online server's headless host)
export const ecoOn = () => (forced ?? !!kk?.eco?.on) && !T?.dedicated;

export const ECO_VIEW = 1;                // View distance at most Normal
export const ECO_FAR = 1;                 // Distant land at most Near
// The options this phone draws with: the player's, with battery saver's caps over them.
export function effOpts(o = S?.opts) {
  if (!o || !ecoOn()) return o;
  return {
    ...o, shadows: false, shaders: false,
    weatherFx: o.weatherFx === 'off' ? 'off' : 'light',
    farLand: Math.min(o.farLand ?? 2, ECO_FAR),
    view: Math.min(o.view ?? 1, ECO_VIEW),
    villagers: 'quiet',
  };
}
