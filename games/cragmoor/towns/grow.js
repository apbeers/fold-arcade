// Living towns: towns that change over the days. Each town is stepped once a game day (stepDay: the same
// sums whether it's near a player or not): food from its fields and fishers against the mouths to feed
// (less in winter), safety (fires, monster raids and bandits lower it; days of peace and guards raise it),
// trade (players buying and selling, help given). A thriving town wants to grow: a new house (settlers
// move in when it's built), a farm when food is short, a tower when it's unsafe, a market stall when trade is
// good; babies are born and grow up. A struggling one declines: a family leaves and their house stands
// empty, and fields go fallow when food runs out; when things pick up, settlers move into the empty houses.
// A town far from every player isn't simulated at all: when someone comes near, it's stepped through the
// days it missed (catchUp: the same steps, so the same town as if someone had watched; bots/cragmoor-towns.mjs).
// What it wants built is planned on the ground (a free lot, found by the simulation worker: sim/jobs.js
// townSite) and built by its builders (work.js) from the era's own buildings (plans.js).
// Settlers also come back to ruined villages and mend them house by house, and found new hamlets beside
// the roads between towns (the recipe's towns.settlers sets how often).
//
//   stepDay(key, t, day)   one day of a town (pure but for the seeded rolls and the event log)
//   catchUp(e)             a lively town brought up to today
//   tickGrow(dt)           the host's 'towns' system: days, plans, settlers, hamlets

import { S, world } from '../state.js';
import { CHUNK } from '../defs.js';
import { sitesNear, roadsNear, placeName } from '../sites.js';
import { genOf } from '../worldgen.js';
import { seasonAt, seasonsOf } from '../climate.js';
import { events } from '../talk/events.js';
import { TW, freshTown, settings, hashOf, today, isHost, addHist, ADDS_MAX } from './store.js';
import { lively, townOf, siteKind } from './places.js';
import { KINDS, planFor } from './plans.js';
import { startJob, relOps, jobsOf, hooks as workHooks } from './work.js';
import { tell } from './board.js';
import { festivalToday } from './life.js';

const c01 = (v) => Math.max(0, Math.min(2, v));
export const stats = { days: 0, caught: 0, planned: 0, noSite: 0, settled: 0, hamlets: 0 };
const CATCH_MAX = 120;              // days a town catches up at most (older than that it's as it was)
const KID_DAYS = 10;                // a child grows up in this many days

// What a town is made of, from its site (counted once and kept)
const facts = new Map();
function factsOf(key, t) {
  let f = facts.get(key);
  if (f) return f;
  const site = key.startsWith('hamlet:') || key.startsWith('own:') ? null : sitesNear(S.seed, Math.floor(t.x / CHUNK), Math.floor(t.z / CHUNK), 0).find((s) => s.key === key) || null;
  const lots = site?.plan?.lots || [];
  f = { site, houses: site?.houses?.length || 0, farms: (site?.parts || []).filter((p) => p.type === 'farm').length + lots.filter((L) => L.kind === 'farm').length,
    fishers: (site?.houses || []).filter((h) => h.prof === 'fisher').length, guards: (site?.houses || []).filter((h) => h.prof === 'guard').length };
  if (facts.size > 100) facts.clear();
  facts.set(key, f);
  return f;
}
const doneOf = (t, k) => t.adds.filter((a) => a.done && a.k === k).length;
export const homesOf = (t, f) => (t.kind === 'ruin' ? t.mend : f.houses) + doneOf(t, 'house');

