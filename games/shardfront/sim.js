// Shardfront's battle: the units, what they do by themselves, shooting, the nests and their waves. Plain rules on plain
// data: no drawing, no buttons, no `k`. One step at a time: step(S, dt).
//
// Everything a player does to it is one of `orders` below, by name with plain data. That is on purpose: played
// with friends, those become what is asked of the host's phone (docs/multiplayer-design.md), and S what is shared.
// What happened in a step, for sparks and sounds, is in S.news (never saved, and nothing may depend on it).

import { PAD, ROCKS, keepOff, firstRock, clear, wayTo, newStep, height } from './map.js';

// Everything there is to balance is in this table. good: does half as much again to these.
export const KINDS = {
  rifle:   { side: 0, name: 'Rifle squad', hp: 100, speed: 6,   r: 1.3, mid: 1.1, sight: 20, range: 16, every: 0.4, dmg: 5.5, good: 'lancer' },
  buggy:   { side: 0, name: 'Buggy',       hp: 170, speed: 13,  r: 2,   mid: 1.2, sight: 22, range: 19, every: 1.1, dmg: 20,  good: 'skitter', bolt: 62, ram: 34 },
  skitter: { side: 1, name: 'Skitter',     hp: 42,  speed: 8,   r: 0.9, mid: 0.8, sight: 18, range: 1.2, every: 0.8, dmg: 7,  good: 'rifle' },
  lancer:  { side: 1, name: 'Lancer',      hp: 85,  speed: 4.6, r: 1.2, mid: 2.3, sight: 21, range: 17, every: 1.7, dmg: 13, good: 'buggy', bolt: 21 },
  nest:    { side: 1, name: 'Nest',        hp: 1800, speed: 0,   r: 2.6, mid: 3,   sight: 0,  range: 0,  every: 1,   dmg: 0 },
};
export const NESTS = [{ x: -12, z: -28 }, { x: 31, z: 22 }, { x: 45, z: -29 }];
export const CORE = 0.5;             // how near the glowing core a shot of yours must pass to do double
const GOOD = 1.5, CORED = 2, DRIVEN = 0.6;   // DRIVEN: a unit you are in takes this much of a blow
const BACK_IN = 4;                   // seconds before you can jump in again after going down
const MOST = 10, HELP_EVERY = 25;    // your army grows to this many, one each so many seconds
const ALIENS = 24, HATCH = 14, WAVE = 60, ALARM = 45, HURRY = 4;     // a nest under attack calls those this near, and hatches so much faster

const between = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const turn = (a, to, by) => { const d = wrap(to - a); return Math.abs(d) <= by ? to : a + Math.sign(d) * by; };

export function spawn(S, kind, x, z, extra = {}) {
  const u = { id: S.next++, kind, side: KINDS[kind].side, x, z, y: 0, a: 0, hp: KINDS[kind].hp, cool: Math.random(), ...extra };
  if (KINDS[kind].speed) keepOff(u, KINDS[kind].r);
  u.y = height(u.x, u.z);
  if (u.home == null) u.home = { x: u.x, z: u.z };       // where it stands when it has nothing to do
  S.units.push(u);
  return u;
}

export function newBattle(mode = 'map') {
  const S = { mode, t: 0, next: 1, units: [], bolts: [], help: HELP_EVERY, helped: 0, wave: WAVE, waves: 0, over: null, lost: 0, downed: 0, back: 0, news: [] };
  if (mode === 'crowd') {            // sixty of them: what does this phone make of it?
    for (let i = 0; i < 30; i++) {
      spawn(S, i % 3 === 2 ? 'buggy' : 'rifle', -16 - (i % 5) * 4, 20 + Math.floor(i / 5) * 3.6, { raid: 1 });
      spawn(S, i % 3 === 2 ? 'lancer' : 'skitter', 14 + (i % 5) * 4, 20 + Math.floor(i / 5) * 3.6, { raid: 1 });
    }
    return S;
  }
  [['rifle', 0, -4], ['rifle', 4, 0], ['rifle', 0, 4], ['rifle', 4, 6], ['buggy', 8, -4], ['buggy', 9, 3]].forEach(([kind, dx, dz]) => spawn(S, kind, PAD.x + dx, PAD.z + dz));
  NESTS.forEach((n, i) => {
    spawn(S, 'nest', n.x, n.z, { hatch: 6 + i * 4 });
    for (let j = 0; j < 4 + i * 2; j++) spawn(S, j % 2 ? 'lancer' : 'skitter', n.x + Math.cos(j * 2.4) * 6, n.z + Math.sin(j * 2.4) * 6);
  });
  return S;
}

