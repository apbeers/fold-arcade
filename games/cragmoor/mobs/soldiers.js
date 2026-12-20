// Creatures: soldiers (siege.js): the players' allies in blue and green, the Ashen Regent's guards in ash grey
// and ember red, swordsmen and archers. Not night monsters (Peaceful players take gentle hits from them,
// harmPlayer), not saved; they fight each other by `side`. The Regent and the young Cragmaw are bosses with a
// bar; both `yield` (kneel at their last hit point) rather than die, so the story can decide what becomes of them.
import { I } from '../defs.js';
import { soldierModel } from './_soldier.js';

export const order = 1100;

export const mobs = {
  ally: { name: 'Ally', soldier: true, side: 'ally', hp: 22, w: 0.3, h: 1.9, speed: 3.6, dmg: 4, reach: 1.9, drops: [],
    model: soldierModel('#3a5fa0', '#4f8a3a', '#9aa4ae', '#4f8a3a', '#d8a77a') },
  allyarcher: { name: 'Ally archer', soldier: true, side: 'ally', archer: true, hp: 14, w: 0.3, h: 1.9, speed: 3.6, dmg: 3, reach: 1.9, drops: [],
    model: soldierModel('#3f7a44', '#3a5fa0', '#3f7a44', '#3a5fa0', '#c89670', true) },
  guard: { name: 'Ember Guard', soldier: true, side: 'regent', hp: 16, w: 0.3, h: 1.9, speed: 3.4, dmg: 3, reach: 1.9, drops: [[I.coin, 0, 2], [I.iron, 0, 1]],
    model: soldierModel('#6a6660', '#b0362a', '#4a4642', '#b0362a', '#d0a27c') },
  archer: { name: 'Ember Archer', soldier: true, side: 'regent', archer: true, hp: 12, w: 0.3, h: 1.9, speed: 3.4, dmg: 3, reach: 1.9, drops: [[I.arrow, 1, 3], [I.coin, 0, 1]],
    model: soldierModel('#5e5a55', '#b0362a', '#8a2a22', '#3a3632', '#c89670', true) },
  regent: { name: 'The Ashen Regent', soldier: true, side: 'regent', boss: true, yields: true, hp: 150, w: 0.35, h: 2.1, speed: 3.2, dmg: 5, reach: 2.3, drops: [],
    model: [
      ['robe', 0.62, 1.0, 0.4, 0, 0.62, 0, '#5a5650'],
      ['body', 0.56, 0.62, 0.34, 0, 1.38, 0, '#6e6a64'],
      ['mantle', 0.72, 0.22, 0.44, 0, 1.68, -0.02, '#a8321f'],
      ['cape', 0.6, 1.3, 0.04, 0, 1.0, -0.22, '#8a2a1c'],
      ['head', 0.42, 0.44, 0.42, 0, 1.98, 0, '#e2c8b0'],
      ['hair', 0.44, 0.14, 0.44, 0, 2.18, -0.02, '#c8c4bc'],
      ['crown', 0.46, 0.12, 0.46, 0, 2.29, 0, '#b89a4a'],
      ['gem', 0.1, 0.08, 0.02, 0, 2.3, 0.235, '#ff7a2a', 'eye'],
      ['eyeL', 0.06, 0.05, 0.02, -0.1, 2.0, 0.215, '#ff9a4a', 'eye'],
      ['eyeR', 0.06, 0.05, 0.02, 0.1, 2.0, 0.215, '#ff9a4a', 'eye'],
      ['arm', 0.16, 0.7, 0.18, 0.38, 1.38, 0, '#6e6a64', 'arm'],
      ['sword', 0.06, 1.35, 0.1, 0.38, 1.1, 0.16, '#3a3632', 'arm'],
      ['edge', 0.02, 1.0, 0.11, 0.38, 0.95, 0.16, '#ff7a2a', 'eye'],
      ['arm', 0.16, 0.7, 0.18, -0.38, 1.38, 0, '#6e6a64', 'arm2'],
    ] },
  youngmaw: { name: 'Young Cragmaw', soldier: true, side: 'beast', boss: true, yields: true, slams: true, hp: 130, w: 0.6, h: 2.1, speed: 2.6, dmg: 5, reach: 2.1, drops: [],
    model: [
      ['body', 1.0, 0.85, 0.75, 0, 1.25, 0, '#4a4642'],
      ['crack', 0.7, 0.1, 0.02, 0, 1.35, 0.385, '#ff6a1a', 'eye'],
      ['crack', 0.1, 0.5, 0.02, -0.2, 1.15, 0.385, '#ff6a1a', 'eye'],
      ['ember', 1.04, 0.16, 0.8, 0, 1.7, 0, '#7a3a24'],
      ['head', 0.6, 0.48, 0.56, 0, 1.92, 0.22, '#55514c'],
      ['jaw', 0.56, 0.14, 0.32, 0, 1.64, 0.38, '#3a3734'],
      ['eyeL', 0.14, 0.08, 0.02, -0.14, 1.98, 0.505, '#ffb03a', 'eye'],
      ['eyeR', 0.14, 0.08, 0.02, 0.14, 1.98, 0.505, '#ffb03a', 'eye'],
      ['arm', 0.34, 1.15, 0.34, -0.68, 1.1, 0.05, '#4a4642', 'arm'],
      ['arm', 0.34, 1.15, 0.34, 0.68, 1.1, 0.05, '#4a4642', 'arm2'],
      ['leg', 0.36, 0.85, 0.36, -0.26, 0.42, 0, '#3a3734', 'leg'],
      ['leg', 0.36, 0.85, 0.36, 0.26, 0.42, 0, '#3a3734', 'leg2'],
    ] },
};
