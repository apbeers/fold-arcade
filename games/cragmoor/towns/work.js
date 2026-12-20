// Living towns: the builders. Each lively town has work in hand: what you asked a villager to build, what
// the town is adding as it grows, settlers mending a ruin (jobs in S.towns.jobs, plans.js's lists of blocks),
// and the blocks broken in its buildings (damage.js). By day the town's builders (a few of its own people,
// fewer on a slow phone) take the next block, fetch materials from the square when their arms are empty,
// walk there and put it up, hammer swinging (one block at a time: never all at once). How fast is a credit
// of work earned by the hour of daylight, the same whether anyone watches: a town nobody was near catches
// up when someone comes back (what would have been built meanwhile goes up at once, a few dozen blocks a
// frame), so a far town costs nothing. A block only goes where there's air, a plant or bare ground (or, for
// a repair, fire, ash or charred wood): never over anyone's building.
//
//   startJob(job)        a new job (plans' ops relative to job.o); false when there's too much work in hand
//   tickWork(dt)         the host's 'townWork' system
//   jobsOf(key)          a town's jobs in hand

import { S, world, kk, R, dayLength } from '../state.js';
import { B, BLOCKS } from '../defs.js';
import { tier, left } from '../sched.js';
import { snd } from '../sounds.js';
import { plantGrower } from '../farm.js';
import { isNatural } from '../sim/jobs.js';
import { TW, JOBS_MAX, settings, now, setBlock, isHost } from './store.js';
import { lively } from './places.js';
import { mendable, repairsOf } from './damage.js';
import { ecoOn } from '../eco.js';

export const RATE = 0.5;                       // blocks a second, a builder, by day
const BUILDERS = { low: 1, mid: 2, high: 3 };
const REACH = 4.5;                             // a builder puts a block up from this far
const CATCH = 40;                              // blocks a frame when a town catches up
export const stats = { placed: 0, skipped: 0, caught: 0, done: 0, ms: 0 };
export const hooks = { done: null };           // (job, town) when a job is finished (grow.js, deals.js)

export const jobsOf = (key) => TW().jobs.filter((j) => j.tn === key && j.ops);
export function startJob(job) {
  const tw = TW();
  if (tw.jobs.length >= JOBS_MAX) return false;
  job.i = tw.n++;
  job.d ??= now();
  job.n0 = job.ops ? job.ops.length / 5 : 0;
  tw.jobs.push(job);
  return true;
}
// Absolute ops (x, y, z, id, meta, ...) to a job's relative ones
export function relOps(ops) {
  const o = [ops[0], ops[1], ops[2]], out = [];
  for (let i = 0; i < ops.length; i += 5) out.push(ops[i] - o[0], ops[i + 1] - o[1], ops[i + 2] - o[2], ops[i + 3], ops[i + 4]);
  return { o, ops: out };
}

// May a builder put id where cur is? (job: a planned building may clear bare ground too)
export function mayPlace(cur, id, job) {
  if (cur < 0) return false;
  if (mendable(cur)) return true;
  if (job && (isNatural(cur) || cur === B.water || cur === B.farmland)) return true;
  return false;
}

const daylight = () => (S.daylight ?? 1) >= 0.35;
// The next block of a town's work: its jobs first (what a player asked for, then the oldest), then repairs
function nextOp(e, cache) {
  const jobs = TW().jobs;
  for (const j of jobs.some((x) => x.w && x.tn === e.key && x.ops?.length) ? jobs.filter((x) => x.w) : jobs) {   // what a player asked for first
    if (j.tn !== e.key || !j.ops?.length) continue;
    const [dx, dy, dz, id, meta] = j.ops;
    return { x: j.o[0] + dx, y: j.o[1] + dy, z: j.o[2] + dz, id, meta, job: j, cost: j.w ? 1 : 1 / Math.max(0.25, settings().growth || 1) };
  }
  const rep = cache.rep;
  if (rep?.length && settings().repair > 0) { const [x, y, z, id, meta] = rep[0]; return { x, y, z, id, meta, job: null, cost: 1 / settings().repair }; }
  return null;
}
function popOp(op, cache) {
  if (op.job) { op.job.ops.splice(0, 5); if (!op.job.ops.length) finish(op.job); }
  else cache.rep.shift();
}
// Put it up (or skip it: someone's block is there now, or it's done)
function place(op, cache) {
  const cur = world.get(op.x, op.y, op.z);
  if (cur < 0) {                                         // not loaded: to the back of the queue
    if (op.job) { op.job.ops.push(...op.job.ops.splice(0, 5)); } else cache.rep.push(cache.rep.shift());
    return false;
  }
  if (cur === op.id || !mayPlace(cur, op.id, op.job)) { stats.skipped++; popOp(op, cache); return false; }
  setBlock(world, op.x, op.y, op.z, op.id, op.meta);
  if (op.id > 0 && BLOCKS[op.id]?.crop) plantGrower(op.x, op.y, op.z);
  if (!op.job) { const t = cache.e.t; delete t.dmg[`${op.x},${op.y},${op.z}`]; cache.mended = (cache.mended || 0) + 1; }
  stats.placed++;
  popOp(op, cache);
  return true;
}
function finish(j) {
  const tw = TW();
  tw.jobs = tw.jobs.filter((x) => x !== j);
  stats.done++;
  const t = tw.t[j.tn];
  if (t && Number.isFinite(j.add) && t.adds[j.add]) t.adds[j.add].done = true;
  hooks.done?.(j, t);
}

