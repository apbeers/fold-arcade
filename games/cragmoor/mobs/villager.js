// Creatures: Villagers: they live in villages and towns (villagers.js); the robe is the colour of their trade.
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 500;

export const mobs = {
  villager: {
    name: 'Villager', hostile: false, villager: true, hp: 20, w: 0.3, h: 1.8, speed: 1.6, drops: [],
    model: [
      ['leg', 0.22, 0.7, 0.24, -0.13, 0.35, 0, '#4a3a2a', 'leg'],
      ['leg', 0.22, 0.7, 0.24, 0.13, 0.35, 0, '#4a3a2a', 'leg2'],
      ['robe', 0.56, 0.78, 0.34, 0, 1.08, 0, '#7a6a5a', 'wool'],
      ['hem', 0.58, 0.18, 0.36, 0, 0.62, 0, '#5a4a3a'],
      ['arms', 0.62, 0.2, 0.22, 0, 1.2, 0.2, '#7a6a5a', 'wool'],
      ['head', 0.44, 0.46, 0.44, 0, 1.7, 0, '#d8a87a'],
      ['nose', 0.1, 0.18, 0.1, 0, 1.62, 0.26, '#c8946a'],
      ['brow', 0.46, 0.06, 0.04, 0, 1.8, 0.225, '#5a3a22'],
      ['eyeL', 0.07, 0.06, 0.02, -0.1, 1.73, 0.225, '#1a2a1a'],
      ['eyeR', 0.07, 0.06, 0.02, 0.1, 1.73, 0.225, '#1a2a1a'],
      ['hat', 0.5, 0.1, 0.5, 0, 1.97, 0, '#6a5030'],
    ],
  },
};
