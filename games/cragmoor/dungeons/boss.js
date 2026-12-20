// Dungeons: the boss of each dungeon's deepest room (mobs/bosses.js has them; the host runs the fight). It rises
// when a player comes into its chamber and fights whoever is there, but leaves a Peaceful player alone unless
// they strike it (then gently: harmPlayer). Its health grows with the party (every player near when it rises:
// +60% each) and with the recipe's difficulty (store.js DIFF). Below 60% and 30% of its health it changes
// phase: new moves, less rest between them. Every move is warned first, long enough to step out of: a glowing
// ring for a slam, a line for a charge, marks on the floor where stones or sand will come down, a cone of sparks
// for a sweep or a breath, a swirl before a pull. Beaten: S.dungeons.b, its hoard unseals, every player near gets
// its trophy (a curio: collect.js). Everyone leaves or falls: it sinks back to wait, whole again.
// Playing together: the host decides everything; the mob row carries the boss's phase, full health and current
// warning (together.js `bfx`), so every phone draws the same warnings and bar.

import { B, BLOCKS } from '../defs.js';
import { CURIO, CURIO_KINDS } from '../collect.js';
import { MOBS, spawnMob, isPeaceful } from '../mobs.js';
import { S, world, R, toast, kk, T } from '../state.js';
import { harmPlayer } from '../player.js';
import { dropLoose } from '../farm.js';
import { mat } from '../eras/common.js';
import { styleOf } from './styles.js';
import { DG, near, players, settings, beaten } from './store.js';

export const MOVES = ['slam', 'dash', 'volley', 'rain', 'summon', 'pull', 'burrow', 'cone'];
const WIND = { slam: 1.1, dash: 0.85, volley: 0.8, rain: 1.4, summon: 1.0, pull: 1.0, burrow: 1.0, cone: 0.9 };
const PHASES = [1, 0.6, 0.3];
const LEASH = 26, GONE = 15;
let scanT = 0;

const bossRoom = (s) => s.rooms.find((r) => r.kind === 'boss');
const inRoom = (p, r, m = 0) => Math.abs(p.x - (r.x + 0.5)) <= r.hw + 0.5 + m && Math.abs(p.z - (r.z + 0.5)) <= r.hw + 0.5 + m && p.y >= r.y - 1 && p.y <= r.y + r.h + 1;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const trophyOf = (t) => CURIO_KINDS.findIndex((c) => c.key === 'curio_' + t.trophy);

// Host: bosses rise when someone comes into their chamber; one left alone sinks back
export function tickBosses(dt, k = kk) {
  if ((scanT -= dt) > 0) return;
  scanT = 0.5;
  const set = settings();
  for (const m of S.mobs) if (m.dg) {
    const r = m.room, here = players().some((p) => Math.hypot(p.x - r.x, p.z - r.z) < 40 && Math.abs(p.y - r.y) < 16);
    m.lonely = here ? 0 : (m.lonely || 0) + 0.5;
    if (m.lonely > GONE || !set.bosses) { m.hp = 0; m.gone = true; }
  }
  if (S.mobs.some((m) => m.gone)) S.mobs = S.mobs.filter((m) => !m.gone);
  if (!set.bosses) return;
  const seen = new Set();
  for (const p of players()) for (const s of near(p.x, p.z, 160)) {
    if (seen.has(s.key) || beaten(s)) continue;
    seen.add(s.key);
    const r = bossRoom(s);
    if (!r || !players().some((q) => inRoom(q, r)) || S.mobs.some((m) => m.dg === s.key)) continue;
    if (world.get(r.x, r.y + 1, r.z) < 0) continue;
    rise(s, r, set);
  }
}

export function rise(s, r, set = settings()) {
  const type = s.boss, t = MOBS[type];
  if (!t) return null;
  const party = Math.max(1, players().filter((p) => Math.hypot(p.x - r.x, p.z - r.z) < 40).length);
  const m = spawnMob(type, r.x + 0.5, r.y + 1, r.z + 0.5);
  m.dg = s.key; m.room = { x: r.x, y: r.y + 1, z: r.z, hw: r.hw, h: r.h }; m.era = s.variant;
  m.maxHp = m.hp = Math.round(t.hp * set.hp * (1 + 0.6 * (party - 1)));
  m.party = party; m.phase = 0; m.cd = 2.5; m.move = null; m.prov = new Set(); m.awake = false;
  m.bfx = { p: 0, mx: m.maxHp };
  S.mobs.push(m);
  return m;
}

