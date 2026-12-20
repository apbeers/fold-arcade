// Creatures. Meadow animals that wander by day (Tuskers, Hoppers, Cows, Hens and Pigs) and
// give meat, hide and eggs; Horses, Dogs and Cats, which leave you alone unless you hit
// them and can be tamed; and three that come out of the dark: Shamblers (slow, hit hard),
// Skitters (fast cave crawlers that leap) and Spitters (floating sacs that keep their
// distance and spit glowing gel). Boats are here too: a "creature" that only floats.
//
// Farming: each animal eats certain food (MOBS[type].eats). Hold it and farm animals follow
// you; feed two of a kind and they pair up and have a baby, which grows up in a few
// minutes. Hens lay eggs. An animal you've led, fed or bred is kept: it's saved with the
// world and never wanders off (it waits, frozen, while its ground isn't loaded).
//
// Taming (MOBS[type].tames): a few of its food and it likes you (hearts). Tame dogs and
// cats follow you around and go for whatever hurts you or whatever you hit; a tame horse
// takes a saddle and can be ridden. Riding (horse or boat): the game sets m.ride
// { x, z, jump, yaw } every step and the creature moves by it instead of thinking.
//
// A mob is plain data { type, x, y, z, vx, vy, vz, w, h, hp, yaw, ... } moved by the
// same physics as the player. Models (boxes) are drawn by render.js from MOBS[type].model.

import { step, GRAVITY, canHop, gateNudge } from './physics.js';
import { cartStep } from './carts.js';
import { B, I, SOLID, HEIGHT, CHUNK, SEA, isLeaves, COLORS } from './defs.js';
import { sitesNear } from './sites.js';
import { column } from './gen.js';
import { K } from './land2.js';
import { genOf } from './worldgen.js';
import { realmsNear, inRealm } from './gen/realms.js';

const storminess = (S) => S.weather?.kind === 'storm' ? (S.weather.amt || 0) * 0.75 : 0;

