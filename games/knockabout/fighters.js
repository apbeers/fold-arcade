// Knockabout's fighters and their moves, as data.
//
// Units: pixels and frames (60 per second). A hitbox is { f0, f1 (active frames), x
// (forward from the fighter's centre), y (up from the feet), w, h (half sizes), dmg (%),
// ang (degrees: 0 = forward, 90 = up, 180 = back, -90 = down), base, grow (knockback:
// launch speed = base + grow * damage / 100, scaled by weight) }. `every` re-hits.
// Moves can also push the fighter (drive: frames f0..f1 with vx / vy), throw things
// (proj at frame f), charge (hold B), counter, pound (fall and shockwave), and leave
// the fighter helpless (no more actions until landing or a ledge).

// The standard moves, shaped for a 24-pixel fighter. Each fighter scales them by size,
// reach, power and speed, then overrides what makes it different.
const BASE = {
  jab:    { len: 16, hits: [{ f0: 3, f1: 5, x: 12, y: 14, w: 7, h: 5, dmg: 3, ang: 60, base: 1.5, grow: 0.5 }] },
  ftilt:  { len: 26, hits: [{ f0: 6, f1: 9, x: 15, y: 12, w: 9, h: 5, dmg: 8, ang: 35, base: 2.1, grow: 2.3 }] },
  utilt:  { len: 26, hits: [{ f0: 6, f1: 11, x: 3, y: 26, w: 11, h: 8, dmg: 7, ang: 86, base: 2.3, grow: 2.2 }] },
  dtilt:  { len: 20, hits: [{ f0: 5, f1: 8, x: 14, y: 3, w: 9, h: 4, dmg: 6, ang: 22, base: 1.7, grow: 1.8 }] },
  dash:   { len: 32, carry: 0.9, hits: [{ f0: 6, f1: 14, x: 12, y: 12, w: 9, h: 7, dmg: 9, ang: 45, base: 2.3, grow: 2.4 }] },
  fsmash: { len: 46, hits: [{ f0: 17, f1: 21, x: 18, y: 12, w: 11, h: 7, dmg: 16, ang: 38, base: 2.6, grow: 5.4 }] },
  usmash: { len: 42, hits: [{ f0: 14, f1: 20, x: 2, y: 30, w: 12, h: 10, dmg: 15, ang: 88, base: 2.6, grow: 5.0 }] },
  dsmash: { len: 42, hits: [{ f0: 13, f1: 17, x: 15, y: 3, w: 10, h: 4, dmg: 13, ang: 24, base: 2.4, grow: 4.7 },
                             { f0: 13, f1: 17, x: -15, y: 3, w: 10, h: 4, dmg: 13, ang: 156, base: 2.4, grow: 4.7 }] },
  nair:   { len: 30, air: true, land: 6, hits: [{ f0: 4, f1: 16, x: 0, y: 12, w: 13, h: 13, dmg: 8, ang: 45, base: 2.0, grow: 2.2 }] },
  fair:   { len: 34, air: true, land: 10, hits: [{ f0: 9, f1: 13, x: 13, y: 14, w: 9, h: 8, dmg: 11, ang: 40, base: 2.3, grow: 3.3 }] },
  bair:   { len: 30, air: true, land: 8, hits: [{ f0: 7, f1: 11, x: -14, y: 12, w: 9, h: 7, dmg: 12, ang: 145, base: 2.4, grow: 3.5 }] },
  uair:   { len: 28, air: true, land: 7, hits: [{ f0: 5, f1: 10, x: 0, y: 28, w: 11, h: 8, dmg: 9, ang: 86, base: 2.2, grow: 3.0 }] },
  dair:   { len: 38, air: true, land: 14, hits: [{ f0: 12, f1: 16, x: 0, y: -3, w: 8, h: 7, dmg: 13, ang: -80, base: 2.0, grow: 3.0 }] },
  grab:   { len: 26, grab: { f0: 6, f1: 8, x: 12, y: 12, w: 9, h: 8 } },
  fthrow: { dmg: 8, ang: 40, base: 3.0, grow: 2.6 },
  bthrow: { dmg: 9, ang: 140, base: 3.2, grow: 2.9 },
  uthrow: { dmg: 7, ang: 88, base: 3.0, grow: 2.5 },
  dthrow: { dmg: 6, ang: 70, base: 2.2, grow: 1.5 },
};

