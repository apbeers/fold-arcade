// Every game in the arcade. The menu lists these, and play.html only loads ids found here.
// `npm run new <id> "<Title>"` adds an entry above the marker line.

export const GAMES = [
  { id: 'snake', title: 'Snake', blurb: 'Eat, grow, don’t bite yourself.', color: '#4cd47f' },
  { id: 'breakout', title: 'Breakout', blurb: 'Smash every brick. Catch the power-ups.', color: '#ff9f43' },
  { id: 'karts', title: 'Kart Rally', blurb: 'Four karts, three laps. Hit the boost pads.', color: '#3fa7ff' },
  { id: 'karts3d', title: 'Kart Rally 3D', blurb: 'The same race, from behind the wheel.', color: '#a66cff' },
  { id: 'trucks', title: 'Mud Monster', blurb: 'Jump, flip and grab coins. Upgrade your truck.', color: '#ff7a1a' },
  { id: 'cragmoor', title: 'Cragmoor', blurb: 'Dig, build and survive the night in an endless block world.', color: '#e0a050' },
  { id: 'rivet', title: 'Rivet Raid', blurb: 'Run, gun and free the captives. Ride the Strider.', color: '#e0703a' },
  { id: 'knockabout', title: 'Knockabout', blurb: 'Platform brawler: launch them off the stage. Two phones by QR code.', color: '#ff7a4a' },
  // @new-games-above
];
