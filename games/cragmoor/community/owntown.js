// Community: your own town. Use a Town Charter on the ground (crafted at a workbench: a feather, planks and 5
// Moorcoins) and that spot becomes the square of a new town of yours, named as you like. It's a living town
// like any other (towns/: S.towns.t[key], kind 'own': its noticeboard, history, builders, villagers' days,
// market), but its people come from elsewhere: when you build homes (a bed under a roof) and jobs (a forge,
// a cooking pot, a barrel, a hay bale, a workbench, or eight tilled soil for a farmer) inside it, villagers
// from nearby towns move in, one at a time, faster when the town is a happy place. Happiness is five needs,
// worked out from the blocks round the square every few seconds (a scan in slices, never all at once):
// food (fields and the town's own food), safety (fences, walls and quiet nights), light, decoration
// (furniture, flowers, carpets, paintings) and jobs. Grow it: hamlet (4 homes) → village (8: the town
// takes on shared projects and builds farms and wells of its own) → town (16: festivals, and your
// townsfolk's trade brings you a purse of coins each day). The host's; a guest's claim, name and upgrade
// go to the host (sync.js) and come back in its summary.
//
//   claimTown(x, y, z, name, who)   the host founds a town; null and why when it can't be there
//   useCharter(hit)                 a 'use' hook: the charter in hand, on the ground
//   tickOwn(dt)                     the host's 'ownTowns' system: scans, people moving in, residents about
//   upgradeTown(key, who)           hamlet → village → town (if it's ready and the founder pays)

import { S, world, kk, toast, dayLength } from '../state.js';
import { B, I, BLOCKS, BED0, CHUNK } from '../defs.js';
import { removeItem, countItem, addItem } from '../inventory.js';
import { sitesNear, placeName } from '../sites.js';
import { spawnMob } from '../mobs.js';
import { PROF_COLOR, villagerName, PROF_NAMES } from '../villagers.js';
import { limits, left } from '../sched.js';
import { meKey, playerName } from '../talk/store.js';
import { TW, freshTown, addHist } from '../towns/store.js';
import { tell } from '../towns/board.js';
import { lively } from '../towns/places.js';
import { OWN, NEEDS, cleanOwnTown, settings, isHost, today, sfx } from './store.js';

export const R = 24;                            // a town's blocks: this far round its square
export const LEVELS = [
  { name: 'Hamlet', cap: 4, cost: 0, res: 0, happy: 0 },
  { name: 'Village', cap: 8, cost: 20, res: 4, happy: 0.5, unlocks: 'shared projects, and the town builds farms, wells and lamps of its own' },
  { name: 'Town', cap: 16, cost: 60, res: 8, happy: 0.65, unlocks: 'festivals, and a purse of coins from your townsfolk\'s trade each day' },
];
export const NEED_NAMES = { food: 'Food', safety: 'Safety', light: 'Light', decor: 'Decoration', jobs: 'Jobs' };
// What makes a job, and whose: a block, or (farmers) tilled soil, 8 a farmer
export const JOB_BLOCKS = { [B.forge]: 'smith', [B.pot]: 'cook', [B.barrel]: 'fisher', [B.hay]: 'shepherd', [B.workbench]: 'decorator' };
const DECOR = new Set([116, 117, 118, 119, 120, B.redbloom, B.goldbloom].filter((v) => v > 0));
export const stats = { scans: 0, cols: 0, moved: 0, founded: 0, spawned: 0 };

export const ownOf = (key) => OWN().t[key] || null;
export const ownTowns = () => Object.keys(OWN().t).filter((k) => TW().t[k]).map((key) => ({ key, t: TW().t[key], o: OWN().t[key] }));
export function ownNear(x, z, max = R + 16) {
  let best = null, bd = max;
  for (const e of ownTowns()) { const d = Math.hypot(e.t.x - x, e.t.z - z); if (d < bd) { bd = d; best = e; } }
  return best;
}
export const happiness = (o) => NEEDS.reduce((s, k) => s + (o.need[k] || 0), 0) / NEEDS.length;
export const capOf = (o) => LEVELS[o.lvl].cap;