// Whom it fights: players in or by its chamber, a Peaceful one only once they've struck it
function targetOf(m) {
  let best = null, bd = Infinity;
  for (const p of players()) {
    if (isPeaceful(S, p) && !m.prov.has(p)) continue;
    if (!inRoom(p, m.room, 3)) continue;
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// The mob hook (mobs.js updateMobs, `fights`): where it goes and what it does this step
export function fight(m, t, dt, hooks) {
  if (!m.room) return { tx: 0, tz: 0 };
  const k = kk, set = settings();
  const P = targetOf(m);
  // phase by health left
  const f = m.hp / (m.maxHp || t.hp);
  const ph = f <= PHASES[2] ? 2 : f <= PHASES[1] ? 1 : 0;
  if (ph > m.phase) {
    m.phase = ph; m.cd = Math.min(m.cd, 1.2);
    if (near1(m)) toast(ph === 2 ? `${t.name} is enraged!` : `${t.name} grows fiercer!`, '#ff9a5a');
    roar(m, t, k, ph);
  }
  if (!P) {
    m.move = null; m.bfx = { p: m.phase, mx: m.maxHp };
    const hx = m.room.x + 0.5 - m.x, hz = m.room.z + 0.5 - m.z, hd = Math.hypot(hx, hz);
    return hd > 1.5 ? { tx: hx / hd, tz: hz / hd, speed: 0.6, yaw: Math.atan2(hx, hz) } : { tx: 0, tz: 0 };
  }
  if (!m.awake) { m.awake = true; wake(m, t, k); }
  const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz) || 1;
  // a move under way: its warning, then the blow
  if (m.move) return step(m, t, dt, P, set, k);
  // between moves: close in and strike
  m.cd -= dt;
  if (m.cd <= 0) { begin(m, t, P, set); return { tx: 0, tz: 0, yaw: Math.atan2(dx, dz) }; }
  if (d < (t.reach || 2) && Math.abs(P.y - m.y) < 2 && m.attackT <= 0) { m.attackT = 1.3; m.swingT = 0.3; harmPlayer(P, t.dmg * set.dmg, m, k); }
  // too far from its chamber: back it goes
  if (Math.hypot(m.x - m.room.x, m.z - m.room.z) > LEASH) { const hx = m.room.x - m.x, hz = m.room.z - m.z, hd = Math.hypot(hx, hz); return { tx: hx / hd, tz: hz / hd }; }
  return { tx: d > 1.6 ? dx / d : 0, tz: d > 1.6 ? dz / d : 0, speed: 1 + m.phase * 0.15, yaw: Math.atan2(dx, dz) };
}

// Pick a move of its phase and start its warning
function begin(m, t, P, set) {
  const list = t.moves[Math.min(m.phase, t.moves.length - 1)];
  let kind = list[Math.floor(Math.random() * list.length)];
  if (kind === 'summon' && S.mobs.filter((q) => q.summoner === m.dg).length >= 3) kind = list.find((x) => x !== 'summon') || 'slam';
  const wait = WIND[kind] * (m.phase === 2 ? 0.85 : 1) * set.wait;
  const a = Math.atan2(P.x - m.x, P.z - m.z);
  const mv = { kind, t: wait, w: wait, a, x: m.x, z: m.z, r: 4.5, hit: new Set(), dur: 0 };
  if (kind === 'rain') {
    mv.spots = [[P.x, P.z]];
    for (const p of players()) if (p !== P && inRoom(p, m.room, 2)) mv.spots.push([p.x, p.z]);
    for (let i = 0; i < 3 + m.phase; i++) mv.spots.push([m.room.x + 0.5 + (Math.random() * 2 - 1) * m.room.hw, m.room.z + 0.5 + (Math.random() * 2 - 1) * m.room.hw]);
    mv.r = 1.7;
  } else if (kind === 'burrow') { mv.x = P.x; mv.z = P.z; mv.r = 3.2; }
  else if (kind === 'cone') mv.r = 7;
  else if (kind === 'dash') mv.r = 11;
  else if (kind === 'pull') mv.r = 10;
  m.move = mv;
  m.bfx = { p: m.phase, mx: m.maxHp, mv: MOVES.indexOf(kind), w: Math.round(wait * 10) / 10, x: r1(mv.x), z: r1(mv.z), a: r1(a), r: mv.r, s: mv.spots?.map(([x, z]) => [r1(x), r1(z)]) };
  warnSound(kind, kk);
}
const r1 = (v) => Math.round(v * 10) / 10;

function step(m, t, dt, P, set, k) {
  const mv = m.move, dmg = t.dmg * set.dmg;
  if (mv.t > 0) {
    mv.t -= dt;
    m.bfx.t = r1(Math.max(0, mv.t));
    if (mv.t > 0) return { tx: 0, tz: 0, yaw: mv.kind === 'dash' || mv.kind === 'cone' ? mv.a : undefined };
    // the blow
    strike(m, t, mv, P, dmg, k);
    if (mv.kind !== 'dash') { end(m, t); return { tx: 0, tz: 0 }; }
    mv.dur = 0.7;
  }
  // a charge: straight along its line, everyone it meets struck once
  mv.dur -= dt;
  const tx = Math.sin(mv.a), tz = Math.cos(mv.a);
  for (const p of players()) if (!mv.hit.has(p) && Math.hypot(p.x - m.x, p.z - m.z) < 1.5 && Math.abs(p.y - m.y) < 2 && !(isPeaceful(S, p) && !m.prov.has(p))) { mv.hit.add(p); hurt(p, dmg * 1.1, m, k, tx, tz); }
  R?.steam(m.x, m.y + 0.3, m.z, 2, rgb(t.color || '#ffffff'), 0.4);
  if (mv.dur <= 0 || world.isSolid(m.x + tx, m.y + 0.5, m.z + tz)) { end(m, t); return { tx: 0, tz: 0 }; }
  return { tx, tz, speed: 14 / (t.speed || 2), yaw: mv.a };
}
function end(m, t) {
  m.move = null;
  m.cd = (m.phase === 2 ? 1.6 : m.phase === 1 ? 2.2 : 3) * settings().wait + Math.random();
  m.bfx = { p: m.phase, mx: m.maxHp };
}
const fair = (m, p) => !(isPeaceful(S, p) && !m.prov.has(p));
function hurt(p, dmg, m, k, kx = 0, kz = 0, up = 0) {
  if (!harmPlayer(p, dmg, m, k)) return;
  if (p === S.player && (kx || kz || up)) { p.vx += kx * 7; p.vz += kz * 7; if (up) p.vy = up; }
}

function strike(m, t, mv, P, dmg, k) {
  const St = styleOf(m.era), tile = BLOCKS[mat(St.fall)[0]]?.side ?? BLOCKS[B.gravel].side;
  switch (mv.kind) {
    case 'slam': case 'burrow': {
      if (mv.kind === 'burrow') {
        R?.burst(m.x, m.y + 0.2, m.z, BLOCKS[B.dirt].side, 24, 4);
        // it comes up where the ring was (if there's room)
        if (!world.isSolid(mv.x, m.y + 0.5, mv.z) && !world.isSolid(mv.x, m.y + 1.5, mv.z)) { m.x = mv.x; m.z = mv.z; }
      }
      const cx = mv.kind === 'burrow' ? mv.x : m.x, cz = mv.kind === 'burrow' ? mv.z : m.z;
      R?.burst(cx, m.y + 0.1, cz, BLOCKS[B.stone].side, 30, 5);
      k?.sound?.noise({ dur: 0.5, vol: 0.18 });
      k?.sound?.tone({ freq: 60, to: 25, dur: 0.6, type: 'sawtooth', vol: 0.12 });
      for (const p of players()) {
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (d <= mv.r && Math.abs(p.y - m.y) < 2.5 && fair(m, p)) hurt(p, dmg * 1.2, m, k, (p.x - cx) / (d || 1), (p.z - cz) / (d || 1), 6);
      }
      break;
    }
    case 'cone': {
      R?.burst(m.x + Math.sin(mv.a) * 2, m.y + 1, m.z + Math.cos(mv.a) * 2, BLOCKS[B.fire]?.side ?? tile, 24, 6);
      k?.sound?.noise({ dur: 0.6, vol: 0.12, filter: 1200 });
      for (const p of players()) {
        const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz);
        const off = Math.abs(((Math.atan2(dx, dz) - mv.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (d <= mv.r && off < 0.62 && Math.abs(p.y - m.y) < 2.5 && fair(m, p)) hurt(p, dmg, m, k, dx / (d || 1), dz / (d || 1));
      }
      break;
    }
    case 'volley': {
      const n = 3 + m.phase * 2, spread = 0.18;
      for (let i = 0; i < n; i++) {
        const a = mv.a + (i - (n - 1) / 2) * spread, ey = (P.y + 1.2) - (m.y + 1.4), dd = Math.hypot(P.x - m.x, P.z - m.z) || 1;
        S.spits.push({ id: Math.random(), monster: false, x: m.x, y: m.y + 1.4, z: m.z, vx: Math.sin(a) * 13, vy: ey / dd * 13 + 0.3, vz: Math.cos(a) * 13, grav: 1, dmg: Math.max(1, Math.round(dmg * 0.6)), life: 2.2 });
      }
      k?.sound?.tone({ freq: 700, to: 300, dur: 0.2, type: 'square', vol: 0.05 });
      break;
    }
    case 'rain': {
      for (const [x, z] of mv.spots) {
        R?.burst(x, m.y + 4, z, tile, 10, 2);
        R?.burst(x, m.y + 0.2, z, tile, 8, 3);
        for (const p of players()) if (Math.hypot(p.x - x, p.z - z) <= mv.r && Math.abs(p.y - m.y) < 3 && fair(m, p) && !mv.hit.has(p)) { mv.hit.add(p); hurt(p, dmg, m, k); }
      }
      k?.sound?.noise({ dur: 0.8, vol: 0.14, filter: 700 });
      break;
    }
    case 'summon': {
      const kind = MOBS[t.minion] ? t.minion : 'shambler';
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2, x = m.x + Math.sin(a) * 2.5, z = m.z + Math.cos(a) * 2.5;
        if (world.isSolid(x, m.y + 0.5, z)) continue;
        const q = spawnMob(kind, x, m.y, z);
        q.summoner = m.dg;
        S.mobs.push(q);
        R?.burst(x, m.y + 0.5, z, tile, 12, 3);
      }
      k?.sound?.tone({ freq: 160, to: 320, dur: 0.6, type: 'triangle', vol: 0.06 });
      break;
    }
    case 'pull': {
      for (const p of players()) {
        const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
        if (d > mv.r || d < 1 || Math.abs(p.y - m.y) > 3 || !fair(m, p)) continue;
        if (p === S.player) { p.vx += dx / d * 11; p.vz += dz / d * 11; p.vy = 3; }
        harmPlayer(p, Math.max(1, dmg * 0.4), m, k);
      }
      m.cd = 0; m.move = null;
      k?.sound?.tone({ freq: 220, to: 60, dur: 0.6, type: 'sawtooth', vol: 0.07 });
      break;
    }
  }
}

// Every phone: the warnings of the bosses near you, drawn from their `bfx` (the host's own, or as it was sent)
export function drawWarnings() {
  if (!R) return;
  for (const m of S.mobs) {
    const f = m.bfx, t = MOBS[m.type];
    if (!f || f.mv == null || !(f.t > 0 || f.t == null) || !t?.fights) continue;
    if (Math.hypot(m.x - S.player.x, m.z - S.player.z) > 40) continue;
    const kind = MOVES[f.mv], c = rgb(t.color || '#ffffff'), y = m.y + 0.15, n = 10;
    if (kind === 'slam' || kind === 'burrow') {
      const cx = kind === 'burrow' ? f.x : m.x, cz = kind === 'burrow' ? f.z : m.z;
      for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; R.steam(cx + Math.sin(a) * f.r, y, cz + Math.cos(a) * f.r, 1, c, 0.3); }
    } else if (kind === 'dash') {
      for (let i = 0; i < 5; i++) { const s = Math.random() * f.r; R.steam(m.x + Math.sin(f.a) * s, y, m.z + Math.cos(f.a) * s, 1, c, 0.25); }
    } else if (kind === 'cone') {
      for (let i = 0; i < 6; i++) { const a = f.a + (Math.random() * 2 - 1) * 0.6, s = 1 + Math.random() * (f.r - 1); R.steam(m.x + Math.sin(a) * s, y + 0.6, m.z + Math.cos(a) * s, 1, c, 0.2); }
    } else if (kind === 'rain') {
      for (const [x, z] of f.s || []) { const a = Math.random() * Math.PI * 2; R.steam(x + Math.sin(a) * f.r, y, z + Math.cos(a) * f.r, 1, c, 0.2); R.steam(x, y + 3.5, z, 1, [0.7, 0.7, 0.7], -0.5); }
    } else if (kind === 'pull' || kind === 'summon' || kind === 'volley') {
      for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2, s = kind === 'pull' ? 3 + Math.random() * 4 : 1.2; R.steam(m.x + Math.sin(a) * s, y + 1, m.z + Math.cos(a) * s, 1, c, kind === 'summon' ? 1 : 0.4); }
    }
  }
}

