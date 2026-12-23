// Rivet Raid: the game rules. Everything that matters lives in the plain object S (saved
// as JSON); the level grid L is rebuilt from S.level. Randomness comes from S.rng (a seeded
// mulberry32), never Math.random, so the same inputs play out the same way.
//
// io: { sound(name | tone spec), text(x, y, str, color), shake(px) } from game.js.
//
// One or two heroes: S.hero is always player 1 (Rook); S.hero2, only in a two-phone game, is
// player 2 (Wren). step() takes one input pad per hero, either k.input itself (one phone) or
// padFromBits() of the bits the two phones swap in lockstep, so both phones play the same game.

import { buildLevel, TILE, T, LEVEL_COUNT } from './levels.js';
import { V } from './vfx.js';

export const W = 320, H = 225;
const GRAV = 640;

export let S = null;
export let L = null;
let io = { sound() {}, text() {}, shake() {} };
export function setIO(x) { io = x; }

// ---------------------------------------------------------------- random

export function rng() {
  let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rng() * (b - a);

// ---------------------------------------------------------------- weapons

export const WEAPONS = {
  P: { name: 'PISTOL', rate: 0.2, ammo: Infinity, color: '#cfd6e0' },
  H: { name: 'RATTLER', rate: 0.065, ammo: 200, color: '#ff6a5a' },
  S: { name: 'FANSHOT', rate: 0.32, ammo: 40, color: '#6ab4ff' },
  R: { name: 'ROCKETS', rate: 0.42, ammo: 24, color: '#7ce07a' },
  F: { name: 'FLAMER', rate: 0.045, ammo: 140, color: '#ffa040' },
};

// Every kind of thing in the world: size, health, points.
export const DEF = {
  rifle:     { w: 10, h: 20, hp: 2, score: 100, soldier: true },
  grenadier: { w: 10, h: 20, hp: 2, score: 150, soldier: true },
  shield:    { w: 12, h: 20, hp: 6, score: 300, soldier: true },
  jet:       { w: 12, h: 18, hp: 3, score: 200, soldier: true, fly: true },
  turret:    { w: 16, h: 14, hp: 14, score: 400 },
  tank:      { w: 40, h: 22, hp: 40, score: 1500 },
  crate:     { w: 14, h: 14, hp: 3, score: 10, prop: true },
  barrel:    { w: 12, h: 16, hp: 2, score: 50, prop: true },
  pris:      { w: 12, h: 16, hp: 1 },
  mech:      { w: 22, h: 28, hp: 14 },
  pickup:    { w: 12, h: 12, hp: 1 },
  boss:      { w: 10, h: 10, hp: 1 },
};

// ---------------------------------------------------------------- state

function newHero(x, y) {
  return { x, y, w: 10, h: 22, vx: 0, vy: 0, face: 1, onGround: false, crouch: false, aimX: 1, aimY: 0,
    weapon: 'P', ammo: 0, spare: null, grenades: 10, fireT: 0, inv: 2, dead: 0, mech: 0, run: 0, knife: 0,
    shootT: 0, dropT: 0, throwT: 0 };
}

export function newState(seed = 12345, players = 1) {
  const s = { phase: 'title', phaseT: 0, level: 0, rng: seed | 0, score: 0, lives: 2, credits: 3, nextLife: 30000,
    hero: newHero(48, 300), ents: [], shots: [], cam: { x: 0, y: 200 }, spawnIdx: 0, nextId: 1, t: 0,
    rescued: 0, kills: 0, bossId: 0, bossDown: 0, levelScore: 0 };
  // two players share the score, the lives (a few more of them) and the credits
  if (players > 1) { s.hero2 = newHero(64, 300); s.lives = 4; }
  return s;
}

// Every hero in play: [Rook] alone, [Rook, Wren] on two phones.
export function heroes() { return S.hero2 ? [S.hero, S.hero2] : [S.hero]; }
const alive = (h) => !h.dead && !h.out;

export function setState(s) { S = s; L = buildLevel(S.level); }

export function startLevel(i) {
  S.level = i; L = buildLevel(i);
  heroes().forEach((h, n) => {
    Object.assign(h, newHero(L.start[0] + n * 18, L.start[1] - 22), { weapon: h.weapon, ammo: h.ammo, spare: h.spare, grenades: Math.max(10, h.grenades) });
    if (h.out) h.out = 0;   // a new mission brings everyone back
  });
  S.ents = []; S.shots = []; S.spawnIdx = 0; S.bossId = 0; S.bossDown = 0;
  S.cam = { x: 0, y: Math.max(0, Math.min(L.pxH - H, L.start[1] - 180)) };
  S.phase = 'play'; S.phaseT = 0; S.rescued = 0; S.levelScore = S.score;
  V.clear();
}

// ---------------------------------------------------------------- tiles and bodies

export function tileAt(px, py) {
  const c = Math.floor(px / TILE), r = Math.floor(py / TILE);
  if (c < 0 || c >= L.w) return T.METAL;
  if (r < 0 || r >= L.h) return T.AIR;
  return L.tiles[r * L.w + c];
}
const solid = (px, py) => { const t = tileAt(px, py); return t === T.GROUND || t === T.METAL; };

// The y of the first surface at or below row `fromRow` in the column under px.
export function surfaceY(px, fromRow = 0) {
  for (let r = Math.max(0, fromRow); r < L.h; r++) {
    const t = tileAt(px, r * TILE + 1);
    if (t === T.GROUND || t === T.METAL || t === T.PLAT) return r * TILE;
  }
  return L.pxH + 50;
}

// Move a box through the tiles. Steps up single-tile ledges when `step` is set.
function move(b, dt, { step = false, drop = false } = {}) {
  let nx = b.x + b.vx * dt;
  b.hitWall = false;
  if (b.vx !== 0) {
    const edge = b.vx > 0 ? nx + b.w : nx;
    let blocked = false;
    for (const yy of [b.y + 1, b.y + b.h / 2, b.y + b.h - 1]) if (solid(edge, yy)) blocked = true;
    if (blocked && step && b.onGround) {
      // a one-tile ledge: step up onto it if there's room above
      const top = Math.floor((b.y + b.h - 1) / TILE) * TILE;
      if (!solid(edge, top - 1) && !solid(edge, top - b.h / 2) && !solid(edge, top - b.h + 1) && !solid(b.x + b.w / 2, top - b.h + 1)) { b.y = top - b.h; blocked = false; }
    }
    if (blocked) {
      nx = b.vx > 0 ? Math.floor(edge / TILE) * TILE - b.w - 0.01 : (Math.floor(edge / TILE) + 1) * TILE + 0.01;
      b.vx = 0; b.hitWall = true;
    }
  }
  b.x = nx;
  const oldBottom = b.y + b.h;
  let ny = b.y + b.vy * dt;
  b.onGround = false;
  if (b.vy >= 0) {
    const bottom = ny + b.h;
    const rowTop = Math.floor(bottom / TILE) * TILE;
    for (const xx of [b.x + 1, b.x + b.w / 2, b.x + b.w - 1]) {
      const t = tileAt(xx, bottom);
      if (t === T.GROUND || t === T.METAL || (t === T.PLAT && !drop && oldBottom <= rowTop + 1)) {
        ny = rowTop - b.h; b.vy = 0; b.onGround = true; break;
      }
    }
  } else {
    for (const xx of [b.x + 1, b.x + b.w - 1]) {
      if (solid(xx, ny)) { ny = (Math.floor(ny / TILE) + 1) * TILE; b.vy = 0; break; }
    }
  }
  b.y = ny;
}

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const cx = (e) => e.x + e.w / 2, cy = (e) => e.y + e.h / 2;
const inHazard = (e) => tileAt(cx(e), e.y + e.h - 2) === T.HAZARD || e.y > L.pxH;

export function getEnt(id) { return S.ents.find((e) => e.id === id); }

// What enemies aim at: a hero, or the walker the hero rides.
function bodyOf(h) {
  if (h.mech) { const m = getEnt(h.mech); if (m) return m; }
  return h;
}
// The living hero nearest to (x, y) (alone: the hero, living or not).
function nearestHero(x, y) {
  if (!S.hero2) return S.hero;
  let best = null, bd = Infinity;
  for (const h of heroes()) {
    if (!alive(h)) continue;
    const b = bodyOf(h), d = Math.abs(cx(b) - x) + Math.abs(cy(b) - y) * 0.5;
    if (d < bd) { bd = d; best = h; }
  }
  return best || S.hero;
}
const riderOf = (m) => heroes().find((h) => h.mech === m.id);

// ---------------------------------------------------------------- spawning

export function spawn(type, x, o = {}) {
  const d = DEF[type] || DEF.boss;
  const e = { id: S.nextId++, t: type, x: x - d.w / 2, y: 0, w: d.w, h: d.h, vx: 0, vy: 0, hp: d.hp, face: -1,
    state: 'idle', timer: 0.6 + rng() * 0.8, flash: 0, onGround: false, age: 0, ...o };
  if (o.row != null) e.y = o.row * TILE - e.h;
  else if (o.y != null) e.y = o.y;
  else e.y = surfaceY(x) - e.h;
  if (type === 'jet') { e.x = S.cam.x + W + 8; e.y = S.cam.y + 40 + rng() * 20; }
  if (type === 'mech') { e.shells = 10; e.gunA = 0; }
  if (type === 'pris') e.state = 'bound';
  if (type === 'boss') setupBoss(e);
  S.ents.push(e);
  return e;
}

function runSpawns() {
  while (S.spawnIdx < L.spawns.length) {
    const sp = L.spawns[S.spawnIdx];
    if (sp.type === 'boss' ? S.cam.x < L.arena - 2 : sp.x > S.cam.x + W + 48) break;
    S.spawnIdx++;
    const { x, type, ...o } = sp;
    spawn(type, x, o);
  }
}

// ---------------------------------------------------------------- shots and blasts

function shot(o) { S.shots.push({ life: 2, r: 1, dmg: 1, foe: false, kind: 'bullet', ...o }); }

function blast(x, y, r, dmg, byHero, { big = false } = {}) {
  V.boom(x, y, r, { flash: big ? 0.6 : r > 24 ? 0.25 : 0 });
  io.shake(big ? 7 : Math.min(5, r / 6));
  io.sound('explode');
  for (const e of [...S.ents]) {
    if (e.dying || e.t === 'pickup' || e.t === 'pris' || e.t === 'mech') continue;
    if (!byHero && e.t !== 'barrel') continue;
    const dx = cx(e) - x, dy = cy(e) - y;
    if (Math.hypot(Math.max(0, Math.abs(dx) - e.w / 2), Math.max(0, Math.abs(dy) - e.h / 2)) < r) damage(e, dmg, { blast: true, x });
  }
  if (!byHero) {
    for (const h of heroes()) {
      const tg = bodyOf(h);
      const dx = cx(tg) - x, dy = cy(tg) - y;
      if (Math.hypot(Math.max(0, Math.abs(dx) - tg.w / 2), Math.max(0, Math.abs(dy) - tg.h / 2)) < r * 0.8) hurtHero(h, 3);
    }
  }
}

// ---------------------------------------------------------------- damage

function award(pts, x, y, color = '#ffe08a') {
  S.score += pts;
  if (pts >= 50) io.text(x, y, String(pts), color);
  if (S.score >= S.nextLife) { S.nextLife += 30000; S.lives++; io.text(cx(S.hero), S.hero.y - 10, '1UP', '#7ce07a'); io.sound('power'); }
}

export function damage(e, dmg, { blast: isBlast = false, knife = false, from = null } = {}) {
  if (e.dying || e.hp <= 0) return false;
  if (e.t === 'pris') { freePrisoner(e, nearestHero(cx(e), cy(e))); return true; }
  if (e.t === 'pickup' || e.t === 'mech') return false;
  if (e.t === 'boss') return bossDamage(e, dmg, from);
  // a raised shield stops shots from the front
  if (e.t === 'shield' && e.state !== 'fire' && !isBlast && !knife && from && Math.sign(from.vx) === -e.face && Math.abs(from.vx) > Math.abs(from.vy)) {
    V.hit(e.face > 0 ? e.x + e.w : e.x, from.y, '#cfd6e0');
    io.sound({ freq: 1400, dur: 0.03, type: 'square', vol: 0.05 });
    return true;
  }
  e.hp -= dmg; e.flash = 0.08;
  if (e.hp <= 0) kill(e, isBlast);
  return true;
}

function kill(e, isBlast) {
  const d = DEF[e.t];
  e.dying = 0.001;
  if (d.soldier) {
    e.vy = -150; e.vx = -e.face * (isBlast ? 110 : 50);
    S.kills++;
    award(d.score, cx(e), e.y);
    io.sound({ freq: 520, to: 140, dur: 0.18, type: 'square', vol: 0.07 });
    if (e.t === 'jet') { e.vy = -40; }
  } else if (e.t === 'crate') {
    award(d.score, cx(e), e.y);
    for (let i = 0; i < 8; i++) V.debris(cx(e), cy(e), i % 2 ? '#a0703a' : '#6e4a26', 0.8);
    io.sound({ freq: 200, dur: 0.06, type: 'square', vol: 0.08 });
    const kind = e.drop || (rng() < 0.35 ? 'C' : null);
    if (kind) spawn('pickup', cx(e), { y: e.y, kind, vy: -100 });
    e.dying = 1;
  } else if (e.t === 'barrel') {
    e.dying = 1;
    award(d.score, cx(e), e.y);
    blast(cx(e), cy(e), 34, 12, true);
  } else {
    // machines: turret, tank
    award(d.score, cx(e), e.y, '#ffd060');
    blast(cx(e), cy(e), e.t === 'tank' ? 40 : 22, 0, true, { big: e.t === 'tank' });
    for (let i = 0; i < 10; i++) V.debris(cx(e), cy(e), i % 2 ? '#2f7f78' : '#3a3530');
    e.dying = 1;
  }
}

function freePrisoner(e, h) {
  if (e.state !== 'bound') return;
  e.state = 'free'; e.timer = 0; e.face = cx(h) < cx(e) ? -1 : 1;
  S.rescued++;
  award(500, cx(e), e.y, '#9fe0ff');
  io.sound('power');
}

function hurtHero(h, n = 1) {
  if (h.dead || h.out || h.inv > 0 || S.phase !== 'play') return;
  if (h.mech) {
    const m = getEnt(h.mech);
    if (m) {
      m.hp -= n; m.flash = 0.1;
      io.sound('hit');
      if (m.hp <= 0) mechBreak(m);
      return;
    }
  }
  h.dead = 0.001; h.vy = -200; h.vx = -h.face * 50;
  io.sound('die'); io.shake(4);
}

function mechBreak(m) {
  const h = riderOf(m);
  blast(cx(m), cy(m), 30, 6, true);
  for (let i = 0; i < 14; i++) V.debris(cx(m), cy(m), i % 2 ? '#c8642a' : '#5a5048');
  m.gone = true;
  if (h) { h.mech = 0; h.x = cx(m) - h.w / 2; h.y = m.y; h.vy = -260; h.inv = 2; }
}

// ---------------------------------------------------------------- the hero

function heroFire(h, dt, pressed, held) {
  h.fireT -= dt;
  const wp = WEAPONS[h.weapon];
  if (!(pressed || (held && h.fireT <= 0))) return;
  if (!pressed && h.fireT > 0) return;
  if (pressed && h.fireT > 0 && h.weapon !== 'P') return;
  // knife a soldier right in front of you
  for (const e of S.ents) {
    if (e.dying || !DEF[e.t]?.soldier) continue;
    const dx = cx(e) - cx(h);
    if (Math.abs(dx) < 18 && Math.sign(dx || h.face) === h.face && e.y < h.y + h.h && e.y + e.h > h.y) {
      h.knife = 0.22; h.fireT = 0.28;
      damage(e, 5, { knife: true });
      io.sound({ freq: 1800, to: 600, dur: 0.05, type: 'sawtooth', vol: 0.07 });
      return;
    }
  }
  h.fireT = wp.rate;
  h.shootT = 0.12;
  const ax = h.aimX, ay = h.aimY;
  const mx = cx(h) + ax * 10, my = h.y + (h.crouch ? 7 : 8) + ay * 10 + (ax && !ay ? 0 : 0);
  if (h.weapon === 'P') {
    shot({ x: mx, y: my, vx: ax * 340, vy: ay * 340, dmg: 1, life: 0.9 });
    V.muzzle(mx, my, ax, ay); V.casing(cx(h), my, h.face);
    io.sound({ freq: 900, to: 260, dur: 0.06, type: 'square', vol: 0.05 });
  } else if (h.weapon === 'H') {
    const a = Math.atan2(ay, ax) + rr(-0.06, 0.06);
    shot({ x: mx, y: my + rr(-1.5, 1.5), vx: Math.cos(a) * 400, vy: Math.sin(a) * 400, dmg: 1, life: 0.8, kind: 'hbullet' });
    V.muzzle(mx, my, ax, ay, true); V.casing(cx(h), my, h.face);
    io.sound({ freq: 220, to: 90, dur: 0.05, type: 'sawtooth', vol: 0.06 });
  } else if (h.weapon === 'S') {
    const a0 = Math.atan2(ay, ax);
    for (let i = -2; i <= 2; i++) shot({ x: mx, y: my, vx: Math.cos(a0 + i * 0.14) * 300, vy: Math.sin(a0 + i * 0.14) * 300, dmg: 1, life: 0.42, kind: 'pellet' });
    V.muzzle(mx, my, ax, ay, true);
    io.sound({ freq: 160, to: 60, dur: 0.12, type: 'sawtooth', vol: 0.09 });
  } else if (h.weapon === 'R') {
    shot({ x: mx, y: my, vx: ax * 70, vy: ay * 70, ax, ay, dmg: 8, life: 1.6, kind: 'rocket', splash: 26 });
    io.sound({ freq: 120, to: 300, dur: 0.18, type: 'sawtooth', vol: 0.08 });
  } else if (h.weapon === 'F') {
    shot({ x: mx, y: my, vx: ax * 210 + h.vx * 0.5, vy: ay * 210 + rr(-12, 12), dmg: 0.5, life: 0.36, kind: 'flame', pierce: true });
    if (S.t % 0.1 < 0.05) io.sound({ freq: 90, dur: 0.06, type: 'sawtooth', vol: 0.03 });
  }
  if (h.weapon !== 'P' && --h.ammo <= 0) {
    h.weapon = 'P'; h.ammo = 0;
    io.text(cx(h), h.y - 8, 'OUT OF AMMO', '#ff8a7a');
  }
}

function updateHero(h, dt, inp) {
  if (h.out) return;   // out of lives, waiting for a continue (two players)
  h.inv = Math.max(0, h.inv - dt); h.knife = Math.max(0, h.knife - dt); h.shootT = Math.max(0, h.shootT - dt);
  h.dropT = Math.max(0, h.dropT - dt); h.throwT = Math.max(0, h.throwT - dt);
  if (h.dead) {
    h.dead += dt;
    h.vy += GRAV * dt; h.x += h.vx * dt; h.y += Math.min(h.vy * dt, 8);
    if (h.dead > 1.4) respawnHero(h);
    return;
  }
  if (h.mech) { updateRiding(h, dt, inp); return; }

  const d = inp.dir();
  const ix = Math.abs(d.x) > 0.35 ? Math.sign(d.x) : 0, iy = Math.abs(d.y) > 0.45 ? Math.sign(d.y) : 0;
  if (ix) h.face = ix;
  // crouch on the ground (down), but down+A drops through platforms
  const wantCrouch = iy > 0 && h.onGround;
  if (wantCrouch !== h.crouch) {
    if (wantCrouch) { h.y += 8; h.h = 14; } else if (!solid(h.x + 1, h.y - 7) && !solid(h.x + h.w - 1, h.y - 7)) { h.y -= 8; h.h = 22; }
    h.crouch = h.h === 14;
  }
  // aim: up / diagonals; down only in the air
  if (iy < 0) { h.aimX = ix ? ix * 0.7071 : 0; h.aimY = ix ? -0.7071 : -1; }
  else if (iy > 0 && !h.onGround) { h.aimX = ix ? ix * 0.7071 : 0; h.aimY = ix ? 0.7071 : 1; }
  else { h.aimX = h.face; h.aimY = 0; }

  const speed = h.crouch ? 30 : 82;
  h.vx = ix * speed;
  if (h.vx) h.run += dt; else h.run = 0;
  if (inp.pressed('a')) {
    if (iy > 0 && h.onGround && tileAt(cx(h), h.y + h.h + 1) === T.PLAT) { h.dropT = 0.25; h.onGround = false; }
    else if (h.onGround) {
      if (h.crouch) { h.y -= 8; h.h = 22; h.crouch = false; }
      h.vy = -265; io.sound({ freq: 280, to: 560, dur: 0.08, type: 'square', vol: 0.05 });
    }
  }
  if (!inp.held('a') && h.vy < -100) h.vy = -100;       // short hop on a quick tap
  h.vy = Math.min(420, h.vy + GRAV * dt);
  move(h, dt, { step: true, drop: h.dropT > 0 });
  // stay on screen
  if (h.x < S.cam.x + 2) { h.x = S.cam.x + 2; }
  if (h.x + h.w > S.cam.x + W - 2) h.x = S.cam.x + W - 2 - h.w;

  heroFire(h, dt, inp.pressed('b'), inp.held('b'));
  if (inp.pressed('x') && h.grenades > 0 && h.throwT <= 0) {
    h.grenades--; h.throwT = 0.35; h.shootT = 0.15;
    shot({ x: cx(h), y: h.y + 4, vx: h.face * 120 + h.vx * 0.4, vy: -190, kind: 'grenade', dmg: 8, life: 1.8, splash: 28, r: 2 });
    io.sound({ freq: 400, to: 200, dur: 0.08, type: 'triangle', vol: 0.07 });
  }
  // Y: board a walker you touch, else swap between the pistol and a picked-up gun
  if (inp.pressed('y')) {
    const m = S.ents.find((e) => e.t === 'mech' && !e.dying && overlap(e, h) && !riderOf(e));
    if (m) board(h, m);
    else if (h.weapon !== 'P') { h.spare = { w: h.weapon, ammo: h.ammo }; h.weapon = 'P'; h.ammo = 0; io.sound('select'); }
    else if (h.spare) { h.weapon = h.spare.w; h.ammo = h.spare.ammo; h.spare = null; io.sound('select'); }
  }
  // land on a walker to climb in
  h.boardT = Math.max(0, (h.boardT || 0) - dt);
  if (h.vy > 40 && h.boardT <= 0) {
    const m = S.ents.find((e) => e.t === 'mech' && !e.dying && overlap(e, h) && h.y + h.h < e.y + 14 && !riderOf(e));
    if (m) board(h, m);
  }
  if (inHazard(h)) { h.inv = 0; hurtHero(h); }
}

function board(h, m) {
  h.mech = m.id; h.crouch = false; h.h = 22;
  m.face = h.face;
  io.sound('power');
  io.text(cx(m), m.y - 8, 'STRIDER!', '#ffb060');
}

function updateRiding(h, dt, inp) {
  const m = getEnt(h.mech);
  if (!m) { h.mech = 0; return; }
  const d = inp.dir();
  const ix = Math.abs(d.x) > 0.35 ? Math.sign(d.x) : 0, iy = Math.abs(d.y) > 0.45 ? Math.sign(d.y) : 0;
  if (ix) m.face = ix;
  m.vx = ix * 66;
  if (m.vx) m.walk = (m.walk || 0) + dt;
  if (inp.pressed('a') && m.onGround) { m.vy = -230; io.sound({ freq: 160, to: 320, dur: 0.1, type: 'square', vol: 0.06 }); }
  m.vy = Math.min(420, m.vy + GRAV * dt);
  move(m, dt, { step: true });
  if (m.onGround && m.airT > 0.3) { io.shake(2); V.puff(m.x, m.y + m.h); V.puff(m.x + m.w, m.y + m.h); }
  m.airT = m.onGround ? 0 : (m.airT || 0) + dt;
  if (m.x < S.cam.x + 2) m.x = S.cam.x + 2;
  if (m.x + m.w > S.cam.x + W - 2) m.x = S.cam.x + W - 2 - m.w;
  // the arm gun turns toward where you aim
  const ax = iy < 0 ? (ix ? ix * 0.7071 : 0) : (iy > 0 && !m.onGround ? (ix ? ix * 0.7071 : 0) : m.face);
  const ay = iy < 0 ? (ix ? -0.7071 : -1) : (iy > 0 && !m.onGround ? (ix ? 0.7071 : 1) : 0);
  const want = Math.atan2(ay, ax);
  let da = want - m.gunA; da = Math.atan2(Math.sin(da), Math.cos(da));
  m.gunA += da * Math.min(1, 14 * dt);
  m.fireT = (m.fireT || 0) - dt; m.cannonT = (m.cannonT || 0) - dt;
  const gx = cx(m) + Math.cos(m.gunA) * 14, gy = m.y + 10 + Math.sin(m.gunA) * 14;
  if (inp.held('b') && m.fireT <= 0) {
    m.fireT = 0.08;
    const a = m.gunA + rr(-0.05, 0.05);
    shot({ x: gx, y: gy, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, dmg: 1.3, life: 0.8, kind: 'hbullet' });
    V.muzzle(gx, gy, Math.cos(a), Math.sin(a), true); V.casing(cx(m), m.y + 8, m.face);
    io.sound({ freq: 180, to: 80, dur: 0.05, type: 'sawtooth', vol: 0.06 });
  }
  if (inp.pressed('x') && m.cannonT <= 0 && m.shells > 0) {
    m.shells--; m.cannonT = 0.6;
    shot({ x: cx(m) + m.face * 14, y: m.y + 6, vx: m.face * 330, vy: 0, dmg: 12, life: 1.2, kind: 'cannon', splash: 26, r: 3 });
    V.muzzle(cx(m) + m.face * 14, m.y + 6, m.face, 0, true);
    m.vx -= m.face * 40; io.shake(2);
    io.sound({ freq: 110, to: 40, dur: 0.2, type: 'sawtooth', vol: 0.1 });
  }
  if (inp.pressed('y')) {
    // jump out
    h.mech = 0; h.x = cx(m) - h.w / 2; h.y = m.y - 4; h.vy = -260; h.inv = 0.6; h.face = m.face; h.boardT = 1;
    io.sound('jump');
  }
  h.x = cx(m) - h.w / 2; h.y = m.y + 2; h.face = m.face; h.vx = m.vx;
  if (!h.mech) { h.y = m.y - 6; }
  if (inHazard(m)) { m.hp = 0; mechBreak(m); }
}

function respawnHero(h) {
  if (S.lives <= 0) {
    // out of lives: alone, that's the continue screen; two players wait for each other
    h.out = 1;
    if (heroes().every((x) => x.out)) { S.phase = 'continue'; S.phaseT = 0; io.sound('die'); }
    return;
  }
  S.lives--;
  const mate = heroes().find((x) => x !== h && alive(x));
  const x = Math.max(S.cam.x + 40, Math.min(S.cam.x + 160, mate ? bodyOf(mate).x : h.x));
  Object.assign(h, newHero(x, S.cam.y - 10), { grenades: Math.max(10, h.grenades) });
  if (h.out) h.out = 0;
  // drop in from above onto something solid
  let col = x + 5;
  for (let i = 0; i < 30 && surfaceY(col) > L.pxH; i++) col += 16;
  h.x = col - 5; h.y = Math.min(surfaceY(col), L.pxH) - h.h - 70;
  h.inv = 2.5;
}

// ---------------------------------------------------------------- enemies

function soldierShoot(e, tg, speed = 120) {
  const sx = cx(e) + e.face * 8, sy = e.y + 7;
  let ax = e.face, ay = 0;
  const dy = cy(tg) - sy, dx = cx(tg) - sx;
  if (Math.abs(dy) > 30 && Math.abs(dx) < Math.abs(dy) * 2.2) { const a = Math.atan2(dy, dx); ax = Math.cos(a); ay = Math.sin(a); }
  shot({ x: sx, y: sy, vx: ax * speed, vy: ay * speed, foe: true, kind: 'ebullet', life: 2.4 });
  V.muzzle(sx, sy, ax, ay);
  io.sound({ freq: 700, to: 300, dur: 0.05, type: 'square', vol: 0.035 });
}

function updateEnemy(e, dt) {
  const d = DEF[e.t];
  e.age += dt; e.flash = Math.max(0, e.flash - dt); e.timer -= dt;
  if (e.dying) {
    e.dying += dt;
    if (e.t === 'jet') {
      e.vy += GRAV * 0.6 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
      if (solid(cx(e), e.y + e.h) || e.dying > 2) { blast(cx(e), e.y + e.h, 16, 0, true); e.dying = 9; }
    } else if (d.soldier) { e.vy += GRAV * dt; move(e, dt); e.vx *= 0.96; }
    return e.t === 'jet' ? e.dying < 5 : d.soldier ? e.dying < 0.9 : false;
  }
  const tgH = nearestHero(cx(e), cy(e)), tg = bodyOf(tgH);
  const dx = cx(tg) - cx(e), dy = cy(tg) - cy(e);
  const onScreen = e.x + e.w > S.cam.x - 4 && e.x < S.cam.x + W + 4;
  if (inHazard(e) && !d.fly) { e.hp = 0; kill(e, true); return true; }

  switch (e.t) {
    case 'rifle': case 'grenadier': case 'shield': {
      if (e.state === 'idle') {
        if (Math.abs(dx) < 220) { e.state = 'alert'; e.timer = 0.45; e.face = Math.sign(dx) || -1; e.vy = e.onGround ? -90 : e.vy; }
      } else if (e.state === 'alert') {
        if (e.timer <= 0) { e.state = 'walk'; e.range = e.t === 'grenadier' ? rr(100, 150) : e.t === 'shield' ? rr(30, 60) : rr(60, 130); }
      } else {
        e.face = Math.sign(dx) || e.face;
        const far = Math.abs(dx) > e.range + 20, near = Math.abs(dx) < e.range - 25;
        const spd = e.t === 'shield' ? 22 : 34;
        if (e.state === 'walk') {
          e.vx = far ? e.face * spd : near && e.t === 'grenadier' ? -e.face * spd : 0;
          if (!far) { e.state = 'aim'; e.timer = Math.min(e.timer, rr(0.4, 1)); }
        } else if (e.state === 'aim') {
          e.vx = 0;
          if (far) e.state = 'walk';
          if (e.timer <= 0 && onScreen) {
            if (e.t === 'rifle') { soldierShoot(e, tg); e.timer = rr(1.3, 2.4); }
            else if (e.t === 'grenadier') {
              const Tt = 0.9;
              shot({ x: cx(e), y: e.y + 2, vx: Math.max(-160, Math.min(160, dx / Tt)), vy: (dy - 0.5 * GRAV * Tt * Tt) / Tt * 0.9, foe: true, kind: 'egrenade', life: 3, dmg: 1, r: 2, splash: 20 });
              e.throwT = 0.3; e.timer = rr(1.8, 2.8);
              io.sound({ freq: 340, to: 200, dur: 0.07, type: 'triangle', vol: 0.05 });
            } else { e.state = 'fire'; e.timer = 0.9; e.shots = 2; }
          }
        } else if (e.state === 'fire') {
          e.vx = 0;
          if (e.timer < 0.6 && e.shots === 2) { soldierShoot(e, tg); e.shots = 1; }
          if (e.timer < 0.3 && e.shots === 1) { soldierShoot(e, tg); e.shots = 0; }
          if (e.timer <= 0) { e.state = 'aim'; e.timer = rr(2, 3.2); }
        }
        // knife you if you're right on top of them
        if (Math.abs(dx) < 14 && Math.abs(dy) < 18 && e.t !== 'shield') {
          e.stab = (e.stab || 0) + dt;
          if (e.stab > 0.45) { e.stab = -0.6; hurtHero(tgH, 1); }
        } else e.stab = 0;
      }
      e.vy = Math.min(420, e.vy + GRAV * dt);
      move(e, dt, { step: true });
      if (e.onGround && e.vx && !solid(cx(e) + e.face * 8, e.y + e.h + 4) && tileAt(cx(e) + e.face * 8, e.y + e.h + 4) !== T.PLAT) e.vx = 0;   // don't walk off ledges
      e.walkT = e.vx ? (e.walkT || 0) + dt : 0;
      break;
    }
    case 'jet': {
      if (e.state === 'idle') e.state = 'fly';
      e.face = Math.sign(dx) || -1;
      const wantX = cx(tg) + (e.id % 2 ? 70 : -60), wantY = Math.max(S.cam.y + 20, tg.y - 70 + Math.sin(e.age * 2 + e.id) * 12);
      e.vx += Math.sign(wantX - cx(e)) * 120 * dt; e.vx = Math.max(-55, Math.min(55, e.vx));
      e.vy += Math.sign(wantY - e.y) * 140 * dt; e.vy = Math.max(-45, Math.min(45, e.vy));
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.timer <= 0 && onScreen) {
        const a = Math.atan2(dy, dx);
        shot({ x: cx(e), y: cy(e), vx: Math.cos(a) * 115, vy: Math.sin(a) * 115, foe: true, kind: 'ebullet', life: 2.4 });
        io.sound({ freq: 760, to: 320, dur: 0.05, type: 'square', vol: 0.035 });
        e.timer = rr(1.5, 2.4);
      }
      if (S.t % 0.08 < dt) V.flame(e.face > 0 ? e.x : e.x + e.w, e.y + e.h - 2);
      break;
    }
    case 'turret': {
      e.gunA = Math.atan2(dy, dx);
      if (e.timer <= 0 && onScreen) { e.burst = 3; e.timer = rr(2.2, 3); }
      if (e.burst > 0) {
        e.burstT = (e.burstT || 0) - dt;
        if (e.burstT <= 0) {
          e.burst--; e.burstT = 0.14;
          const gx = cx(e) + Math.cos(e.gunA) * 11, gy = e.y + 4 + Math.sin(e.gunA) * 11;
          shot({ x: gx, y: gy, vx: Math.cos(e.gunA) * 140, vy: Math.sin(e.gunA) * 140, foe: true, kind: 'ebullet', life: 2.4 });
          V.muzzle(gx, gy, Math.cos(e.gunA), Math.sin(e.gunA));
          io.sound({ freq: 600, to: 250, dur: 0.05, type: 'square', vol: 0.04 });
        }
      }
      break;
    }
    case 'tank': {
      e.face = Math.sign(dx) || -1;
      if (Math.abs(dx) > 120 && onScreen) e.vx = e.face * 24; else e.vx = 0;
      if (!onScreen) e.vx = 0;
      e.vy = Math.min(420, e.vy + GRAV * dt);
      move(e, dt, { step: true });
      e.tread = (e.tread || 0) + e.vx * dt;
      if (e.timer <= 0 && onScreen) {
        e.timer = rr(2.4, 3.2); e.recoil = 0.25;
        shot({ x: cx(e) + e.face * 26, y: e.y + 5, vx: e.face * 150, vy: 0, foe: true, kind: 'shell', life: 3, r: 3, splash: 22 });
        V.muzzle(cx(e) + e.face * 26, e.y + 5, e.face, 0, true);
        io.sound({ freq: 120, to: 40, dur: 0.2, type: 'sawtooth', vol: 0.09 }); io.shake(1.5);
      }
      e.recoil = Math.max(0, (e.recoil || 0) - dt);
      for (const h of heroes()) if (overlap(e, bodyOf(h))) hurtHero(h, 2);
      break;
    }
    case 'crate': case 'barrel': {
      e.vy = Math.min(420, e.vy + GRAV * dt); move(e, dt);
      break;
    }
  }
  return true;
}

