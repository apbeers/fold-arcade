// Cragmoor: Sound effects for actions, made by the kit's synth.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS, B } from './defs.js';
import { S, world } from './state.js';
import { MOBS } from './mobs.js';
import { climateAt, depthAt, COVERED } from './settle.js';

// ---------------------------------------------------------------- what things are made of
// A small set of materials, each with one sound: a step on it. Digging, breaking, placing and landing are the
// same sound, louder and longer. n: noises [seconds, volume, low-pass Hz, delay]; t: tones [Hz, to Hz, seconds,
// volume, delay, wave]. (The duller a noise, the more volume it needs to sound as loud.)
const MATERIALS = {
  grass: { n: [[0.06, 0.05, 1500], [0.05, 0.022, 3200, 0.04]] },                                  // a soft swish
  dirt:  { n: [[0.055, 0.1, 650]], t: [[105, 65, 0.05, 0.035]] },                                 // a dull thud
  sand:  { n: [[0.09, 0.036, 4200], [0.06, 0.02, 6500, 0.05]] },                                  // a long hiss (gravel too)
  stone: { n: [[0.045, 0.07, 1150], [0.035, 0.028, 2300, 0.02]], t: [[185, 120, 0.04, 0.03]] },   // a short low scuff
  wood:  { n: [[0.025, 0.035, 1600]], t: [[245, 165, 0.055, 0.055]] },                            // a hollow knock
  snow:  { n: [[0.03, 0.075, 1900], [0.03, 0.06, 1400, 0.035], [0.04, 0.05, 1000, 0.07]] },       // a crunch in three grains
  wool:  { n: [[0.075, 0.1, 420]] },                                                              // hardly anything
  glass: { n: [[0.015, 0.012, 9000]], t: [[2300, 1900, 0.04, 0.02, 0, 'sine']] },                 // a clear tick
  water: { n: [[0.13, 0.055, 1500], [0.09, 0.03, 3500, 0.05]], t: [[420, 760, 0.07, 0.022, 0.03, 'sine']] },   // a splash
};
const DIRT = ['dirt', 'clay', 'farmland'], SOFT_GREEN = ['turf', 'thatch', 'ashleaves', 'pineleaves'], CLEAR = ['glass', 'ice', 'lantern', 'glowgel'];
function kindOf(b) {
  if (!b) return null;
  const { key, shape } = b;
  if (key === 'water') return 'water';
  if (/^snow/.test(key)) return 'snow';
  if (SOFT_GREEN.includes(key) || shape === 'cross' || shape === 'crop' || shape === 'cactus') return 'grass';
  if (DIRT.includes(key)) return 'dirt';
  if (key === 'sand' || key === 'gravel') return 'sand';
  if (b.color != null || shape === 'bed') return 'wool';
  if (CLEAR.includes(key)) return 'glass';
  if (b.tool === 'axe' || ['torch', 'lever', 'button', 'plate'].includes(shape)) return 'wood';
  return 'stone';
}
const KIND = BLOCKS.map((b) => (b.id ? kindOf(b) : null));
export const materialOf = (id) => KIND[id] || null;

// One material heard at a loudness (1: your own step); long stretches it. A little higher or lower each time.
function hear(k, mat, loud = 1, long = 1) {
  const m = MATERIALS[mat];
  if (!m || loud < 0.05) return;
  const r = 0.9 + Math.random() * 0.22;
  for (const [dur, vol, filter, delay = 0] of m.n || []) k.sound.noise({ dur: dur * long, vol: vol * loud, filter: filter * r, delay: delay * long });
  for (const [freq, to, dur, vol, delay = 0, type = 'triangle'] of m.t || []) k.sound.tone({ freq: freq * r, to: to * r, dur: dur * long, type, vol: vol * loud, delay: delay * long });
}

// What someone's feet are on: shallow water, a carpet on the floor, else the block below (or, right at an edge,
// the one a foot still rests on). Null in the air or swimming.
export function groundAt(x, y, z, r = 0.25) {
  const fy = Math.floor(y + 0.02), feet = world.get(Math.floor(x), fy, Math.floor(z));
  if (feet === B.water) return world.get(Math.floor(x), fy + 1, Math.floor(z)) === B.water ? null : 'water';
  if (feet > 0 && BLOCKS[feet].shape === 'carpet') return 'wool';
  const by = Math.floor(y - 0.1);
  for (const [dx, dz] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) {
    const id = world.get(Math.floor(x + dx), by, Math.floor(z + dz));
    if (id > 0 && BLOCKS[id].solid) return snowOn(x + dx, by, z + dz) ? 'snow' : KIND[id];
  }
  return null;
}
// Settled snow on the block at y: enough to crunch, and nothing over it
function snowOn(x, y, z) {
  const w = S.weather;
  if (!w || !(w.lay > 0.12 || w.cold > 0.12) || world.surface(Math.floor(x), Math.floor(z)) !== y || world.light(x, y + 1, z).blk >= 12) return false;
  return depthAt(climateAt(S.seed, x, y, z), w.lay || 0, w.cold || 0) > COVERED * 0.5;
}