// One day of a town. The same for a town someone watched and one caught up later.
export function stepDay(key, t, day) {
  const set = settings(), f = factsOf(key, t), roll = (s) => hashOf(key, day, s);
  stats.days++;
  // what happened there that day (the talk's event log)
  let raids = 0, fires = 0, bandits = 0, trades = 0, help = 0;
  for (const ev of events()) {
    if (ev.tn !== key || Math.floor(ev.d) !== day) continue;
    if (ev.k === 'raid') raids++; else if (ev.k === 'fire') fires++; else if (ev.k === 'bandits') bandits++;
    else if (ev.k === 'trade') trades++; else if (ev.k === 'help' || ev.k === 'gift' || ev.k === 'rebuild') help++;
  }
  const s = seasonAt(day, 0.3, seasonsOf(S.recipe)), winter = s?.idx === 3 ? 0.6 : 1;
  const farms = f.farms + doneOf(t, 'farm');
  const prod = (0.5 + farms * 0.3 + f.fishers * 0.25) * winter * (t.fallow ? 0.5 : 1);
  const need = t.pop * 0.07 + t.kids.length * 0.035;
  t.food = c01(t.food + (prod - need) * 0.25);
  t.safe = c01(t.safe + 0.08 + (f.guards + doneOf(t, 'tower') + doneOf(t, 'wall')) * 0.02 - raids * 0.5 - fires * 0.3 - bandits * 0.4);
  t.rich = c01(t.rich + trades * 0.06 + help * 0.1 - 0.03 + (t.rich < 1 ? 0.02 : 0));
  // the market: stock drifts back toward normal; food follows the town's food
  for (const k of Object.keys(t.stock)) t.stock[k] = c01(t.stock[k] + (1 - t.stock[k]) * 0.2);
  t.stock.food = c01((t.stock.food + t.food) / 2);
  for (const k of Object.keys(t.sold)) { t.sold[k] *= 0.7; if (t.sold[k] < 0.5) delete t.sold[k]; }
  if (t.kind === 'own') return;                         // a player's town: its people come and go by community/owntown.js
  const p = (t.food + t.safe + t.rich) / 3;
  const homes = homesOf(t, f);
  if (t.fallow && t.food > 0.9) { t.fallow = 0; addHist(t, 'The fields were sown again', day); }
  // children grow up
  t.kids = t.kids.map((a) => a + 1);
  while (t.kids.length && t.kids[0] >= KID_DAYS) { t.kids.shift(); t.pop++; addHist(t, 'A child of the town grew up', day); if (t.pop > homes && !t.want.includes('house')) t.want.push('house'); }
  if (t.kind === 'ruin' && t.pop === 0) return;
  // growing: babies, new buildings, settlers in empty houses
  if (set.growth > 0 && p > 1 && t.pop >= 2 && t.kids.length < 4 && roll('baby') < 0.08 * set.growth) { t.kids.push(0); addHist(t, 'A baby was born', day); }
  if (set.growth > 0 && p > 1.05 && t.adds.length < ADDS_MAX && !t.want.length && roll('grow') < Math.min(0.8, 0.5 * set.growth * (p - 0.9))) {
    const want = t.food < 0.9 ? 'farm' : t.safe < 0.8 ? 'tower' : t.rich > 1.3 && roll('k') < 0.5 ? 'stall' : roll('k') < 0.15 ? 'pen' : 'house';
    t.want.push(want);
  }
  if (t.gone.length && p > 1.15 && roll('back') < 0.3 * Math.max(0.3, set.settlers)) { t.gone.pop(); t.pop++; addHist(t, 'Settlers moved into an empty house', day); }
  // declining
  if (set.decline > 0 && p < 0.7 && t.pop > 1 && roll('leave') < 0.4 * set.decline * (0.7 - p) / 0.7 + 0.05 * set.decline) {
    const empty = [...Array(Math.max(0, f.houses)).keys()].reverse().find((i) => !t.gone.includes(i));
    if (empty != null) t.gone.push(empty);
    t.pop--;
    addHist(t, t.food < 0.5 ? 'A family left: there wasn\'t enough food' : t.safe < 0.5 ? 'A family left, afraid of the raids' : 'A family moved away', day);
    if (t.food < 0.5 && !t.fallow) { t.fallow = 1; addHist(t, 'Fields went fallow', day); }
  }
}

