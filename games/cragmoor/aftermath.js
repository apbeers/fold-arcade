// Cragmoor: what stays changed in the world after a story's ending (the Moor Chronicle's choice at the keep
// of Emberhold, its `siege.ends` choice). The host does it, near players, as the ground loads:
//
//   - quiet (The Long Quiet): the day after, and every year on that day (a 28-day year), villages hold a
//     harvest festival: lantern posts go up round the well (they stay), a festival trader and a visiting
//     monk come to the square for the day.
//   - relight (The Relighting): buried cities' broken pillars stand again with their lamps lit, and lamps
//     on posts ring the streets, as each city loads; a crystal trader keeps a stall by the fountain.
//   - crown (The Crown Mended): Emberhold's red banners turn the Crown's blue as they load, and its people
//     keep the place as a town: a quartermaster and a steward trade in the courtyard (the Regent is a story
//     character, stories/moor.js).
//
// Saved with the world (S.aftermath): which ending was carried out, its day, the villages with lanterns,
// the cities relit, the banners done.

import { S, world, T, R, toast } from './state.js';
import { B, BLOCKS, CHUNK, GLOW, CARVING } from './defs.js';
import { spawnMob } from './mobs.js';
import { sitesNear } from './sites.js';
import { emberholdNear, emberholdPlan } from './emberhold.js';
import { PROF_COLOR } from './villagers.js';
import { ST, storyData } from './story.js';
import { saved } from './saved.js';
import { BANNER } from './siege.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const freshAftermath = () => ({ done: null, day: 0, lanterns: {}, relit: {}, banners: false });
saved('aftermath', { fresh: freshAftermath, clean: (v) => { const o = obj(v); return { ...freshAftermath(), ...o, done: typeof o.done === 'string' ? o.done : null, day: Number.isFinite(o.day) ? o.day : 0, lanterns: obj(o.lanterns), relit: obj(o.relit), banners: !!o.banners }; } });
const AM = () => (S.aftermath ||= freshAftermath());

// The ending chosen in this world, or null.
export function endingOf() {
  const data = storyData(), id = data?.siege?.ends;
  if (!id) return null;
  return ST().flags[data.choices?.[id]?.flag || id] || null;
}
export const festivalDay = () => { const a = AM(); return a.done === 'quiet' && S.day > a.day && (S.day - a.day) % 28 === 1; };

let tickT = 0;
export function tickAftermath(dt) {
  if (!S || !world || T?.guest || (tickT -= dt) > 0) return;
  tickT = 2;
  const end = endingOf(), a = AM();
  if (!end) return;
  if (a.done !== end) settle(end);
  const players = [S.player, ...(S.others || [])].filter((p) => !T?.dedicated || p !== S.player);
  if (end === 'quiet') festival(players);
  if (end === 'relight') relight(players);
  if (end === 'crown') crown(players);
}

// The moment the ending is chosen: what becomes of the Regent and the beast in the keep.
function settle(end) {
  const a = AM(), e = emberholdPlan(S.seed);
  a.done = end; a.day = S.day || 0;
  const beast = S.mobs.find((m) => m.type === 'youngmaw'), regent = S.mobs.find((m) => m.type === 'regent');
  if (beast) R?.burst(beast.x, beast.y + 1, beast.z, BLOCKS[end === 'relight' ? B.glowcap : B.stone].side, 40, 3);
  S.mobs = S.mobs.filter((m) => m !== beast && m !== regent);      // slain or sleeping; led away or forgiven
  if (e && end !== 'relight') for (const [x, y, z] of e.seal) if (world.get(x, y, z) === 0) world.set(x, y, z, B.carving, CARVING.moon);
  toast(end === 'quiet' ? 'The song is sung. The young Cragmaw sinks back into the deep, and the seal closes.'
    : end === 'relight' ? 'The young Cragmaw falls. Far below, a light comes on in Deephollow.'
      : 'The Regent kneels by the beast and hums the old song. It lies down, and sleeps.', '#ffe28a');
}