// A player struck it (mobs.js damageMob through the `struck` hook): a Peaceful player who does is fought; the
// Bone Legate's shield takes blows from in front while it's not mid-move
export function struck(m, from, dmg) {
  const t = MOBS[m.type];
  if (from && (from === S.player || MOBS[from.type]?.figure || (S.others || []).includes(from))) m.prov?.add(from === S.player ? S.player : from);
  if (t?.guards && from && !m.move) {
    const off = Math.abs(((Math.atan2(from.x - m.x, from.z - m.z) - m.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (off < 0.7) { R?.burst(m.x, m.y + 1.3, m.z, BLOCKS[B.stone].side, 4); kk?.sound?.tone({ freq: 900, to: 700, dur: 0.06, type: 'square', vol: 0.05 }); return dmg * 0.25; }
  }
  return dmg;
}

// It falls: the chamber's hoard unseals, a trophy each for everyone near
export function bossDown(m) {
  if (!m.dg) return;
  const t = MOBS[m.type];
  DG().b[m.dg] = S.day || 1;
  for (const q of S.mobs) if (q.summoner === m.dg) q.hp = 0;
  S.mobs = S.mobs.filter((q) => q === m || q.summoner !== m.dg);
  const ti = trophyOf(t), near = players().filter((p) => Math.hypot(p.x - m.x, p.z - m.z) < 40);
  if (ti >= 0) for (let i = 0; i < Math.max(1, near.length); i++) dropLoose(CURIO, m.x, m.y + 0.5, m.z, 1, { dmg: ti, keep: true, pop: true, spread: 0.5 });
  S.stats.bosses = (S.stats.bosses || 0) + 1;
  (S.stats.bossKinds ||= {})[m.type] = 1;
  if (near.includes(S.player) || T?.dedicated) toast(`${t.name} falls! Its hoard lies open.`, '#ffd23a');
  victory(kk);
  kk?.achieve?.('dungeonboss');
  if (Object.keys(S.stats.bossKinds).length >= 9) kk?.achieve?.('allbosses');
}

const near1 = (m) => Math.hypot(S.player.x - m.x, S.player.z - m.z) < 40;
// Sounds: the sting when it wakes (a falling minor phrase in its era's colour), a roar for a new phase, a warning
// whine per move, the fanfare when it falls. Music ducks under the fight (index.js ambient hook).
function wake(m, t, k) {
  if (near1(m)) toast(`${t.name} rises!`, '#ff9a5a');
  sting(k, m.type);
  R?.burst(m.x, m.y + 0.2, m.z, BLOCKS[B.stone].side, 30, 4);
}
export function sting(k, type) {
  if (!k?.sound) return;
  const base = 110 + (Object.keys(MOBS).indexOf(type) % 5) * 8;
  [[1, 0], [1.19, 0.18], [1.5, 0.36], [1.41, 0.6], [1, 0.9]].forEach(([f, d]) => k.sound.tone({ freq: base * f * 2, dur: 0.35, type: 'sawtooth', vol: 0.06, delay: d }));
  k.sound.tone({ freq: base / 2, to: base / 2.2, dur: 1.6, type: 'triangle', vol: 0.08 });
  k.sound.noise({ dur: 1.2, vol: 0.05, filter: 300, delay: 0.1 });
}
function roar(m, t, k, ph) {
  R?.burst(m.x, m.y + m.h * 0.7, m.z, BLOCKS[B.stone].side, 16, 4);
  k?.sound?.tone({ freq: 90 - ph * 10, to: 50, dur: 0.9, type: 'sawtooth', vol: 0.1 });
  k?.sound?.noise({ dur: 0.7, vol: 0.08, filter: 400 });
}
function warnSound(kind, k) {
  if (!k?.sound) return;
  const f = { slam: 140, dash: 520, volley: 760, rain: 300, summon: 200, pull: 180, burrow: 120, cone: 420 }[kind] || 300;
  k.sound.tone({ freq: f, to: f * 1.5, dur: 0.5, type: 'triangle', vol: 0.05 });
}
function victory(k) {
  if (!k?.sound) return;
  [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.5]].forEach(([f, d]) => k.sound.tone({ freq: f, dur: 0.5, type: 'triangle', vol: 0.08, delay: d }));
}
// The fight in view of you (for the music and the bar): a boss of a dungeon awake and near
export const fightNear = () => S.mobs.some((m) => MOBS[m.type]?.fights && m.hp > 0 && (m.awake || m.bfx?.mv != null || m.hp < (m.maxHp || 0)) && Math.hypot(m.x - S.player.x, m.z - S.player.z) < 30);