// ---- founding
export function whyNotHere(x, z, who = meKey()) {
  if (!settings().charters) return 'This world doesn\'t allow new towns';
  if (Object.values(OWN().t).filter((o) => o.by === who).length >= 2) return 'You already have two towns';
  for (const t of Object.values(TW().t)) if (Math.hypot(t.x - x, t.z - z) < 90) return `Too close to ${t.n}`;
  for (const s of sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 0)) if (s.kind === 'village' && Math.hypot(s.x - x, s.z - z) < 90) return `Too close to ${s.name || 'a town'}`;
  return null;
}
export function claimTown(x, y, z, name, who = meKey()) {
  if (!isHost()) return { why: 'only the host' };
  const why = whyNotHere(x, z, who);
  if (why) return { why };
  const key = `own:${Math.round(x)},${Math.round(z)}`;
  const n = String(name || '').trim().slice(0, 24) || placeName(S.seed, 'village', Math.round(x), Math.round(z)) || 'Newhope';
  const t = TW().t[key] = freshTown({ n, x, y, z, era: '', kind: 'own', d: today(), pop: 0 });
  t.lt = NaN;
  OWN().t[key] = cleanOwnTown({ by: who, at: today() });
  addHist(t, `${playerName(who) === 'you' ? 'A traveller' : playerName(who)} founded ${n} with a town charter`, today());
  tell({ key, t }, 'founded', `${who === 'me' && !S.others?.length ? 'A traveller' : playerName(who)} founded ${n}`);
  stats.founded++;
  lively(0, true);
  return { key, t };
}
export function renameTown(key, name, who = meKey()) {
  const t = TW().t[key], o = ownOf(key), n = String(name || '').trim().slice(0, 24);
  if (!t || !o || !n || o.by !== who) return false;
  addHist(t, `${t.n} was renamed ${n}`, today());
  t.n = n;
  return true;
}
// A guest's actions go to the host (sync.js sets this): false when we're the host and it's done here
export const net = { send: null };

// The charter in hand, on the ground: name it, and it's founded
export function useCharter(hit) {
  const P = S.player, slot = P.inv[P.hand];
  if (!hit || slot?.id !== I.charter) return false;
  const y = hit.y, why = whyNotHere(hit.x, hit.z);
  if (why) { toast(why, '#ff9a8a'); return true; }
  const found = (name) => {
    if (countItem(P.inv, I.charter) < 1) return;
    if (net.send?.('claim', { x: hit.x, y, z: hit.z, name })) { removeItem(P.inv, I.charter, 1); toast(`Founding ${name || 'your town'}…`, '#bfe8a0'); return; }
    const r = claimTown(hit.x, y, hit.z, name);
    if (r.why) { toast(r.why, '#ff9a8a'); return; }
    removeItem(P.inv, I.charter, 1);
    founded(r.t);
  };
  const ask = kk?.online?.ui?.askName;
  const dflt = placeName(S.seed, 'village', hit.x, hit.z) || 'Newhope';
  if (ask && !useCharter.noAsk) ask({ title: 'Name your town', value: dflt, help: 'This spot becomes its square. Build homes (a bed under a roof) and jobs, and villagers will move in.', button: 'Found it', placeholder: 'Town name' }).then((v) => { if (v != null) found(String(v).trim() || dflt); }).catch(() => {});
  else found(dflt);
  return true;
}
useCharter.noAsk = false;
export function founded(t) {
  toast(`You founded ${t.n}! Build homes and jobs round its square`, '#ffe28a');
  sfx.fanfare(kk);
  kk?.achieve?.('founder');
}

export function upgradeTown(key, who = meKey(), pay = true) {
  const o = ownOf(key), t = TW().t[key];
  if (!o || !t) return 'no such town';
  const next = LEVELS[o.lvl + 1];
  if (!next) return 'it\'s as big as it gets';
  if (o.r.length < next.res) return `${next.name}: ${next.res} people must live here first`;
  if (happiness(o) < next.happy) return `${next.name}: the town must be happier (${Math.round(next.happy * 100)}%)`;
  if (pay) {
    if (countItem(S.player.inv, I.coin) < next.cost) return `${next.name}: ${next.cost} Moorcoins to pay the charter's fee`;
    if (net.send?.('upgrade', { key })) { removeItem(S.player.inv, I.coin, next.cost); return null; }
    removeItem(S.player.inv, I.coin, next.cost);
  }
  if (!isHost()) return 'only the host';
  o.lvl++;
  tell({ key, t }, 'founded', `${t.n} became a ${next.name.toLowerCase()}`);
  if (o.by === meKey()) { toast(`${t.n} is a ${next.name.toLowerCase()} now!`, '#ffe28a'); sfx.fanfare(kk); if (o.lvl >= 2) kk?.achieve?.('mayor'); }
  return null;
}

