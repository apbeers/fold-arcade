// Creatures: other players, when playing together: drawn like creatures, never spawned. One tunic colour per
// player number (`friend0` to `friend3`).

export const order = 1300;

const TUNICS = ['#3a6ea8', '#b0503a', '#3f8a4a', '#8a5ab0'];
export const mobs = {};
TUNICS.forEach((tunic, i) => {
  mobs['friend' + i] = {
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