export const unitOf = (S, id) => (id == null ? null : S.units.find((u) => u.id === id) || null);
export const mine = (S) => S.units.filter((u) => u.side === 0);
export const nests = (S) => S.units.filter((u) => u.kind === 'nest');

// ---------------------------------------------------------------- what a player may ask

export const orders = {
  // Go there, each to a place of its own around it, shooting at what comes in range.
  go(S, { ids, x, z }) {
    const us = ids.map((id) => unitOf(S, id)).filter((u) => u?.side === 0 && !u.by);
    const spot = { x, z };
    keepOff(spot, 1.6);
    // those nearest it get the middle places, so nobody has to cross the others
    us.sort((a, b) => between(a, spot) - between(b, spot));
    us.forEach((u, i) => {
      const ring = Math.ceil((Math.sqrt(12 * i + 9) - 3) / 6), k = i - 3 * ring * (ring - 1) - 1;
      const at = ring ? { x: spot.x + Math.cos(k / (ring * 6) * Math.PI * 2) * ring * 4.2, z: spot.z + Math.sin(k / (ring * 6) * Math.PI * 2) * ring * 4.2 } : { ...spot };
      keepOff(at, KINDS[u.kind].r + 0.3);
      if (!clear(spot.x, spot.z, at.x, at.z)) Object.assign(at, spot);      // (its place is behind a rock)
      Object.assign(u, { order: { do: 'go', ...at }, home: at, foe: null, best: null });
    });
  },
  attack(S, { ids, foe }) {
    const f = unitOf(S, foe);
    if (!f || f.side === 0) return;
    for (const id of ids) { const u = unitOf(S, id); if (u?.side === 0 && !u.by) Object.assign(u, { order: { do: 'attack', foe }, foe }); }
  },
  // Stay with a unit (the one you are in) and fight beside it.
  follow(S, { ids, who }) {
    for (const id of ids) { const u = unitOf(S, id); if (u?.side === 0 && !u.by && id !== who) Object.assign(u, { order: { do: 'follow', who }, foe: null }); }
  },
  stay(S, { ids }) {
    for (const id of ids) { const u = unitOf(S, id); if (u?.side === 0 && !u.by) Object.assign(u, { order: null, home: { x: u.x, z: u.z } }); }
  },
  // Into a unit, and out of it.
  enter(S, { id, by }) {
    const u = unitOf(S, id);
    if (!u || u.side !== 0 || u.by || S.back > 0 || S.over) return;
    for (const o of S.units) if (o.by === by) leave(o);
    Object.assign(u, { by, order: null, foe: null, vx: 0, vz: 0, vy: 0 });
  },
  leave(S, { by }) { for (const u of S.units) if (u.by === by) leave(u); },
  // Where a player's own unit is and faces: their phone moves it (drive, below).
  at(S, { by, x, z, y, a, aim }) { const u = S.units.find((o) => o.by === by); if (u) Object.assign(u, { x, z, y, a, aim }); },
  // A shot of the player's own: from its eye along yaw and pitch.
  fire(S, { by, yaw, pitch, eye }) {
    const u = S.units.find((o) => o.by === by);
    if (!u || u.cool > 0) return;
    const K = KINDS[u.kind], hit = look(S, eye, yaw, pitch);
    u.cool = K.every * (K.bolt ? 0.8 : 0.45);
    const from = { x: u.x, y: u.y + K.mid + (K.bolt ? 1.1 : 0.2), z: u.z };
    if (K.bolt) shoot(S, u, from, hit, K.dmg * 1.5);
    else {
      S.news.push({ what: 'shot', by, side: 0, from, to: hit });
      if (hit.id != null) harm(S, unitOf(S, hit.id), u, K.dmg * 1.1 * (hit.core ? CORED : 1), hit);
    }
  },
};
function leave(u) { delete u.by; delete u.aim; Object.assign(u, { order: null, home: { x: u.x, z: u.z }, y: height(u.x, u.z) }); }