// Model parts: [name, w, h, d, x, y, z, colour, kind]. Positions are the part's centre,
// relative to the feet, facing +z. kind: 'leg' / 'arm' swing when walking, 'eye' glows.
export const MOBS = {
  tusker: {
    name: 'Tusker', hostile: false, hp: 10, w: 0.45, h: 0.9, speed: 1.6, eats: [165],
    drops: [[133, 1, 3], [137, 0, 2]],
    model: [
      ['body', 0.8, 0.62, 1.15, 0, 0.62, 0, '#7a5232'],
      ['ridge', 0.3, 0.15, 0.9, 0, 0.98, -0.05, '#4f3520'],
      ['head', 0.55, 0.5, 0.45, 0, 0.72, 0.72, '#6b4628'],
      ['snout', 0.3, 0.2, 0.15, 0, 0.62, 1.0, '#c98a76'],
      ['tuskL', 0.06, 0.18, 0.06, -0.17, 0.62, 0.98, '#efe6cf'],
      ['tuskR', 0.06, 0.18, 0.06, 0.17, 0.62, 0.98, '#efe6cf'],
      ['eyeL', 0.07, 0.07, 0.02, -0.16, 0.85, 0.95, '#1a1210'],
      ['eyeR', 0.07, 0.07, 0.02, 0.16, 0.85, 0.95, '#1a1210'],
      ['leg', 0.2, 0.35, 0.2, -0.25, 0.17, 0.35, '#4f3520', 'leg'],
      ['leg', 0.2, 0.35, 0.2, 0.25, 0.17, 0.35, '#4f3520', 'leg2'],
      ['leg', 0.2, 0.35, 0.2, -0.25, 0.17, -0.38, '#4f3520', 'leg2'],
      ['leg', 0.2, 0.35, 0.2, 0.25, 0.17, -0.38, '#4f3520', 'leg'],
    ],
  },
  hopper: {
    name: 'Hopper', hostile: false, hp: 4, w: 0.25, h: 0.5, speed: 2.4, hops: true, eats: [135],
    drops: [[133, 1, 1], [137, 0, 1]],
    model: [
      ['body', 0.4, 0.34, 0.55, 0, 0.25, 0, '#d8c8a8'],
      ['head', 0.3, 0.28, 0.28, 0, 0.42, 0.3, '#e6d8bc'],
      ['earL', 0.07, 0.32, 0.05, -0.08, 0.7, 0.26, '#e6d8bc'],
      ['earR', 0.07, 0.32, 0.05, 0.08, 0.7, 0.26, '#e6d8bc'],
      ['tail', 0.14, 0.14, 0.1, 0, 0.3, -0.3, '#ffffff'],
      ['eyeL', 0.05, 0.05, 0.02, -0.08, 0.46, 0.45, '#2a1a10'],
      ['eyeR', 0.05, 0.05, 0.02, 0.08, 0.46, 0.45, '#2a1a10'],
      ['leg', 0.1, 0.12, 0.22, -0.13, 0.06, -0.12, '#c8b898', 'leg'],
      ['leg', 0.1, 0.12, 0.22, 0.13, 0.06, -0.12, '#c8b898', 'leg'],
    ],
  },
  cow: {
    name: 'Cow', hostile: false, hp: 10, w: 0.45, h: 1.3, speed: 1.4, eats: [164],
    drops: [[133, 1, 3], [137, 0, 2]],
    model: [
      ['body', 0.9, 0.72, 1.3, 0, 0.95, -0.05, '#efe9df'],
      ['patch', 0.92, 0.42, 0.5, 0, 1.02, 0.18, '#4a3222'],
      ['patch', 0.92, 0.3, 0.36, 0, 0.88, -0.45, '#4a3222'],
      ['head', 0.5, 0.48, 0.42, 0, 1.18, 0.78, '#e9e2d6'],
      ['spot', 0.52, 0.2, 0.3, 0, 1.3, 0.78, '#4a3222'],
      ['muzzle', 0.4, 0.22, 0.12, 0, 1.02, 1.02, '#d9a090'],
      ['hornL', 0.08, 0.14, 0.08, -0.2, 1.47, 0.78, '#e8dfc4'],
      ['hornR', 0.08, 0.14, 0.08, 0.2, 1.47, 0.78, '#e8dfc4'],
      ['earL', 0.16, 0.08, 0.06, -0.32, 1.3, 0.7, '#4a3222'],
      ['earR', 0.16, 0.08, 0.06, 0.32, 1.3, 0.7, '#4a3222'],
      ['eyeL', 0.07, 0.07, 0.02, -0.15, 1.24, 0.995, '#1a1210'],
      ['eyeR', 0.07, 0.07, 0.02, 0.15, 1.24, 0.995, '#1a1210'],
      ['udder', 0.3, 0.12, 0.3, 0, 0.55, -0.3, '#e8a8a0'],
      ['leg', 0.22, 0.6, 0.22, -0.28, 0.3, 0.42, '#e3dcd0', 'leg'],
      ['leg', 0.22, 0.6, 0.22, 0.28, 0.3, 0.42, '#e3dcd0', 'leg2'],
      ['leg', 0.22, 0.6, 0.22, -0.28, 0.3, -0.5, '#e3dcd0', 'leg2'],
      ['leg', 0.22, 0.6, 0.22, 0.28, 0.3, -0.5, '#e3dcd0', 'leg'],
    ],
  },
  // wool parts take the sheep's colour and go when it is shorn (render.js); shears and dyes: wool.js
  sheep: {
    name: 'Sheep', hostile: false, hp: 8, w: 0.45, h: 1.25, speed: 1.3, eats: [164, 143],
    drops: [[133, 1, 2]], woolly: true,
    model: [
      ['body', 0.78, 0.6, 1.1, 0, 0.95, -0.05, '#d8cfc0'],
      ['fleece', 0.98, 0.78, 1.26, 0, 1.0, -0.05, '#ece8de', 'wool'],
      ['head', 0.42, 0.44, 0.4, 0, 1.2, 0.7, '#3a3030'],
      ['cap', 0.5, 0.22, 0.42, 0, 1.43, 0.66, '#ece8de', 'wool'],
      ['earL', 0.2, 0.08, 0.1, -0.3, 1.3, 0.66, '#3a3030'],
      ['earR', 0.2, 0.08, 0.1, 0.3, 1.3, 0.66, '#3a3030'],
      ['eyeL', 0.07, 0.07, 0.02, -0.12, 1.26, 0.905, '#d8c8a0'],
      ['eyeR', 0.07, 0.07, 0.02, 0.12, 1.26, 0.905, '#d8c8a0'],
      ['leg', 0.18, 0.62, 0.18, -0.22, 0.31, 0.35, '#3a3030', 'leg'],
      ['leg', 0.18, 0.62, 0.18, 0.22, 0.31, 0.35, '#3a3030', 'leg2'],
      ['leg', 0.18, 0.62, 0.18, -0.22, 0.31, -0.42, '#3a3030', 'leg2'],
      ['leg', 0.18, 0.62, 0.18, 0.22, 0.31, -0.42, '#3a3030', 'leg'],
    ],
  },
  hen: {
    name: 'Hen', hostile: false, hp: 4, w: 0.22, h: 0.7, speed: 1.8, eats: [143], lays: true, flutter: true,
    drops: [[133, 1, 1], [210, 0, 2]],
    model: [
      ['body', 0.38, 0.38, 0.5, 0, 0.42, -0.02, '#f4efe4'],
      ['tail', 0.3, 0.24, 0.12, 0, 0.62, -0.28, '#e8e0d0'],
      ['head', 0.24, 0.3, 0.24, 0, 0.76, 0.22, '#f8f4ec'],
      ['comb', 0.06, 0.1, 0.16, 0, 0.96, 0.22, '#d8302a'],
      ['beak', 0.1, 0.07, 0.1, 0, 0.77, 0.38, '#f0a020'],
      ['wattle', 0.06, 0.08, 0.04, 0, 0.67, 0.35, '#d8302a'],
      ['eyeL', 0.04, 0.05, 0.02, -0.08, 0.82, 0.345, '#1a1210'],
      ['eyeR', 0.04, 0.05, 0.02, 0.08, 0.82, 0.345, '#1a1210'],
      ['wing', 0.06, 0.24, 0.34, -0.21, 0.56, -0.02, '#e6decd', 'arm'],
      ['wing', 0.06, 0.24, 0.34, 0.21, 0.56, -0.02, '#e6decd', 'arm2'],
      ['leg', 0.05, 0.24, 0.05, -0.08, 0.12, 0, '#f0a020', 'leg'],
      ['leg', 0.05, 0.24, 0.05, 0.08, 0.12, 0, '#f0a020', 'leg2'],
    ],
  },
  pig: {
    name: 'Pig', hostile: false, hp: 10, w: 0.42, h: 0.85, speed: 1.5, eats: [165, 136],
    drops: [[133, 1, 3]],
    model: [
      ['body', 0.78, 0.6, 1.05, 0, 0.6, 0, '#f0a8a8'],
      ['head', 0.56, 0.5, 0.45, 0, 0.72, 0.68, '#f2b0b0'],
      ['snout', 0.3, 0.2, 0.12, 0, 0.64, 0.95, '#e08890'],
      ['nostril', 0.04, 0.06, 0.02, -0.06, 0.64, 1.01, '#8a4a50'],
      ['nostril', 0.04, 0.06, 0.02, 0.06, 0.64, 1.01, '#8a4a50'],
      ['earL', 0.16, 0.14, 0.06, -0.2, 0.98, 0.62, '#e898a0'],
      ['earR', 0.16, 0.14, 0.06, 0.2, 0.98, 0.62, '#e898a0'],
      ['eyeL', 0.07, 0.07, 0.02, -0.15, 0.82, 0.905, '#1a1210'],
      ['eyeR', 0.07, 0.07, 0.02, 0.15, 0.82, 0.905, '#1a1210'],
      ['tail', 0.08, 0.14, 0.08, 0, 0.78, -0.55, '#e898a0'],
      ['leg', 0.2, 0.32, 0.2, -0.24, 0.16, 0.32, '#e898a0', 'leg'],
      ['leg', 0.2, 0.32, 0.2, 0.24, 0.16, 0.32, '#e898a0', 'leg2'],
      ['leg', 0.2, 0.32, 0.2, -0.24, 0.16, -0.36, '#e898a0', 'leg2'],
      ['leg', 0.2, 0.32, 0.2, 0.24, 0.16, -0.36, '#e898a0', 'leg'],
    ],
  },
  horse: {
    name: 'Horse', hostile: false, hp: 18, w: 0.5, h: 1.6, speed: 1.6, eats: [136], tames: [136], tameAfter: 3, rideable: true,
    drops: [[137, 1, 3]],
    model: [
      ['body', 0.7, 0.72, 1.5, 0, 1.2, -0.05, '#8a5a32'],
      ['neck', 0.36, 0.7, 0.42, 0, 1.68, 0.72, '#8a5a32'],
      ['head', 0.38, 0.38, 0.72, 0, 1.96, 1.05, '#83552f'],
      ['muzzle', 0.32, 0.24, 0.2, 0, 1.86, 1.42, '#5e3a20'],
      ['mane', 0.12, 0.8, 0.5, 0, 1.85, 0.62, '#2e1e14'],
      ['earL', 0.08, 0.16, 0.06, -0.12, 2.2, 0.8, '#6e4626'],
      ['earR', 0.08, 0.16, 0.06, 0.12, 2.2, 0.8, '#6e4626'],
      ['eyeL', 0.02, 0.07, 0.08, -0.195, 2.0, 1.12, '#1a1210'],
      ['eyeR', 0.02, 0.07, 0.08, 0.195, 2.0, 1.12, '#1a1210'],
      ['tail', 0.16, 0.7, 0.16, 0, 1.15, -0.86, '#2e1e14'],
      ['saddle', 0.74, 0.14, 0.6, 0, 1.6, 0, '#4a2a18', 'saddle'],
      ['saddle', 0.06, 0.4, 0.06, -0.39, 1.35, 0.05, '#c8c8d0', 'saddle'],
      ['saddle', 0.06, 0.4, 0.06, 0.39, 1.35, 0.05, '#c8c8d0', 'saddle'],
      ['leg', 0.2, 0.85, 0.2, -0.22, 0.42, 0.55, '#6e4626', 'leg'],
      ['leg', 0.2, 0.85, 0.2, 0.22, 0.42, 0.55, '#6e4626', 'leg2'],
      ['leg', 0.2, 0.85, 0.2, -0.22, 0.42, -0.6, '#6e4626', 'leg2'],
      ['leg', 0.2, 0.85, 0.2, 0.22, 0.42, -0.6, '#6e4626', 'leg'],
    ],
  },
  dog: {
    name: 'Dog', hostile: false, neutral: true, hp: 12, w: 0.3, h: 0.8, speed: 3.4, dmg: 3, reach: 1.5, eats: [133, 134], tames: [133, 134], tameAfter: 3, pet: true,
    drops: [],
    model: [
      ['body', 0.42, 0.42, 0.85, 0, 0.6, -0.05, '#c89a62'],
      ['chest', 0.44, 0.3, 0.3, 0, 0.62, 0.3, '#ecdcc4'],
      ['head', 0.38, 0.36, 0.36, 0, 0.88, 0.48, '#c89a62'],
      ['muzzle', 0.2, 0.16, 0.18, 0, 0.8, 0.72, '#ecdcc4'],
      ['nose', 0.08, 0.06, 0.04, 0, 0.86, 0.82, '#1a1210'],
      ['earL', 0.1, 0.18, 0.08, -0.15, 1.1, 0.42, '#8a5f34'],
      ['earR', 0.1, 0.18, 0.08, 0.15, 1.1, 0.42, '#8a5f34'],
      ['eyeL', 0.05, 0.05, 0.02, -0.1, 0.94, 0.665, '#1a1210'],
      ['eyeR', 0.05, 0.05, 0.02, 0.1, 0.94, 0.665, '#1a1210'],
      ['collar', 0.42, 0.08, 0.32, 0, 0.74, 0.42, '#c8302a', 'saddle'],
      ['tail', 0.08, 0.08, 0.36, 0, 0.82, -0.6, '#8a5f34'],
      ['leg', 0.12, 0.42, 0.12, -0.13, 0.21, 0.25, '#b88a52', 'leg'],
      ['leg', 0.12, 0.42, 0.12, 0.13, 0.21, 0.25, '#b88a52', 'leg2'],
      ['leg', 0.12, 0.42, 0.12, -0.13, 0.21, -0.32, '#b88a52', 'leg2'],
      ['leg', 0.12, 0.42, 0.12, 0.13, 0.21, -0.32, '#b88a52', 'leg'],
    ],
  },
  cat: {
    name: 'Cat', hostile: false, neutral: true, hp: 8, w: 0.22, h: 0.55, speed: 3.6, dmg: 2, reach: 1.3, eats: [133, 166], tames: [133, 166], tameAfter: 2, pet: true,
    drops: [],
    model: [
      ['body', 0.3, 0.3, 0.7, 0, 0.42, -0.05, '#9a9aa2'],
      ['stripe', 0.32, 0.08, 0.5, 0, 0.55, -0.05, '#5e5e66'],
      ['head', 0.32, 0.28, 0.28, 0, 0.62, 0.38, '#a4a4ac'],
      ['earL', 0.08, 0.1, 0.05, -0.1, 0.8, 0.36, '#5e5e66'],
      ['earR', 0.08, 0.1, 0.05, 0.1, 0.8, 0.36, '#5e5e66'],
      ['eyeL', 0.05, 0.05, 0.02, -0.08, 0.66, 0.525, '#9ad84a'],
      ['eyeR', 0.05, 0.05, 0.02, 0.08, 0.66, 0.525, '#9ad84a'],
      ['nose', 0.05, 0.04, 0.02, 0, 0.58, 0.525, '#e898a0'],
      ['collar', 0.3, 0.06, 0.26, 0, 0.5, 0.3, '#3a6ea8', 'saddle'],
      ['tail', 0.06, 0.06, 0.5, 0, 0.62, -0.62, '#5e5e66'],
      ['leg', 0.08, 0.28, 0.08, -0.09, 0.14, 0.2, '#8a8a92', 'leg'],
      ['leg', 0.08, 0.28, 0.08, 0.09, 0.14, 0.2, '#8a8a92', 'leg2'],
      ['leg', 0.08, 0.28, 0.08, -0.09, 0.14, -0.28, '#8a8a92', 'leg2'],
      ['leg', 0.08, 0.28, 0.08, 0.09, 0.14, -0.28, '#8a8a92', 'leg'],
    ],
  },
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
  // Villagers live in villages (villagers.js): their robe is the colour of their trade.
  // ---- the wild lands' own (land 2 and 3 kinds; trySpawn picks them by the kind of land)
  frog: {
    name: 'Frog', hostile: false, hp: 3, w: 0.2, h: 0.32, speed: 2.2, hops: true, wild: true,
    drops: [],
    model: [
      ['body', 0.34, 0.2, 0.4, 0, 0.14, 0, '#5e8a3a'],
      ['belly', 0.3, 0.06, 0.34, 0, 0.05, 0.02, '#c8d08a'],
      ['head', 0.32, 0.14, 0.18, 0, 0.24, 0.16, '#6a9a42'],
      ['eyeL', 0.09, 0.09, 0.09, -0.1, 0.33, 0.2, '#e8d040', 'eye'],
      ['eyeR', 0.09, 0.09, 0.09, 0.1, 0.33, 0.2, '#e8d040', 'eye'],
      ['spot', 0.12, 0.02, 0.12, 0.06, 0.25, -0.06, '#3e6428'],
      ['leg', 0.1, 0.1, 0.24, -0.2, 0.05, -0.1, '#4e7a30', 'leg'],
      ['leg', 0.1, 0.1, 0.24, 0.2, 0.05, -0.1, '#4e7a30', 'leg2'],
    ],
  },
  fox: {
    name: 'Fox', hostile: false, hp: 8, w: 0.3, h: 0.6, speed: 2.6, wild: true, shy: true,
    drops: [[137, 0, 1]],
    model: [
      ['body', 0.38, 0.34, 0.8, 0, 0.42, -0.02, '#c8622a'],
      ['chest', 0.3, 0.24, 0.12, 0, 0.38, 0.38, '#f0e2cc'],
      ['head', 0.36, 0.32, 0.32, 0, 0.6, 0.46, '#d06a30'],
      ['snout', 0.16, 0.12, 0.18, 0, 0.53, 0.68, '#f0e2cc'],
      ['nose', 0.06, 0.05, 0.03, 0, 0.57, 0.78, '#1a1210'],
      ['earL', 0.1, 0.16, 0.05, -0.11, 0.82, 0.42, '#3a2216'],
      ['earR', 0.1, 0.16, 0.05, 0.11, 0.82, 0.42, '#3a2216'],
      ['eyeL', 0.05, 0.04, 0.02, -0.09, 0.66, 0.625, '#1a1210'],
      ['eyeR', 0.05, 0.04, 0.02, 0.09, 0.66, 0.625, '#1a1210'],
      ['tail', 0.2, 0.2, 0.5, 0, 0.46, -0.62, '#c8622a'],
      ['tip', 0.2, 0.2, 0.14, 0, 0.46, -0.92, '#f6efe4'],
      ['leg', 0.1, 0.26, 0.1, -0.12, 0.13, 0.26, '#2e1c12', 'leg'],
      ['leg', 0.1, 0.26, 0.1, 0.12, 0.13, 0.26, '#2e1c12', 'leg2'],
      ['leg', 0.1, 0.26, 0.1, -0.12, 0.13, -0.3, '#2e1c12', 'leg2'],
      ['leg', 0.1, 0.26, 0.1, 0.12, 0.13, -0.3, '#2e1c12', 'leg'],
    ],
  },
  goat: {
    name: 'Crag Goat', hostile: false, hp: 10, w: 0.4, h: 1.15, speed: 1.8, eats: [164], wild: true, climbs: true,
    drops: [[133, 1, 2], [137, 0, 1]],
    model: [
      ['body', 0.62, 0.56, 0.96, 0, 0.82, -0.04, '#e4ded0'],
      ['shag', 0.66, 0.2, 0.9, 0, 0.6, -0.04, '#cfc6b4'],
      ['head', 0.36, 0.4, 0.42, 0, 1.1, 0.6, '#ece6da'],
      ['muzzle', 0.26, 0.2, 0.12, 0, 0.98, 0.84, '#d6cdbc'],
      ['beard', 0.12, 0.2, 0.08, 0, 0.82, 0.78, '#bdb39e'],
      ['hornL', 0.08, 0.28, 0.08, -0.11, 1.42, 0.5, '#6a5a48'],
      ['hornR', 0.08, 0.28, 0.08, 0.11, 1.42, 0.5, '#6a5a48'],
      ['hornL', 0.08, 0.08, 0.18, -0.11, 1.52, 0.38, '#6a5a48'],
      ['hornR', 0.08, 0.08, 0.18, 0.11, 1.52, 0.38, '#6a5a48'],
      ['eyeL', 0.06, 0.05, 0.02, -0.12, 1.16, 0.815, '#2a1a10'],
      ['eyeR', 0.06, 0.05, 0.02, 0.12, 1.16, 0.815, '#2a1a10'],
      ['leg', 0.16, 0.55, 0.16, -0.2, 0.27, 0.3, '#b8ae9a', 'leg'],
      ['leg', 0.16, 0.55, 0.16, 0.2, 0.27, 0.3, '#b8ae9a', 'leg2'],
      ['leg', 0.16, 0.55, 0.16, -0.2, 0.27, -0.38, '#b8ae9a', 'leg2'],
      ['leg', 0.16, 0.55, 0.16, 0.2, 0.27, -0.38, '#b8ae9a', 'leg'],
    ],
  },
  turtle: {
    name: 'Sea Turtle', hostile: false, hp: 14, w: 0.45, h: 0.45, speed: 0.6, wild: true,
    drops: [],
    model: [
      ['shell', 0.9, 0.3, 1.0, 0, 0.3, 0, '#4a6a3a'],
      ['dome', 0.66, 0.14, 0.76, 0, 0.5, 0, '#5e7e46'],
      ['plate', 0.22, 0.04, 0.22, 0, 0.58, 0.12, '#8aa060'],
      ['plate', 0.22, 0.04, 0.22, 0, 0.58, -0.16, '#8aa060'],
      ['rim', 0.94, 0.06, 1.04, 0, 0.16, 0, '#d8c890'],
      ['head', 0.26, 0.22, 0.3, 0, 0.26, 0.62, '#7a9a6a'],
      ['eyeL', 0.04, 0.04, 0.02, -0.08, 0.3, 0.775, '#1a1210'],
      ['eyeR', 0.04, 0.04, 0.02, 0.08, 0.3, 0.775, '#1a1210'],
      ['leg', 0.34, 0.08, 0.2, -0.5, 0.12, 0.3, '#7a9a6a', 'leg'],
      ['leg', 0.34, 0.08, 0.2, 0.5, 0.12, 0.3, '#7a9a6a', 'leg2'],
      ['leg', 0.22, 0.08, 0.18, -0.4, 0.12, -0.4, '#7a9a6a', 'leg2'],
      ['leg', 0.22, 0.08, 0.18, 0.4, 0.12, -0.4, '#7a9a6a', 'leg'],
    ],
  },
  parrot: {
    name: 'Parrot', hostile: false, hp: 4, w: 0.2, h: 0.55, speed: 2.6, flies: true, hover: 3.5, wild: true,
    drops: [[210, 1, 2]],
    model: [
      ['body', 0.24, 0.32, 0.26, 0, 0.3, 0, '#d83a2a'],
      ['head', 0.2, 0.2, 0.2, 0, 0.52, 0.06, '#e44a2a'],
      ['beak', 0.08, 0.12, 0.1, 0, 0.48, 0.2, '#f0d24a'],
      ['eyeL', 0.04, 0.04, 0.02, -0.08, 0.56, 0.16, '#f8f4ec'],
      ['eyeR', 0.04, 0.04, 0.02, 0.08, 0.56, 0.16, '#f8f4ec'],
      ['wing', 0.04, 0.26, 0.22, -0.14, 0.3, -0.02, '#2a6ad0', 'arm'],
      ['wing', 0.04, 0.26, 0.22, 0.14, 0.3, -0.02, '#2a6ad0', 'arm2'],
      ['tail', 0.12, 0.3, 0.06, 0, 0.12, -0.15, '#f0c030'],
      ['leg', 0.04, 0.1, 0.04, -0.05, 0.05, 0.02, '#6a6a6a', 'leg'],
      ['leg', 0.04, 0.1, 0.04, 0.05, 0.05, 0.02, '#6a6a6a', 'leg2'],
    ],
  },
  reeffish: {
    name: 'Reef Darter', hostile: false, hp: 2, w: 0.16, h: 0.24, speed: 2.4, swims: true, wild: true,
    drops: [[4108, 1, 1]],
    model: [
      ['body', 0.1, 0.22, 0.34, 0, 0.12, 0, '#f0a032'],
      ['stripe', 0.11, 0.23, 0.06, 0, 0.12, 0.04, '#f8f4ec'],
      ['stripe', 0.11, 0.23, 0.05, 0, 0.12, -0.08, '#f8f4ec'],
      ['fin', 0.04, 0.08, 0.16, 0, 0.26, -0.02, '#3a7ab8'],
      ['tail', 0.04, 0.18, 0.08, 0, 0.12, -0.21, '#3a7ab8'],
      ['eyeL', 0.02, 0.04, 0.04, -0.05, 0.15, 0.12, '#1a1210'],
      ['eyeR', 0.02, 0.04, 0.04, 0.05, 0.15, 0.12, '#1a1210'],
    ],
  },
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
  // The underground mini-boss: guards a sunken vault (structures.js, vault.js). Slow, huge, hits hard, and
  // now and then leaps up and slams the ground, hurting everyone close by.
  // Bees fly about near their hive (bees.js) and sting back if you hit them or take their honey.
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
  cragmaw: {
    name: 'Cragmaw', hostile: true, boss: true, hp: 160, w: 0.8, h: 2.9, speed: 1.9, dmg: 6, reach: 2.4, slams: true,
    drops: [[I.mawheart, 1, 1], [I.sunstone, 2, 4], [I.iron, 3, 6]],
    model: [
      ['body', 1.3, 1.1, 0.9, 0, 1.75, 0, '#5d5a55'],
      ['crack', 0.9, 0.12, 0.02, 0, 1.9, 0.46, '#ff7a2a', 'eye'],
      ['crack', 0.12, 0.6, 0.02, 0.25, 1.6, 0.46, '#ff7a2a', 'eye'],
      ['moss', 1.36, 0.25, 0.96, 0, 2.28, 0, '#4f7d3a'],
      ['head', 0.75, 0.6, 0.7, 0, 2.55, 0.25, '#6e6a63'],
      ['jaw', 0.7, 0.18, 0.4, 0, 2.2, 0.45, '#4a4743'],
      ['eyeL', 0.16, 0.1, 0.02, -0.18, 2.62, 0.61, '#ffcf3a', 'eye'],
      ['eyeR', 0.16, 0.1, 0.02, 0.18, 2.62, 0.61, '#ffcf3a', 'eye'],
      ['arm', 0.42, 1.5, 0.42, -0.88, 1.55, 0.05, '#5d5a55', 'arm'],
      ['arm', 0.42, 1.5, 0.42, 0.88, 1.55, 0.05, '#5d5a55', 'arm2'],
      ['leg', 0.45, 1.2, 0.45, -0.35, 0.6, 0, '#46433f', 'leg'],
      ['leg', 0.45, 1.2, 0.45, 0.35, 0.6, 0, '#46433f', 'leg2'],
    ],
  },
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

// Soldiers (siege.js): the players' allies in blue and green, the Ashen Regent's guards in ash grey and ember
// red, swordsmen and archers. Not night monsters (Peaceful players take gentle hits from them, harmPlayer),
// not saved; they fight each other by `side`. The Regent and the young Cragmaw are bosses with a bar; both
// `yield` (kneel at their last hit point) rather than die, so the story can decide what becomes of them.
function soldierModel(tunic, tabard, helm, crest, skin, bow) {
  return [
    ['body', 0.5, 0.7, 0.3, 0, 1.05, 0, tunic],
    ['tabard', 0.3, 0.62, 0.02, 0, 1.0, 0.16, tabard],
    ['belt', 0.52, 0.08, 0.32, 0, 0.74, 0, '#3a2a1a'],
    ['head', 0.42, 0.42, 0.42, 0, 1.62, 0, skin],
    ['helm', 0.48, 0.2, 0.48, 0, 1.86, 0, helm],
    ['crest', 0.08, 0.14, 0.4, 0, 2.0, -0.02, crest],
    ['eyeL', 0.06, 0.05, 0.02, -0.1, 1.64, 0.215, '#1a1210'],
    ['eyeR', 0.06, 0.05, 0.02, 0.1, 1.64, 0.215, '#1a1210'],
    ['arm', 0.15, 0.66, 0.16, 0.33, 1.06, 0, tunic, 'arm'],
    bow ? ['bow', 0.05, 1.0, 0.06, 0.33, 0.9, 0.14, '#6b4a2a', 'arm'] : ['sword', 0.05, 1.15, 0.09, 0.33, 0.84, 0.14, '#c9ced4', 'arm'],
    ['arm', 0.15, 0.66, 0.16, -0.33, 1.06, 0, tunic, 'arm2'],
    ['leg', 0.2, 0.7, 0.22, -0.12, 0.35, 0, '#3a3448', 'leg'],
    ['leg', 0.2, 0.7, 0.22, 0.12, 0.35, 0, '#3a3448', 'leg2'],
  ];
}
Object.assign(MOBS, {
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
});
// Land 4's ports (eras/pirates, villagers.js crewAt): a hostile recipe's corsairs, who guard their ships and
// forts, and the sloop: a bigger, faster boat with a sail that the wind fills.
Object.assign(MOBS, {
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
});

// Other players, when playing together: drawn like creatures, never spawned. One tunic
// colour per player number.
const TUNICS = ['#3a6ea8', '#b0503a', '#3f8a4a', '#8a5ab0'];
TUNICS.forEach((tunic, i) => {
  MOBS['friend' + i] = {
    name: 'Player', hostile: false, figure: true, hp: 20, w: 0.3, h: 1.8, speed: 0, drops: [],
    model: [
      ['body', 0.5, 0.7, 0.28, 0, 1.05, 0, tunic],
      ['belt', 0.52, 0.08, 0.3, 0, 0.74, 0, '#3a2a1a'],
      ['head', 0.44, 0.44, 0.44, 0, 1.62, 0, '#d8a77a'],
      ['hair', 0.46, 0.13, 0.46, 0, 1.86, -0.01, '#4a3020'],
      ['eyeL', 0.06, 0.06, 0.02, -0.1, 1.65, 0.225, '#1a1210'],
      ['eyeR', 0.06, 0.06, 0.02, 0.1, 1.65, 0.225, '#1a1210'],
      ['arm', 0.15, 0.66, 0.16, -0.33, 1.06, 0, tunic, 'arm'],
      ['arm', 0.15, 0.66, 0.16, 0.33, 1.06, 0, tunic, 'arm2'],
      ['leg', 0.2, 0.7, 0.22, -0.12, 0.35, 0, '#3a3448', 'leg'],
      ['leg', 0.2, 0.7, 0.22, 0.12, 0.35, 0, '#3a3448', 'leg2'],
    ],
  };
});

let nextId = 1;
export const GROW_UP = 300;          // seconds for a baby to grow up
export const KISS = 1.6;             // seconds two animals in love stand nose to nose before the baby comes
export const LURE_SPEED = 0.94;      // following someone holding its food: a little quicker than its walk (0.75)

// The parts that make up a head (render.js scales them together for babies).
export const HEAD_PARTS = new Set(['head', 'snout', 'muzzle', 'nose', 'nostril', 'tuskL', 'tuskR', 'eyeL', 'eyeR', 'earL', 'earR', 'hornL', 'hornR', 'spot', 'cap', 'beak', 'comb', 'wattle']);
// How a baby looks: a small body with a big head, growing into an adult's shape.
// body: scale of the whole model; head: extra scale of the head on top of that.
export function babyLook(m) {
  if (!(m.baby > 0)) return { body: 1, head: 1 };
  const f = Math.min(1, m.baby / GROW_UP);          // 1 newborn .. 0 grown
  return { body: 0.85 - 0.3 * f, head: 1.15 + 0.5 * f };
}
export const BREED_REST = 240;       // seconds before a parent will pair up again
const layTime = () => 150 + Math.random() * 150;
export function spawnMob(type, x, y, z, { baby = false, kept = false } = {}) {
  const t = MOBS[type];
  const k = baby ? 0.5 : 1;
  return { id: nextId++, type, x, y, z, vx: 0, vy: 0, vz: 0, w: t.w * k, h: t.h * k, hp: t.hp, yaw: Math.random() * Math.PI * 2,
    walk: 0, think: 0, wx: 0, wz: 0, fleeT: 0, hurtT: 0, attackT: 0, onGround: false, age: 0,
    baby: baby ? GROW_UP : 0, kept, love: 0, breedT: 0, kissT: 0, layT: t.lays ? layTime() : 0,
    tame: false, fed: 0, saddled: false, angry: 0, foe: null, ride: null,
    color: t.woolly ? naturalWool() : 0, shorn: false, woolT: 0 };
}
// Wild sheep are mostly white, sometimes silver, brown or charcoal (indexes into defs COLORS).
function naturalWool() { const r = Math.random(); return r < 0.8 ? 0 : r < 0.88 ? 1 : r < 0.94 ? 3 : 2; }

// Kept animals (and boats), for the save: [type, x, y, z, yaw, hp, baby, breedT, layT, flags, color, woolT],
// flags: 1 tame, 2 saddled, 4 shorn (a sheep); color: a sheep's wool (defs COLORS); woolT: seconds until it grows back.
export function packAnimals(mobs) {
  const r = (v) => Math.round(v * 100) / 100;
  return mobs.filter((m) => m.kept && !MOBS[m.type].hostile && !MOBS[m.type].figure && m.hp > 0)
    .map((m) => [m.type, r(m.x), r(m.y), r(m.z), r(m.yaw), m.hp, Math.round(m.baby), Math.round(m.breedT), Math.round(m.layT), (m.tame ? 1 : 0) | (m.saddled ? 2 : 0) | (m.shorn ? 4 : 0), m.color || 0, Math.round(m.woolT || 0), m.pet ? cleanPet(m.pet) : 0]);
}
export function unpackAnimals(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    const [type, x, y, z, yaw, hp, baby, breedT, layT, flags, color, woolT, pet] = a;
    if (!MOBS[type] || MOBS[type].hostile || MOBS[type].figure || ![x, y, z].every(Number.isFinite)) continue;
    const m = spawnMob(type, x, y, z, { baby: baby > 0, kept: true });
    Object.assign(m, { yaw: yaw || 0, hp: hp || MOBS[type].hp, baby: baby || 0, breedT: breedT || 0, layT: layT || m.layT, tame: !!(flags & 1), saddled: !!(flags & 2), shorn: !!(flags & 4), color: color || 0, woolT: woolT || 0 });
    if (pet && typeof pet === 'object') m.pet = cleanPet(pet);
    out.push(m);
  }
  return out;
}

