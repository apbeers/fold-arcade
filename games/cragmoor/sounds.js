// Cragmoor: Sound effects for actions, made by the kit's synth.
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { BLOCKS } from './defs.js';

// ---------------------------------------------------------------- sounds
export const snd = {
  dig: (k, id) => k.sound.noise({ dur: 0.05, vol: BLOCKS[id]?.tool === 'pick' ? 0.05 : 0.035 }),
  break: (k) => { k.sound.noise({ dur: 0.12, vol: 0.08 }); k.sound.tone({ freq: 140, to: 70, dur: 0.1, type: 'triangle', vol: 0.08 }); },
  place: (k) => k.sound.tone({ freq: 200, to: 120, dur: 0.06, type: 'triangle', vol: 0.12 }),
  step: (k) => k.sound.noise({ dur: 0.03, vol: 0.018 }),
  hurt: (k) => k.sound.tone({ freq: 420, to: 200, dur: 0.14, type: 'sawtooth', vol: 0.1 }),
  eat: (k) => [0, 0.1, 0.2].forEach((d) => k.sound.noise({ dur: 0.05, vol: 0.06, delay: d })),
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