// ---------------------------------------------------------------- prisoners, pickups, walkers

function updateFriend(e, dt) {
  e.age += dt; e.flash = Math.max(0, e.flash - dt);
  if (e.t === 'pris') {
    e.vy = Math.min(420, e.vy + GRAV * dt); move(e, dt);
    if (e.state === 'bound') { const h = heroes().find((x) => overlap(e, x) && alive(x)); if (h) freePrisoner(e, h); return true; }
    e.timer += dt;
    if (e.state === 'free' && e.timer > 0.55) {
      e.state = 'salute';
      const kind = e.drop || 'C';
      spawn('pickup', cx(e) + e.face * 10, { y: e.y - 6, kind, vy: -120 });
      io.sound('coin');
    }
    if (e.state === 'salute' && e.timer > 1.5) { e.state = 'run'; e.face = -1; }
    if (e.state === 'run') { e.vx = -95; e.runT = (e.runT || 0) + dt; }
    return e.x > S.cam.x - 40;
  }
  if (e.t === 'pickup') {
    e.vy = Math.min(300, (e.vy || 0) + GRAV * 0.7 * dt); move(e, dt);
    const h = heroes().find((x) => alive(x) && overlap(e, bodyOf(x)));
    if (h) { collect(h, e.kind); return false; }
    return e.age < 20 && e.x > S.cam.x - 30;
  }
  if (e.t === 'mech') {
    const rider = riderOf(e);
    if (!rider) {
      e.vy = Math.min(420, e.vy + GRAV * dt); e.vx = 0; move(e, dt);
      e.gunA = e.face > 0 ? 0 : Math.PI;
    }
    e.flash = Math.max(0, e.flash - dt);
    return e.x > S.cam.x - 60 || !!rider;
  }
  return true;
}