// A pet's own things (pets.js), saved as the kept animal's 13th element and sent to guests: o its owner (a
// player's id), n its name, c its collar's colour (defs COLORS, -1 none), md what it was told (follow, sit,
// stay, home), sp where to stay, h its pet bed, dg seconds until it next digs something up.
export const PET_MODES = ['follow', 'sit', 'stay', 'home'];
export function cleanPet(p) {
  const v3 = (a) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? a.map((x) => Math.round(x * 100) / 100) : undefined);
  const out = { md: PET_MODES.includes(p?.md) ? p.md : 'follow', c: Number.isInteger(p?.c) && p.c >= 0 && p.c < COLORS.length ? p.c : -1 };
  if (typeof p?.o === 'string' && p.o) out.o = p.o.slice(0, 64);
  if (typeof p?.n === 'string' && p.n.trim()) out.n = p.n.trim().slice(0, 20);
  const sp = v3(p?.sp), h = v3(p?.h);
  if (sp) out.sp = sp;
  if (h) out.h = h;
  if (Number.isFinite(p?.dg)) out.dg = Math.round(p.dg);
  return out;
}

// Would this creature take this item from your hand?
export function wants(m, item) {
  const t = MOBS[m.type];
  if (t.hostile || m.hp <= 0) return false;
  if (t.tames && !m.tame) return t.tames.includes(item);
  return !!t.eats?.includes(item);
}