// A lively town brought up to today (the days nobody was there, the same as if they had been)
export function catchUp(e) {
  const t = e.t, to = today();
  if (!Number.isFinite(t.d)) t.d = to;
  if (t.d < to - CATCH_MAX) t.d = to - CATCH_MAX;
  const before = t.d;
  while (t.d < to) { t.d++; stepDay(e.key, t, t.d); }
  if (to - before > 1) stats.caught++;
}

// ---- what a town wants built, planned on the ground
const asking = new Set();
function planWanted(e) {
  const t = e.t;
  if (!t.want.length || asking.has(e.key) || jobsOf(e.key).some((j) => !j.w) || !world?.sim) return;
  const kind = t.want[0], K = KINDS[kind];
  const avoid = [...(e.site?.plan?.lots || []), ...(e.site?.houses || []), ...(e.site?.parts || []), ...t.adds, ...(e.site?.plan?.centre ? [e.site.plan.centre] : [])].map((b) => [b.x0, b.z0, b.x1, b.z1]);
  const R = e.site?.r || e.site?.plan?.R || 24;
  asking.add(e.key);
  world.sim.run('townSite', { x: t.x, z: t.z, y: t.y, w: K.size[0], d: K.size[1], avoid, rmin: Math.max(8, Math.round(R * 0.5)), rmax: R + 34 }, (L) => {
    asking.delete(e.key);
    if (!S || TW().t[e.key] !== t || t.want[0] !== kind) return;
    if (!L) { stats.noSite++; t.want.shift(); return; }        // nowhere to build: another day
    const prof = profFor(kind, e), ops = planFor(kind, L, { site: e.site, style: e.site?.style, seed: S.seed, prof, get: (x, y, z) => world.get(x, y, z) });
    if (!ops.length) { t.want.shift(); return; }
    const add = t.adds.push({ k: kind, ...L, done: false, prof }) - 1;
    if (startJob({ k: kind, tn: e.key, w: '', add, ...relOps(ops) })) { t.want.shift(); stats.planned++; }
    else t.adds.pop();
  });
}
const profFor = (kind, e) => (kind === 'farm' ? 'farmer' : kind === 'stall' ? 'cook' : kind === 'tower' ? 'guard' : ['farmer', 'smith', 'cook', 'shepherd', 'fisher'][Math.floor(hashOf(e.key, e.t.adds.length) * 5)]);

// ---- settlers: mending a ruin, house by house
function mendRuin(e) {
  const t = e.t, site = e.site;
  if (t.kind !== 'ruin' || !site || jobsOf(e.key).length || t.mend >= site.houses.length) return;
  const i = t.mend, h = site.houses[i];
  const L = { x0: h.x0, z0: h.z0, x1: h.x1, z1: h.z1, y: h.y, door: h.door ?? 0 };
  const ops = site.plan?.lots && h.n != null
    ? planFor('house', site.plan.lots[h.n], { site, lot: site.plan.lots[h.n], seed: S.seed, get: (x, y, z) => world.get(x, y, z) })
    : planFor('house', L, { site: null, style: site.style, seed: S.seed, get: (x, y, z) => world.get(x, y, z) });
  if (!ops.length) { t.mend++; return; }
  startJob({ k: 'mend', what: 'mending a house', tn: e.key, w: '', add: -1 - i, ...relOps(ops) });
}

