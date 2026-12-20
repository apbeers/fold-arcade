// Cragmoor: Fire. It burns on what burns (`burn` in defs.js: wood, leaves, wool, hay, furniture, plants...),
// spreads to what's beside it, and burns out, leaving charred wood (block 121) or nothing. Rain on open sky,
// water beside it or flowing in, and a hit put it out. Flint and steel or a fire charge lights it, lightning
// in a storm, lava beside something that burns (now and then), and a burning arrow.
//
// The host runs it (like crops and water): every fire in the world is in S.fires ("x,y,z" -> seconds left,
// saved with the world), visited in turn at most BUDGET times a step, so a forest fire costs no more than a
// campfire's worth; with no fire anywhere it costs nothing. Guests see it through the world's change messages
// (together.js) and keep their own list of the fires they've seen, for smoke and the crackle. Standing in fire
// or lava sets you alight (P.burning) on every phone: it hurts through harmPlayer until water or rain puts it
// out. Creatures burn too (the host's).
//
// "Fire spreads" (S.fireSpread, a world setting; unset follows the world's recipe, rules.fireSpread, on by
// default): with it off a fire still burns where it's lit, but never spreads or burns anything away.

import { BLOCKS, B, I, DIRS, HEIGHT, BURN_CATCH, CHARRED, isLeaves, isLog } from './defs.js';
import { S, world, R, T, kk, toast } from './state.js';
import { saved } from './saved.js';
import { tiers, watchers, farFromAll } from './sim/tiers.js';
import { wetness, stormy, strikeNear } from './weather.js';
import { damageMob } from './mobs.js';
import { snd } from './sounds.js';
import { wear, takeOne } from './inventory.js';
import { feat } from './goals.js';
import { WX } from './weather/hooks.js';
import { tune } from './tune.js';

// Fire's achievements (games.js)
feat('firestarter', () => (S.stats.fires || 0) > 0);
feat('firefighter', () => (S.stats.doused || 0) > 0);

const cleanFires = (v) => {
  const out = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, t] of Object.entries(v)) if (/^-?\d+,\d+,-?\d+$/.test(k) && Number.isFinite(+t)) out[k] = Math.max(0, Math.min(60, +t));
  return out;
};
saved('fires', { fresh: () => ({}), clean: cleanFires });
// null: as the world's recipe says (on, unless it turns it off)
saved('fireSpread', { fresh: () => null, clean: (v) => (typeof v === 'boolean' ? v : null) });

export const fireSpreads = () => (typeof S?.fireSpread === 'boolean' ? S.fireSpread : S?.recipe?.rules?.fireSpread !== false);

export const STEP = 1;             // seconds between the host's fire steps (each step's changes are remeshed together)
export const BUDGET = 240;         // fires visited a step at most (240 a second): a big fire just burns slower
export const CHANGES = 40;         // blocks a step may burn or set alight (40 a second): the meshing a fire costs stays bounded
export const MAX_FIRES = 1500;     // no new fire beyond this many at once
let fireRate = 1;
const SPREAD = 0.55;               // how fast fire jumps onto what's beside it (times the block's catch)
const RAIN_OUT = 0.4;              // a fire under open sky in full rain goes out at this rate (per second)
export const FIRE_SOURCE = Object.freeze({ fire: true, monster: false });   // what hurts you (harmPlayer): not a monster

const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
let queue = [];                    // the keys of S.fires, visited round-robin
let cursor = 0, clock = 0, acc = 0, forS = null, lavaT = 0, strikeT = 30, changesLeft = CHANGES;
const lastVisit = new Map();       // key -> clock at the last visit (not saved)
let selfSet = false;               // the fire's own changes (noteFire leaves them alone)
export const fireStats = { visits: 0, steps: 0, ms: 0, frame: 0, changes: 0, skipped: 0 };
const FAR_FIRE = 96;               // blocks from every player past which a fire is summarised (one turn in four)

function sync() {
  if (forS === S) return;
  forS = S; queue = Object.keys(S.fires ||= {}); cursor = 0; lastVisit.clear(); acc = 0;
}
export const fireCount = () => { if (!S) return 0; sync(); return queue.length; };

