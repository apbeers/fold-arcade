// Creatures: Bees: they fly about near their hive (bees.js) and sting back if you hit them or take their honey.
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 800;

export const mobs = {
  bee: {
    name: 'Bee', hostile: false, neutral: true, bee: true, hp: 3, w: 0.18, h: 0.32, speed: 2.4, dmg: 1, reach: 1.1, flies: true, hover: 1.4,
    drops: [],
    model: [
      ['body', 0.26, 0.24, 0.36, 0, 0.16, 0, '#f2c230'],
      ['stripe', 0.27, 0.25, 0.06, 0, 0.16, -0.04, '#2a2418'],
      ['stripe', 0.27, 0.25, 0.06, 0, 0.16, -0.14, '#2a2418'],
      ['head', 0.2, 0.2, 0.12, 0, 0.17, 0.22, '#2a2418'],
      ['wing', 0.18, 0.02, 0.16, -0.14, 0.3, 0.02, '#dceaf6', 'arm'],
      ['wing', 0.18, 0.02, 0.16, 0.14, 0.3, 0.02, '#dceaf6', 'arm2'],
    ],
  },
};