function collect(h, kind) {
  if (WEAPONS[kind]) {
    if (h.weapon === kind) h.ammo += WEAPONS[kind].ammo;
    else { h.weapon = kind; h.ammo = WEAPONS[kind].ammo; }
    io.text(cx(h), h.y - 10, WEAPONS[kind].name + '!', WEAPONS[kind].color);
    io.sound('power');
  } else if (kind === 'G') {
    h.grenades = Math.min(30, h.grenades + 10);
    io.text(cx(h), h.y - 10, 'GRENADES +10', '#ffd060'); io.sound('coin');
  } else {
    award(1000, cx(h), h.y - 10, '#ffd060'); io.sound('coin');
  }
}

// ---------------------------------------------------------------- shots

function updateShots(dt) {
  const hs = heroes();
  const keep = [];
  for (const s of S.shots) {
    s.life -= dt;
    if (s.kind === 'rocket') {
      const sp = Math.hypot(s.vx, s.vy);
      const ns = Math.min(380, sp + 700 * dt);
      s.vx = s.ax * ns; s.vy = s.ay * ns;
      if (S.t % 0.04 < dt) V.puff(s.x - s.vx * 0.02, s.y - s.vy * 0.02, 2);
    }
    if (s.kind === 'grenade' || s.kind === 'egrenade' || s.kind === 'bomb' || s.kind === 'mortar') s.vy += GRAV * dt;
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
    let dead = s.life <= 0;
    if (s.kind === 'flame') { s.r = 3 + (0.36 - s.life) * 18; V.flame(nx, ny); }
    if (s.kind === 'wave') {
      // a shockwave that runs along the ground
      s.x = nx; s.y = surfaceY(s.x, Math.floor((s.y - 20) / TILE)) - 6;
      if (S.t % 0.05 < dt) V.puff(s.x, s.y + 4, 4);
      for (const h of hs) { const tg = bodyOf(h); if (!h.dead && Math.abs(cx(tg) - s.x) < 8 && tg.y + tg.h > s.y - 2) hurtHero(h, 2); }
      if (s.x < S.cam.x - 10 || dead) continue;
      keep.push(s); continue;
    }
    // hitting the level
    if (solid(nx, ny) || (tileAt(nx, ny) === T.PLAT && s.vy > 0 && (s.kind === 'grenade' || s.kind === 'egrenade'))) {
      if (s.kind === 'grenade' || s.kind === 'egrenade') {
        if (solid(nx, s.y)) s.vx *= -0.5; else { s.vy *= -0.38; s.vx *= 0.7; }
        s.bounces = (s.bounces || 0) + 1;
        if (Math.abs(s.vy) > 40) io.sound({ freq: 300, dur: 0.02, type: 'triangle', vol: 0.03 });
        if (s.bounces > (s.kind === 'egrenade' ? 2 : 1)) dead = true;   // a grenade goes off on its second bounce
      } else if (s.kind === 'flame') { dead = true; }
      else {
        dead = true;
        if (!s.splash) V.hit(nx, ny);
      }
      if (s.kind !== 'grenade' && s.kind !== 'egrenade') { s.x = nx; s.y = ny; }
      if (!dead) { keep.push(s); continue; }
    } else { s.x = nx; s.y = ny; }
    if (s.x < S.cam.x - 40 || s.x > S.cam.x + W + 40 || s.y > L.pxH + 20 || s.y < S.cam.y - 120) dead = true;

    if (!dead && !s.foe) {
      const box = { x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 };
      for (const e of S.ents) {
        if (e.dying || e.t === 'pickup' || e.t === 'mech' || (e.t === 'pris' && e.state !== 'bound')) continue;
        if (s.hitIds && s.hitIds.includes(e.id)) continue;
        if (e.t === 'boss' ? !bossHit(e, box) : !overlap(box, e)) continue;
        if (s.splash) { dead = true; break; }
        damage(e, s.dmg, { from: s });
        V.hit(s.x, s.y, e.t === 'boss' || e.t === 'tank' || e.t === 'turret' ? '#ffe08a' : '#ffffff');
        if (s.pierce) { (s.hitIds ||= []).push(e.id); continue; }
        dead = true; break;
      }
    } else if (!dead && s.foe) {
      for (const h of hs) {
        if (h.dead || h.out) continue;
        if (overlap({ x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 }, h.mech ? bodyOf(h) : { x: h.x + 2, y: h.y + 3, w: h.w - 4, h: h.h - 4 })) {
          if (s.splash) dead = true;
          else { hurtHero(h, 1); dead = true; }
          break;
        }
      }
    }
    if (dead) {
      if (s.splash) blast(s.x, s.y, s.splash, s.dmg, !s.foe);
      continue;
    }
    keep.push(s);
  }
  S.shots = keep;
}

