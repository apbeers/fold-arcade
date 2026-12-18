// Knockabout's stages. y grows downward; the main platform's top is y = 0. The blast
// zone is where a fighter is knocked out; spawns are x positions on the main platform.

export const STAGES = [
  {
    id: 'rooftop', name: 'Rooftop', blurb: 'Three ledges over a city at night.',
    main: { x0: -112, x1: 112, y: 0, depth: 46 },
    plats: [{ x0: -84, x1: -34, y: -44 }, { x0: 34, x1: 84, y: -44 }, { x0: -26, x1: 26, y: -86 }],
    blast: { l: -270, r: 270, t: -230, b: 150 },
    spawns: [-60, 60, -20, 20], respawn: { x: 0, y: -130 },
    sky: ['#0b1230', '#2b2350', '#5a3a5a'],
  },
  {
    id: 'skyisles', name: 'Sky Isles', blurb: 'Drifting islands above the clouds.',
    main: { x0: -96, x1: 96, y: 0, depth: 40 },
    plats: [
      { x0: -150, x1: -104, y: -30, move: { x: 30, period: 420 } },
      { x0: 104, x1: 150, y: -30, move: { x: -30, period: 420 } },
      { x0: -24, x1: 24, y: -82, move: { y: 14, period: 300 } },
    ],
    blast: { l: -280, r: 280, t: -230, b: 150 },
    spawns: [-55, 55, -15, 15], respawn: { x: 0, y: -125 },
    sky: ['#4a8ad8', '#8ec0ef', '#e8f0f8'],
  },
  {
    id: 'foundry', name: 'Foundry', blurb: 'One long floor. Watch the steam vents.',
    main: { x0: -146, x1: 146, y: 0, depth: 50 },
    plats: [],
    vents: [-86, 86],
    blast: { l: -290, r: 290, t: -220, b: 150 },
    spawns: [-70, 70, -25, 25], respawn: { x: 0, y: -120 },
    sky: ['#1a0e0a', '#3a1a10', '#7a3418'],
  },
];

export const stageAt = (i) => STAGES[((i % STAGES.length) + STAGES.length) % STAGES.length];