// Feed an animal. Returns 'love' (ready to pair up), 'grow' (a baby, now growing faster),
// 'full' (it isn't hungry yet), 'tamed' (it likes you now), 'more' (taming: not yet) or
// null (it doesn't eat that).
export function feed(m, item) {
  const t = MOBS[m.type];
  if (!wants(m, item)) return null;
  m.kept = true;
  if (t.tames && !m.tame) {
    m.fed++;
    m.angry = 0; m.foe = null;
    if (m.fed >= t.tameAfter || Math.random() < 0.3) { m.tame = true; return 'tamed'; }
    return 'more';
  }
  if (m.baby > 0) { m.baby *= 0.8; return 'grow'; }
  if (m.love > 0 || m.breedT > 0) return 'full';
  m.love = 30;
  return 'love';
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

// Each player's own mode (Survival, Peaceful or Creative): you (S.creative, S.peaceful), or another
// player's figure (p.mode, which their phone sends with where they are; until it has, or from a
// phone too old to send it, the host's own mode, which such a phone takes).
export function playerMode(S, p) {
  const own = S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival';
  return !p || p === S.player ? own : p.mode || own;
}
export const isPeaceful = (S, p) => (!p || p === S.player || !p.mode ? !!S.peaceful : p.mode === 'peaceful');
// A night monster (or its spit): leaves Peaceful players alone. A boss isn't one: it fights whoever
// is in its hall, gently with Peaceful players (player.js harmPlayer).
export function isMonster(from) {
  if (!from) return false;
  if (typeof from.monster === 'boolean') return from.monster;
  const t = MOBS[from.type];
  return !!t?.hostile && !t.boss;
}
// Everyone playing is Peaceful: no monsters at all (an online server's host isn't a player).
export function everyonePeaceful(S, dedicated = false) {
  const all = [...(dedicated ? [] : [S.player]), ...(S.others || [])];
  return all.every((p) => isPeaceful(S, p));
}

// One step for every mob. hooks: { hurtPlayer(dmg, from, who), spit(m, who), sound(name, mob),
// lay(hen), born(type, x, y, z) }. They go for the nearest player: you, or one of S.others
// when playing together. A player's `held` is the item in their hand (for luring animals).
// The weather's wind (weather.js S.weather: wind 0..1, dir): it pushes a boat on the water a little.
let WIND = [0, 0];
export function updateMobs(S, world, dt, hooks) {
  { const w = S.weather, s = Math.max(0, Math.min(1, w?.wind || 0)); WIND = [Math.cos(w?.dir || 0) * s, Math.sin(w?.dir || 0) * s]; }
  const all = [S.player, ...(S.others || [])];
  for (const m of S.mobs) {
    const t = MOBS[m.type];
    // night monsters go for the nearest Survival (or Creative) player; Peaceful ones they leave be
    const picky = t.hostile && !t.boss;
    let P = null, best = Infinity;
    for (const o of all) {
      if (o.dead) continue;
      const d = dist2(o, m);
      if (d < best && !(picky && isPeaceful(S, o))) { best = d; P = o; }
    }
    if (!P) P = picky ? { x: m.x, y: m.y, z: m.z, dead: true } : S.player;    // nobody to go for: it wanders
    // A kept animal far away, or on ground that isn't loaded, waits where it is.
    if (m.kept && (best > 64 * 64 || world.get(m.x, m.y, m.z) < 0 || world.get(m.x, m.y - 1, m.z) < 0)) { m.vx = m.vy = m.vz = 0; continue; }
    m.age += dt;
    if (!t.hostile) {
      if (m.baby > 0 && (m.baby -= dt) <= 0) { m.baby = 0; m.w = t.w; m.h = t.h; }
      m.love = Math.max(0, m.love - dt);
      if (!m.love) m.kissT = 0;
      m.breedT = Math.max(0, m.breedT - dt);
      if (t.lays && !m.baby && (m.layT -= dt) <= 0) { m.layT = layTime(); hooks.lay?.(m); }
    }
    m.hurtT = Math.max(0, m.hurtT - dt);
    m.attackT = Math.max(0, m.attackT - dt);
    m.fleeT = Math.max(0, m.fleeT - dt);
    m.think -= dt;
    m.angry = Math.max(0, m.angry - dt);
    // Ridden: go where the rider steers.
    if (t.cart) { cartStep(world, m, dt, m.ride); continue; }
    if (m.ride) { rideStep(world, m, t, m.ride, dt); continue; }
    if (t.boat) { floatStep(world, m, dt); continue; }
    // Someone it's after: a player who hit it (wild dogs and cats), or for a pet, a
    // creature that hurt you or that you hit.
    if (m.foe && (m.foe.hp <= 0 || m.foe.dead || dist2(m.foe, m) > 24 * 24 || (!m.tame && m.angry <= 0) || (m.foe.type && !(MOBS[m.foe.type]?.figure ? S.others || [] : S.mobs).includes(m.foe)))) m.foe = null;   // (gone: a creature, or another player's figure)
    if (m.foe) P = m.foe;
    const dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz);
    let tx = 0, tz = 0, speed = t.speed, goal = null;
    const chase = (t.hostile && !P.dead && d < (t.ranged ? 20 : 18) && Math.abs(P.y - m.y) < 12) || !!m.foe;
    if (t.shy && d < 5 && !m.foe && !P.dead && !P.type) m.fleeT = Math.max(m.fleeT, 1.5);   // a fox keeps its distance

    if (t.soldier) {
      // a soldier (siege.js) picks its own fight: whom to go for, where to stand, when to strike or shoot
      const g = m.yielded || !hooks.soldier ? null : hooks.soldier(m, t, dt, hooks);
      if (g) { tx = g.tx; tz = g.tz; speed *= g.speed ?? 1; if (g.yaw != null) m.yaw = g.yaw; }
    } else if (chase && m.foe) {
      tx = dx / (d || 1); tz = dz / (d || 1);
      if (d < (t.reach || 1.5) && Math.abs(P.y - m.y) < 1.6 && m.attackT <= 0) {
        m.attackT = 1;
        if (P.type && !MOBS[P.type].figure) damageMob(S, P, t.dmg || 2, m, hooks);   // a pet bites a creature
        else hooks.hurtPlayer(t.dmg || 2, m, P);                   // a wild one bites back
      }
      m.yaw = Math.atan2(dx, dz);
    } else if (chase) {
      if (t.ranged) {
        // Hover at a distance and spit.
        const want = d < 6 ? -1 : d > 9 ? 1 : 0;
        tx = dx / d * want; tz = dz / d * want;
        if (!want) { tx = -dz / d * 0.5; tz = dx / d * 0.5; }
        if (m.attackT <= 0 && d < 14) { m.attackT = 2.2 + Math.random(); hooks.spit(m, P); }
      } else {
        tx = dx / (d || 1); tz = dz / (d || 1);
        if (d < t.reach && Math.abs(P.y - m.y) < 1.6 && m.attackT <= 0) {
          m.attackT = 1.1;
          hooks.hurtPlayer(t.dmg, m, P);
        }
        if (t.leaps && d < 4 && d > 1.2 && m.onGround && m.attackT <= 0.4) { m.vy = 6.5; m.vx = tx * 6; m.vz = tz * 6; }
        if (t.slams) {
          m.slamT = (m.slamT ?? 4) - dt;
          if (m.slamming && m.onGround && m.vy <= 0) { m.slamming = false; hooks.slam?.(m); }
          else if (!m.slamming && m.slamT <= 0 && d < 7 && m.onGround) { m.slamT = 5 + Math.random() * 3; m.slamming = true; m.vy = 9; m.vx = tx * 3; m.vz = tz * 3; }
        }
      }
      m.yaw = Math.atan2(dx, dz);
    } else if (m.fleeT > 0) {
      tx = -dx / (d || 1); tz = -dz / (d || 1); speed *= 1.7;
      m.yaw = Math.atan2(tx, tz);
    } else if (!t.hostile && (goal = farmGoal(S, m, t, all))) {
      // in love: go to a partner; holding its food: follow the player; a baby: stay by an adult
      const gx = goal.x - m.x, gz = goal.z - m.z, gd = Math.hypot(gx, gz);
      if (gd > goal.near) { tx = gx / gd; tz = gz / gd; speed *= goal.lure ? LURE_SPEED : goal.fast ? (t.pet ? 1.2 : 0.9) : 0.75; }
      m.yaw = Math.atan2(gx, gz);
      if (goal.lure) m.kept = true;
      if (goal.mate) {
        // close enough to touch noses (their fronts meet): stand still, face to face, then a baby
        const touch = (m.w + goal.mate.w) * 1.15 + 0.35;
        if (gd < touch) {
          tx = tz = 0;
          m.kissT += dt;
          if (m.kissT >= KISS && goal.mate.kissT > 0) {
            m.love = goal.mate.love = 0; m.kissT = goal.mate.kissT = 0;
            m.breedT = goal.mate.breedT = BREED_REST;
            hooks.born?.(m.type, (m.x + goal.mate.x) / 2, Math.max(m.y, goal.mate.y), (m.z + goal.mate.z) / 2);
          }
        } else m.kissT = 0;
      }
    } else if (t.villager && (goal = villagerGoal(S, m))) {
      // a villager: home at night or when the bell rings, else back toward the square
      const gx = goal.x - m.x, gz = goal.z - m.z, gd = Math.hypot(gx, gz);
      if (gd > goal.near) { tx = gx / gd; tz = gz / gd; speed *= goal.fast ? 1.3 : 0.8; m.yaw = Math.atan2(gx, gz); }
      else if (goal.stay) { tx = tz = 0; }
    } else {
      if (m.think <= 0) {
        m.think = 2 + Math.random() * 4;
        if (Math.random() < 0.4) { m.wx = 0; m.wz = 0; }
        else { const a = Math.random() * Math.PI * 2; m.wx = Math.sin(a); m.wz = Math.cos(a); }
      }
      tx = m.wx; tz = m.wz; speed *= 0.5;
      if (tx || tz) m.yaw = Math.atan2(tx, tz);
    }

    // Steer: blend toward the target velocity (knockback fades on its own).
    const k = m.onGround || t.flies || (t.swims && m.inWater) ? 10 : 2;
    const mvx = tx * speed, mvz = tz * speed;
    if (Math.hypot(m.vx, m.vz) <= speed * 1.2 || m.onGround) {
      m.vx += (mvx - m.vx) * Math.min(1, k * dt);
      m.vz += (mvz - m.vz) * Math.min(1, k * dt);
    }
    if (t.swims) {
      // a fish: holds a depth in the water and turns back from the edge; out of the water it flops
      if (m.inWater) {
        const nx = Math.floor(m.x + tx * 0.8), nz = Math.floor(m.z + tz * 0.8);
        if (world.get(nx, Math.floor(m.y + 0.1), nz) !== B.water) { m.wx = -m.wx || 0; m.wz = -m.wz || 0; m.vx *= -0.5; m.vz *= -0.5; m.think = 1; }
        if (m.swimY == null || Math.random() < dt * 0.3) m.swimY = m.y + (Math.random() - 0.5) * 2;
        if (world.get(Math.floor(m.x), Math.floor(m.swimY + 0.4), Math.floor(m.z)) !== B.water) m.swimY -= 0.6;
        m.vy += ((m.swimY - m.y) * 2 - m.vy) * Math.min(1, 3 * dt);
      } else {
        m.vy -= GRAVITY * dt;
        if (m.onGround && Math.random() < dt * 2) m.vy = 4;
        if ((m.dryT = (m.dryT || 0) + dt) > 8) { m.dryT = 6; damageMob(S, m, 1, null, hooks); }
      }
    } else if (t.flies) {
      // Float toward a height above the ground (or the player).
      const ground = groundBelow(world, m);
      const goal = chase ? (t.hover ? P.y + 1.2 : Math.max(P.y + 2.5, ground + 2)) : ground + (t.hover ?? 2.5);   // P: who it's after
      m.vy += ((goal - m.y) * 2 - m.vy) * Math.min(1, 3 * dt);
    } else {
      m.vy -= GRAVITY * dt * (m.inWater ? 0.3 : 1);
      if (t.flutter && m.vy < -2.5) m.vy = -2.5;      // hens flap down gently
      if (m.inWater) { m.vy = Math.max(m.vy, -2); if (m.vy < 2.5) m.vy += 18 * dt; }
      // jump only up a block that can be jumped: not into a fence, a closed gate or the edge of an open one
      if (m.onGround && m.hitWall && (tx || tz)) gateNudge(world, m, tx, tz);
      if (m.onGround && ((m.hitWall && (tx || tz) && canHop(world, m, tx, tz)) || (t.hops && (tx || tz) && Math.random() < 0.05))) m.vy = t.hops ? 6 : 8.2;
    }
    m.vy = Math.max(m.vy, -40);
    const wasGround = m.onGround, fallV = m.vy;
    step(world, m, dt);
    if (!wasGround && m.onGround && fallV < -7.6 && !t.flies && !t.flutter) hooks.landed?.(m);     // a hard landing tramples crops
    if (!wasGround && m.onGround && fallV < -14 && !t.flies && !t.flutter && !t.climbs) damageMob(S, m, Math.floor((-fallV - 12) / 2), null, hooks);
    if (m.inMagma) damageMob(S, m, 0.15, null, hooks);
    m.walk += Math.hypot(m.vx, m.vz) * dt * 3;
  }
  // Remove the dead and the far away.
  S.mobs = S.mobs.filter((m) => {
    if (m.hp <= 0) return false;
    if (m.ride && !m.rider) m.ride = null;
    const far = Math.min(...all.map((o) => dist2(m, o)));
    if (far > 80 * 80 && !m.kept) return false;
    const t = MOBS[m.type];
    if (t.hostile && !t.boss && S.daylight > 0.6 && storminess(S) < 0.5 && far > 24 * 24 && world.light(m.x, m.y + 1, m.z).sky > 12 && Math.random() < dt * 0.2) return false;
    return true;
  });
}