// What is seen from `eye` in that direction: the first foe, rock or ground. Foes are a little wider than they look: thumbs.
export const dirOf = (yaw, pitch) => ({ x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(yaw) * Math.cos(pitch) });
export function look(S, eye, yaw, pitch, far = 60) {
  const d = dirOf(yaw, pitch);
  let t = far * firstRock(eye.x, eye.z, eye.x + d.x * far, eye.z + d.z * far), id = null, core = false;
  if (d.y < -0.01) t = Math.min(t, (eye.y - height(eye.x, eye.z)) / -d.y);
  for (const u of S.units) {
    if (u.side === 0) continue;
    const K = KINDS[u.kind], ex = u.x - eye.x, ey = u.y + K.mid - eye.y, ez = u.z - eye.z;
    const along = ex * d.x + ey * d.y + ez * d.z;
    if (along < 0.5 || along - K.r > t) continue;
    const off = Math.hypot(ex - d.x * along, (ey - d.y * along) * (u.kind === 'nest' ? 0.7 : 1), ez - d.z * along);
    if (off < K.r + 0.35 + along * 0.008) { t = Math.max(0.5, along - K.r * 0.5); id = u.id; core = off < CORE + along * 0.004; }
  }
  return { x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t, id, core, far: t };
}

// ---------------------------------------------------------------- blows

function harm(S, u, by, dmg, at = null) {
  if (!u || u.hp <= 0) return;
  const from = by && KINDS[by.kind];
  if (from?.good === u.kind) dmg *= GOOD;
  if (u.by) dmg *= DRIVEN;
  u.hp -= dmg; u.hurt = 0.15;
  if (u.kind === 'nest' && by && !((u.alarm || 0) > S.t)) {
    u.alarm = S.t + 5;
    for (const o of S.units) if (o.side === 1 && KINDS[o.kind].speed && !o.foe && between(o, u) < ALARM) o.foe = by.id, o.raid = 1;
  }
  S.news.push({ what: 'hit', id: u.id, kind: u.kind, side: u.side, mine: u.by || null, by: by?.by || null, core: !!at?.core, dead: u.hp <= 0,
    at: at ? { x: at.x, y: at.y, z: at.z } : { x: u.x, y: u.y + KINDS[u.kind].mid, z: u.z }, from: by ? { x: by.x, z: by.z } : null });
  if (u.hp > 0) { if (by && !u.by && !u.foe && KINDS[u.kind].speed && u.order?.do !== 'go') u.foe = by.id; return; }
  if (u.side === 0) S.lost++; else S.downed++;
}
function shoot(S, u, from, to, dmg) {
  const K = KINDS[u.kind], dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1;
  S.bolts.push({ x: from.x, y: from.y, z: from.z, vx: dx / d * K.bolt, vy: dy / d * K.bolt, vz: dz / d * K.bolt, side: u.side, by: u.id, dmg, life: 65 / K.bolt, core: !!to.core });
  S.news.push({ what: 'launch', side: u.side, by: u.by || null, from });
}
function blow(S, u, foe) {
  const K = KINDS[u.kind];
  u.cool = K.every * (0.9 + Math.random() * 0.2);
  const from = { x: u.x, y: u.y + K.mid + 0.2, z: u.z };
  if (K.bolt) shoot(S, u, from, { x: foe.x, y: foe.y + KINDS[foe.kind].mid, z: foe.z }, K.dmg);
  else {
    if (K.range > 4) S.news.push({ what: 'shot', side: u.side, from, to: { x: foe.x, y: foe.y + KINDS[foe.kind].mid, z: foe.z } });
    harm(S, foe, u, K.dmg);
  }
}
function fly(S, dt) {
  for (const b of S.bolts) {
    const ox = b.x, oz = b.z;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
    if (!clear(ox, oz, b.x, b.z) || b.y < height(b.x, b.z)) b.life = 0;
    const vx = b.x - ox, vz = b.z - oz, len2 = vx * vx + vz * vz || 1;
    for (const u of S.units) {
      if (u.side === b.side || u.hp <= 0) continue;
      const K = KINDS[u.kind], t = Math.max(0, Math.min(1, ((u.x - ox) * vx + (u.z - oz) * vz) / len2));
      if (Math.hypot(ox + vx * t - u.x, oz + vz * t - u.z) > K.r + 0.35 || Math.abs(b.y - u.y - K.mid) > K.r + 1.4) continue;
      harm(S, u, unitOf(S, b.by) || null, b.dmg * (b.core ? CORED : 1), { x: b.x, y: b.y, z: b.z, core: b.core });
      b.life = 0;
      break;
    }
    if (b.life <= 0) S.news.push({ what: 'burst', side: b.side, at: { x: b.x, y: b.y, z: b.z } });
  }
  S.bolts = S.bolts.filter((b) => b.life > 0);
}

