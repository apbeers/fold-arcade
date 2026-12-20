// Creatures: The rowing boat: a "creature" that only floats, ridden with the stick (creatures.js).
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 600;

export const mobs = {
  boat: {
    name: 'Boat', hostile: false, hp: 4, w: 0.6, h: 0.55, speed: 0, boat: true, vehicle: true, rideable: true,
    drops: [[187, 1, 1]],
    model: [
      ['hull', 1.1, 0.12, 1.6, 0, 0.06, 0, '#9a6a3e'],
      ['side', 0.1, 0.4, 1.6, -0.5, 0.3, 0, '#b07a48'],
      ['side', 0.1, 0.4, 1.6, 0.5, 0.3, 0, '#b07a48'],
      ['end', 1.1, 0.4, 0.1, 0, 0.3, 0.76, '#b07a48'],
      ['end', 1.1, 0.4, 0.1, 0, 0.3, -0.76, '#b07a48'],
      ['seat', 0.9, 0.06, 0.24, 0, 0.32, -0.1, '#8a5a32'],
      ['oar', 0.06, 0.06, 0.9, -0.62, 0.42, 0, '#6e4626', 'arm'],
      ['oar', 0.06, 0.06, 0.9, 0.62, 0.42, 0, '#6e4626', 'arm2'],
    ],
  },
};