// A ridden horse or boat: the rider's stick sets where it goes.
function rideStep(world, m, t, r, dt) {
  const boat = t.boat;
  const wet = m.inWater || world.get(m.x, m.y - 0.1, m.z) === B.water;
  const speed = boat ? (wet ? t.sail || 7 : 1.5) : 9;
  m.yaw = r.yaw;
  m.vx += (r.x * speed - m.vx) * Math.min(1, (boat ? 2.5 : 6) * dt);
  m.vz += (r.z * speed - m.vz) * Math.min(1, (boat ? 2.5 : 6) * dt);
  if (boat && wet) { const sail = t.sail ? 3 : 1.6; m.vx += WIND[0] * sail * dt; m.vz += WIND[1] * sail * dt; }   // a gale leans on a boat (and fills a sail)
  if (boat) floatStep(world, m, dt, true);
  else {
    m.vy -= GRAVITY * dt * (m.inWater ? 0.3 : 1);
    if (m.inWater) { m.vy = Math.max(m.vy, -2); if (m.vy < 2.5) m.vy += 18 * dt; }
    if (m.onGround && r.jump) m.vy = 10;                    // clears a fence
    else if (m.onGround && m.hitWall && Math.hypot(r.x, r.z) > 0.3 && canHop(world, m, r.x, r.z)) m.vy = 8.2;
    m.vy = Math.max(m.vy, -40);
    step(world, m, dt);
  }
  r.jump = false;
  m.walk += Math.hypot(m.vx, m.vz) * dt * (boat ? 1.5 : 2);
}

