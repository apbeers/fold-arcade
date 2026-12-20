// Cragmoor: Fishing. Hold a rod and press X to cast; when the float bobs under, press X again to reel in.
// What bites depends on where you fish (biome, deep water, from a boat) and the time of day.
// Each player fishes on their own phone: the catch goes into their own bag, nothing in the world changes.

import { PERK } from './pastimes/hooks.js';
import { S, world, R, give, toast, lookDir, heldSlot, EYE } from './state.js';
import { B, I, ITEMS, BLOCKS } from './defs.js';
import { column, BIOMES } from './gen.js';
import { wear } from './inventory.js';
import { snd } from './sounds.js';
import { wetness } from './weather.js';
import { tune, weightOf } from './tune.js';

const BITE_WINDOW = 0.9;
const biteRate = () => Math.max(0.05, tune('collecting', 'bite'));   // the world's: 2 fish bite twice as soon

// Where the float landed decides the odds. place: { biome, deep, boat, night, kind (land 2's, land2.js K) }
export function catchTable({ biome, deep, boat, night, kind }) {
  const b = BIOMES[biome];
  const t = [
    [I.silverfin, 40],
    [I.mudcat, b === 'Lake' || b === 'Shore' || b === 'Meadow' ? 26 : 10],
    [I.moortrout, (b === 'Forest' || b === 'Highlands' ? 22 : 8) + (deep ? 14 : 0)],
    [I.frostperch, b === 'Tundra' ? 34 : 2],
    [I.glowgill, night ? 12 + (deep ? 6 : 0) : 0],
    [I.reefdarter, kind === 23 ? 34 : 0],              // over a reef (land2.js K.REEF)
    ['junk', 8],
    ['treasure', deep || boat ? 10 : 3],
  ];
  // the world's collecting settings (recipe.js): each fish's share, junk, treasure
  for (const e of t) e[1] *= typeof e[0] === 'string' ? tune('collecting', e[0]) : weightOf('collecting', 'fish', ITEMS[e[0]]?.key);
  return t.filter(([, w]) => w > 0);
}

const TREASURE = [[I.saddle, 1], [I.iron, 3], [I.sunstone, 2], [I.boat, 1], [I.copper, 5], [I.rod, 1]];
const JUNK = [[I.stick, 2], [I.hide, 1], [B.tuft, 1], [I.silk, 2]];

export function rollCatch(place, rand = Math.random) {
  const t = catchTable(place);
  let r = rand() * t.reduce((a, [, w]) => a + w, 0);
  for (const [what, w] of t) {
    if ((r -= w) > 0) continue;
    if (what === 'treasure') { const [id, n] = TREASURE[Math.floor(rand() * TREASURE.length)]; return { id, n, treasure: true }; }
    if (what === 'junk') { const [id, n] = JUNK[Math.floor(rand() * JUNK.length)]; return { id, n, junk: true }; }
    return { id: what, n: 1 };
  }
  return { id: I.silverfin, n: 1 };
}

// Water under the float: how deep it is there.
function depthAt(x, y, z) {
  let d = 0;
  while (d < 8 && world.get(Math.floor(x), Math.floor(y) - d, Math.floor(z)) === B.water) d++;
  return d;
}

// X with a rod in hand: cast, or reel in. Returns true (the press is used up).
export function useRod(k) {
  const P = S.player;
  if (P.fish) { reel(k); return true; }
  const d = lookDir(P);
  const sp = 11;
  P.fish = {
    x: P.x + d[0] * 0.6, y: P.y + EYE - 0.2, z: P.z + d[2] * 0.6,
    vx: d[0] * sp, vy: d[1] * sp + 3.5, vz: d[2] * sp,
    state: 'fly', t: 0, wait: 0, bob: 0,
  };
  R?.doSwing();
  snd.swing(k);
  return true;
}

function reel(k) {
  const P = S.player, f = P.fish;
  P.fish = null;
  R?.doSwing();
  if (!f || f.state !== 'bite') { if (f?.state === 'wait') toast('Too soon: nothing on the line'); return; }
  const c = rollCatch(f.place);
  give(c.id, c.n);
  const name = ITEMS[c.id]?.name || 'something';
  if (c.treasure) { toast(`Sunken treasure! ${c.n > 1 ? c.n + ' × ' : ''}${name}`, '#ffe28a'); k.sound.play('power'); }
  else if (c.junk) toast(`Fished up ${name}`, '#b8c0d0');
  else { toast(`Caught a ${name}!`, '#8ae0ff'); k.sound.play('coin'); }
  S.stats.fish = (S.stats.fish || 0) + (c.junk ? 0 : 1);
  if (wear(P.inv, P.hand)) toast('Your rod broke', '#ff9a8a');
  R?.burst(f.x, f.y, f.z, BLOCKS[B.water].side, 8, 2);
}

// Once a frame: the float flies, lands, waits for a bite.
export function updateFishing(dt, k) {
  const P = S.player, f = P.fish;
  if (!f) return;
  const rod = heldSlot()?.id === I.rod;
  if (!rod || Math.hypot(f.x - P.x, f.z - P.z) > 26 || P.hp <= 0) { P.fish = null; if (rod) toast('The line snapped'); return; }
  f.t += dt;
  if (f.state === 'fly') {
    f.vy -= 20 * dt;
    const n = 4;
    for (let i = 0; i < n; i++) {
      f.x += f.vx * dt / n; f.y += f.vy * dt / n; f.z += f.vz * dt / n;
      const id = world.get(Math.floor(f.x), Math.floor(f.y), Math.floor(f.z));
      if (id === B.water) {
        let y = Math.floor(f.y);
        while (world.get(Math.floor(f.x), y + 1, Math.floor(f.z)) === B.water) y++;
        f.y = y + 0.9; f.state = 'wait';
        const deep = depthAt(f.x, y, f.z) >= 3;
        const night = S.daylight < 0.35;
        const col = column(S.seed, Math.floor(f.x), Math.floor(f.z));
        f.place = { biome: col.biome, kind: col.kind, deep, boat: !!P.riding, night };
        f.wait = (4 + Math.random() * 10) * (P.riding ? 0.7 : 1) * PERK.bite() / biteRate();   // (the fishing skill: pastimes/)
        snd.splash(k);
        R?.burst(f.x, f.y, f.z, BLOCKS[B.water].side, 6, 1.5);
        return;
      }
      if (id > 0 && id !== B.tuft) { f.state = 'ground'; f.vx = f.vy = f.vz = 0; return; }
    }
    if (f.t > 4) P.fish = null;
  } else if (f.state === 'wait') {
    f.bob += dt;
    f.wait -= dt * (1 + wetness() * 0.5);          // fish bite more in the rain
    if (f.wait <= 0) { f.state = 'bite'; f.biteT = BITE_WINDOW * tune('collecting', 'reelTime'); snd.bite(k); toast('A bite! Press X'); R?.burst(f.x, f.y, f.z, BLOCKS[B.water].side, 5, 1.2); }
  } else if (f.state === 'bite') {
    f.biteT -= dt;
    if (f.biteT <= 0) { f.state = 'wait'; f.wait = (3 + Math.random() * 8) / biteRate(); toast('It got away'); }
  }
}

// What the renderer draws: the float and the line back to the rod.
export function fishView() {
  const P = S.player, f = P?.fish;
  if (!f) return null;
  const dip = f.state === 'bite' ? -0.22 : f.state === 'wait' ? Math.sin(f.bob * 3) * 0.03 : 0;
  return { x: f.x, y: f.y + dip, z: f.z };
}
