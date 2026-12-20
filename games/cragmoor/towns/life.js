// Living towns: villagers' days. A villager of a lively town has a day to live: up at dawn, to work (farmers
// harvest what's ripe and plant it again, smiths at the forge with sparks flying, fishers down by the water,
// shopkeepers at their doors and stalls, shepherds by the pens, guards walking their rounds and going for
// anything that threatens the town), home for a midday meal, back to work, then the tavern or the square of
// an evening, and home to their own bed at night. On a rest day the faithful go to the temple of a morning;
// when it rains most shelter at home; on the first day of each season the town holds its festival in the
// square. Children play together and follow each other about. A villager who likes you waves as you pass.
// Each villager's plan is made every couple of seconds, a few each step (never all at once), and only in the
// towns near a player; it's a goal for the creatures' own walking (mobs.js villagerGoal: m.life), so a world
// whose recipe turns this off (towns.life 0) has villagers as they always were.
//
//   tickLife(dt)     the host's 'townLife' system
//   plan(m, e)       a villager's goal now (and what they do when they get there)

import { S, world, kk, R } from '../state.js';
import { B, BLOCKS, BED0, ITEMS } from '../defs.js';
import { MOBS } from '../mobs.js';
import { wetness } from '../weather.js';
import { seasonAt, seasonsOf } from '../climate.js';
import { plantGrower } from '../farm.js';
import { bondOf } from '../talk/bonds.js';
import { bark } from '../talk/barks.js';
import { settings, setBlock, isHost, hashOf, today } from './store.js';
import { lively, livelyTown } from './places.js';
import { ecoOn } from '../eco.js';

const THINK = 2;                // seconds between a villager's plans
const PER_STEP = 6;             // plans made a step at most
export const stats = { plans: 0, harvests: 0, sparks: 0, waves: 0, fights: 0 };
let cursor = 0;

// ---- where things are in a town (worked out once a town comes near, kept while it's lively)
const spots = new Map();
function spotsOf(e) {
  let s = spots.get(e.key);
  if (s && s.adds === e.t.adds.length) return s;
  const site = e.site, lots = site?.plan?.lots || [];
  const box = (p) => ({ x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, y: p.y ?? e.t.y });
  const kind = (k) => lots.filter((L) => L.kind === k).map(box);
  s = {
    adds: e.t.adds.length,
    farms: [...(site?.parts || []).filter((p) => p.type === 'farm').map(box), ...kind('farm'), ...e.t.adds.filter((a) => a.done && a.k === 'farm').map(box)],
    pens: [...(site?.parts || []).filter((p) => p.type === 'pen').map(box), ...kind('pen'), ...e.t.adds.filter((a) => a.done && a.k === 'pen').map(box)],
    temple: kind('temple')[0] || null, tavern: kind('tavern')[0] || null, market: kind('market')[0] || e.t.adds.find((a) => a.done && a.k === 'stall') || null,
    docks: (site?.plan?.docks || []).map(box).concat((site?.boats || []).map(([x, y, z]) => ({ x0: Math.floor(x) - 1, z0: Math.floor(z) - 1, x1: Math.floor(x) + 1, z1: Math.floor(z) + 1, y }))),
    centre: site?.plan?.centre ? box(site.plan.centre) : { x0: e.t.x - 3, z0: e.t.z - 3, x1: e.t.x + 3, z1: e.t.z + 3, y: e.t.y },
    houses: site?.houses || [],
  };
  if (spots.size > 40) spots.clear();
  spots.set(e.key, s);
  return s;
}
const mid = (b) => [(b.x0 + b.x1) / 2 + 0.5, (b.z0 + b.z1) / 2 + 0.5];
const pickIn = (b, m, salt) => { const h = hashOf(m.id, salt, Math.floor(S.time * 40)); const w = b.x1 - b.x0 + 1, d = b.z1 - b.z0 + 1; return [b.x0 + Math.floor(h * w), b.z0 + Math.floor((h * 977 % 1) * d)]; };