// ---------------------------------------------------------------- bosses

function setupBoss(e) {
  const ax = L.arena;
  const ground = surfaceY(ax + 260);
  e.kind = e.kind || 'dredger';
  e.state = 'enter'; e.timer = 1.2; e.atk = 0;
  if (e.kind === 'dredger') {
    Object.assign(e, { x: ax + 330, y: ground - 74, w: 104, h: 74, homeX: ax + 196 });
    e.parts = [{ dx: 8, dy: 30, w: 92, h: 44, hp: 200, max: 200 }, { dx: 46, dy: 0, w: 40, h: 32, hp: 0, max: 0, shared: true }];
    e.claw = { x: ax + 120, y: ground - 120, state: 'up', t: 0 };
  } else if (e.kind === 'skyhook') {
    Object.assign(e, { x: ax + 340, y: S.cam.y + 46, w: 112, h: 40, homeX: ax + 104 });
    e.parts = [{ dx: 0, dy: 0, w: 112, h: 40, hp: 240, max: 240 }];
  } else {
    Object.assign(e, { x: ax + 330, y: ground - 110, w: 120, h: 110, homeX: ax + 190 });
    // shoulder pods first; then the core that hangs between the legs opens
    e.parts = [
      { dx: 0, dy: 14, w: 30, h: 22, hp: 70, max: 70, pod: true },
      { dx: 90, dy: 14, w: 30, h: 22, hp: 70, max: 70, pod: true },
      { dx: 42, dy: 64, w: 36, h: 36, hp: 130, max: 130, core: true },
    ];
    e.legs = [{ dx: 4, dy: 60, w: 22, h: 50 }, { dx: 94, dy: 60, w: 22, h: 50 }];
  }
  e.hpMax = e.parts.reduce((a, p) => a + p.max, 0);
  S.bossId = e.id;
  io.sound({ freq: 80, to: 40, dur: 0.8, type: 'sawtooth', vol: 0.1 });
}

