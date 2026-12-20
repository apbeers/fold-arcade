// Cragmoor: Seasons. Spring, summer, autumn and winter come round on the Cragmoor year (by default 7 days each,
// 28 days a year: daily.js YEAR), or as the world's recipe says (recipe.js seasons: on, length, a season that
// never changes, the one a world begins in, how slowly crops grow in winter; climate.js does the sums).
//
//   - Broadleaf trees turn red, orange and gold in autumn and stand bare in winter; pines and the other
//     evergreens stay green. That's only their look (render.js, a mark in the mesh: mesh.js MARK), so nothing is
//     rebuilt and the leaves stay blocks. Leaves drift down from trees near you in autumn.
//   - Snow: where it's cold (winter in the temperate lands, all year in the cold ones, never in the deserts)
//     grass and leaves go white on top, snow settles on the ground (and on evergreens, never on bare branches) as Snow Layers while it snows (and a little
//     through the winter), and still water near players freezes to ice. In the warmth they melt and thaw again.
//     The host does that, a few blocks a second around each player (guests get the blocks like any change).
//   - Flowers are brighter in spring, grass goes golden in autumn; crops grow fastest in summer and slowest in
//     winter (cropSeason).
//   - The weather's mix goes by the season (weather.js, climate.js), and the HUD's time line says the season;
//     a toast when it changes.

import { S, world, R, toast, T } from './state.js';
import { B, OPAQUE, SOLID, DECIDUOUS, isLeaves } from './defs.js';
import { saved } from './saved.js';
import { skiesOf } from './weather/sky.js';
import { seasonNow, climateHere, localClimate, windNow, fxLevel } from './weather.js';
import { seasonsOf, leafLook, snowCover, cropSeason as cropOf, formAt, SEASON_TOASTS, LOOK } from './climate.js';

// Saved with the world: the snow layers and ice the weather made (so only those melt and thaw, never the
// snow and ice the land was made with), as "x,y,z" keys.
const keys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).filter((k) => /^-?\d+,\d+,-?\d+$/.test(k)).slice(0, MAX).map((k) => [k, 1])) : {});
const MAX = 6000;
saved('snowed', { fresh: () => ({}), clean: (v) => keys(v) });
saved('frozen', { fresh: () => ({}), clean: (v) => keys(v) });

const Z = { ice: [], lastIdx: null, leafT: 0, groundT: 0, view: { fresh: 0, autumn: 0, bare: 0, snow: 0 }, viewT: 0 };

// The season's name for the HUD ('' in a world without seasons).
export function seasonLabel() { const s = seasonNow(); return s ? s.name : ''; }
// How fast crops grow now (game.js tickGrowers), by the season where the host is.
export function cropSeason() {
  const c = localClimate();
  return cropOf(seasonNow(), c || { cls: 'temperate' }, seasonsOf(S.recipe));
}

// What render.js needs (uSeason): eased, so walking from a snowy pass into a green valley fades.
export function seasonView() { return { season: Z.view }; }

// Every phone: the season's look where you are, a toast when it turns, leaves falling in autumn.
export function updateSeasonFx(dt, k) {
  const s = seasonNow(), c = localClimate();
  if (!c) return;
  const idx = s ? s.idx : -1;
  if (Z.world !== S.worldId) { Z.world = S.worldId; Z.lastIdx = null; }     // another world: no toast for its season
  if (Z.lastIdx != null && idx !== Z.lastIdx && idx >= 0 && S.phase === 'play') toast(SEASON_TOASTS[idx], ['#c8f0a0', '#ffe28a', '#ffb070', '#dfe8f2'][idx]);
  Z.lastIdx = idx;
  const leaf = leafLook(s, c);
  const want = { ...leaf, snow: snowCover(c.temp) };
  const e = Math.min(1, dt / 4), V = Z.view;
  for (const key of ['fresh', 'autumn', 'bare', 'snow']) V[key] += (want[key] - V[key]) * (Z.viewT ? e : 1);
  Z.viewT = 1;
  // leaves drifting down near you in autumn
  const fx = fxLevel();
  if (R && world && fx && V.autumn > 0.3 && V.bare < 0.9 && S.phase === 'play' && (Z.leafT -= dt) <= 0) {
    Z.leafT = 0.12 / fx;
    const P = S.player;
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(P.x + (Math.random() - 0.5) * 20), z = Math.floor(P.z + (Math.random() - 0.5) * 20), y = Math.floor(P.y + 2 + Math.random() * 8);
      const id = world.get(x, y, z);
      if (!DECIDUOUS.has(id) || world.get(x, y - 1, z) !== 0) continue;
      const h = Math.random();
      R.leaf(x + Math.random(), y - 0.05, z + Math.random(), h < 0.34 ? [0.85, 0.25, 0.1] : h < 0.68 ? [0.95, 0.5, 0.12] : [0.92, 0.74, 0.2], windNow());
      break;
    }
  }
}