const burnsAt = (x, y, z) => { const b = world.get(x, y, z); return b > 0 ? BURN_CATCH[b] : 0; };
// The most any block beside (x, y, z) catches; 0: nothing beside it burns.
function fuelAt(x, y, z) {
  let c = 0;
  for (const [dx, dy, dz] of SIX) c = Math.max(c, burnsAt(x + dx, y + dy, z + dz));
  return c;
}
function wetBeside(x, y, z) {
  for (const [dx, dy, dz] of SIX) if (world.get(x + dx, y + dy, z + dz) === B.water) return true;
  return false;
}
// Nothing but air above: rain falls on it.
export function openSky(x, y, z) {
  for (let yy = Math.floor(y) + 1; yy < HEIGHT; yy++) { const b = world.get(x, yy, z); if (b !== 0) return b < 0; }
  return true;
}
// Where a fire may be: air, or a plant that burns (tall grass, heather...), never beside water.
function canHold(x, y, z) {
  if (y <= 0 || y >= HEIGHT - 1) return false;
  const b = world.get(x, y, z);
  if (!(b === 0 || (b > 0 && BLOCKS[b].replace && BURN_CATCH[b] > 0))) return false;
  return !wetBeside(x, y, z);
}

function track(key, life) {
  sync();
  if (S.fires[key] == null) queue.push(key);
  S.fires[key] = life;
  lastVisit.set(key, clock);
}
function untrack(key) {
  sync();
  if (S.fires[key] == null) return;
  delete S.fires[key]; lastVisit.delete(key);
  const i = queue.indexOf(key);
  if (i >= 0) { queue[i] = queue[queue.length - 1]; queue.pop(); }
}
const newLife = (x, y, z) => (fuelAt(x, y, z) > 0 ? 12 + Math.random() * 14 : 1.5 + Math.random() * 2);

// Every change to the world (worlds.js onChange): a new fire is listed; water reaching one fizzes.
export function noteFire(x, y, z, id, old) {
  if (!S) return;
  if (selfSet || id === B.fire || old === B.fire) fireStats.changes++;
  if (id === B.fire && old !== B.fire) { const key = `${x},${y},${z}`; if (S.fires?.[key] == null) track(key, newLife(x, y, z)); }
  if (old === B.fire && id !== B.fire && !selfSet) untrack(`${x},${y},${z}`);    // put out by a hit, water, the host (a guest)
  if (old === B.fire && id === B.water && !selfSet) {
    fizz(x, y, z);
    if (S.stats && Math.hypot(x - S.player.x, z - S.player.z) < 12) S.stats.doused = (S.stats.doused || 0) + 1;
  }
}

// Light a fire at (x, y, z) (the cell itself). Returns true if it's burning now.
export function setFire(x, y, z) {
  if (!canHold(x, y, z)) return false;
  sync();
  if (queue.length >= MAX_FIRES) return false;
  return world.set(x, y, z, B.fire, 0);
}

// Flint and steel or a fire charge on the block you look at: fire on the face you look at.
export function useLighter(hit, slot, k) {
  const P = S.player;
  const x = hit.x + hit.face[0], y = hit.y + hit.face[1], z = hit.z + hit.face[2];
  const lit = hit.id === B.fire ? false : BLOCKS[hit.id].replace && BURN_CATCH[hit.id] > 0 ? setFire(hit.x, hit.y, hit.z) : setFire(x, y, z);
  if (!lit) { if (wetBeside(x, y, z)) toast('Too wet to light here', '#9ad0ff'); return false; }
  snd.ignite(k);
  S.stats.fires = (S.stats.fires || 0) + 1;
  if (!S.creative) {
    if (slot.id === I.firecharge) takeOne(P.inv, P.hand);
    else if (wear(P.inv, P.hand)) toast('Your flint and steel wore out', '#ff9a8a');
  }
  return true;
}

function fizz(x, y, z) {
  R?.steam(x + 0.5, y + 0.6, z + 0.5, 4, [0.8, 0.82, 0.86], 1.4);
  const P = S.player;
  if (kk && Math.hypot(x - P.x, y - P.y, z - P.z) < 14) snd.fizz(kk);
}

// A fire goes out (quietly: burned out) or is put out (fizz).
function putOut(key, x, y, z, hiss) {
  delete S.fires[key]; lastVisit.delete(key);
  selfSet = true;
  try { if (world.get(x, y, z) === B.fire) world.set(x, y, z, 0, 0); } finally { selfSet = false; }
  if (hiss) fizz(x, y, z);
}

