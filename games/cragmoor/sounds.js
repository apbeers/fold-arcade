// Cragmoor: Sound effects for actions, made by the kit's synth.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS } from './defs.js';

// ---------------------------------------------------------------- sounds
export const snd = {
  dig: (k, id) => k.sound.noise({ dur: 0.05, vol: BLOCKS[id]?.tool === 'pick' ? 0.05 : 0.035 }),
  break: (k) => { k.sound.noise({ dur: 0.12, vol: 0.08 }); k.sound.tone({ freq: 140, to: 70, dur: 0.1, type: 'triangle', vol: 0.08 }); },
  place: (k) => k.sound.tone({ freq: 200, to: 120, dur: 0.06, type: 'triangle', vol: 0.12 }),
  // footsteps sound like what you walk on: stone clicks, wood knocks, soft earth, crunchy sand and snow
  step: (k, id) => {
    const b = BLOCKS[id], key = b?.key || '';
    if (/sand|snow|gravel/.test(key)) { k.sound.noise({ dur: 0.07, vol: 0.022 }); k.sound.noise({ dur: 0.04, vol: 0.012, delay: 0.05 }); }
    else if (b?.tool === 'pick') { k.sound.tone({ freq: 1500 + Math.random() * 300, to: 900, dur: 0.025, type: 'triangle', vol: 0.02 }); k.sound.noise({ dur: 0.02, vol: 0.012 }); }
    else if (b?.tool === 'axe') k.sound.tone({ freq: 240 + Math.random() * 30, to: 170, dur: 0.05, type: 'triangle', vol: 0.05 });
    else k.sound.noise({ dur: 0.045, vol: 0.016 });
  },
  craft: (k) => { k.sound.tone({ freq: 220, to: 180, dur: 0.05, type: 'triangle', vol: 0.08 }); k.sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'sine', vol: 0.07, delay: 0.06 }); },
  door: (k, open) => { k.sound.tone({ freq: open ? 300 : 200, to: open ? 380 : 150, dur: 0.14, type: 'sawtooth', vol: 0.025 }); k.sound.tone({ freq: 140, dur: 0.05, type: 'triangle', vol: 0.08, delay: open ? 0.12 : 0.1 }); },
  chest: (k) => { k.sound.tone({ freq: 180, to: 260, dur: 0.16, type: 'triangle', vol: 0.09 }); k.sound.tone({ freq: 120, dur: 0.05, type: 'triangle', vol: 0.06, delay: 0.15 }); },
  // places: a village bell, a villager's hum, finding somewhere new, a minecart's wheels
  bell: (k) => { for (const [f, d] of [[784, 0], [784, 0.6]]) { k.sound.tone({ freq: f, dur: 1.2, type: 'sine', vol: 0.09, delay: d }); k.sound.tone({ freq: f * 2.76, dur: 0.6, type: 'sine', vol: 0.03, delay: d }); } },
  villager: (k) => { const f = 180 + Math.random() * 60; k.sound.tone({ freq: f, to: f * 1.3, dur: 0.12, type: 'triangle', vol: 0.06 }); k.sound.tone({ freq: f * 1.2, to: f * 0.9, dur: 0.16, type: 'triangle', vol: 0.05, delay: 0.12 }); },
  discover: (k) => [523, 659, 784, 1047].forEach((f, i) => k.sound.tone({ freq: f, dur: 0.22, type: 'sine', vol: 0.06, delay: i * 0.11 })),
  // fire (fire.js): a snap of the crackle (v: how near and how big), water hissing on it, striking a light
  crackle: (k, v = 1) => { k.sound.noise({ dur: 0.02 + Math.random() * 0.03, vol: 0.03 * v }); if (Math.random() < 0.3) k.sound.tone({ freq: 1800 + Math.random() * 1600, to: 600, dur: 0.02, type: 'square', vol: 0.008 * v, delay: 0.02 }); },
  fizz: (k) => { k.sound.noise({ dur: 0.45, vol: 0.05 }); k.sound.tone({ freq: 2600, to: 1400, dur: 0.35, type: 'sawtooth', vol: 0.006 }); },
  ignite: (k) => { k.sound.tone({ freq: 2400, to: 900, dur: 0.04, type: 'square', vol: 0.03 }); k.sound.noise({ dur: 0.25, vol: 0.05, delay: 0.04 }); },
  rails: (k, v) => k.sound.tone({ freq: 70 + v * 6, dur: 0.06, type: 'square', vol: 0.012 + v * 0.002 }),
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
    // the wild lands' creatures: a frog's croak, a fox's yip, a goat's bleat, a parrot's squawk (turtles and fish keep quiet)
    else if (type === 'frog') [0, 0.16].forEach((t) => { T({ freq: 210, to: 150, dur: 0.09, type: 'square', vol: 0.03, delay: t }); T({ freq: 420, to: 300, dur: 0.05, type: 'triangle', vol: 0.015, delay: t + 0.02 }); });
    else if (type === 'fox') [0, 0.13, 0.24].forEach((t, i) => T({ freq: 900 - i * 60, to: 1300, dur: 0.07, type: 'triangle', vol: 0.035, delay: t }));
    else if (type === 'goat') { T({ freq: 520, to: 470, dur: 0.5, type: 'sawtooth', vol: 0.03 }); for (let i = 1; i < 6; i++) T({ freq: 520 - i * 10, dur: 0.04, type: 'sawtooth', vol: 0.02, delay: i * 0.06 }); }
    else if (type === 'parrot') { T({ freq: 1500, to: 2400, dur: 0.12, type: 'sawtooth', vol: 0.025 }); T({ freq: 2300, to: 1400, dur: 0.15, type: 'square', vol: 0.02, delay: 0.13 }); }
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
  pickup: (k) => k.sound.tone({ freq: 1100, to: 1500, dur: 0.05, vol: 0.05 }),
  splash: (k) => k.sound.noise({ dur: 0.3, vol: 0.06 }),
  // a geyser going up: a low thump, then a long rushing hiss (quieter further off)
  geyser: (k, d = 0) => {
    const v = Math.max(0.15, 1 - d / 40);
    k.sound.tone({ freq: 70, to: 45, dur: 0.5, type: 'sine', vol: 0.07 * v });
    for (let i = 0; i < 6; i++) k.sound.noise({ dur: 0.9, vol: (0.05 - i * 0.006) * v, delay: 0.15 + i * 0.8 });
  },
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
