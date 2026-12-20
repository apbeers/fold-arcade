// Creatures: The Shambler: a night monster, slow and hitting hard.
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 700;

export const mobs = {
  shambler: {
    name: 'Shambler', hostile: true, hp: 20, w: 0.32, h: 1.9, speed: 2.0, dmg: 3, reach: 1.5,
    drops: [[14, 0, 2], [129, 0, 2], [130, 0, 1], [131, -2, 1]],
    model: [
      ['body', 0.62, 0.75, 0.38, 0, 1.12, 0.04, '#5a6150'],
      ['moss', 0.66, 0.2, 0.42, 0, 1.42, 0.04, '#4f7d3a'],
      ['head', 0.5, 0.48, 0.48, 0, 1.68, 0.12, '#6b7260'],
      ['brow', 0.52, 0.1, 0.1, 0, 1.78, 0.36, '#4a5042'],
      ['eyeL', 0.1, 0.07, 0.02, -0.12, 1.7, 0.37, '#ffb43a', 'eye'],
      ['eyeR', 0.1, 0.07, 0.02, 0.12, 1.7, 0.37, '#ffb43a', 'eye'],
      ['arm', 0.2, 0.85, 0.2, -0.42, 1.05, 0.06, '#5a6150', 'arm'],
      ['arm', 0.2, 0.85, 0.2, 0.42, 1.05, 0.06, '#5a6150', 'arm2'],
      ['leg', 0.24, 0.75, 0.24, -0.15, 0.375, 0, '#3f4438', 'leg'],
      ['leg', 0.24, 0.75, 0.24, 0.15, 0.375, 0, '#3f4438', 'leg2'],
    ],
  },
};