// ---- the scan: what's round the square (a few dozen columns a step, under the frame's budget)
const scans = new Map();
function freshScan(e) { return { key: e.key, i: 0, beds: [], jobs: [], farm: 0, crops: 0, lights: 0, decor: 0, walls: 0 }; }
function scanStep(e, n) {
  let s = scans.get(e.key);
  if (!s) { s = freshScan(e); scans.set(e.key, s); }
  const t = e.t, side = R * 2 + 1, total = side * side;
  for (let c = 0; c < n && s.i < total; c++, s.i++) {
    const x = t.x - R + (s.i % side), z = t.z - R + Math.floor(s.i / side);
    stats.cols++;
    for (let y = t.y - 6; y <= t.y + 16; y++) {
      const id = world.get(x, y, z);
      if (id <= 0) { if (id < 0) break; continue; }
      if (id >= BED0 && id < BED0 + 12) { if (roofed(x, y, z)) s.beds.push([x, y, z]); continue; }
      const job = JOB_BLOCKS[id];
      if (job) s.jobs.push(job);
      if (id === B.farmland) s.farm++;
      else if (BLOCKS[id]?.crop) s.crops++;
      if (BLOCKS[id]?.light > 0) s.lights++;
      if (DECOR.has(id) || BLOCKS[id]?.shape === 'carpet') s.decor++;
      if (id === B.fence || id === B.gate) s.walls++;
    }
  }
  if (s.i < total) return null;
  scans.delete(e.key);
  return s;
}
function roofed(x, y, z) { for (let k = 2; k <= 7; k++) { const id = world.get(x, y + k, z); if (id > 0 && BLOCKS[id]?.solid !== false && BLOCKS[id]?.shape !== 'torch') return true; } return false; }
const c01 = (v) => Math.max(0, Math.min(1, v));
// The scan's counts into the town's homes, jobs and needs
export function applyScan(e, o, s) {
  stats.scans++;
  const jobs = {};
  for (const j of s.jobs) jobs[j] = (jobs[j] || 0) + 1;
  if (s.farm >= 8) jobs.farmer = Math.floor(s.farm / 8);
  o.jobs = jobs; o.homes = s.beds.length; o.beds = s.beds;
  const res = o.r.length, t = e.t, nJobs = Object.values(jobs).reduce((a, b) => a + b, 0);
  o.need = {
    food: c01(0.5 * Math.min(1, (s.farm + s.crops) / (res * 4 + 4)) + 0.5 * Math.min(1, t.food / 1.2)),
    safety: c01(0.5 * Math.min(1, t.safe / 1.2) + 0.5 * Math.min(1, s.walls / (12 + res * 4))),
    light: c01(s.lights / (2 + o.homes * 2)),
    decor: c01(s.decor / (3 + res * 3)),
    jobs: res ? c01(nJobs / res) : nJobs ? 1 : 0,
  };
  // residents keep their beds while they're there; one whose bed is gone takes a free one
  const free = s.beds.filter((b) => !o.r.some((r) => r.bed && r.bed.join() === b.join()));
  for (const r of o.r) if (!r.bed || !s.beds.some((b) => b.join() === r.bed.join())) r.bed = free.shift() || null;
  t.pop = o.r.length;
}
export const freeHomes = (o) => (o.beds || []).filter((b) => !o.r.some((r) => r.bed && r.bed.join() === b.join())).length;
export function freeJob(o) {
  for (const [p, n] of Object.entries(o.jobs || {})) if (o.r.filter((r) => r.p === p).length < n) return p;
  return null;
}

