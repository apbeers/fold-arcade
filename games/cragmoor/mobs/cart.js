// Creatures: The minecart: a "creature" that rolls along rails (carts.js `cartStep`) and can be ridden.
// One file of the creature registry (mobs/README.md): mobs.js puts every file's `mobs` into MOBS by `order`.

export const order = 300;

export const mobs = {
  cart: {
    name: 'Minecart', hostile: false, hp: 4, w: 0.45, h: 0.7, speed: 0, cart: true, vehicle: true, rideable: true,
    drops: [[223, 1, 1]],
    model: [
      ['floor', 0.9, 0.08, 1.1, 0, 0.16, 0, '#4a4a52'],
      ['side', 0.08, 0.5, 1.1, -0.45, 0.42, 0, '#7a7a84'],
      ['side', 0.08, 0.5, 1.1, 0.45, 0.42, 0, '#7a7a84'],
      ['end', 0.9, 0.5, 0.08, 0, 0.42, 0.55, '#6a6a74'],
      ['end', 0.9, 0.5, 0.08, 0, 0.42, -0.55, '#6a6a74'],
      ['rim', 0.98, 0.06, 1.18, 0, 0.69, 0, '#9a8a6a'],
      ['wheel', 0.1, 0.22, 0.22, -0.4, 0.11, 0.35, '#2a2a2e'],
      ['wheel', 0.1, 0.22, 0.22, 0.4, 0.11, 0.35, '#2a2a2e'],
      ['wheel', 0.1, 0.22, 0.22, -0.4, 0.11, -0.35, '#2a2a2e'],
      ['wheel', 0.1, 0.22, 0.22, 0.4, 0.11, -0.35, '#2a2a2e'],
    ],
  },
};