const partBox = (e, p) => ({ x: e.x + p.dx, y: e.y + p.dy, w: p.w, h: p.h });
// A closed core lets shots pass (they fly on to the pods behind it).
const coreLocked = (e) => e.parts.some((p) => p.pod && p.hp > 0);
function bossHit(e, box) { return e.state !== 'enter' && e.parts.some((p) => (p.hp > 0 || p.shared) && !(p.core && coreLocked(e)) && overlap(box, partBox(e, p))); }

function bossDamage(e, dmg, from) {
  if (e.state === 'enter' || e.state === 'dead') return false;
  // the part that was hit; a locked core shrugs it off
  let part = null;
  if (from) {
    const box = { x: from.x - (from.r || 1), y: from.y - (from.r || 1), w: (from.r || 1) * 2, h: (from.r || 1) * 2 };
    part = e.parts.find((p) => (p.hp > 0 || p.shared) && !(p.core && coreLocked(e)) && overlap(box, partBox(e, p)));
  }
  if (!part) part = e.parts.find((p) => p.hp > 0 && !p.core) || e.parts.find((p) => p.hp > 0);
  if (part?.shared) part = e.parts[0];
  if (!part || part.hp <= 0) return false;
  if (part.core && e.parts.some((p) => p.pod && p.hp > 0)) { V.hit(from?.x ?? cx(e), from?.y ?? cy(e), '#9fb4c8'); return true; }
  part.hp -= dmg; e.flash = 0.06;
  if (part.hp <= 0) {
    part.hp = 0;
    const b = partBox(e, part);
    blast(b.x + b.w / 2, b.y + b.h / 2, 26, 0, true);
    award(2000, b.x + b.w / 2, b.y, '#ffd060');
  }
  if (e.parts.every((p) => p.hp <= 0 || p.shared)) {
    e.state = 'dead'; e.timer = 2.8;
    award(10000, cx(e), e.y, '#ffd060');
    io.sound('clear');
  }
  return true;
}