// ---------------------------------------------------------------- units by themselves

const reach = (u, foe) => KINDS[u.kind].range + KINDS[foe.kind].r + KINDS[u.kind].r;
const canHit = (u, foe) => between(u, foe) < reach(u, foe) && (KINDS[u.kind].range < 4 || clear(u.x, u.z, foe.x, foe.z));

function nearestFoe(S, u, far) {
  let best = null, d = far;
  for (const o of S.units) {
    if (o.side === u.side || o.hp <= 0) continue;
    let e = between(u, o) - KINDS[o.kind].r;
    if (o.kind === 'nest') e += 8;                                // what shoots back comes first
    if (KINDS[u.kind].good === o.kind) e -= 4;                    // and what it is good against
    if (e < d) { d = e; best = o; }
  }
  return best;
}

function think(S, u, dt) {
  const K = KINDS[u.kind], o = u.order;
  let foe = unitOf(S, u.foe);
  if (!foe || foe.hp <= 0) { foe = null; u.foe = null; }
  if ((u.see = (u.see ?? Math.random() * 0.3) - dt) <= 0) {
    u.see = 0.3;
    if (o?.do !== 'attack') { const n = nearestFoe(S, u, K.sight); if (n || !u.raid) { foe = n; u.foe = n?.id ?? null; } }
  }
  // sent at a nest: whoever guards it and is in reach comes first
  if (o?.do === 'attack' && foe?.kind === 'nest') { const g = unitOf(S, u.guard); if (g && canHit(u, g)) foe = g; else if (u.see === 0.3) { const n = nearestFoe(S, u, K.range); u.guard = n && n.kind !== 'nest' ? n.id : null; } }
  if (foe && u.cool <= 0 && canHit(u, foe)) blow(S, u, foe);
  if (foe && canHit(u, foe)) u.face = Math.atan2(foe.z - u.z, foe.x - u.x); else u.face = null;

  // where to
  let to = null, near = 0.6;
  if (o?.do === 'go') { to = o; }
  else if (o?.do === 'attack') { if (!foe) { u.order = null; u.home = { x: u.x, z: u.z }; } else to = chase(u, foe); }
  else if (o?.do === 'follow') {
    const lead = unitOf(S, o.who);
    if (!lead) { u.order = null; u.home = { x: u.x, z: u.z }; }
    else if (between(u, lead) > 9 || !foe) { to = lead; near = 5; } else to = chase(u, foe);
  } else if (foe && (u.raid || (between(foe, u.home) < K.sight + 6 && between(u, u.home) < 16))) to = chase(u, foe);
  else if (u.raid) { const n = nearestFoe(S, u, 999); if (n) to = n; }       // (a wave: it comes for you wherever you are)
  else to = u.home;

  let vx = 0, vz = 0;
  if (to && Math.hypot(to.x - u.x, to.z - u.z) > near) {
    const way = wayTo(u.x, u.z, to.x, to.z, Math.min(1.3, K.r));
    if (way === undefined) { vx = u.vx || 0; vz = u.vz || 0; }                 // (its way is made next step)
    else if (way) { const slow = Math.min(1, Math.hypot(to.x - u.x, to.z - u.z) / 2 + 0.3); vx = way.x * K.speed * slow; vz = way.z * K.speed * slow; }
  } else if (o?.do === 'go') u.order = null;
  // a crowd at the place: near enough, and getting no nearer, is there
  if (u.order?.do === 'go') {
    const d = Math.hypot(o.x - u.x, o.z - u.z);
    if (d < (u.best ?? Infinity) - 0.3) { u.best = d; u.stuck = 0; } else if ((u.stuck = (u.stuck || 0) + dt) > (d < 6 ? 0.8 : 4)) { u.order = null; u.home = { x: u.x, z: u.z }; }
  }
  const grip = 1 - Math.exp(-dt * (u.kind === 'buggy' ? 3.5 : 9));
  u.vx = (u.vx || 0) + (vx - (u.vx || 0)) * grip; u.vz = (u.vz || 0) + (vz - (u.vz || 0)) * grip;
  u.x += u.vx * dt; u.z += u.vz * dt;
  if (Math.hypot(u.vx, u.vz) > 0.8) u.a = turn(u.a, Math.atan2(u.vz, u.vx), dt * 7);
  else if (u.face != null && u.kind !== 'buggy') u.a = turn(u.a, u.face, dt * 7);
}
// Near enough to hit it, with nothing in between; else on toward it.
function chase(u, foe) {
  if (!canHit(u, foe)) return foe;
  return KINDS[u.kind].range < 4 || between(u, foe) < reach(u, foe) * 0.92 ? null : foe;
}