// ---- builders: a few of the town's own people, by day
const caches = new Map();
function buildersOf(e) {
  const want = BUILDERS[tier()] || 2;
  const have = S.mobs.filter((m) => m.work?.tn === e.key && m.hp > 0);
  if (have.length >= want) return have;
  for (const m of S.mobs) {
    if (have.length >= want) break;
    if (m.type !== 'villager' || m.village !== e.key || m.work || m.child || m.hp <= 0 || !m.home || m.trading > 0 || m.walkWith || m.chore) continue;
    if (['story', 'survivor', 'curator', 'traveller', 'hermit', 'sailor', 'guard'].includes(m.prof)) continue;
    m.work = { tn: e.key, carry: 0, t: 0, op: null };
    have.push(m);
  }
  return have;
}
export function releaseBuilders(key) { for (const m of S.mobs) if (m.work && (!key || m.work.tn === key)) { delete m.work; m.life = null; } }

export function tickWork(dt) {
  if (!S || !isHost() || !world) return;
  const set = settings(), list = lively(dt);
  const day = daylight();
  for (const e of list) {
    const t = e.t;
    let c = caches.get(e.key);
    if (!c || c.e.t !== t) { c = { e, repT: 0, rep: null }; caches.set(e.key, c); }
    c.e = e;
    if ((c.repT -= dt) <= 0) { c.repT = 2; c.rep = set.repair > 0 ? repairsOf(t, (x, y, z) => world.get(x, y, z)) : []; }
    // the town's work credit: daylight hours since it was last near anyone (its catch-up), then this step's
    const nowD = now();
    if (!Number.isFinite(t.lt) || t.lt > nowD) t.lt = nowD;
    const gap = nowD - t.lt;
    if (gap > 0.02) { t.credit += gap * dayLength() * 0.5 * RATE * (BUILDERS.mid); stats.caught++; }
    else if (day) t.credit += dt * RATE * BUILDERS.mid;       // the same on every phone (a slow one has fewer builders, each busier)
    t.lt = nowD;
    let op = nextOp(e, c);
    if (!op) { t.credit = Math.min(t.credit, 4); for (const m of S.mobs) if (m.work?.tn === e.key) { delete m.work; m.life = null; } continue; }
    // catching up: what would have gone up meanwhile goes up at once (a few dozen a frame)
    let n = 0;
    while (op && t.credit >= 8 + op.cost && n < CATCH && left() > -2) { t.credit -= op.cost; place(op, c); n++; op = nextOp(e, c); }
    if (!op || !day) { if (!day) releaseBuilders(e.key); continue; }
    // battery saver (eco.js): no builders walking about; what they'd put up goes up as it's earned (the summary)
    if (ecoOn()) { releaseBuilders(e.key); if (t.credit >= op.cost) { t.credit -= op.cost; place(op, c); } continue; }
    const crew = buildersOf(e);
    if (!crew.length) { if (t.credit >= op.cost) { t.credit -= op.cost; place(op, c); } continue; }   // nobody about: it goes up all the same
    for (const m of crew) builderStep(m, e, c, dt);
  }
  for (const key of [...caches.keys()]) if (!list.some((e) => e.key === key)) { caches.delete(key); releaseBuilders(key); }
}

// One builder: fetch materials at the square when empty-handed, walk to the next block, put it up
function builderStep(m, e, c, dt) {
  const w = m.work, t = e.t;
  w.t += dt;
  if (w.carry <= 0) {
    const sx = t.x + 0.5, sz = t.z + 0.5, d = Math.hypot(m.x - sx, m.z - sz);
    m.life = { x: sx, z: sz, near: 3, fast: false, stay: true };
    if (d < 4 || w.t > 20) { if ((w.fetch = (w.fetch || 0) + dt) > 1.5) { w.carry = 6; w.fetch = 0; w.t = 0; } }
    return;
  }
  const op = nextOp(e, c);
  if (!op) return;
  m.life = { x: op.x + 0.5, y: op.y, z: op.z + 0.5, near: 2.2, stay: true };
  const d = Math.hypot(m.x - op.x - 0.5, m.z - op.z - 0.5), dy = Math.abs(m.y - op.y);
  if (t.credit < op.cost) return;
  if ((d < REACH && dy < 5) || w.t > 8) {                   // close enough, or stuck: up it goes
    t.credit -= op.cost;
    m.yaw = Math.atan2(op.x + 0.5 - m.x, op.z + 0.5 - m.z);
    if (place(op, c)) {
      m.swingT = 0.3; w.carry--;
      if (kk && Math.hypot(S.player.x - op.x, S.player.z - op.z) < 24) { snd.place(kk); if (op.id > 0) R?.burst(op.x + 0.5, op.y + 0.5, op.z + 0.5, BLOCKS[op.id]?.side ?? 0, 4); }
    }
    w.t = 0;
  }
}
export const workDebug = { caches, nextOp: (e) => nextOp(e, caches.get(e.key) || { rep: [] }), place };