function bossHpFrac(e) { return e.parts.reduce((a, p) => a + Math.max(0, p.hp), 0) / e.hpMax; }

function updateBoss(e, dt) {
  e.age += dt; e.timer -= dt; e.flash = Math.max(0, e.flash - dt);
  const tg = bodyOf(nearestHero(cx(e), cy(e)));
  const ground = surfaceY(L.arena + 200);
  if (e.state === 'dead') {
    if (Math.floor(e.timer * 8) !== Math.floor((e.timer + dt) * 8)) blast(e.x + rr(0, e.w), e.y + rr(0, e.h), rr(14, 26), 0, true);
    if (e.kind === 'skyhook') { e.vy = (e.vy || 0) + 60 * dt; e.y += e.vy * dt; }
    if (e.timer <= 0) {
      blast(cx(e), cy(e), 50, 0, true, { big: true });
      for (let i = 0; i < 24; i++) V.debris(cx(e), cy(e), i % 2 ? '#d4a640' : '#2f7f78', 1.3);
      S.bossDown = 1;
      return false;
    }
    return true;
  }
  if (e.state === 'enter') {
    e.x += (e.homeX - e.x) * Math.min(1, 1.6 * dt);
    if (e.kind === 'skyhook') e.y = S.cam.y + 46 + Math.sin(e.age * 2) * 4;
    else if (S.t % 0.15 < dt) io.shake(1.5);
    if (e.timer <= 0) { e.state = 'fight'; e.timer = 1; }
    return true;
  }
  const rage = bossHpFrac(e) < 0.5;
  if (e.kind === 'dredger') {
    e.x = e.homeX + Math.sin(e.age * 0.6) * 16;
    const c = e.claw;
    c.t += dt;
    if (c.state === 'up') { c.y += (ground - 130 - c.y) * Math.min(1, 3 * dt); c.x += (cx(tg) - c.x) * Math.min(1, 1.2 * dt); }
    if (e.timer <= 0) {
      const pick = e.atk++ % 3;
      if (pick === 0 || (rage && pick === 2)) { c.state = 'aim'; c.t = 0; c.tx = cx(tg); e.timer = 3.2; }
      else if (pick === 1) {
        for (let i = 0; i < (rage ? 4 : 3); i++) {
          const Tt = 1.1 + i * 0.15, tx = cx(tg) + (i - 1) * 26;
          shot({ x: e.x + 60, y: e.y + 4, vx: (tx - (e.x + 60)) / Tt, vy: ((ground - 4) - (e.y + 4) - 0.5 * GRAV * Tt * Tt) / Tt, foe: true, kind: 'mortar', r: 3, splash: 20, life: 4 });
        }
        io.sound({ freq: 90, to: 50, dur: 0.25, type: 'sawtooth', vol: 0.1 });
        e.timer = 2.6;
      } else {
        if (S.ents.filter((x) => DEF[x.t]?.soldier && !x.dying).length < 3) {
          spawn('rifle', e.x + 50, { y: e.y + 10, state: 'walk', range: 70, face: -1, vy: -160, vx: -60 });
        }
        e.timer = 2;
      }
    }
    if (c.state === 'aim') {
      c.x += (c.tx - c.x) * Math.min(1, 6 * dt);
      if (c.t > 0.9) { c.state = 'slam'; c.vy = 0; }
    } else if (c.state === 'slam') {
      c.vy += 1400 * dt; c.y += c.vy * dt;
      if (c.y >= ground - 18) {
        c.y = ground - 18; c.state = 'stuck'; c.t = 0;
        io.shake(6); io.sound('explode');
        for (let i = 0; i < 8; i++) V.debris(c.x, ground, '#a08a60');
        for (const h of heroes()) { const b = bodyOf(h); if (!h.dead && Math.abs(cx(b) - c.x) < 22 && b.y + b.h > ground - 30) hurtHero(h, 3); }
        if (rage) { shot({ x: c.x - 12, y: ground - 6, vx: -130, vy: 0, foe: true, kind: 'wave', life: 4, r: 4 }); shot({ x: c.x + 12, y: ground - 6, vx: 130, vy: 0, foe: true, kind: 'wave', life: 4, r: 4 }); }
      }
    } else if (c.state === 'stuck' && c.t > 0.8) c.state = 'up';
    // the claw head can be shot too
  } else if (e.kind === 'skyhook') {
    e.x = e.homeX + Math.sin(e.age * (rage ? 0.9 : 0.6)) * 90;
    e.y = S.cam.y + 46 + Math.sin(e.age * 2) * 5;
    if (e.timer <= 0) {
      const pick = e.atk++ % 3;
      if (pick === 0) { e.bombs = rage ? 9 : 6; e.timer = 3; }
      else if (pick === 1) {
        const a0 = Math.atan2(cy(tg) - (e.y + e.h), cx(tg) - cx(e));
        for (let i = -2; i <= 2; i++) shot({ x: cx(e), y: e.y + e.h - 4, vx: Math.cos(a0 + i * 0.22) * 120, vy: Math.sin(a0 + i * 0.22) * 120, foe: true, kind: 'ebullet', life: 3 });
        io.sound({ freq: 500, to: 200, dur: 0.12, type: 'square', vol: 0.06 });
        e.timer = rage ? 1.6 : 2.2;
      } else {
        if (rage && S.ents.filter((x) => x.t === 'jet' && !x.dying).length < 2) { const j = spawn('jet', cx(e)); j.x = cx(e); j.y = e.y + e.h; }
        e.timer = 1.4;
      }
    }
    if (e.bombs > 0) {
      e.bombT = (e.bombT || 0) - dt;
      if (e.bombT <= 0) { e.bombs--; e.bombT = 0.28; shot({ x: cx(e) + rr(-20, 20), y: e.y + e.h, vx: rr(-10, 10), vy: 20, foe: true, kind: 'bomb', r: 3, splash: 18, life: 4 }); io.sound({ freq: 900, to: 400, dur: 0.15, type: 'triangle', vol: 0.04 }); }
    }
  } else {
    // overseer: walks in place, pods shoot, stomps send shockwaves, the core fires rings
    e.x = e.homeX + Math.sin(e.age * 0.5) * 10;
    const podsUp = e.parts.filter((p) => p.pod && p.hp > 0);
    if (e.timer <= 0) {
      const pick = e.atk++ % 3;
      if (pick === 0 && podsUp.length) {
        for (const p of podsUp) {
          const b = partBox(e, p), a = Math.atan2(cy(tg) - (b.y + 6), cx(tg) - (b.x + b.w / 2));
          shot({ x: b.x + 4, y: b.y + 8, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, foe: true, kind: 'shell', r: 3, splash: 16, life: 3 });
        }
        io.sound({ freq: 120, to: 50, dur: 0.2, type: 'sawtooth', vol: 0.09 });
        e.timer = 1.8;
      } else if (pick === 1) {
        e.stomp = 0.5; e.timer = rage ? 1.6 : 2.2;
      } else {
        if (!podsUp.length) {
          const core = partBox(e, e.parts[2]);
          for (let i = 0; i < 10; i++) { const a = Math.PI * (0.55 + i / 11); shot({ x: core.x + core.w / 2, y: core.y + core.h / 2, vx: Math.cos(a) * 100, vy: Math.sin(a) * 100, foe: true, kind: 'ebullet', life: 3.5 }); }
          io.sound({ freq: 300, to: 900, dur: 0.2, type: 'square', vol: 0.06 });
        } else if (S.ents.filter((x) => DEF[x.t]?.soldier && !x.dying).length < 2) spawn('shield', e.x - 10, { state: 'walk', range: 40, face: -1 });
        e.timer = 1.6;
      }
    }
    if (e.stomp > 0) {
      e.stomp -= dt;
      if (e.stomp <= 0) {
        io.shake(5); io.sound('explode');
        shot({ x: e.x - 4, y: ground - 6, vx: rage ? -170 : -130, vy: 0, foe: true, kind: 'wave', life: 5, r: 4 });
        V.puff(e.x + 20, ground, 8); V.puff(e.x + 100, ground, 8);
      }
    }
    for (const h of heroes()) { const b = bodyOf(h); if (e.legs.some((l) => overlap(partBox(e, l), b))) hurtHero(h, 2); }
  }
  return true;
}