const COUNTER = { len: 40, counter: { f0: 4, f1: 22, mult: 1.3, ang: 38, base: 3.0, grow: 3.6 } };

export const FIGHTERS = [
  {
    id: 'brick', name: 'Brick', blurb: 'Heavy hitter. Slow, hard to launch.',
    color: '#e07a3a', color2: '#7a3a1e', skin: '#f2c49a',
    h: 30, w: 10, weight: 124, walk: 1.4, run: 2.4, air: 1.8, airAcc: 0.12, jump: 7.0, djump: 6.6, jumps: 2,
    grav: 0.38, fall: 4.2, ff: 6.4, pow: 1.22, reach: 1.1, spd: 1.18,
    specials: {
      nspec: { len: 30, charge: { max: 50, f: 8 }, hits: [{ f0: 10, f1: 13, x: 17, y: 14, w: 11, h: 8, dmg: 11, ang: 38, base: 3.0, grow: 4.0 }] },
      sspec: { len: 36, drive: { f0: 6, f1: 22, vx: 5.2 }, hits: [{ f0: 6, f1: 22, x: 12, y: 14, w: 9, h: 10, dmg: 10, ang: 32, base: 3.0, grow: 3.4 }] },
      uspec: { len: 40, helpless: true, drive: { f0: 5, f1: 16, vx: 1.2, vy: -7.6 }, hits: [{ f0: 5, f1: 14, x: 6, y: 30, w: 10, h: 10, dmg: 10, ang: 80, base: 2.8, grow: 3.2 }] },
      dspec: { len: 34, pound: true, hits: [{ f0: 8, f1: 40, x: 0, y: -2, w: 10, h: 8, dmg: 10, ang: -70, base: 2.0, grow: 2.6 }],
        wave: { dmg: 8, ang: 30, base: 2.6, grow: 2.4, w: 30 } },
    },
  },
  {
    id: 'wisp', name: 'Wisp', blurb: 'Light and quick. Three jumps, floaty air play.',
    color: '#5fd4e8', color2: '#2a6f9a', skin: '#e8fbff',
    h: 20, w: 6, weight: 78, walk: 2.0, run: 3.6, air: 2.6, airAcc: 0.2, jump: 7.4, djump: 7.0, jumps: 3,
    grav: 0.30, fall: 3.2, ff: 5.4, pow: 0.84, reach: 0.9, spd: 0.8,
    specials: {
      nspec: { len: 22, proj: { f: 8, kind: 'spark', vx: 6, vy: 0, life: 42, dmg: 3, ang: 30, base: 1.4, grow: 0.7, w: 4, h: 4 } },
      sspec: { len: 30, drive: { f0: 6, f1: 14, vx: 7, vy: -0.6 }, hits: [{ f0: 6, f1: 14, x: 8, y: 10, w: 8, h: 8, dmg: 7, ang: 42, base: 2.4, grow: 2.4 }] },
      uspec: { len: 46, helpless: true, steer: 1.6, drive: { f0: 6, f1: 30, vy: -5.6 },
        hits: [{ f0: 6, f1: 26, x: 0, y: 12, w: 11, h: 13, dmg: 2, ang: 88, base: 1.6, grow: 0.2, every: 5 },
               { f0: 28, f1: 31, x: 0, y: 14, w: 13, h: 14, dmg: 4, ang: 80, base: 2.6, grow: 2.6 }] },
      dspec: COUNTER,
    },
  },
  {
    id: 'gearjack', name: 'Gearjack', blurb: 'Tinkerer. Wrench, boomerang and a turret.',
    color: '#f2c64a', color2: '#6a5a3a', skin: '#e8b88a',
    h: 25, w: 8, weight: 100, walk: 1.7, run: 2.9, air: 2.2, airAcc: 0.15, jump: 7.4, djump: 7.0, jumps: 2,
    grav: 0.36, fall: 3.8, ff: 5.8, pow: 1.0, reach: 1.0, spd: 1.0,
    specials: {
      nspec: { len: 30, proj: { f: 10, kind: 'wrench', vx: 3.6, vy: -4.2, grav: 0.24, life: 80, dmg: 7, ang: 45, base: 2.1, grow: 2.4, w: 5, h: 5, one: true } },
      sspec: { len: 30, proj: { f: 9, kind: 'boomerang', vx: 5.4, vy: 0, life: 110, dmg: 5, ang: 36, base: 1.9, grow: 1.6, w: 5, h: 4, ret: 0.16, one: true } },
      uspec: { len: 62, helpless: true, steer: 1.9, drive: { f0: 8, f1: 50, vy: -3.3 },
        hits: [{ f0: 8, f1: 50, x: 0, y: 30, w: 10, h: 5, dmg: 3, ang: 85, base: 1.8, grow: 0.8, every: 9 }] },
      dspec: { len: 34, turret: { f: 14 } },
    },
  },
  {
    id: 'fern', name: 'Fern', blurb: 'Swordfighter. Long reach, a lunge and a counter.',
    color: '#6fcf6a', color2: '#2e6a3a', skin: '#f0d0b0',
    h: 27, w: 7, weight: 96, walk: 1.7, run: 3.1, air: 2.2, airAcc: 0.15, jump: 7.4, djump: 7.0, jumps: 2,
    grav: 0.36, fall: 3.8, ff: 5.8, pow: 0.98, reach: 1.34, spd: 1.05, sword: true,
    specials: {
      nspec: { len: 30, proj: { f: 10, kind: 'leaf', vx: 4.6, vy: 0, drag: 0.94, life: 44, dmg: 6, ang: 40, base: 2.0, grow: 2.0, w: 5, h: 4, one: true } },
      sspec: { len: 38, drive: { f0: 8, f1: 18, vx: 6.2 }, hits: [{ f0: 10, f1: 18, x: 20, y: 13, w: 10, h: 5, dmg: 12, ang: 34, base: 2.6, grow: 3.8 }] },
      uspec: { len: 44, helpless: true, steer: 1.4, drive: { f0: 4, f1: 14, vx: 1.6, vy: -7.4 },
        hits: [{ f0: 4, f1: 14, x: 4, y: 18, w: 12, h: 14, dmg: 2, ang: 85, base: 1.6, grow: 0.2, every: 4 },
               { f0: 15, f1: 18, x: 4, y: 24, w: 14, h: 12, dmg: 5, ang: 74, base: 2.8, grow: 2.8 }] },
      dspec: COUNTER,
    },
  },
];