// The host: snow settles while it snows (and a little through a cold winter), melts in the warmth; still water
// freezes in the cold and thaws again. Around each player, a few blocks every half second.
export function tickSeasons(dt) {
  if ((Z.groundT -= dt) > 0 || !world) return;
  Z.groundT = 0.5;
  const at = T?.dedicated ? (S.others || []).filter((f) => !f.dead) : [S.player, ...(T?.active ? (S.others || []).filter((f) => !f.dead) : [])];
  for (const p of at.slice(0, 8)) groundAround(p);
}
const sky = (x, y, z) => world.light(x, y, z).sky >= 15;
// Land (not water or ice) within 3 blocks: ponds freeze right over, lakes and the sea only round their shores.
// In deep winter (skies.water on: weather/sky.js) lakes freeze right across, walkable: land within 9 blocks.
function shore(x, y, z, r = 3) {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const b = world.get(x + dx, y, z + dz); if (b > 0 && b !== B.water && b !== B.ice) return true; }
  return false;
}
const reachOf = (temp) => (temp <= -6 && skiesOf(S.recipe).water !== false ? 9 : 3);
function groundAround(p) {
  const c = climateHere(p.x, p.z, p.y), s = seasonNow();
  const w = S.weather, kind = w?.kind || 'clear', amt = w?.amt || 0;
  const form = formAt(kind, c.temp, c);
  const snowing = amt > 0.3 && LOOK[form]?.form === 'snow' && c.temp <= 0;
  const S2 = (S.snowed ||= {}), F = (S.frozen ||= {});
  // snow settles
  const tries = c.temp <= 0 ? (snowing ? 4 : s?.idx === 3 || c.cls === 'cold' ? 1 : 0) : 0;
  for (let i = 0; i < tries && Object.keys(S2).length < MAX; i++) {
    const x = Math.floor(p.x + (Math.random() - 0.5) * 48), z = Math.floor(p.z + (Math.random() - 0.5) * 48);
    const y = world.surface(x, z);
    if (y <= 0) continue;
    const b = world.get(x, y, z);
    if (!(OPAQUE[b] || (isLeaves(b) && !DECIDUOUS.has(b))) || !SOLID[b] || b === B.ice || world.get(x, y + 1, z) !== 0 || !sky(x, y + 1, z)) continue;
    if (world.set(x, y + 1, z, B.snowlayer, 0)) S2[`${x},${y + 1},${z}`] = 1;
  }
  // and melts
  if (c.temp >= 1.5) melt(S2, B.snowlayer, 0, 6, p);
  // still water freezes from its edges in (never the open sea far from shore), and thaws
  if (c.temp <= -1 && !(LOOK[form]?.form === 'rain')) {
    const reach = reachOf(c.temp);
    for (let i = 0; i < 4 && Object.keys(F).length < MAX; i++) {
      const x = Math.floor(p.x + (Math.random() - 0.5) * 40), z = Math.floor(p.z + (Math.random() - 0.5) * 40);
      const y = world.surface(x, z);
      if (y <= 0 || world.get(x, y, z) !== B.water || world.getMeta(x, y, z) !== 0 || world.get(x, y + 1, z) !== 0 || !sky(x, y + 1, z)) continue;
      let edge = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = world.get(x + dx, y, z + dz); if (n > 0 && n !== B.water) { edge = true; break; } }
      if (edge && shore(x, y, z, reach) && world.set(x, y, z, B.ice, 0)) { F[`${x},${y},${z}`] = 1; Z.ice.push([x, y, z]); }
    }
    // the ice creeps on from where it formed, a few blocks a tick
    for (let n = 0; n < 2 && Z.ice.length; n++) {
      const [x, y, z] = Z.ice.shift();
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ax = x + dx, az = z + dz;
        if (Object.keys(F).length >= MAX || world.get(ax, y, az) !== B.water || world.getMeta(ax, y, az) !== 0 || world.get(ax, y + 1, az) !== 0 || !shore(ax, y, az, reach)) continue;
        if (world.set(ax, y, az, B.ice, 0)) { F[`${ax},${y},${az}`] = 1; if (Z.ice.length < 64) Z.ice.push([ax, y, az]); }
      }
    }
  } else if (c.temp >= 2) { Z.ice.length = 0; melt(F, B.ice, B.water, 6, p); }
}
// Up to n of the keys near p (loaded) go from `from` back to `to`; keys whose block was changed meanwhile are forgotten.
function melt(list, from, to, n, p) {
  let done = 0;
  for (const key of Object.keys(list)) {
    const [x, y, z] = key.split(',').map(Number);
    if (Math.abs(x - p.x) > 64 || Math.abs(z - p.z) > 64) continue;
    const id = world.get(x, y, z);
    if (id < 0) continue;
    delete list[key];
    if (id === from) world.set(x, y, z, to, 0);
    if (++done >= n) break;
  }
}

// The bots and screenshots: the season's look at once (no easing).
export function settleSeasonView() { Z.viewT = 0; }
// The bots: the snow and ice the weather made.
export const groundState = () => ({ snowed: Object.keys(S.snowed || {}).length, frozen: Object.keys(S.frozen || {}).length });