// A block burns away: charred wood for some wood, else fire where it was (or nothing).
function burnUp(x, y, z, id) {
  const b = BLOCKS[id].burn;
  selfSet = true;
  try {
    if (b.char != null && Math.random() < (b.char === CHARRED.log ? 0.55 : 0.3)) world.set(x, y, z, B.charred, b.char);
    else if (Math.random() < 0.6 && queue.length < MAX_FIRES && !wetBeside(x, y, z)) world.set(x, y, z, B.fire, 0);
    else world.set(x, y, z, 0, 0);
  } finally { selfSet = false; }
}

// One fire's turn: e seconds since its last.
function visit(i, e, spread, wet) {
  const key = queue[i];
  const [x, y, z] = key.split(',').map(Number);
  const here = world.get(x, y, z);
  if (here < 0) return 'wait';                                  // not loaded: it waits
  if (here !== B.fire) { delete S.fires[key]; lastVisit.delete(key); return 'gone'; }
  if (wetBeside(x, y, z)) { putOut(key, x, y, z, true); return 'gone'; }
  if (wet > 0.2 && Math.random() < 1 - Math.exp(-e * RAIN_OUT * wet) && openSky(x, y, z)) { putOut(key, x, y, z, true); return 'gone'; }
  let life = S.fires[key] - e;
  const fuel = fuelAt(x, y, z);
  if (!fuel) life = Math.min(life, 2);
  if (spread) {
    // what's beside it burns away, the longer-lasting more slowly
    for (const [dx, dy, dz] of SIX) {
      const n = world.get(x + dx, y + dy, z + dz);
      if (n > 0 && BURN_CATCH[n] && changesLeft > 0 && Math.random() < 1 - Math.exp(-e / BLOCKS[n].burn.last)) { changesLeft--; burnUp(x + dx, y + dy, z + dz, n); }
    }
    // and it jumps to nearby air beside something that burns, upward most of all (less in the rain)
    const damp = wet > 0.2 && openSky(x, y, z) ? 1 - wet * 0.8 : 1;
    for (let t = 0; t < 3 && queue.length < MAX_FIRES && changesLeft > 0; t++) {
      const dx = Math.floor(Math.random() * 3) - 1, dz = Math.floor(Math.random() * 3) - 1, dy = [-1, 0, 1, 1, 2][Math.floor(Math.random() * 5)];
      if (!dx && !dy && !dz) continue;
      const c = fuelAt(x + dx, y + dy, z + dz);
      if (!c || Math.random() >= 1 - Math.exp(-e * c * SPREAD * fireRate * damp / (dy > 1 ? 2 : 1))) continue;
      if (!canHold(x + dx, y + dy, z + dz)) continue;
      changesLeft--;
      selfSet = true;
      try { world.set(x + dx, y + dy, z + dz, B.fire, 0); } finally { selfSet = false; }
    }
    if (world.get(x, y, z) !== B.fire) { delete S.fires[key]; lastVisit.delete(key); return 'gone'; }   // (burned under itself)
  }
  if (life <= 0) { changesLeft--; putOut(key, x, y, z, false); return 'gone'; }
  S.fires[key] = life;
  return 'ok';
}

// Host: a step of every fire's life, at most BUDGET of them, and creatures alight.
export function tickFire(dt, hooks = null) {
  if (!S || !world) return;
  sync();
  clock += dt;
  if ((lavaT -= dt) <= 0) { lavaT = 1; lavaSparks(); }
  // now and then in a storm, lightning strikes the ground near someone: what it hits may catch fire
  if (stormy() && (strikeT -= dt) <= 0) {
    strikeT = 25 + Math.random() * 50;
    const hit = lightningStrike();
    if (hit && Math.hypot(hit.x - S.player.x, hit.z - S.player.z) < 48) strikeNear();
  }
  let alight = false;
  for (const m of S.mobs) { if (m.inFire || m.inLava) m.burnT = Math.max(m.burnT || 0, 4); if (m.burnT > 0) alight = true; }   // (cheap: a flag a creature)
  if (!queue.length && !alight) { acc = 0; return; }
  acc += dt;
  if (acc < STEP) return;
  acc = 0;
  if (fireStats.frame >= BUDGET) return;                       // fast forward: no more than a step's worth a frame
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  fireStats.steps++;
  changesLeft = CHANGES;
  const spread = fireSpreads(), wet = wetness();
  fireRate = tune('nature', 'fire');                  // the world's: how fast fire spreads (recipe.js nature)
  let n = Math.min(BUDGET, queue.length);
  // far from every player (sim/tiers.js), a fire takes its turn one step in four, with the time since its last
  const who = tiers.on && fireStats.steps % 4 ? watchers() : null;
  while (n-- > 0 && queue.length) {
    if (cursor >= queue.length) cursor = 0;
    const key = queue[cursor];
    if (who && farFromAll(+key.slice(0, key.indexOf(',')), +key.slice(key.lastIndexOf(',') + 1), who, FAR_FIRE)) { cursor++; fireStats.skipped++; continue; }
    const e = Math.min(30, clock - (lastVisit.get(key) ?? clock - STEP));
    const r = visit(cursor, e, spread, wet);
    fireStats.visits++; fireStats.frame++;
    if (r === 'gone') { queue[cursor] = queue[queue.length - 1]; queue.pop(); }
    else { if (r === 'ok') lastVisit.set(key, clock); cursor++; }
  }
  if (hooks) burnMobs(hooks);
  fireStats.ms += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
}

