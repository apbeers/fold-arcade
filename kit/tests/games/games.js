// The games the platform is tested with, in place of the arcade's own: tools/serve.mjs serves this list as
// games/games.js under the name "localhost". Never in the arcade, the offline list or the deploy.
// Together they use every part of `k` (kit/tests/contract.mjs), so they are also what the kit promises a game.

export const GAMES = [
  { id: 'dots', title: 'Dots', blurb: '2D, a score, a save.', color: '#4cd47f',
    achievements: [
    ['s100', 'First Dots', 'Score 100', { score: 100 }],
    ['s500', 'Dotty', 'Score 500', { score: 500 }],
    ['s1500', 'Dot Matrix', 'Score 1,500', { score: 1500 }],
    ['t30', 'Regular', 'Play for 30 minutes', { minutes: 30 }],
  ] },
  { id: 'menus', title: 'Menus', blurb: 'Its own menus, in the arcade’s look.', color: '#ff9f43',
    achievements: [
    ['s1000', 'A Thousand', 'Score 1,000', { score: 1000 }],
    ['clear', 'All Clear', 'Pick Play'],
  ] },
  { id: 'meet', title: 'Meet', blurb: 'One phone hosts, up to four play.', color: '#3fa7ff',
    achievements: [['met', 'Well Met', 'Play with a friend']] },
  { id: 'duel', title: 'Duel', blurb: 'Two phones in step.', color: '#ff7a4a',
    achievements: [['hit', 'Touché', 'Win a duel']] },
  { id: 'cube', title: 'Cube', blurb: '3D, with worlds.', color: '#a66cff',
    achievements: [['spin', 'Spin', 'Open a world']] },
];