// A villager's own bed: found once in their house (a bed block), else home's floor
function bedOf(m, s) {
  if (m.bed !== undefined) return m.bed;
  m.bed = null;
  const h = s.houses[m.house];
  if (!h || !m.home) return null;
  for (let y = h.y; y <= h.y + 8 && !m.bed; y++) for (let x = h.x0; x <= h.x1 && !m.bed; x++) for (let z = h.z0; z <= h.z1 && !m.bed; z++) {
    const id = world.get(x, y, z);
    if (id >= BED0 && id < BED0 + 12) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!m.bed && world.get(x + a, y, z + b) === 0 && world.get(x + a, y + 1, z + b) === 0) m.bed = [x + a, y, z + b];
  }
  return m.bed;
}
function forgeOf(m, s) {
  if (m.forge !== undefined) return m.forge;
  m.forge = null;
  const h = s.houses[m.house];
  if (!h) return null;
  for (let y = h.y; y <= h.y + 6 && !m.forge; y++) for (let x = h.x0 - 3; x <= h.x1 + 3 && !m.forge; x++) for (let z = h.z0 - 3; z <= h.z1 + 3 && !m.forge; z++) if (world.get(x, y, z) === B.forge) m.forge = [x, y, z];
  return m.forge;
}

// The festival of the season (its first day), or null
export function festivalToday(day = today()) {
  const cfg = seasonsOf(S.recipe);
  const s = seasonAt(day, 0.3, cfg);
  if (!s) return day % 7 === 6 ? 'Market Fair' : null;
  const len = cfg.length || 7;
  if (!cfg.fixed && Math.floor(s.t * len) !== 0) return null;
  if (cfg.fixed && day % 7 !== 6) return null;
  return ['the Blossom Fair', 'Midsummer', 'the Harvest Festival', 'Lantern Night'][s.idx];
}
const restDay = () => today() % 7 === 6;