// ---------------------------------------------------------------- The Long Quiet: the harvest festival
function festival(players) {
  const a = AM(), on = festivalDay();
  for (const p of players) for (const s of sitesNear(S.seed, Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK), 0)) {
    if (s.kind !== 'village' || s.variant === 'ruined' || Math.hypot(s.x - p.x, s.z - p.z) > 90) continue;
    if (!a.lanterns[s.key] && on && lanterns(s)) a.lanterns[s.key] = 1;
    const here = S.mobs.filter((m) => m.village === s.key && m.house <= -10);
    if (!on) { if (here.length) S.mobs = S.mobs.filter((m) => !here.includes(m)); continue; }
    if (!here.some((m) => m.prof === 'festival')) visitor(s, 'festival', -10, 'Posy Underhill', [3, 2]);
    if (!here.some((m) => m.prof === 'monk')) visitor(s, 'monk', -11, 'Brother Calloway', [-3, 2]);
  }
}
// Lantern posts round the village well: on open ground, eight of them. False until its ground is loaded.
function lanterns(s) {
  const spots = [];
  for (let i = 0; i < 8; i++) {
    const x = Math.round(s.x + Math.cos(i * Math.PI / 4) * 6), z = Math.round(s.z + Math.sin(i * Math.PI / 4) * 6);
    if (world.get(x, s.y, z) < 0) return false;
    spots.push([x, z]);
  }
  for (const [x, z] of spots) {
    for (let y = s.y + 4; y >= s.y - 3; y--) {
      if (!world.isSolid(x, y - 1, z) || world.get(x, y - 1, z) === B.water) continue;
      if (world.get(x, y, z) === 0 && world.get(x, y + 1, z) === 0 && world.get(x, y + 2, z) === 0) { world.set(x, y, z, B.fence); world.set(x, y + 1, z, B.lantern); }
      break;
    }
  }
  return true;
}
function visitor(s, prof, house, name, [dx, dz], y = null) {
  const x = Math.floor(s.x) + dx, z = Math.floor(s.z) + dz;
  const at = stand(x, y ?? s.y, z);
  if (!at) return null;
  const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
  Object.assign(m, { village: s.key, house, prof, color: PROF_COLOR[prof] ?? 1, home: at, square: [at[0] + 0.5, at[2] + 0.5], roam: 6, name });
  S.mobs.push(m);
  return m;
}
function stand(x, y, z) {
  if (world.get(x, y, z) < 0) return null;
  for (let dy = 0; dy <= 5; dy++) for (const yy of [y + dy, y - dy]) if (world.get(x, yy, z) === 0 && world.get(x, yy + 1, z) === 0 && world.isSolid(x, yy - 1, z)) return [x, yy, z];
  return null;
}

// ---------------------------------------------------------------- The Relighting: Deephollow's lamps
function relight(players) {
  const a = AM();
  for (const p of players) for (const s of sitesNear(S.seed, Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK), 0)) {
    if (s.kind !== 'city' || Math.hypot(s.x - p.x, s.z - p.z) > 100) continue;
    if (!a.relit[s.key] && relightCity(s)) { a.relit[s.key] = 1; if (Math.hypot(s.x - p.x, s.z - p.z) < 60) toast('The old lamps of Deephollow are burning again', '#ffe28a'); }
    if (a.relit[s.key] && !S.mobs.some((m) => m.village === s.key && m.prof === 'crystal')) visitor(s, 'crystal', -12, 'Quill Ambergast', [3, -3], s.floor + 1);
  }
}
// Every pillar along the streets stands to its lamp again, and lamps on posts ring the round street.
// False until the whole city is loaded.
export function relightCity(s) {
  const X = s.x, Z = s.z, y0 = s.floor;
  for (const [dx, dz] of [[-21, -21], [21, -21], [-21, 21], [21, 21]]) if (world.get(X + dx, y0, Z + dz) < 0) return false;
  const soft = (id) => id === 0 || id === B.rubble || id === B.mossrubble || id === B.glowcap;
  for (let t = -20; t <= 20; t += 5) for (const o of [-3, 3]) for (const [px, pz] of [[X + t, Z + o], [X + o, Z + t]]) {
    if (Math.abs(t) < 7 || !world.isSolid(px, y0, pz) || world.get(px, y0 + 4, pz) === B.glowcap) continue;
    for (let y = y0 + 1; y <= y0 + 3; y++) if (soft(world.get(px, y, pz))) world.set(px, y, pz, B.stonebrick);
    if (world.get(px, y0 + 4, pz) === 0) world.set(px, y0 + 4, pz, B.glowcap, GLOW.lamp);
    if (world.get(px, y0 + 1, pz + 1) === B.rubble) world.set(px, y0 + 1, pz + 1, 0);
  }
  for (let i = 0; i < 16; i++) {
    const x = Math.round(X + Math.cos(i * Math.PI / 8) * 12.5), z = Math.round(Z + Math.sin(i * Math.PI / 8) * 12.5);
    if (world.get(x, y0 + 1, z) === 0 && world.get(x, y0 + 2, z) === 0 && world.isSolid(x, y0, z)) { world.set(x, y0 + 1, z, B.stonebrick); world.set(x, y0 + 2, z, B.glowcap, GLOW.lamp); }
  }
  return true;
}

// ---------------------------------------------------------------- The Crown Mended: Emberhold at peace
const TOWNSFOLK = [['quartermaster', 'Sergeant Brask'], ['steward', 'Steward Linnet'], ['quartermaster', 'Corporal Fenn'], ['steward', 'Old Haskett']];
function crown(players) {
  const a = AM();
  const e = players.map((p) => emberholdNear(S.seed, p.x, p.z, 110)).find(Boolean);
  if (!e) return;
  if (!a.banners) {
    let left = 0;
    for (const [x, y, z] of e.banners) {
      const id = world.get(x, y, z);
      if (id < 0) { left++; continue; }
      if (id === BANNER.regent) world.set(x, y, z, BANNER.crown);
    }
    if (!left) a.banners = true;
  }
  const site = { key: e.key, x: e.x, z: e.z, y: e.y };
  TOWNSFOLK.forEach(([prof, name], i) => {
    if (S.mobs.some((m) => m.village === e.key && m.house === -20 - i)) return;
    const [tx, ty, tz] = e.traders[i];
    visitor({ ...site, x: tx, z: tz }, prof, -20 - i, name, [0, 0], ty);
  });
}

export const aftermathDebug = { AM, endingOf, festivalDay, relightCity, settle, tick: () => { tickT = 0; tickAftermath(0); } };