// ---- someone moves in: from the nearest town that has people
export function moveIn(e, o) {
  const prof = freeJob(o), bed = (o.beds || []).find((b) => !o.r.some((r) => r.bed && r.bed.join() === b.join()));
  if (!prof || !bed || o.r.length >= capOf(o)) return null;
  const t = e.t, h = 1000 + (o.from % 900);
  const src = sitesNear(S.seed, Math.floor(t.x / CHUNK), Math.floor(t.z / CHUNK), 8).filter((s) => s.kind === 'village' && !s.variant)
    .sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0] || null;
  const from = src ? (TW().t[src.key]?.n || src.name || 'a town nearby') : 'the road';
  const n = villagerName({ key: `${e.key}#${o.from}`, era: src?.era || '', people: src?.people }, o.from);
  const r = { n, p: prof, h, from, d: today(), bed };
  o.r.push(r); o.from++; t.pop = o.r.length;
  const st = src && TW().t[src.key];
  if (st && st.pop > 2) { st.pop--; addHist(st, `${n} left for ${t.n}`, today()); }
  tell(e, 'movedin', `${n} the ${(PROF_NAMES[prof] || prof).toLowerCase()} moved to ${t.n} from ${from}`);
  stats.moved++;
  if (o.by === meKey()) toast(`${n} the ${(PROF_NAMES[prof] || prof).toLowerCase()} moved into ${t.n}!`, '#bfe8a0');
  return r;
}

// ---- residents about: a villager for each, near a player (like a town's own people)
const nearAny = (x, z, d) => [S.player, ...(S.others || [])].some((p) => !p.dead && Math.hypot(p.x - x, p.z - z) < d);
function standAt(x, y, z) {
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) for (let yy = y + 1; yy >= y - 1; yy--) if (world.get(x + a, yy, z + b) === 0 && world.get(x + a, yy + 1, z + b) === 0 && world.isSolid(x + a, yy - 1, z + b)) return [x + a, yy, z + b];
  return null;
}
function people(e, o) {
  const t = e.t, cap = limits().villagers;
  let count = S.mobs.filter((m) => m.village === e.key).length;
  for (const r of o.r) {
    if (count >= cap) break;
    if (S.mobs.some((m) => m.village === e.key && m.house === r.h)) continue;
    const at = (r.bed && standAt(...r.bed)) || standAt(t.x, t.y + 1, t.z);
    if (!at || !nearAny(at[0], at[2], 44) || world.get(at[0], at[1], at[2]) < 0) continue;
    const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
    Object.assign(m, { village: e.key, house: r.h, prof: r.p, color: PROF_COLOR[r.p] ?? 6, home: at, square: [t.x + 0.5, t.z + 0.5], name: r.n });
    S.mobs.push(m); count++; stats.spawned++;
  }
  // someone who moved out (or never lived here): gone
  S.mobs = S.mobs.filter((m) => m.village !== e.key || o.r.some((r) => r.h === m.house));
}

// ---- the host's step
const waits = new Map();
let stepT = 0, lastDay = -1;
export function tickOwn(dt) {
  if (!S || !isHost() || !world) return;
  const list = lively(0).filter((e) => e.t.kind === 'own' && OWN().t[e.key]);
  for (const e of list) {
    const o = OWN().t[e.key];
    // scan a few columns a step (fewer when the frame's spent)
    const s = scanStep(e, left() > 1 ? 60 : 12);
    if (s) applyScan(e, o, s);
    // moving in: waits a quarter day, sooner when happy (the recipe's community.movers sets the pace)
    const mv = settings().movers;
    if (mv > 0 && o.beds && freeHomes(o) && freeJob(o) && o.r.length < capOf(o)) {
      const w = (waits.get(e.key) || 0) + dt * mv * (0.5 + happiness(o));
      if (w >= dayLength() / 4) { waits.set(e.key, 0); moveIn(e, o); } else waits.set(e.key, w);
    }
  }
  if ((stepT -= dt) > 0) return;
  stepT = 3;
  for (const e of list) people(e, OWN().t[e.key]);
  // a new day: a village wants a farm, a well or a lamp now and then; a town's purse
  if (today() !== lastDay) {
    const first = lastDay < 0;
    lastDay = today();
    if (!first) for (const { key, t, o } of ownTowns()) {
      if (o.lvl >= 1 && !t.want.length && t.adds.length < 8) t.want.push(['farm', 'well', 'lamp', 'garden'][(today() + key.length) % 4]);
      if (o.lvl >= 2 && o.paid < today() && o.r.length) {
        o.paid = today();
        if (o.by === meKey()) { const n = o.r.length; addItem(S.player.inv, I.coin, n); toast(`${t.n}'s trade brought you ${n} Moorcoin${n === 1 ? '' : 's'}`, '#ffe28a'); }
      }
    }
  }
}
export const ownDebug = { scans, waits, scanStep, applyScan, freshScan, reset: () => { scans.clear(); waits.clear(); stepT = 0; lastDay = -1; } };