const FIGHTERS = new Set(['guard', 'quartermaster']);
// What a villager wants now: a goal for mobs.js (null: as before: wander near the square)
export function plan(m, e) {
  const set = settings(), s = spotsOf(e), t = S.time || 0;
  const night = (S.daylight ?? 1) < 0.35 || S.bellT?.[m.village] > 0;
  const home = m.home ? { x: m.home[0] + 0.5, y: m.home[1], z: m.home[2] + 0.5, near: 0.8, stay: true } : null;
  m.doing = '';
  // guards: rounds about the square, day and night, and a fight when something comes
  if (FIGHTERS.has(m.prof) || m.guarding) {
    const foe = threat(m, m.guarding ? 14 : 18);
    if (foe) { m.foe = foe; m.angry = 6; stats.fights++; m.doing = 'fighting'; return null; }
    if (m.guarding) { const g = m.guarding; m.doing = 'on guard'; return { x: g[0] + 0.5, z: g[2] + 0.5, near: 2, stay: true }; }
    const [cx, cz] = mid(s.centre), k = Math.floor((S.time * 60 + m.id) % 6), a = k / 6 * Math.PI * 2;
    m.doing = 'on patrol';
    return { x: cx + Math.cos(a) * 14, z: cz + Math.sin(a) * 14, near: 2 };
  }
  if (night) { const b = bedOf(m, s); m.doing = 'asleep'; return b ? { x: b[0] + 0.5, y: b[1], z: b[2] + 0.5, near: 0.6, stay: true } : home; }
  if (wetness() > 0.35 && set.life >= 1) { m.doing = 'sheltering from the rain'; return home; }
  if (m.child) return play(m, e, s);
  const fest = set.festivals && set.life >= 1 && t > 0.36 && festivalToday();
  if (fest) {
    const [cx, cz] = mid(s.centre);
    m.doing = `at ${fest}`;
    if (hashOf(m.id, Math.floor(S.time * 200)) < 0.25) { m.pose = 'cheer'; m.poseT = 1.5; }
    return { x: cx + (hashOf(m.id, 'fx') - 0.5) * 8, z: cz + (hashOf(m.id, 'fz') - 0.5) * 8, near: 1.5, stay: true };
  }
  if (restDay() && s.temple && t < 0.12) { const [x, z] = mid(s.temple); m.doing = 'at worship'; return { x, z, near: 3, stay: true }; }
  if (t >= 0.2 && t < 0.25) { m.doing = 'home for a meal'; return s.tavern && hashOf(m.id, today()) < 0.3 ? { x: mid(s.tavern)[0], z: mid(s.tavern)[1], near: 3, stay: true } : home; }
  if (t >= 0.42) {                                    // evening: the tavern, or the square, to talk
    const b = s.tavern || s.market || s.centre, [x, z] = mid(b);
    m.doing = s.tavern ? 'at the tavern' : 'talking in the square';
    return { x: x + (hashOf(m.id, 'ex') - 0.5) * 6, z: z + (hashOf(m.id, 'ez') - 0.5) * 6, near: 1.5, stay: true };
  }
  if (set.life < 1) return null;
  return work(m, e, s);
}
function work(m, e, s) {
  const p = m.prof;
  if (p === 'farmer' && s.farms.length && !e.t.fallow) {
    const f = s.farms[m.house % s.farms.length];
    const at = m.lifeAt && inBox(f, m.lifeAt) ? m.lifeAt : pickIn(f, m, 'farm');
    m.lifeAt = at; m.doing = 'working the fields';
    return { x: at[0] + 0.5, z: at[1] + 0.5, near: 1.2, stay: true, act: 'farm', at: [at[0], f.y, at[1]] };
  }
  if (p === 'smith') { const f = forgeOf(m, s); if (f) { m.doing = 'at the forge'; return { x: f[0] + 0.5, z: f[2] + 0.5, near: 1.8, stay: true, act: 'forge', at: f }; } }
  if ((p === 'fisher' || p === 'sailor') && s.docks.length) { const [x, z] = mid(s.docks[m.house % s.docks.length]); m.doing = 'fishing'; return { x, z, near: 2, stay: true, act: 'fish' }; }
  if (p === 'shepherd' && s.pens.length) { const [x, z] = mid(s.pens[m.house % s.pens.length]); m.doing = 'minding the animals'; return { x, z, near: 3, stay: true }; }
  if (['cook', 'decorator', 'baker', 'merchant', 'tailor'].includes(p) || m.shop) {
    if (s.market && hashOf(m.id, today()) < 0.5) { const [x, z] = mid(s.market); m.doing = 'selling at the market'; return { x, z, near: 3, stay: true }; }
    const f = frontOf(s.houses[m.house]);
    if (f) { m.doing = 'minding the shop'; return { x: f[0] + 0.5, z: f[1] + 0.5, near: 1.2, stay: true }; }
  }
  // everyone else: busy about their own house, or out in the square, turn and turn about
  const f = frontOf(s.houses[m.house]);
  if (f && hashOf(m.id, today(), Math.floor(S.time * 8)) < 0.55) { m.doing = 'busy about the house'; return { x: f[0] + 0.5 + (hashOf(m.id, 'hx') - 0.5) * 3, z: f[1] + 0.5 + (hashOf(m.id, 'hz') - 0.5) * 3, near: 1.5, stay: true }; }
  return null;
}
// The ground just outside a house's door (era lots say; classic houses face their path)
function frontOf(h) {
  if (!h) return null;
  if (h.doorAt) return h.doorAt;
  if (h.door == null || h.x0 == null) return null;
  const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][h.door] || [0, 1];
  const mx = (h.x0 + h.x1) >> 1, mz = (h.z0 + h.z1) >> 1;
  return [dx ? (dx > 0 ? h.x1 + 1 : h.x0 - 1) : mx, dz ? (dz > 0 ? h.z1 + 1 : h.z0 - 1) : mz];
}
const inBox = (b, [x, z]) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
// Children: after each other, round the square
function play(m, e, s) {
  m.doing = 'playing';
  const other = S.mobs.find((o) => o !== m && o.child && o.village === m.village && o.id < m.id);
  if (other) return { x: other.x, z: other.z, near: 1.6, fast: true };
  const [cx, cz] = mid(s.centre), a = (S.time * 300 + m.id) % (Math.PI * 2);
  return { x: cx + Math.cos(a) * 6, z: cz + Math.sin(a) * 6, near: 1, fast: true };
}
// Something a guard should go for: a monster near them (a bandit too), or near the player
export function threat(m, r) {
  let best = null, bd = r * r;
  for (const o of S.mobs) {
    if (!MOBS[o.type]?.hostile || o.hp <= 0 || MOBS[o.type].boss) continue;
    const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

// ---- what they do when they're there
function act(m, g, dt) {
  if (!g?.act) return;
  const d = Math.hypot(g.x - m.x, g.z - m.z);
  if (d > g.near + 1) return;
  m.actT = (m.actT || 0) - dt;
  if (m.actT > 0) return;
  if (g.act === 'farm') {
    m.actT = 2.5;
    const [x, y, z] = g.at;
    for (let yy = y; yy <= y + 2; yy++) {
      const id = world.get(x, yy, z), b = BLOCKS[id];
      if (b?.crop && b.crop.next == null) {                       // ripe: harvest and plant it again
        const seed = BLOCKS.findIndex((q) => q?.key === b.key.replace(/\d+$/, '0'));
        if (seed > 0) { setBlock(world, x, yy, z, seed); plantGrower(x, yy, z); m.swingT = 0.3; stats.harvests++; harvested(m); R?.burst(x + 0.5, yy + 0.4, z + 0.5, b.side ?? 0, 5); }
        break;
      }
      if (id === B.farmland && world.get(x, yy + 1, z) === 0) { setBlock(world, x, yy + 1, z, (x + z) & 1 ? B.grain0 : B.root0); plantGrower(x, yy + 1, z); m.swingT = 0.3; break; }
    }
    m.lifeAt = null;                                              // the next row
  } else if (g.act === 'forge') {
    m.actT = 1.2; m.swingT = 0.3; stats.sparks++;
    if (R && Math.hypot(S.player.x - m.x, S.player.z - m.z) < 20) R.burst(g.at[0] + 0.5, g.at[1] + 1.1, g.at[2] + 0.5, BLOCKS[B.lantern]?.side ?? 0, 4, 2);
    if (kk && Math.hypot(S.player.x - m.x, S.player.z - m.z) < 10) kk.sound.tone({ freq: 1800, to: 1300, dur: 0.05, type: 'square', vol: 0.02 });
  } else if (g.act === 'fish') {
    m.actT = 6;
    if (hashOf(m.id, Math.floor(S.time * 500)) < 0.2) { bark(m, 'A bite!'); hooks.fish?.(m); }
  }
}
export const hooks = { harvest: null, fish: null };
function harvested(m) { hooks.harvest?.(m); }

// Small social moments: neighbours idle side by side turn to talk; a friend waves as you pass
function social(m, dt) {
  if (m.poseT > 0 && (m.poseT -= dt) <= 0) { m.pose = null; m.poseT = 0; }
  const P = S.player;
  if (!m.child && !m.pose && Math.hypot(P.x - m.x, P.z - m.z) < 8 && (m.waveT || 0) < S.day + S.time) {
    const f = bondOf(m).f;
    if (f >= 3) { m.pose = 'wave'; m.poseT = 1.6; m.yaw = Math.atan2(P.x - m.x, P.z - m.z); m.waveT = S.day + S.time + 0.08; stats.waves++; }
  }
  if (m.life?.stay && Math.hypot(m.vx, m.vz) < 0.2) {
    const o = S.mobs.find((x) => x !== m && x.type === 'villager' && x.village === m.village && !x.child && Math.abs(x.x - m.x) < 2.5 && Math.abs(x.z - m.z) < 2.5 && Math.hypot(x.vx, x.vz) < 0.2);
    if (o) m.yaw = Math.atan2(o.x - m.x, o.z - m.z);
  }
}

export function tickLife(dt) {
  if (!S || !isHost()) return;
  const on = settings().life > 0;
  const vs = S.mobs.filter((m) => m.type === 'villager' && m.village && m.home && !['story', 'survivor', 'hermit', 'curator'].includes(m.prof));
  // off in the recipe, or battery saver (eco.js): villagers keep no daily rounds (they wander as before towns lived)
  if (!on || ecoOn()) { for (const m of vs) if (m.life && !m.work) m.life = null; return; }
  lively(0);
  let n = 0;
  for (let i = 0; i < vs.length; i++) {
    const m = vs[(cursor + i) % vs.length];
    social(m, dt);
    if (m.work || m.walkWith || m.chore || m.caravan) { if (m.walkWith) m.life = null; continue; }
    act(m, m.life, dt);
    if ((m.lifeT = (m.lifeT ?? hashOf(m.id) * THINK) - dt) > 0 || n >= PER_STEP) continue;
    const e = livelyTown(m.village);
    if (!e) { m.life = null; continue; }
    m.lifeT = THINK; n++; stats.plans++;
    m.life = plan(m, e);
  }
  cursor = vs.length ? (cursor + n) % vs.length : 0;
}
export const lifeDebug = { spots, spotsOf, plan, festivalToday };
void ITEMS;
