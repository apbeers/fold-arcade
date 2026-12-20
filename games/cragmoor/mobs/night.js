// Creatures: Night monsters of the dark: Skitters (fast cave crawlers that leap) and Spitters (floating sacs that keep their distance and spit glowing gel).
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 1000;

export const mobs = {
  skitter: {
    name: 'Skitter', hostile: true, hp: 12, w: 0.55, h: 0.55, speed: 3.4, dmg: 2, reach: 1.4, leaps: true,
    drops: [[138, 0, 2]],
    model: [
      ['body', 0.8, 0.36, 1.0, 0, 0.38, -0.1, '#3b2f4a'],
      ['shell', 0.7, 0.12, 0.85, 0, 0.6, -0.12, '#54406e'],
      ['head', 0.5, 0.3, 0.35, 0, 0.36, 0.52, '#2c2238'],
      ['eyeL', 0.08, 0.06, 0.02, -0.12, 0.42, 0.7, '#ff4a5a', 'eye'],
      ['eyeR', 0.08, 0.06, 0.02, 0.12, 0.42, 0.7, '#ff4a5a', 'eye'],
      ['eyeC', 0.06, 0.05, 0.02, 0, 0.47, 0.7, '#ff4a5a', 'eye'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, 0.25, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, 0.25, '#241c2e', 'leg2'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, -0.1, '#241c2e', 'leg2'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, -0.1, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, -0.55, 0.3, -0.45, '#241c2e', 'leg'],
      ['leg', 0.9, 0.07, 0.07, 0.55, 0.3, -0.45, '#241c2e', 'leg2'],
    ],
  },
  spitter: {
    name: 'Spitter', hostile: true, hp: 14, w: 0.4, h: 0.9, speed: 2.2, dmg: 3, flies: true, ranged: true,
    drops: [[139, 1, 2]],
    model: [
      ['sac', 0.8, 0.7, 0.8, 0, 0.55, 0, '#6a8a3a'],
      ['spots', 0.84, 0.2, 0.84, 0, 0.72, 0, '#8ab04a'],
      ['eye', 0.4, 0.4, 0.05, 0, 0.6, 0.42, '#f4f0d8'],
      ['pupil', 0.16, 0.2, 0.03, 0, 0.6, 0.45, '#1a1210'],
      ['mouth', 0.3, 0.08, 0.04, 0, 0.32, 0.41, '#7aff9a', 'eye'],
      ['frond', 0.08, 0.4, 0.08, -0.25, 0.05, 0.2, '#4f6a2a', 'leg'],
      ['frond', 0.08, 0.4, 0.08, 0.25, 0.05, -0.2, '#4f6a2a', 'leg2'],
      ['frond', 0.08, 0.4, 0.08, 0.2, 0.05, 0.25, '#4f6a2a', 'leg'],
      ['frond', 0.08, 0.4, 0.08, -0.2, 0.05, -0.25, '#4f6a2a', 'leg2'],
    ],
  },
};
