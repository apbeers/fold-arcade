// Creatures: land 4's ports (eras/pirates, villagers.js crewAt): a hostile recipe's corsairs, who guard their
// ships and forts, and the sloop: a bigger, faster boat with a sail that the wind fills.
import { I } from '../defs.js';
import { soldierModel } from './_soldier.js';

export const order = 1200;

export const mobs = {
  corsair: { name: 'Corsair', hostile: true, hp: 18, w: 0.3, h: 1.9, speed: 2.6, dmg: 3, reach: 1.7, drops: [[I.coin, 0, 3], [I.silverfin, 0, 1]],
    model: soldierModel('#2c2a36', '#8a2420', '#262228', '#262228', '#c89670') },
  sloop: {
    name: 'Sloop', hostile: false, hp: 8, w: 0.9, h: 0.6, speed: 0, boat: true, vehicle: true, rideable: true, sail: 11,
    drops: [[187, 1, 2]],
    model: [
      ['hull', 1.7, 0.14, 2.8, 0, 0.07, 0, '#7a5232'],
      ['side', 0.12, 0.5, 2.8, -0.8, 0.35, 0, '#9a6a3e'],
      ['side', 0.12, 0.5, 2.8, 0.8, 0.35, 0, '#9a6a3e'],
      ['bow', 1.0, 0.5, 0.3, 0, 0.35, 1.5, '#9a6a3e'],
      ['stern', 1.7, 0.6, 0.12, 0, 0.4, -1.4, '#9a6a3e'],
      ['deck', 1.5, 0.06, 0.9, 0, 0.42, -0.9, '#b07a48'],
      ['mast', 0.12, 2.6, 0.12, 0, 1.6, 0.3, '#5e3e22'],
      ['boom', 0.08, 0.08, 1.4, 0, 0.9, -0.3, '#5e3e22', 'arm'],
      ['sail', 0.04, 1.9, 1.3, 0.05, 1.9, -0.35, '#e8e0cc', 'arm'],
      ['flag', 0.02, 0.22, 0.36, 0, 2.95, 0.15, '#b0362a'],
    ],
  },
};
