// Community: shared projects. Now and then a town (a village or bigger, a player's own once it's a village)
// sets its heart on something big: a bridge over the water, a lighthouse, a town hall, a statue in the square, a
// harbour. It goes up on the noticeboard and villagers talk about it; anyone (every player together, playing
// together) brings materials to it (pause menu → Town projects…, or the conversation's "How's the … coming?").
// When everything's in, the town's builders put it up block by block (towns/work.js: a job of the town's own,
// built visibly over a day or so), and once it stands the town gains by it every day: a harbour feeds it, a
// lighthouse and a bridge make it safer, a hall and a statue bring trade. The recipe's community.projects
// sets how often (0 never) and projectSize how much they need. The host's (a guest's gift goes to the host,
// and what didn't fit is sent back).
//
//   tickProjects(dt)                 the host's 'projects' system: proposals, starting the build, each day's gain
//   giveTo(i, group, n, who)         the host takes a gift: how many it used
//   contribute(i, group)             this phone's player gives what they carry of a material

import { S, world, kk, toast } from '../state.js';
import { B, BLOCKS, isLog } from '../defs.js';
import { countItem, removeItem } from '../inventory.js';
import { meKey } from '../talk/store.js';
import { noteBond } from '../talk/bonds.js';
import { TW, hashOf } from '../towns/store.js';
import { lively, livelyTown } from '../towns/places.js';
import { KINDS, planFor } from '../towns/plans.js';
import { startJob, relOps, hooks as workHooks } from '../towns/work.js';
import { tell, boardLines } from '../towns/board.js';
import { PJ, OWN, PROJECT_KINDS, settings, isHost, today, sfx } from './store.js';

// What each kind asks for (by material group, times the recipe's projectSize) and what it gives the town each day
export const PROJECTS = {
  bridge: { need: { wood: 60, logs: 8 }, gain: { rich: 0.04, safe: 0.03 }, water: true, words: 'trade comes easier over the water' },
  lighthouse: { need: { stone: 80, glass: 8, wood: 10 }, gain: { safe: 0.06 }, water: true, words: 'ships and travellers find their way: the town feels safer' },
  hall: { need: { wood: 60, stone: 30 }, gain: { rich: 0.06 }, words: 'a place to meet and trade' },
  statue: { need: { stone: 40 }, gain: { rich: 0.03, safe: 0.02 }, words: 'the town is proud of it' },
  harbour: { need: { wood: 60, logs: 10 }, gain: { food: 0.08 }, water: true, words: 'fishing boats bring in more food' },
};
export const GROUPS = {
  wood: { name: 'planks', ids: () => [B.ashplanks, B.pineplanks, B.birchplanks, B.darkplanks, B.acaciaplanks, B.cherryplanks, B.mangroveplanks].filter((v) => v > 0) },
  logs: { name: 'logs', ids: () => BLOCKS.map((b, id) => (b && isLog(id) ? id : 0)).filter((v) => v > 0) },
  stone: { name: 'stone', ids: () => [B.rubble, B.stone, B.stonebrick, B.cobbles, B.granite, B.sandstone, B.marble].filter((v) => v > 0) },
  glass: { name: 'glass', ids: () => [B.glass] },
};
const countGroup = (inv, g) => GROUPS[g].ids().reduce((n, id) => n + countItem(inv, id), 0);
function takeGroup(inv, g, n) { const paid = {}; for (const id of GROUPS[g].ids()) { const k = Math.min(n, countItem(inv, id)); if (k) { removeItem(inv, id, k); paid[id] = k; } n -= k; } return paid; }
export const stats = { proposed: 0, given: 0, started: 0, built: 0 };
export const projName = (k) => KINDS[k]?.name.replace(/^an? /, '') || k;
export const left = (p, g) => Math.max(0, (p.need[g] || 0) - (p.got[g] || 0));
export const gathered = (p) => { const n = Object.values(p.need).reduce((a, b) => a + b, 0); return n ? Object.keys(p.need).reduce((a, g) => a + Math.min(p.need[g], p.got[g] || 0), 0) / n : 1; };
export function builtShare(p) {
  if (p.st === 'done') return 1;
  if (p.st !== 'build') return 0;
  if (Number.isFinite(p.prog)) return p.prog;                // (a guest: the host's figure)
  const j = TW().jobs.find((x) => x.i === p.job);
  return j?.ops && j.n0 ? 1 - j.ops.length / 5 / j.n0 : 0;
}
export const active = (key) => PJ().list.find((p) => p.tn === key && p.st !== 'done') || null;
// The projects near a player: still to finish first, then the ones built lately
export function projectsNear(x, z, max = 200) {
  const tw = TW().t;
  return PJ().list.filter((p) => tw[p.tn] && Math.hypot(tw[p.tn].x - x, tw[p.tn].z - z) < max && (p.st !== 'done' || today() - p.done < 6))
    .sort((a, b) => (a.st === 'done') - (b.st === 'done') || Math.hypot(tw[a.tn].x - x, tw[a.tn].z - z) - Math.hypot(tw[b.tn].x - x, tw[b.tn].z - z));
}

