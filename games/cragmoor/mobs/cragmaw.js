// Creatures: The Cragmaw: the underground mini-boss that guards a sunken vault (structures.js, vault.js). Slow, huge, hits hard, and now and then leaps up and slams the ground.
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

import { I } from '../defs.js';

export const order = 900;

export const mobs = {
  cragmaw: {
    name: 'Cragmaw', hostile: true, boss: true, hp: 160, w: 0.8, h: 2.9, speed: 1.9, dmg: 6, reach: 2.4, slams: true,
    drops: [[I.mawheart, 1, 1], [I.sunstone, 2, 4], [I.iron, 3, 6]],
    model: [
      ['body', 1.3, 1.1, 0.9, 0, 1.75, 0, '#5d5a55'],
      ['crack', 0.9, 0.12, 0.02, 0, 1.9, 0.46, '#ff7a2a', 'eye'],
      ['crack', 0.12, 0.6, 0.02, 0.25, 1.6, 0.46, '#ff7a2a', 'eye'],
      ['moss', 1.36, 0.25, 0.96, 0, 2.28, 0, '#4f7d3a'],
      ['head', 0.75, 0.6, 0.7, 0, 2.55, 0.25, '#6e6a63'],
      ['jaw', 0.7, 0.18, 0.4, 0, 2.2, 0.45, '#4a4743'],
      ['eyeL', 0.16, 0.1, 0.02, -0.18, 2.62, 0.61, '#ffcf3a', 'eye'],
      ['eyeR', 0.16, 0.1, 0.02, 0.18, 2.62, 0.61, '#ffcf3a', 'eye'],
      ['arm', 0.42, 1.5, 0.42, -0.88, 1.55, 0.05, '#5d5a55', 'arm'],
      ['arm', 0.42, 1.5, 0.42, 0.88, 1.55, 0.05, '#5d5a55', 'arm2'],
      ['leg', 0.45, 1.2, 0.45, -0.35, 0.6, 0, '#46433f', 'leg'],
      ['leg', 0.45, 1.2, 0.45, 0.35, 0.6, 0, '#46433f', 'leg2'],
    ],
  },
};
