// Cragmoor: beachcombing and digging. Each in-game day a few shells (collect.js SHELLS, some rare) wash up on
// the sand by the water near the players, now and then a message bottle with them; walk over them to pick them
// up. And a few dig spots (block 122: cracked earth) show in the ground nearby: dig one (a shovel is quickest)
// for an unknown fossil, for a curator or a cartographer to identify (museum.js).
//
// The host puts them out (shells are loose items, like anything dropped; dig spots are blocks), so they work
// for everyone. The day's counts are S.daily (daily.js); the dig spots still in the ground, S.digSpots.
//
// A message bottle (a specimen, dmg BOTTLE) is opened by using it: a treasure map, coins, a rare curio, or
// just a note from someone far away.

import { S, world, T, toast, give, heldSlot } from './state.js';
import { B, I, SEA } from './defs.js';
import { SPECIMEN, SHELLS, SHELL0, BOTTLE, CURIO, RARE_CURIOS } from './collect.js';
import { dropLoose } from './farm.js';
import { takeOne } from './inventory.js';
import { treasureSpot } from './places.js';
import { daily } from './daily.js';
import { saved } from './saved.js';
import { tune } from './tune.js';

// Saved with the world (saved.js): today's dig spots, the last 12
saved('digSpots', { fresh: () => [], clean: (v) => (Array.isArray(v) ? v : []).filter((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)).slice(-12) });

export const SHELLS_A_DAY = 6, DIGS_A_DAY = 3, MAX_DIG_SPOTS = 12;
let scanT = 0;

// Who's about (a dedicated server's host has no player of its own).
const players = () => (T?.dedicated ? [...(S.others || [])] : [S.player, ...(S.others || [])]);

// The host, every few seconds: the day's shells and dig spots, put out near players as land loads.
export function tickShore(dt) {
  if (T?.guest || S.phase !== 'play') return;
  if ((S.shoreWait = (S.shoreWait ?? 20) - dt) > 0) return;     // not the moment a world opens: opening one changes nothing
  if ((scanT -= dt) > 0) return;
  scanT = 3;
  const d = daily();
  const shells = Math.round(SHELLS_A_DAY * tune('collecting', 'shells')), digs = Math.round(DIGS_A_DAY * tune('collecting', 'digs'));   // the world's (recipe.js)
  for (const p of players()) {
    for (let n = 0; n < 40 && d.shells < shells; n++) if (washUp(p, d)) d.shells++;
    for (let n = 0; n < 30 && d.digs < digs; n++) if (digSpot(p)) d.digs++;
  }
}

export function rollShell(rand = Math.random) {
  let r = rand() * SHELLS.reduce((n, s) => n + s.w, 0);
  for (let i = 0; i < SHELLS.length; i++) if ((r -= SHELLS[i].w) <= 0) return SHELL0 + i;
  return SHELL0;
}

// Sand at the water's edge, open above: a shell (or the day's bottle) lands there.
function washUp(p, d) {
  const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 26;
  const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
  const y = world.surface(x, z);
  if (y < SEA - 1 || y > SEA + 2 || world.get(x, y, z) !== B.sand || world.get(x, y + 1, z) !== 0) return false;
  let wet = false;
  for (let dz = -2; dz <= 2 && !wet; dz++) for (let dx = -2; dx <= 2 && !wet; dx++) if (world.get(x + dx, y, z + dz) === B.water || world.get(x + dx, y - 1, z + dz) === B.water) wet = true;
  if (!wet) return false;
  const bottle = !d.bottle && Math.random() < 0.3;
  if (bottle) d.bottle = 1;
  dropLoose(SPECIMEN, x + 0.5, y + 1, z + 0.5, 1, { dmg: bottle ? BOTTLE : rollShell() });
  return true;
}

// The ground a dig spot can be in, and its look (the block's meta): grass, sand, snow.
const GROUND = { [B.turf]: 0, [B.dirt]: 0, [B.sand]: 1, [B.snowturf]: 2 };
const UNDUG = [B.turf, B.sand, B.snowturf];
function digSpot(p) {
  const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 18;
  const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
  const y = world.surface(x, z);
  if (y <= SEA) return false;
  const top = world.get(x, y, z), above = world.get(x, y + 1, z);
  if (GROUND[top] == null || !(above === 0 || above === B.tuft)) return false;
  if (above) world.set(x, y + 1, z, 0, 0);
  world.set(x, y, z, B.digspot, GROUND[top]);
  const spots = (S.digSpots ||= []);
  spots.push([x, y, z]);
  // too many left undug: the oldest grass over again
  while (spots.length > MAX_DIG_SPOTS) {
    const [ox, oy, oz] = spots.shift();
    if (world.get(ox, oy, oz) === B.digspot) world.set(ox, oy, oz, UNDUG[world.getMeta(ox, oy, oz) & 3] ?? B.turf, 0);
  }
  return true;
}
// A dig spot dug up: what's left in the ground (dirt, or sand on a beach).
export const dugGround = (meta) => ((meta & 3) === 1 ? B.sand : B.dirt);

// ---------------------------------------------------------------- message bottles
const NOTES = [
  '“The sea is kinder than it looks. Keep walking the shore.”',
  '“Day forty on the island. Made friends with a gull.”',
  '“If you can read this, you can read. Well done!”',
  '“The fish here are enormous. Nobody believes me.”',
  '“Dear Merrin: home by the spring tide. Keep the lamp lit.”',
  '“Lost my boot in the bog today. Send boots.”',
  '“A beetle with stag’s jaws lives on the tall pines at dusk.”',
  '“Dig where the ground is cracked. Old bones sleep shallow.”',
];
// Using a bottle (X with it in hand). Returns true (the press is used).
export function openBottle(k) {
  const P = S.player, slot = heldSlot();
  if (!slot || slot.id !== SPECIMEN || slot.dmg !== BOTTLE) return false;
  takeOne(P.inv, P.hand);
  const r = Math.random();
  const spot = r < 0.35 ? treasureSpot(P.x, P.z) : null;
  if (spot != null) { give(I.tmap, 1, spot); S.banner = { title: 'A message in a bottle', name: 'A treasure map!', kind: 'Hold it to see where the X is', t: 4.5 }; }
  else if (r < 0.6) { const n = 3 + Math.floor(Math.random() * 6); give(I.coin, n); S.banner = { title: 'A message in a bottle', name: `${n} Moorcoins`, kind: 'Someone’s savings, long lost at sea', t: 4.5 }; }
  else if (r < 0.68) { const c = RARE_CURIOS[Math.floor(Math.random() * RARE_CURIOS.length)]; give(CURIO, 1, c); S.banner = { title: 'A message in a bottle', name: 'Something rolled up inside!', kind: 'A rare curio for your home', t: 4.5 }; }
  else { give(I.coin, 1); S.banner = { title: 'A message in a bottle, and a Moorcoin', name: 'A note inside:', kind: NOTES[Math.floor(Math.random() * NOTES.length)], t: 6 }; }
  S.stats.bottles = (S.stats.bottles || 0) + 1;
  if (k) k.sound.tone({ freq: 520, to: 780, dur: 0.15, type: 'sine', vol: 0.06 });
  toast('You open the bottle', '#c8f0ff');
  return true;
}