// Creatures in fire or lava catch alight and burn for a few seconds (water puts them out).
function burnMobs(hooks) {
  for (const m of S.mobs) {
    if (!(m.burnT > 0)) continue;
    m.burnT -= STEP;
    if (m.inWater && !m.inLava) { m.burnT = 0; continue; }
    damageMob(S, m, 1, null, hooks);
  }
}

// Everyone playing (an online server's host isn't really there)
const players = () => [...(T?.dedicated ? [] : [S.player]), ...(S.others || [])].filter((p) => p && !p.dead);

// Lava sets what burns beside it alight, now and then: a few cells round each player a second.
function lavaSparks() {
  const at = players();
  for (const p of at) for (let i = 0; i < 8; i++) {
    const x = Math.floor(p.x + (Math.random() - 0.5) * 40), y = Math.floor(p.y + (Math.random() - 0.5) * 20), z = Math.floor(p.z + (Math.random() - 0.5) * 40);
    const b = world.get(x, y, z);
    if (b === B.fire && S.fires[`${x},${y},${z}`] == null) { track(`${x},${y},${z}`, newLife(x, y, z)); continue; }   // one this list missed
    if (b !== B.lava || Math.random() > 0.35) continue;
    const [dx, dz] = DIRS[Math.floor(Math.random() * 4)];
    const tx = x + dx * (Math.random() < 0.5 ? 1 : 2), ty = y + 1 + Math.floor(Math.random() * 2), tz = z + dz * (Math.random() < 0.5 ? 1 : 2);
    if (fuelAt(tx, ty, tz) > 0) setFire(tx, ty, tz);
  }
}

// Lightning (weather.js, the host, in a storm): somewhere near a player, on the highest block under open sky.
export function lightningStrike() {
  const all = players();
  const p = all[Math.floor(Math.random() * all.length)];
  if (!p) return null;
  const x = Math.floor(p.x + (Math.random() - 0.5) * 80), z = Math.floor(p.z + (Math.random() - 0.5) * 80);
  const top = world.surface(x, z);
  if (top <= 0 || world.get(x, top, z) === B.water) return null;
  if (!openSky(x, top + 1, z)) return null;
  // a lightning rod near takes it; sand struck fuses into storm glass (weather/events.js)
  const at = WX.strikeAt(x, top, z);
  if (at.rod) return { ...at, lit: false };
  const y = top + 1;
  // only the wild burns from the sky (a tree's crown or trunk, grass and plants), never what people built
  const top_ = world.get(x, top, z);
  const lit = (isLeaves(top_) || isLog(top_) || burnsAt(x, y, z) > 0) && setFire(x, y, z);
  return { x, y, z, lit };
}

// A burning arrow (combat.js) sticks: fire where it stopped, if something there burns.
export function arrowFire(a) {
  const x = Math.floor(a.x), y = Math.floor(a.y), z = Math.floor(a.z);
  if (fuelAt(x, y, z) > 0) setFire(x, y, z);
}

// ---------------------------------------------------------------- every phone