// Boats float: up when in water, down when not; they drift to a stop.
function floatStep(world, m, dt, ridden = false) {
  if (m.inWater) m.vy = Math.min(m.vy + 22 * dt, 1.5);
  else m.vy = Math.max(m.vy - GRAVITY * dt, -30);
  if (!ridden) { const f = Math.max(0, 1 - (m.onGround ? 6 : 1.2) * dt); m.vx *= f; m.vz *= f; }
  step(world, m, dt, { stepUp: 0 });
  if (m.inWater && m.vy > 0) m.vy *= 0.8;
}

// A pet goes for what hurt you (or what you hit). from: the creature.
export function alertPets(S, from) {
  if (!from || !from.type || MOBS[from.type].figure) return;
  for (const m of S.mobs) if (m.tame && MOBS[m.type].pet && m !== from && !from.tame && dist2(m, from) < 24 * 24) m.foe = from;
}

// Where an animal wants to go, or null to wander.
function farmGoal(S, m, t, players) {
  const pt = m.tame && !m.love ? m.pet : null;
  if (pt && pt.md !== 'follow') {
    // told to sit (it holds still), stay (near where it was told) or go home (its pet bed: on it at night)
    if (pt.md === 'sit') return { x: m.x + Math.sin(m.yaw), z: m.z + Math.cos(m.yaw), near: 99 };
    const spot = pt.md === 'stay' ? pt.sp : pt.h;
    if (spot) {
      const night = pt.md === 'home' && S.daylight < 0.35, r = night ? 0.45 : pt.md === 'stay' ? 3 : 7;
      const d = Math.hypot(spot[0] - m.x, spot[2] - m.z);
      if (d > r) return { x: spot[0], z: spot[2], near: night ? 0.3 : r * 0.6, fast: d > 12 };
      if (night) return { x: spot[0] + Math.sin(m.yaw), z: spot[2] + Math.cos(m.yaw), near: 99 };
    }
    return null;
  }
  if (m.tame && t.pet && !m.love) {
    // pets stay close to the nearest player (their owner, once they have one), and catch up if left far behind
    let p = null, pd = Infinity;
    for (const o of players) if (!o.dead && (!pt?.o || (o === S.player ? S.pid : o.pid) === pt.o)) { const d = dist2(o, m) + (o.y - m.y) ** 2; if (d < pd) { pd = d; p = o; } }
    if (p && pd > 20 * 20 && p.onGround !== false) { m.x = p.x + (Math.random() - 0.5); m.z = p.z + (Math.random() - 0.5); m.y = p.y; m.vx = m.vz = m.vy = 0; }
    else if (p && pd > 3.5 * 3.5) return { x: p.x, z: p.z, near: 2.2, fast: pd > 8 * 8 };
    else if (p) return { x: p.x, z: p.z, near: 99 };
  }
  if (t.bee && m.home && (m.x - m.home.x) ** 2 + (m.z - m.home.z) ** 2 > 7 * 7) return { x: m.home.x, z: m.home.z, near: 2 };   // back to the hive
  if (m.love > 0) {
    let mate = null, md = 10 * 10;
    for (const o of S.mobs) if (o !== m && o.type === m.type && o.love > 0 && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < md) { md = d; mate = o; } }
    if (mate) return { x: mate.x, z: mate.z, near: 0, mate, fast: true };
  }
  let lure = null, ld = 10 * 10;
  if (!t.tames) for (const p of players) if (!p.dead && t.eats?.includes(p.held) && Math.abs(p.y - m.y) < 4) { const d = dist2(p, m); if (d < ld) { ld = d; lure = p; } }
  if (lure) return { x: lure.x, z: lure.z, near: 2, lure: true };
  if (m.baby > 0) {
    let mom = null, bd = 14 * 14;
    for (const o of S.mobs) if (o.type === m.type && !o.baby && o.hp > 0) { const d = dist2(o, m); if (d < bd) { bd = d; mom = o; } }
    if (mom && bd > 3 * 3) return { x: mom.x, z: mom.z, near: 2 };
  }
  return null;
}