// Fill each fighter's full move list: the standard moves scaled to its size, reach,
// power and speed, then its specials.
for (const F of FIGHTERS) {
  const s = F.h / 24;
  const moves = {};
  for (const [name, m] of Object.entries(BASE)) {
    if (!m.len) { moves[name] = { ...m, dmg: Math.round(m.dmg * F.pow) }; continue; }
    const t = (f) => Math.max(1, Math.round(f * F.spd));
    const mv = { ...m, name, len: t(m.len) };
    if (m.land) mv.land = t(m.land);
    if (m.hits) mv.hits = m.hits.map((hb) => ({
      ...hb, f0: t(hb.f0), f1: t(hb.f1),
      x: hb.x * s * F.reach, y: hb.y * s, w: hb.w * s * (F.reach > 1 ? 1 + (F.reach - 1) * 0.5 : F.reach), h: hb.h * s,
      dmg: Math.round(hb.dmg * F.pow), base: hb.base * (0.85 + 0.15 * F.pow), grow: hb.grow * F.pow,
    }));
    if (m.grab) mv.grab = { ...m.grab, f0: t(m.grab.f0), f1: t(m.grab.f1), x: m.grab.x * s, y: m.grab.y * s, w: m.grab.w * s, h: m.grab.h * s };
    moves[name] = mv;
  }
  for (const [name, m] of Object.entries(F.specials)) moves[name] = { ...m, name, special: true };
  F.moves = moves;
}

export const fighterIndex = (id) => Math.max(0, FIGHTERS.findIndex((f) => f.id === id));
