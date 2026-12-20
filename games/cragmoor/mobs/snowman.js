// Creatures: the Snowman, built by players (weather/winter.js: a snowball on two Snow blocks stacked): it stands
// where it was built, is kept with the world, and melts away in the warmth (leaving snowballs). Never spawns.
import { I } from '../defs.js';

export const order = 1400;

export const mobs = {
  snowman: {
    name: 'Snowman', hostile: false, hp: 4, w: 0.42, h: 1.9, speed: 0, snowman: true,
    drops: [[I.snowball, 2, 4]],
    model: [
      ['body', 0.9, 0.8, 0.9, 0, 0.4, 0, '#f2f6fc'],
      ['body', 0.68, 0.6, 0.68, 0, 1.1, 0, '#eef3fa'],
      ['head', 0.5, 0.46, 0.5, 0, 1.63, 0, '#f6f9fe'],
      ['eyeL', 0.07, 0.07, 0.02, -0.11, 1.7, 0.255, '#1a1a22'],
      ['eyeR', 0.07, 0.07, 0.02, 0.11, 1.7, 0.255, '#1a1a22'],
      ['nose', 0.07, 0.07, 0.22, 0, 1.6, 0.34, '#e8762a'],
      ['coal', 0.06, 0.06, 0.02, 0, 1.25, 0.345, '#1a1a22'],
      ['coal', 0.06, 0.06, 0.02, 0, 1.05, 0.345, '#1a1a22'],
      ['scarf', 0.56, 0.1, 0.56, 0, 1.42, 0, '#c03a3a'],
      ['arm', 0.06, 0.5, 0.06, -0.42, 1.2, 0, '#6b4a2e', 'arm'],
      ['arm', 0.06, 0.5, 0.06, 0.42, 1.2, 0, '#6b4a2e', 'arm2'],
    ],
  },
};