// A deep realm's folk keep their halls and tunnels free of night monsters (not a ruined one's: that's the danger).
export function keptRealm(S, x, y, z) {
  const G = genOf(S.seed);
  if (!(G?.v >= 5)) return false;
  return realmsNear(S.seed, x, z, G, 300).some((r) => r.variant !== 'ruined' && inRealm(r, x, y, z));
}
// Where a villager wants to be (m.home: its bed, m.square: the village's well), or null to wander.
function villagerGoal(S, m) {
  if (!m.home) return null;
  if (m.prof === 'survivor') return { x: m.home[0] + 0.5, z: m.home[2] + 0.5, near: 1.5, stay: true };   // waits by the well
  if (m.prof === 'story') return m.trading > 0 ? { x: m.x, z: m.z, near: 1, stay: true } : { x: m.home[0] + 0.5, z: m.home[2] + 0.5, near: 2.5, stay: true };   // a story's character stays at home
  const night = S.daylight < 0.35 || (S.bellT?.[m.village] > 0);
  if (night) return { x: m.home[0] + 0.5, z: m.home[2] + 0.5, near: 0.6, stay: true, fast: S.bellT?.[m.village] > 0 };
  if (m.trading > 0) return { x: m.x, z: m.z, near: 1, stay: true };
  const sq = m.square;
  const roam = m.roam || (m.prof === 'hermit' ? 4 : 26);
  if (sq && Math.hypot(sq[0] - m.x, sq[1] - m.z) > roam) return { x: sq[0], z: sq[1], near: roam < 10 ? 2 : 4 };
  return null;
}

function groundBelow(world, m) {
  for (let y = Math.floor(m.y); y > Math.floor(m.y) - 12 && y > 0; y--) if (world.isSolid(m.x, y - 1, m.z) || world.get(m.x, y - 1, m.z) === B.water) return y;
  return m.y - 12;
}

export function damageMob(S, m, dmg, from, hooks) {
  if (m.hp <= 0 || dmg <= 0 || m.prof === 'story' || m.yielded) return false;     // a story's characters are never harmed
  const t0 = MOBS[m.type];
  // your own side's soldiers shrug off your stray blows and arrows
  if (t0.side === 'ally' && from && (!from.type || MOBS[from.type]?.figure)) return false;
  // a soldier struck by a player goes for them, Peaceful or not (siege.js)
  if (t0.soldier && from && (from === S.player || MOBS[from.type]?.figure)) { m.foe = from; m.angry = 30; hooks.provoked?.(from === S.player ? null : from); }
  if (from && from.type && t0.side && MOBS[from.type]?.side === t0.side) return false;
  // one that yields kneels at its last hit point (the Regent, the young Cragmaw, a guard who gives up)
  if ((t0.yields || m.surrenders) && m.hp - dmg < 1) {
    m.hp = 1; m.hurtT = 0.35; m.yielded = true; m.vx = m.vz = 0;
    hooks.yielded?.(m);
    return false;
  }
  m.hp -= dmg;
  m.hurtT = 0.35;
  if (from) {
    const dx = m.x - from.x, dz = m.z - from.z, d = Math.hypot(dx, dz) || 1;
    const t = MOBS[m.type];
    const k = t.vehicle ? (t.cart ? 0 : 0.3) : 1;
    m.vx = dx / d * 7 * k; m.vz = dz / d * 7 * k; m.vy = t.flies ? 2 : 4.5 * k;
    // wild dogs and cats bite back; other animals run (a pet just takes it)
    const byPlayer = !from.type || MOBS[from.type]?.figure;
    if (t.neutral && !m.tame && byPlayer) { m.angry = 20; m.foe = from; }
    else if (!t.hostile && !m.tame && !t.vehicle) m.fleeT = 5;
  }
  hooks.sound?.(m.hp <= 0 ? 'mobdie' : 'mobhurt', m);
  if (m.hp <= 0) hooks.died?.(m);
  return m.hp <= 0;
}