function apart(S) {
  const us = S.units;
  for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
    const a = us[i], b = us[j], min = KINDS[a.kind].r + KINDS[b.kind].r;
    const dx = b.x - a.x, dz = b.z - a.z;
    if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.01, nx = d2 ? dx / d : 1, nz = dz / d, push = (min - d) * 0.5;
    const wa = weight(a), wb = weight(b), sum = wa + wb;
    if (!sum) continue;
    a.x -= nx * push * 2 * wa / sum; a.z -= nz * push * 2 * wa / sum;
    b.x += nx * push * 2 * wb / sum; b.z += nz * push * 2 * wb / sum;
  }
}
// How easily it is pushed: a nest never, a player's own hardly.
const weight = (u) => (u.kind === 'nest' ? 0 : u.by ? 0.15 : u.kind === 'buggy' ? 0.5 : 1);

// ---------------------------------------------------------------- the player's own unit
// c: { x, y } the stick (y down), yaw where they look, hop. Runs on the player's phone; the battle hears where it is.
export function drive(u, c, dt) {
  const K = KINDS[u.kind];
  const fx = Math.cos(c.yaw), fz = Math.sin(c.yaw), ground = height(u.x, u.z), down = u.y <= ground + 0.05;
  u.vx ||= 0; u.vz ||= 0; u.vy ||= 0;
  if (u.kind === 'buggy') {
    const v = u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a), go = -c.y, back = go < -0.3;
    // it turns toward where you look, and further with the stick; the faster, the quicker (standing it hardly turns)
    if (Math.abs(v) > 0.4) {
      const want = c.yaw + c.x * 0.9, by = dt * 2.6 * Math.min(1, Math.abs(v) / 7);
      if (back) u.a = wrap(u.a - c.x * by); else u.a = wrap(turn(u.a, want, by));
    }
    const push = Math.abs(c.x) > 0.3 && Math.abs(go) < 0.3 ? 0.45 : go;           // (steering alone rolls it on)
    const top = K.speed * 1.35 * (c.boost ? 1.5 : 1) * (back ? 0.4 : 1);
    if (down) {
      const s = v + (push * top - v) * (1 - Math.exp(-dt * (c.boost ? 2.6 : 1.7)));
      // what it slides sideways wears off, slower than on rails: it drifts a little
      const slide = (u.vz * Math.cos(u.a) - u.vx * Math.sin(u.a)) * Math.exp(-dt * 5);
      u.vx = Math.cos(u.a) * s - Math.sin(u.a) * slide; u.vz = Math.sin(u.a) * s + Math.cos(u.a) * slide;
    }
  } else {
    const s = K.speed * 1.35, wx = (-c.y * fx - c.x * fz) * s, wz = (-c.y * fz + c.x * fx) * s, grip = 1 - Math.exp(-dt * (down ? 12 : 3));
    u.vx += (wx - u.vx) * grip; u.vz += (wz - u.vz) * grip;
    u.a = c.yaw;
    if (c.hop && down) { u.vy = 7.5; u.y = ground + 0.06; }
  }
  const bx = u.x, bz = u.z;
  u.x += u.vx * dt; u.z += u.vz * dt;
  if (keepOff(u, K.r) && dt) { u.vx = (u.x - bx) / dt * 0.7; u.vz = (u.z - bz) / dt * 0.7; }
  // up and down: over the top of a mound it flies
  const g = height(u.x, u.z);
  u.vy -= 20 * dt; u.y += u.vy * dt;
  let landed = 0;
  if (u.y <= g) { landed = -u.vy; const rise = (g - ground) / (dt || 1); u.y = g; u.vy = u.kind === 'buggy' ? Math.max(0, Math.min(9, rise)) : 0; }
  return landed;
}

