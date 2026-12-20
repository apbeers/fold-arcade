// Creatures: (what your creature is, where it lives, what it does). Copy this file to mobs/<creature>.js (no
// underscore), fill it in, pick `order` (MOBS lists files by it: 100 farm ... 1300 players; new creatures take
// numbers after the last), then run node tools/precache.mjs to add it to mobs/index.js. Checklist:
// mobs/README.md. The key never changes once shipped: saves keep kept animals by it.
import { I } from '../defs.js';

export const order = 1400;

export const mobs = {
  mycreature: {
    name: 'My Creature', hostile: false, hp: 8, w: 0.35, h: 0.8, speed: 1.8,
    eats: [I.grain],                 // food: hold it and it follows; feed two and they breed
    // tames: [I.apple], tameAfter: 3, // taming; rideable: true with a saddle part; pet: true for pets.js
    drops: [[I.hide, 0, 1]],      // [item, least, most] when it dies
    // Box model: [part, w, h, d, x, y, z, colour, kind]; centres relative to the feet, facing +z.
    // kind 'leg' / 'leg2' / 'arm' / 'arm2' swing when walking, 'eye' glows, 'saddle' shows once saddled.
    model: [
      ['body', 0.6, 0.45, 0.8, 0, 0.5, 0, '#8a6a4a'],
      ['head', 0.36, 0.34, 0.34, 0, 0.78, 0.5, '#9a7a5a'],
      ['eyeL', 0.05, 0.05, 0.02, -0.1, 0.82, 0.675, '#1a1210'],
      ['eyeR', 0.05, 0.05, 0.02, 0.1, 0.82, 0.675, '#1a1210'],
      ['leg', 0.14, 0.3, 0.14, -0.2, 0.15, 0.28, '#6a4a2a', 'leg'],
      ['leg', 0.14, 0.3, 0.14, 0.2, 0.15, 0.28, '#6a4a2a', 'leg2'],
      ['leg', 0.14, 0.3, 0.14, -0.2, 0.15, -0.28, '#6a4a2a', 'leg2'],
      ['leg', 0.14, 0.3, 0.14, 0.2, 0.15, -0.28, '#6a4a2a', 'leg'],
    ],
  },
};