// ---------------------------------------------------------------- the step

// pads: one input per hero, each with dir(), held(button), pressed(button) (k.input, or padFromBits()).
export function step(dt, pads) {
  S.t += dt;
  V.update(dt);
  if (S.phase !== 'play') return;
  const h = S.hero;
  const hs = heroes();
  for (let i = 0; i < hs.length; i++) {
    updateHero(hs[i], dt, pads[i] || NO_PAD);
    if (S.phase !== 'play') return;
  }
  // a 1UP brings back a partner who was out of lives
  for (const x of hs) if (x.out && S.lives > 0) respawnHero(x);

  // camera: forward only, locked on the boss arena
  if (!S.hero2) {
    const fx = bodyOf(h);
    const want = Math.min(L.arena, Math.max(0, cx(fx) - 130));
    if (want > S.cam.x) S.cam.x += (want - S.cam.x) * Math.min(1, 8 * dt);
    if (S.cam.x > L.arena) S.cam.x = L.arena;
    const wantY = Math.max(0, Math.min(L.pxH - H, cy(fx) - 168));   // the ground sits low, under a tall sky
    if (!h.dead) S.cam.y += (wantY - S.cam.y) * Math.min(1, 5 * dt);
  } else {
    // two heroes: follow the one in front, but never scroll the one behind off the left edge
    const bodies = hs.filter(alive).map(bodyOf);
    if (bodies.length) {
      let want = Math.min(L.arena, Math.max(0, Math.max(...bodies.map(cx)) - 130));
      want = Math.min(want, Math.min(...bodies.map((b) => b.x)) - 2);
      if (want > S.cam.x) S.cam.x += (want - S.cam.x) * Math.min(1, 8 * dt);
      if (S.cam.x > L.arena) S.cam.x = L.arena;
      const my = bodies.reduce((a, b) => a + cy(b), 0) / bodies.length;
      const wantY = Math.max(0, Math.min(L.pxH - H, my - 168));
      S.cam.y += (wantY - S.cam.y) * Math.min(1, 5 * dt);
    }
  }
  runSpawns();

  // update a snapshot: things spawned meanwhile (pickups, troops) join next step
  for (const e of S.ents.slice()) {
    if (e.gone) continue;
    let keep;
    if (e.t === 'boss') keep = updateBoss(e, dt);
    else if (e.t === 'pris' || e.t === 'pickup' || e.t === 'mech') keep = updateFriend(e, dt);
    else keep = updateEnemy(e, dt) && e.x + e.w > S.cam.x - (e.t === 'turret' ? 200 : 80);
    if (!keep) e.gone = true;
  }
  S.ents = S.ents.filter((e) => !e.gone);
  updateShots(dt);

  if (S.bossDown) {
    S.bossDown += dt;
    if (S.bossDown > 2.5) {
      S.phase = 'clear'; S.phaseT = 0;
      award(5000 + S.rescued * 1000, cx(h), h.y);
    }
  }
}