// The steps of friends and animals close by, quieter the further they are.
const NEAR = 11;
export function othersSteps(dt, k) {
  const P = S.player;
  for (const list of [S.others, S.mobs]) for (const m of list || []) {
    const go = Math.abs(m.vx) + Math.abs(m.vz);
    if (go < 0.4 || m === P.riding) continue;
    const dx = m.x - P.x, dy = m.y - P.y, dz = m.z - P.z, d2 = dx * dx + dy * dy + dz * dz;
    const t = MOBS[m.type];
    if (d2 > NEAR * NEAR || !t || t.flies || t.boat) continue;
    m.stepD = (m.stepD || 0) + Math.hypot(m.vx, m.vz) * dt;
    if (m.stepD < (t.figure ? 1.9 : 1.2)) continue;
    m.stepD = 0;
    hear(k, groundAt(m.x, m.y, m.z), (t.figure ? 0.7 : 0.32) * (1 - Math.sqrt(d2) / NEAR));
  }
}

// ---------------------------------------------------------------- sounds
export const snd = {
  dig: (k, id) => hear(k, KIND[id], 1.3),
  break: (k, id) => {
    const mat = KIND[id] || 'stone';
    hear(k, mat, 2.2, 1.8);
    if (mat === 'glass') [0.03, 0.06, 0.1].forEach((d) => k.sound.tone({ freq: 2200 + Math.random() * 1800, to: 1700, dur: 0.07, type: 'sine', vol: 0.03, delay: d }));
    else if (mat === 'stone' || mat === 'wood') k.sound.tone({ freq: 140, to: 70, dur: 0.1, type: 'triangle', vol: 0.07 });
  },
  place: (k, id) => { hear(k, KIND[id] || 'stone', 1.7, 1.2); k.sound.tone({ freq: 190, to: 120, dur: 0.05, type: 'triangle', vol: 0.05 }); },
  // a footstep on what's under you (loud: sprinting more, sneaking hardly)
  step: (k, mat, loud = 1) => hear(k, mat, loud),
  land: (k, mat, speed) => hear(k, mat, Math.min(2.4, 0.9 + speed * 0.08), 1.4),
  craft: (k) => { k.sound.tone({ freq: 220, to: 180, dur: 0.05, type: 'triangle', vol: 0.08 }); k.sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'sine', vol: 0.07, delay: 0.06 }); },
  door: (k, open) => { k.sound.tone({ freq: open ? 300 : 200, to: open ? 380 : 150, dur: 0.14, type: 'sawtooth', vol: 0.025 }); k.sound.tone({ freq: 140, dur: 0.05, type: 'triangle', vol: 0.08, delay: open ? 0.12 : 0.1 }); },
  chest: (k) => { k.sound.tone({ freq: 180, to: 260, dur: 0.16, type: 'triangle', vol: 0.09 }); k.sound.tone({ freq: 120, dur: 0.05, type: 'triangle', vol: 0.06, delay: 0.15 }); },
  // creatures' own voices, quieter with distance (d in blocks)
  call: (k, type, d = 0) => {
    const v = Math.max(0, 1 - d / 18);
    if (v <= 0) return;
    const T = (o) => k.sound.tone({ ...o, vol: o.vol * v });
    if (type === 'cow') { T({ freq: 150, to: 118, dur: 0.55, type: 'sawtooth', vol: 0.04 }); T({ freq: 120, to: 105, dur: 0.4, type: 'sawtooth', vol: 0.03, delay: 0.5 }); }
    else if (type === 'hen') [0, 0.09, 0.2].forEach((t) => T({ freq: 950 + Math.random() * 150, to: 1250, dur: 0.05, type: 'square', vol: 0.025, delay: t }));
    else if (type === 'pig' || type === 'tusker') [0, 0.14].forEach((t) => T({ freq: type === 'pig' ? 300 : 220, to: 170, dur: 0.11, type: 'square', vol: 0.03, delay: t }));
    else if (type === 'horse') { T({ freq: 650, to: 950, dur: 0.18, type: 'triangle', vol: 0.05 }); T({ freq: 900, to: 480, dur: 0.45, type: 'triangle', vol: 0.04, delay: 0.16 }); }
    else if (type === 'dog') [0, 0.22].forEach((t) => T({ freq: 520, to: 330, dur: 0.08, type: 'square', vol: 0.04, delay: t }));
    else if (type === 'cat') { T({ freq: 650, to: 980, dur: 0.18, type: 'triangle', vol: 0.04 }); T({ freq: 980, to: 600, dur: 0.25, type: 'triangle', vol: 0.035, delay: 0.17 }); }
    else if (type === 'sheep') { T({ freq: 480, to: 430, dur: 0.38, type: 'sawtooth', vol: 0.03 }); for (let i = 1; i < 5; i++) T({ freq: 470 - i * 8, dur: 0.05, type: 'sawtooth', vol: 0.015, delay: i * 0.07 }); }
    else if (type === 'hopper') T({ freq: 1300, to: 1700, dur: 0.05, type: 'sine', vol: 0.03 });
    else if (type === 'shambler') T({ freq: 95, to: 70, dur: 0.6, type: 'sawtooth', vol: 0.05 });
    else if (type === 'skitter') [0, 0.06, 0.12].forEach((t) => T({ freq: 2000, to: 1500, dur: 0.03, type: 'square', vol: 0.015, delay: t }));
  },
  // the world around you
  bird: (k) => { const f = 2300 + Math.random() * 1200; const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) k.sound.tone({ freq: f * (1 + (i % 2) * 0.12), to: f * 1.25, dur: 0.06, type: 'sine', vol: 0.016, delay: i * 0.11 }); },
  cricket: (k) => { for (let i = 0; i < 5; i++) k.sound.tone({ freq: 4300, dur: 0.014, type: 'square', vol: 0.005, delay: i * 0.035 }); },
  owl: (k) => { k.sound.tone({ freq: 430, to: 390, dur: 0.28, type: 'sine', vol: 0.03 }); k.sound.tone({ freq: 400, to: 360, dur: 0.4, type: 'sine', vol: 0.025, delay: 0.45 }); },
  drip: (k) => k.sound.tone({ freq: 1500 + Math.random() * 900, to: 900, dur: 0.07, type: 'sine', vol: 0.025 }),
  rumble: (k) => k.sound.tone({ freq: 50, to: 38, dur: 1.4, type: 'sine', vol: 0.05 }),
  hurt: (k) => k.sound.tone({ freq: 420, to: 200, dur: 0.14, type: 'sawtooth', vol: 0.1 }),
  eat: (k) => [0, 0.1, 0.2].forEach((d) => k.sound.noise({ dur: 0.05, vol: 0.06, delay: d })),
  // one bite while eating: a soft crunch with a little low chew under it, never quite the same twice
  munch: (k) => {
    k.sound.noise({ dur: 0.035 + Math.random() * 0.03, vol: 0.045 + Math.random() * 0.02 });
    k.sound.tone({ freq: 150 + Math.random() * 60, to: 95, dur: 0.07, type: 'triangle', vol: 0.035, delay: 0.03 });
    if (Math.random() < 0.5) k.sound.noise({ dur: 0.025, vol: 0.03, delay: 0.09 });
  },
  // swallowing at the end: a short gulp
  gulp: (k) => { k.sound.tone({ freq: 420, to: 210, dur: 0.09, type: 'sine', vol: 0.06 }); k.sound.tone({ freq: 300, to: 520, dur: 0.06, type: 'sine', vol: 0.04, delay: 0.1 }); },
  // “I'm here”: three rising notes (softer for whoever sent it)
  here: (k, mine) => [523, 659, 988].forEach((freq, i) => k.sound.tone({ freq, dur: i === 2 ? 0.28 : 0.1, type: 'triangle', vol: mine ? 0.05 : 0.11, delay: i * 0.11 })),
  pickup: (k) => k.sound.tone({ freq: 1100, to: 1500, dur: 0.05, vol: 0.05 }),
  splash: (k) => k.sound.noise({ dur: 0.3, vol: 0.06 }),
  bite: (k) => { k.sound.tone({ freq: 700, to: 380, dur: 0.12, type: 'sine', vol: 0.1 }); k.sound.noise({ dur: 0.15, vol: 0.05, delay: 0.05 }); },
  swing: (k) => k.sound.noise({ dur: 0.04, vol: 0.02 }),
  mob: (k, name, m) => {
    const t = m.type;
    if (name === 'mobdie') { k.sound.tone({ freq: t === 'skitter' ? 900 : 160, to: 50, dur: 0.35, type: 'sawtooth', vol: 0.09 }); return; }
    if (t === 'shambler') k.sound.tone({ freq: 110, to: 80, dur: 0.25, type: 'sawtooth', vol: 0.09 });
    else if (t === 'skitter') k.sound.tone({ freq: 1400, to: 900, dur: 0.08, type: 'square', vol: 0.05 });
    else if (t === 'spitter') k.sound.tone({ freq: 300, to: 500, dur: 0.12, type: 'triangle', vol: 0.08 });
    else k.sound.tone({ freq: t === 'hopper' ? 900 : 260, to: t === 'hopper' ? 600 : 180, dur: 0.12, type: 'square', vol: 0.07 });
  },
};