// Try to spawn creatures near a player (you, unless given). Called about once a second.
function castleNear(S, P) {
  return sitesNear(S.seed, Math.floor(P.x / CHUNK), Math.floor(P.z / CHUNK), 0).find((s) => s.kind === 'castle' && Math.hypot(s.x - P.x, s.z - P.z) < 48) || null;
}
// Which creature of the wild lands lives here (by land2.js K), and on what ground; reef fish in the water.
const WILD = {
  [K.SWAMP]: ['frog', 3], [K.MANGROVE]: ['frog', 3], [K.TAIGA]: ['fox', 2], [K.SNOWY]: ['fox', 1],
  [K.HIGH]: ['goat', 3], [K.SPIKES]: ['goat', 2], [K.GLACIER]: ['goat', 2], [K.SHORE]: ['turtle', 2], [K.REEF]: ['turtle', 1], [K.JUNGLE]: ['parrot', 2],
};
const WILD_GROUND = {
  frog: (b) => b === B.turf || b === B.mud || b === B.dirt || b === B.lilypad,
  fox: (b) => b === B.turf || b === B.snowturf || b === B.snow,
  goat: (b) => b === B.stone || b === B.snowturf || b === B.snow || b === B.gravel || b === B.turf || b === B.ice || b === B.packedice,
  turtle: (b) => b === B.sand,
  parrot: (b) => b === B.turf || isLeaves(b) || b === B.mud,
};
// The creatures that turn up by themselves, with their share as designed: animals on grass by day, monsters
// in the dark, and the wild lands' own (WILD, and reef fish). A world's recipe (recipe.js creatures) can
// weigh each (S.recipe.creatures.spawns: 0 never, 1 as designed, up to 3), scale how many animals and
// monsters there are at once (animals, monsters) and turn monsters off (hostile false). No recipe, or
// none of these set: exactly as before.
export const SPAWNS = {
  animals: { tusker: 0.17, hopper: 0.13, cow: 0.12, sheep: 0.12, hen: 0.12, pig: 0.12, horse: 0.09, dog: 0.07, cat: 0.06 },
  monsters: { shambler: 0.5, skitter: 0.3, spitter: 0.2 },
  wild: ['frog', 'fox', 'goat', 'turtle', 'parrot', 'reeffish'],
};
export const SPAWNABLE = [...Object.keys(SPAWNS.animals), ...Object.keys(SPAWNS.monsters), ...SPAWNS.wild];
const spawnRules = (S) => {
  const C = S.recipe?.creatures;
  return C && (C.hostile === false || (C.animals ?? 1) !== 1 || (C.monsters ?? 1) !== 1 || Object.keys(C.spawns || {}).length) ? C : null;
};
const spawnWeight = (S, type) => { const w = spawnRules(S)?.spawns?.[type]; return Number.isFinite(w) ? w : 1; };
// One of a table's kinds, by its share times the recipe's weight (null: all weighed out).
function pickSpawn(S, table) {
  const own = spawnRules(S)?.spawns;
  const ws = Object.entries(table).map(([k, p]) => [k, p * (own && Number.isFinite(own[k]) ? own[k] : 1)]);
  let r = Math.random() * ws.reduce((a, [, w]) => a + w, 0);
  if (r <= 0) return null;
  for (const [k, w] of ws) if ((r -= w) < 0) return k;
  return ws.filter(([, w]) => w > 0).pop()?.[0] || null;
}
// A wild creature's own chance and group size, by its weight.
function wildRoll(S, type, n) {
  const w = spawnWeight(S, type);
  if (w <= 0 || (w < 1 && Math.random() > w)) return 0;
  return 1 + Math.floor(Math.random() * n * Math.max(1, w));
}

// Reef fish: a school in the water over a reef (by day), a few blocks down.
function fishSpawn(S, world, x, z) {
  if (!S.seed || (genOf(S.seed)?.v || 1) < 2 || S.daylight < 0.3 || Math.random() > 0.5) return null;
  if (spawnRules(S) && !wildRoll(S, 'reeffish', 1)) return null;
  if (world.get(x, SEA - 1, z) !== B.water || column(S.seed, Math.floor(x), Math.floor(z)).kind !== K.REEF) return null;
  if (S.mobs.filter((m) => m.type === 'reeffish').length >= 9) return null;
  const yy = SEA - 2 - Math.floor(Math.random() * 4);
  if (world.get(x, yy, z) !== B.water || world.get(x, yy - 1, z) !== B.water) return null;
  for (let i = 0; i < 3; i++) S.mobs.push(spawnMob('reeffish', x + (i % 2) * 0.6, yy - 1 + i * 0.3, z + (i >> 1) * 0.6));
  return 'reeffish';
}
function wildSpawn(S, world, x, y, z, below) {
  if (!S.seed || (genOf(S.seed)?.v || 1) < 2 || Math.random() > 0.5) return null;
  const c = column(S.seed, Math.floor(x), Math.floor(z));
  const w = WILD[c.kind];
  if (!w || S.daylight < 0.4 && w[0] !== 'frog') return null;
  const [type, n] = w;
  if (!(WILD_GROUND[type] || (() => false))(below)) return null;
  const count = spawnRules(S) ? wildRoll(S, type, n) : 1 + Math.floor(Math.random() * n);
  for (let i = 0; i < count; i++) S.mobs.push(spawnMob(type, x + (i % 2), y + (type === 'parrot' ? 1 : 0), z + (i >> 1)));
  return type;
}

export function trySpawn(S, world, P = S.player) {
  const C = spawnRules(S);
  const maxHostile = C ? Math.round(10 * (C.monsters ?? 1)) : 10, maxPassive = C ? Math.round(6 * (C.animals ?? 1)) : 6;
  const hostiles = S.mobs.filter((m) => MOBS[m.type].hostile).length;
  // kept animals don't count: a farm doesn't stop wild ones turning up
  const passives = S.mobs.filter((m) => !MOBS[m.type].hostile && !m.kept && dist2(m, P) < 64 * 64).length;
  // a castle near the player at night: monsters gather inside it (its courtyard, towers and dungeon)
  // monsters only near a Survival (or Creative) player: none come for a Peaceful one
  const monsters = !isPeaceful(S, P) && C?.hostile !== false;
  const keep = monsters && S.daylight < 0.4 && hostiles < maxHostile ? castleNear(S, P) : null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 26;
    let x = Math.floor(P.x + Math.sin(a) * r) + 0.5, z = Math.floor(P.z + Math.cos(a) * r) + 0.5;
    let yTop = Math.min(HEIGHT - 3, Math.floor(P.y) + 20), yBot = Math.max(2, Math.floor(P.y) - 24);
    if (keep && attempt < 3) {
      x = keep.x + Math.floor(Math.random() * 27) - 13 + 0.5; z = keep.z + Math.floor(Math.random() * 27) - 13 + 0.5;
      if (Math.hypot(x - P.x, z - P.z) < 8) continue;
      if (Math.random() < 0.35) { yTop = keep.y - 4; yBot = keep.y - 9; } else { yTop = keep.y + 13; yBot = keep.y; }   // the dungeon, or above ground
    }
    if (passives < maxPassive && !(keep && attempt < 3)) { const f = fishSpawn(S, world, x, z); if (f) return f; }
    // Look for open floor in the column around the player's height.
    for (let y = yTop; y > yBot; y--) {
      const below = world.get(x, y - 1, z);
      if (below < 0) break;
      if (!SOLID[below] || isLeaves(below) || below === B.water) continue;
      if (world.get(x, y, z) !== 0 || world.get(x, y + 1, z) !== 0) continue;
      const L = world.light(x, y, z);
      const sun = L.sky * S.daylight * (1 - storminess(S));   // thunderstorms are dark enough for monsters
      if (hostiles < maxHostile && L.blk <= 3 && sun <= 5 && monsters && !keptRealm(S, x, y, z)) {
        const roll = Math.random();
        const type = C ? pickSpawn(S, SPAWNS.monsters) : roll < 0.5 ? 'shambler' : roll < 0.8 ? 'skitter' : 'spitter';
        if (!type) break;
        S.mobs.push(spawnMob(type, x, y, z));
        return type;
      }
      // the wild lands' own creatures (land 2 and 3: by the kind of land)
      const wild = passives < maxPassive && L.sky >= 12 ? wildSpawn(S, world, x, y, z, below) : null;
      if (wild) return wild;
      if (passives < maxPassive && L.sky >= 14 && S.daylight > 0.5 && below === B.turf) {
        const roll = Math.random();
        const type = C ? pickSpawn(S, SPAWNS.animals) : roll < 0.17 ? 'tusker' : roll < 0.3 ? 'hopper' : roll < 0.42 ? 'cow' : roll < 0.54 ? 'sheep' : roll < 0.66 ? 'hen' : roll < 0.78 ? 'pig' : roll < 0.87 ? 'horse' : roll < 0.94 ? 'dog' : 'cat';
        if (!type) break;
        S.mobs.push(spawnMob(type, x, y, z));
        if (Math.random() < (type === 'cat' ? 0.2 : 0.7)) S.mobs.push(spawnMob(type, x + 1, y, z));
        if (type === 'hen' && Math.random() < 0.6) S.mobs.push(spawnMob(type, x, y, z + 1));
        return type;
      }
      break;
    }
  }
  return null;
}