// ---- the world's settlers: ruins resettled, hamlets founded by the roads
function settleRuins(day) {
  const set = settings();
  if (set.settlers <= 0) return;
  for (const p of [S.player, ...(S.others || [])]) {
    for (const s of sitesNear(S.seed, Math.floor(p.x / CHUNK), Math.floor(p.z / CHUNK), 0)) {
      if (siteKind(s) !== 'ruin' || Math.hypot(s.x - p.x, s.z - p.z) > 400) continue;
      const t = townOf(s.key, s);
      if (t.settled >= 0 || hashOf(s.key, day, 'settle') > 0.06 * set.settlers) continue;
      t.settled = day; t.pop = 2; t.d = day;
      tell({ key: s.key, t }, 'settled', `Settlers came back to ${t.n}`);
      stats.settled++;
    }
  }
}
function foundHamlet(day) {
  const set = settings(), tw = TW();
  if (set.settlers <= 0 || hashOf('hamlet', day) > 0.04 * set.settlers) return;
  if (Object.values(tw.t).filter((t) => t.kind === 'hamlet').length >= 6) return;
  tw.hamletDue = day;
}
function placeHamlet() {
  const tw = TW();
  if (tw.hamletDue == null || asking.has('hamlet') || !world?.sim) return;
  const P = S.player, cx = Math.floor(P.x / CHUNK), cz = Math.floor(P.z / CHUNK);
  for (const [a, b] of roadsNear(S.seed, cx, cz)) {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 150) continue;
    // the middle of the road, beside it
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, mx = Math.round((a.x + b.x) / 2 - uz * 14), mz = Math.round((a.z + b.z) / 2 + ux * 14);
    if (Math.hypot(mx - P.x, mz - P.z) > 60 || world.get(mx, 64, mz) < 0) continue;
    if (Object.values(tw.t).some((t) => Math.hypot(t.x - mx, t.z - mz) < 80)) continue;
    asking.add('hamlet');
    world.sim.run('townSite', { x: mx, z: mz, y: Math.round(P.y), w: 7, d: 7, avoid: [], rmin: 0, rmax: 18 }, (lot) => {
      asking.delete('hamlet');
      if (!lot || !S) return;
      const key = `hamlet:${lot.x0},${lot.z0}`, era = genOf(S.seed)?.v >= 4 ? (a.era || b.era || '') : '';
      const t = tw.t[key] = freshTown({ n: placeName(S.seed, 'village', lot.x0, lot.z0) || 'Newstead', x: (lot.x0 + lot.x1) >> 1, y: lot.y, z: (lot.z0 + lot.z1) >> 1, era, kind: 'hamlet', d: today(), pop: 0 });
      t.want = ['house', 'farm', 'well', 'house'];
      delete tw.hamletDue;
      tell({ key, t }, 'settled', `Settlers founded ${t.n} by the road`);
      stats.hamlets++;
    });
    return;
  }
}

// A finished job: a new house gets its family, a mended one in a ruin too
workHooks.done = (j, t) => {
  if (!t) return;
  const e = { key: j.tn, t };
  if (j.k === 'mend') { t.mend++; t.pop = Math.max(t.pop, t.mend); tell(e, 'mended', `Settlers mended a house in ${t.n}`); return; }
  if (j.w) return;                                      // a commission: deals.js
  const name = KINDS[j.k]?.name || 'something new';
  if (j.k === 'house') { t.pop += t.kind === 'hamlet' && t.pop === 0 ? 2 : 1; tell(e, 'grew', `${t.n} built ${name}, and a new family moved in`); }
  else tell(e, 'grew', `${t.n} built ${name}`);
};

let stepT = 0;
export function tickGrow(dt) {
  if (!S || !isHost() || (stepT -= dt) > 0) return;
  stepT = 2;
  const tw = TW(), day = today();
  if (tw.d < day) {                                      // a new day for the world's settlers
    for (let d = Math.max(tw.d + 1, day - 3); d <= day; d++) { settleRuins(d); foundHamlet(d); }
    tw.d = day;
    const fest = festivalToday(day);
    if (fest && settings().festivals) for (const e of lively(0)) if (e.t.pop > 1) addHist(e.t, `The town held ${fest}`, day);
  }
  for (const e of lively(0)) {
    catchUp(e);
    if (settings().growth > 0 || e.t.kind === 'hamlet') planWanted(e);
    mendRuin(e);
  }
  placeHamlet();
}
export const growDebug = { facts, asking, factsOf, settleRuins, foundHamlet, placeHamlet };