// ---------------------------------------------------------------- a step

export function step(S, dt) {
  S.news = [];
  if (S.over) return;
  newStep();
  S.t += dt;
  S.back = Math.max(0, S.back - dt);
  for (const u of S.units) {
    u.cool = Math.max(0, u.cool - dt);
    if (u.hurt > 0) u.hurt -= dt;
    if (u.by) ram(S, u);
    else if (KINDS[u.kind].speed) think(S, u, dt);
    else if (S.mode === 'map') hatch(S, u, dt);
  }
  apart(S);
  for (const u of S.units) if (!u.by && KINDS[u.kind].speed) { keepOff(u, KINDS[u.kind].r); u.y = height(u.x, u.z); }
  fly(S, dt);
  if (S.units.some((u) => u.by && u.hp <= 0)) S.back = BACK_IN;
  S.units = S.units.filter((u) => u.hp > 0);
  if (S.mode === 'crowd') { refill(S); return; }
  help(S, dt);
  waves(S, dt);
  if (!nests(S).length) S.over = 'won';
  else if (!mine(S).length) S.over = 'lost';
}

// Driving into them hurts them, by how fast.
function ram(S, u) {
  const K = KINDS[u.kind], v = Math.hypot(u.vx || 0, u.vz || 0);
  if (!K.ram || v < 8) return;
  for (const o of S.units) {
    if (o.side === u.side || o.kind === 'nest' || (o.rammed || 0) > S.t || between(u, o) > K.r + KINDS[o.kind].r + 0.4) continue;
    o.rammed = S.t + 0.7;
    harm(S, o, u, K.ram * v / K.speed);
  }
}
function hatch(S, nest, dt) {
  if ((nest.hatch -= dt * (nest.alarm > S.t ? HURRY : 1)) > 0) return;
  nest.hatch = HATCH;
  if (S.units.filter((u) => u.side === 1 && u.kind !== 'nest').length >= ALIENS) return;
  const a = Math.random() * 6.28, n = nest.count = (nest.count || 0) + 1;
  spawn(S, n % 3 === 0 ? 'lancer' : 'skitter', nest.x + Math.cos(a) * 5, nest.z + Math.sin(a) * 5);
}
// Every so often some of them come for you; more each time.
function waves(S, dt) {
  if ((S.wave -= dt) > 0) return;
  S.wave = WAVE;
  const idle = S.units.filter((u) => u.side === 1 && KINDS[u.kind].speed && !u.raid).sort(() => Math.random() - 0.5).slice(0, 2 + S.waves);
  if (!idle.length) return;
  S.waves++;
  for (const u of idle) u.raid = 1;
  S.news.push({ what: 'wave', n: idle.length });
}
function help(S, dt) {
  if (mine(S).length >= MOST) { S.help = HELP_EVERY; return; }
  if ((S.help -= dt) > 0) return;
  S.help = HELP_EVERY;
  const u = spawn(S, S.helped++ % 3 === 2 ? 'buggy' : 'rifle', PAD.x, PAD.z);
  u.home = { x: PAD.x + 6, z: PAD.z - 2 + (S.helped % 3) * 4 };
  S.news.push({ what: 'help', id: u.id, kind: u.kind });
}
// The crowd stays sixty.
function refill(S) {
  for (const side of [0, 1]) {
    for (let n = S.units.filter((u) => u.side === side).length; n < 30; n++) {
      const x = (side ? 1 : -1) * (26 + Math.random() * 14), z = 18 + Math.random() * 20;
      spawn(S, n % 3 === 2 ? (side ? 'lancer' : 'buggy') : side ? 'skitter' : 'rifle', x, z, { raid: 1 });
    }
  }
}

// ---------------------------------------------------------------- saving

export const pack = (S) => JSON.parse(JSON.stringify({ ...S, news: [], units: S.units.map(({ by, aim, face, see, ...u }) => u) },
  (key, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)));
export function unpack(d) {
  if (!Array.isArray(d?.units) || !Array.isArray(d.bolts) || d.units.some((u) => !KINDS[u.kind])) throw new Error('not a battle');
  return { ...d, news: [] };
}
export { ROCKS };