// You: alight from fire or lava for a few seconds; it hurts until water (or rain) puts it out.
// harm: player.js harmPlayer (game.js passes it in: fire.js keeps clear of player.js's imports)
export function updateBurning(dt, k, harm) {
  const P = S.player;
  if (S.phase !== 'play') return;
  if (P.inFire || P.inLava) P.burning = Math.max(P.burning || 0, P.inLava ? 5 : 3);
  if (!(P.burning > 0)) return;
  if (S.creative) { P.burning = 0; return; }
  if (P.inWater && !P.inLava) { P.burning = 0; P.fireT = 0; snd.fizz(k); R?.steam(P.x, P.y + 1, P.z, 5, [0.85, 0.87, 0.9], 1.4); return; }
  const rain = wetness() > 0.2 && openSky(Math.floor(P.x), Math.floor(P.y + 1.8), Math.floor(P.z));
  P.burning -= dt * (rain ? 3 : 1);
  P.fireT = (P.fireT || 0) - dt;
  if (P.fireT <= 0) { P.fireT = P.inFire ? 0.5 : 1; harm(P, 1, FIRE_SOURCE, k); }
  if (R && Math.random() < dt * 8) R.steam(P.x + (Math.random() - 0.5) * 0.6, P.y + 0.3 + Math.random() * 1.2, P.z + (Math.random() - 0.5) * 0.6, 1, Math.random() < 0.5 ? [1, 0.55, 0.15] : [0.3, 0.28, 0.26], 1.6);
  if (P.burning <= 0) { P.burning = 0; P.fireT = 0; }
}

// Smoke, embers, the crackle and the roar of the fires near you; nothing at all when there are none.
let nearT = 0, crackT = 0, roar = null;
const near = [];
export function updateFireFx(dt, k) {
  fireStats.frame = 0;
  if (!S || !world) return;
  sync();
  if (R && !T?.guest) for (const m of S.mobs) if (m.burnT > 0 && Math.random() < dt * 10) R.steam(m.x + (Math.random() - 0.5) * m.w, m.y + m.h * Math.random(), m.z + (Math.random() - 0.5) * m.w, 1, Math.random() < 0.5 ? [1, 0.55, 0.15] : [0.25, 0.24, 0.23], 1.4);   // creatures alight
  if (!queue.length && !near.length) { if (roar) roar.set({ vol: 0 }); return; }
  const P = S.player;
  if ((nearT -= dt) <= 0) {
    nearT = 0.5; near.length = 0;
    for (const key of queue) {
      const [x, y, z] = key.split(',').map(Number);
      const d = Math.hypot(x + 0.5 - P.x, y - P.y, z + 0.5 - P.z);
      if (d < 28) near.push({ x, y, z, d });
    }
    near.sort((a, b) => a.d - b.d);
    if (near.length > 32) near.length = 32;
  }
  if (!near.length) { if (roar) roar.set({ vol: 0 }); return; }
  if (R) for (const f of near) {
    if (Math.random() < dt * 1.6) R.steam(f.x + 0.5, f.y + 0.9, f.z + 0.5, 1, [0.24, 0.23, 0.22], 1.5);       // smoke
    if (Math.random() < dt * 1.2) R.steam(f.x + 0.5, f.y + 0.5, f.z + 0.5, 1, [1, 0.6, 0.15], 2.2);           // an ember
  }
  const close = near[0].d, many = Math.min(1, near.length / 20);
  if ((crackT -= dt) <= 0) {
    crackT = 0.06 + Math.random() * (0.35 - many * 0.25);
    const v = Math.max(0, 1 - close / 20);
    if (v > 0) snd.crackle(k, v * (0.5 + many * 0.5));
  }
  roar ||= k.sound.loop({ noise: true, filter: 420, vol: 0 });
  roar.set({ vol: S.phase === 'play' ? Math.max(0, 1 - close / 24) * many * 0.035 : 0 });
}

// The orange flicker round the edge of the screen while you burn.
export function drawBurning(ctx, k) {
  const P = S?.player;
  if (!(P?.burning > 0)) return;
  const a = 0.18 + 0.12 * Math.sin(k.time * 23) + 0.06 * Math.sin(k.time * 37);
  const g = ctx.createLinearGradient(0, 225, 0, 150);
  g.addColorStop(0, `rgba(255,120,20,${a + 0.15})`); g.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 150, 320, 75);
}

// For the bots.
export const fireDebug = { queue: () => queue, useLighter, STEP, BUDGET, CHANGES, step: (n = 1, hooks = null) => { for (let i = 0; i < n; i++) { fireStats.frame = 0; tickFire(STEP, hooks); } }, stats: fireStats, setFire, lightningStrike, fuelAt, openSky };