// ---- proposing: a town picks something it hasn't got, and finds where it goes
const eligible = (e) => (e.t.kind === 'village' && e.t.pop >= 2) || (e.t.kind === 'own' && (OWN().t[e.key]?.lvl || 0) >= 1);
// the nearest bank: a firm column beside water, within 60 of the square: { x, z, y, door } (door: towards the water)
export function bankNear(t) {
  for (let r = 8; r <= 60; r += 2) {
    const n = Math.max(8, Math.round(r * 1.5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = Math.round(t.x + Math.cos(a) * r), z = Math.round(t.z + Math.sin(a) * r);
      const y = topAt(x, z, t.y);
      if (y == null || world.get(x, y, z) === B.water) continue;
      for (const [door, dx, dz] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) {
        let wet = 0;
        for (let k = 2; k <= 6; k++) if (world.get(x + dx * k, y, z + dz * k) === B.water || world.get(x + dx * k, y - 1, z + dz * k) === B.water) wet++;
        if (wet >= 4) return { x, z, y, door };
      }
    }
  }
  return null;
}
function topAt(x, z, y0) {
  for (let y = y0 + 10; y >= y0 - 10; y--) { const id = world.get(x, y, z); if (id < 0) return null; if (id > 0 && (BLOCKS[id]?.solid !== false || id === B.water) && !BLOCKS[id]?.crop) return y; }
  return null;
}
const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function lotFor(kind, e, cb) {
  const t = e.t, K = KINDS[kind];
  if (PROJECTS[kind].water) {
    const b = bankNear(t);
    if (!b) return cb(null);
    const [dx, dz] = DIRS4[b.door];
    if (kind === 'lighthouse') return cb({ x0: b.x - 3, z0: b.z - 3, x1: b.x + 3, z1: b.z + 3, y: b.y, door: (b.door + 2) & 3 });
    // a pier or a bridge: from the bank out
    const n = kind === 'harbour' ? 16 : 24, ex = b.x + dx * (n - 1), ez = b.z + dz * (n - 1);
    return cb({ x0: Math.min(b.x, ex) - (dz ? 1 : 0), z0: Math.min(b.z, ez) - (dx ? 1 : 0), x1: Math.max(b.x, ex) + (dz ? 1 : 0), z1: Math.max(b.z, ez) + (dx ? 1 : 0), y: b.y, door: b.door, from: [b.x, b.z] });
  }
  if (!world?.sim) return cb(null);
  const avoid = [...(e.site?.plan?.lots || []), ...(e.site?.houses || []), ...(e.site?.parts || []), ...t.adds, ...(e.site?.plan?.centre ? [e.site.plan.centre] : [])].map((q) => [q.x0, q.z0, q.x1, q.z1]);
  const Rr = e.site?.r || e.site?.plan?.R || 16;
  world.sim.run('townSite', { x: t.x, z: t.z, y: t.y, w: K.size[0], d: K.size[1], avoid, rmin: kind === 'statue' ? 4 : Math.max(8, Math.round(Rr * 0.4)), rmax: Rr + 30 }, cb);
}
export function needFor(kind) {
  const m = settings().projectSize || 1, out = {};
  for (const [g, n] of Object.entries(PROJECTS[kind].need)) out[g] = Math.max(1, Math.round(n * m));
  return out;
}
const asking = new Set();
export function propose(e, kind = null) {
  const done = new Set(PJ().list.filter((p) => p.tn === e.key).map((p) => p.k));
  let k = kind;
  if (!k) {
    const water = !!bankNear(e.t);
    const kinds = PROJECT_KINDS.filter((x) => !done.has(x) && (!PROJECTS[x].water || water));
    k = kinds[Math.floor(hashOf(e.key, today(), 'pk') * kinds.length)];
  }
  if (!k || asking.has(e.key)) return false;
  asking.add(e.key);
  lotFor(k, e, (L) => {
    asking.delete(e.key);
    if (!L || !S || active(e.key)) return;
    const pj = PJ(), p = { i: pj.n++, tn: e.key, k, need: needFor(k), got: {}, by: {}, st: 'gather', d: today(), done: -1, L };
    pj.list.push(p);
    if (pj.list.length > 30) pj.list.splice(0, pj.list.length - 30);
    stats.proposed++;
    tell(e, 'project', `${e.t.n} wants to build ${KINDS[k].name}, and asks everyone to help`);
  });
  return true;
}

// ---- gifts
export function giveTo(i, g, n, who = meKey()) {
  const p = PJ().list.find((x) => x.i === i);
  if (!p || p.st !== 'gather' || !GROUPS[g] || !(n > 0)) return 0;
  const used = Math.min(left(p, g), Math.floor(n));
  if (!used) return 0;
  p.got[g] = (p.got[g] || 0) + used;
  p.by[who] = (p.by[who] || 0) + used;
  stats.given += used;
  if (gathered(p) >= 1) startBuild(p);
  return used;
}
export const net = { send: null };
// This phone's player gives what they carry of group g (up to what it still needs). The Builder role counts 25% more.
export function contribute(i, g) {
  const p = PJ().list.find((x) => x.i === i), inv = S.player.inv;
  if (!p || p.st !== 'gather') return 'That project has all it needs';
  const have = countGroup(inv, g), want = left(p, g);
  if (!want) return `It has all the ${GROUPS[g].name} it needs`;
  if (!have) return `You have no ${GROUPS[g].name}`;
  const bonus = contribute.bonus?.() || 1, n = Math.min(have, Math.ceil(want / bonus));
  const paid = takeGroup(inv, g, n);
  const worth = Math.min(want, Math.round(n * bonus));
  if (net.send?.(p, g, worth, n, paid)) { sfx.give(kk); return null; }
  giveTo(i, g, worth);
  thank(p, n, g);
  return null;
}
contribute.bonus = null;
export function thank(p, n, g) {
  sfx.give(kk);
  toast(`You gave ${n} ${GROUPS[g].name} to the ${projName(p.k)}`, '#bfe8a0');
  const m = S.mobs.find((x) => x.type === 'villager' && x.village === p.tn);
  if (m) noteBond(m, 'help');
}

// ---- building it
function startBuild(p) {
  p.st = 'build';
  const e = livelyTown(p.tn), t = TW().t[p.tn];
  if (!t) return;
  tell({ key: p.tn, t }, 'project', `Everything's in for ${t.n}'s ${projName(p.k)}: the builders have started`);
  tryStart(p, e);
}
function tryStart(p, e) {
  if (p.job != null || !e || !p.L || !world) return false;
  const t = e.t, [dx, dz] = DIRS4[p.L.door], mx = (p.L.x0 + p.L.x1) >> 1, mz = (p.L.z0 + p.L.z1) >> 1;
  // a bridge starts at the bank (the lot's end away from the water) and runs out until the far bank
  const bx = dx > 0 ? p.L.x0 : dx < 0 ? p.L.x1 : mx, bz = dz > 0 ? p.L.z0 : dz < 0 ? p.L.z1 : mz;
  const L = p.k === 'bridge' ? { x0: bx, z0: bz, x1: bx, z1: bz, y: p.L.y, door: p.L.door } : p.L, kind = p.k;
  const ops = planFor(kind, L, { site: e.site, style: e.site?.style, seed: S.seed, get: (x, y, z) => world.get(x, y, z), to: [bx + dx * 25, bz + dz * 25] });
  if (!ops.length) { p.st = 'done'; p.done = today(); return false; }
  const add = t.adds.length < 24 ? t.adds.push({ k: p.k, x0: p.L.x0, z0: p.L.z0, x1: p.L.x1, z1: p.L.z1, y: p.L.y, door: p.L.door, done: false, prof: '' }) - 1 : undefined;
  const job = { k: p.k, tn: p.tn, w: '', what: `the new ${projName(p.k)}`, ...(add != null ? { add } : {}), ...relOps(ops) };
  if (!startJob(job)) { if (add != null) t.adds.pop(); return false; }
  p.job = job.i;
  stats.started++;
  return true;
}
const prevDone = workHooks.done;
workHooks.done = (j, t) => {
  const p = PJ().list.find((x) => x.job === j.i && x.tn === j.tn && x.st === 'build');
  if (!p) { prevDone?.(j, t); return; }
  p.st = 'done'; p.done = today();
  stats.built++;
  if (t) tell({ key: j.tn, t }, 'projectdone', `${t.n}'s ${projName(p.k)} is finished, built by everyone who helped`);
  celebrate(p);
};
// This phone's player helped with a finished project: an achievement (a guest's: when the host's summary says so)
const cheered = new Set();
export function celebrate(p) {
  if (cheered.has(p.i) || !(p.by[meKey()] > 0)) return;
  cheered.add(p.i);
  const t = TW().t[p.tn];
  toast(`The ${projName(p.k)} in ${t?.n || 'town'} is finished: thank you for helping!`, '#ffe28a');
  sfx.fanfare(kk);
  kk?.achieve?.('project');
  celebrate.hook?.(p);
}

// ---- the host's step
let stepT = 0;
const rolled = new Map();
export function tickProjects(dt) {
  if (!S || !isHost() || (stepT -= dt) > 0) return;
  stepT = 4;
  const set = settings(), day = today(), pj = PJ();
  for (const e of lively(0)) {
    if (!eligible(e)) continue;
    const p = active(e.key);
    if (p) { if (p.st === 'build' && p.job == null) tryStart(p, e); continue; }
    if (set.projects <= 0 || rolled.get(e.key) === day) continue;
    rolled.set(e.key, day);
    const last = pj.list.filter((x) => x.tn === e.key).reduce((d, x) => Math.max(d, x.done), -99);
    if (day - last < 3) continue;
    if (hashOf(e.key, day, 'project') < 0.25 * set.projects) propose(e);
  }
  // a job lost (too much work in hand when it was due): started again; a gain each new day
  for (const p of pj.list) if (p.st === 'build' && p.job != null && !TW().jobs.some((j) => j.i === p.job)) { const t = TW().t[p.tn]; if (t?.adds.some((a) => a.k === p.k && a.done)) { p.st = 'done'; p.done = day; } }
  if (pj.d !== day) {
    if (Number.isFinite(pj.d)) for (const p of pj.list) {
      if (p.st !== 'done') continue;
      const t = TW().t[p.tn];
      if (t) for (const [k, v] of Object.entries(PROJECTS[p.k].gain)) t[k] = Math.min(2, (t[k] || 0) + v);
    }
    pj.d = day;
  }
}

// ---- the noticeboard
boardLines.push((key) => PJ().list.filter((p) => p.tn === key && (p.st !== 'done' || today() - p.done < 8)).map((p) => (p.st === 'gather'
  ? `TOWN PROJECT: ${KINDS[p.k].name}, ${Math.round(gathered(p) * 100)}% of what it needs (${Object.keys(p.need).filter((g) => left(p, g)).map((g) => `${left(p, g)} ${GROUPS[g].name}`).join(', ')} still). Bring it: pause menu → Town projects.`
  : p.st === 'build' ? `Building the ${projName(p.k)}: ${Math.round(builtShare(p) * 100)}% done. Thank you, everyone!` : `The ${projName(p.k)} was finished on day ${p.done + 1}: ${PROJECTS[p.k].words}.`)));

export const projectsDebug = { asking, rolled, cheered, tryStart, startBuild, countGroup, reset: () => { asking.clear(); rolled.clear(); cheered.clear(); stepT = 0; } };