// After the tally: next mission, or the end.
export function nextLevel() {
  if (S.level + 1 >= LEVEL_COUNT) { S.phase = 'win'; S.phaseT = 0; return; }
  startLevel(S.level + 1);
}

// Spend a credit: three more lives, from where you fell.
export function continueGame() {
  S.credits--; S.lives = 3; S.phase = 'play';
  for (const h of heroes()) if (h.out || h.dead) respawnHero(h);
}

// ---------------------------------------------------------------- two phones

// What a phone sends each step: the stick as four directions, the buttons held, and the
// buttons pressed since the last input it sent (so a quick tap is never lost).
export const IN = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, A: 16, B: 32, X: 64, Y: 128, PA: 256, PB: 512, PX: 1024, PY: 2048, GO: 4096 };
const HELD = { a: IN.A, b: IN.B, x: IN.X, y: IN.Y }, PRESS = { a: IN.PA, b: IN.PB, x: IN.PX, y: IN.PY };
const NO_PAD = { dir: () => ({ x: 0, y: 0 }), held: () => false, pressed: () => false };

// The stick's angle, as the directions a d-pad would give. A thumb running flat out wanders up and down, so on the
// ground down (crouch, and A + down drops through a platform) needs the stick pushed well past the diagonal, and
// up a clear tilt; in the air, where down only aims, the diagonals are even. (h: the hero this phone plays.)
const deg = (a) => a * Math.PI / 180;
function stickBits({ x, y }, h) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (Math.hypot(ax, ay) < 0.35) return 0;
  const steep = Math.atan2(ay, ax), pad = (ax === 1 || !ax) && (ay === 1 || !ay);   // (a d-pad or keys: exactly what's pressed)
  const ground = h && !h.mech && h.onGround;
  const from = pad ? 0.01 : y < 0 ? deg(30) : ground ? deg(h.crouch ? 45 : 55) : deg(25);
  let b = 0;
  if (ay && steep >= from) b |= y < 0 ? IN.UP : IN.DOWN;
  if (ax && (pad || steep < deg(67))) b |= x < 0 ? IN.LEFT : IN.RIGHT;
  return b;
}

export function bitsFrom(inp, tap = false, h = null) {
  let b = stickBits(inp.dir(), h);
  for (const n of 'abxy') { if (inp.held(n)) b |= HELD[n]; if (inp.pressed(n)) b |= PRESS[n]; }
  if (inp.pressed('a') || inp.pressed('start') || tap) b |= IN.GO;
  return b;
}

export function padFromBits(b) {
  const d = { x: (b & IN.RIGHT ? 1 : 0) - (b & IN.LEFT ? 1 : 0), y: (b & IN.DOWN ? 1 : 0) - (b & IN.UP ? 1 : 0) };
  return { dir: () => d, held: (n) => !!(b & HELD[n]), pressed: (n) => !!(b & PRESS[n]), go: !!(b & IN.GO), bits: b };
}

// A fingerprint of the game, so the two phones can check they still agree.
export function hashState() {
  let h = 2166136261 ^ Math.round(S.t * 60);
  const mix = (v) => { h = Math.imul(h ^ (Math.round((v || 0) * 16) | 0), 16777619); };
  for (const x of heroes()) { mix(x.x); mix(x.y); mix(x.vx); mix(x.vy); mix(x.dead); mix(x.mech); mix(x.ammo); }
  mix(S.rng); mix(S.score); mix(S.lives); mix(S.cam.x); mix(S.cam.y); mix(S.ents.length); mix(S.shots.length); mix(S.level);
  for (const e of S.ents) { mix(e.x); mix(e.y); mix(e.hp); }
  return h >>> 0;
}
