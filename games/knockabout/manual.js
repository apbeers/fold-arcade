// Knockabout's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to sim.js, fighters.js and game.js when they change.
export const MANUAL = [
  { title: 'The goal', body: 'Knockabout is a platform fighter. Hit the other fighters to raise their damage percent. The higher someone\'s damage, the farther they fly when hit. Knock them off the screen (past the edges, the top or the bottom) to take one of their stocks (lives). The last fighter with stocks left wins.' },
  { title: 'Controls', body: 'Stick: move. Flick up to jump (if Up flick jumps is on). Down on a thin platform drops through it.\nA: attack. Holding up, down or a side while pressing A changes the attack. Flick the stick and press A at the same time for a strong smash attack.\nB: special move. Each fighter has four: B alone, side + B, up + B and down + B.\nX: jump. You can jump again in the air (Wisp can jump three times).\nY: grab. Then push a direction to throw (or A to throw forward).\nL or R: shield. With a side: roll. With down: dodge in place. In the air: air dodge.\nSTART: pause menu.' },
  { title: 'Getting back to the stage', body: 'If you are knocked off the side, use your second jump and then up + B, which carries you upward, to get back. After up + B you cannot act again until you land or catch a ledge. Falling close to the edge of the stage grabs the ledge automatically; from there you can climb back up.' },
  { title: 'Shield and dodges', body: 'Holding the shield blocks hits, but the shield shrinks while you hold it and when it is hit. If it breaks, your fighter is dizzy and helpless for a couple of seconds. It grows back while you are not shielding. Shields do not stop grabs: grab a fighter who keeps shielding.' },
  { title: 'Fighters', body: 'Brick: heavy hitter. Slow, hard to launch. Charged punch (hold B), a rushing tackle, a rising uppercut and a ground pound that sends out a shockwave.\nWisp: light and quick, with three jumps and floaty air play. Shoots sparks, dashes, spins upward and has a counter (down + B) that hits back when struck.\nGearjack: tinkerer. Throws a wrench in an arc and a boomerang that comes back, flies up with a propeller, and down + B sets up a turret.\nFern: swordfighter with long reach. Throws a leaf, lunges forward with the blade, spins upward and has a counter.' },
  { title: 'Stages', body: 'Rooftop: three ledges over a city at night.\nSky Isles: drifting islands above the clouds.\nFoundry: one long floor; watch the steam vents.' },
  { title: 'Modes', body: 'Versus CPU: choose your fighter, 1 to 3 computer opponents, the CPU level (Easy, Normal, Hard), the stage and the number of stocks (1 to 5), then Fight!\nArcade: beat each of the other fighters in turn, two stocks each, with the computer getting tougher every round. You score points for each win (more for winning fast and with stocks left) and a bonus for clearing it. Your arcade score goes on the high score board.\nHow to play: a short reminder of the controls.' },
  { title: 'Menus', body: 'Move up and down to pick a row and left or right to change its value; A chooses and B goes back. You can also tap rows on the game screen, and the back button at the top left. Up flick jumps: On or Off sets whether flicking the stick up makes you jump.' },
  { title: 'Play a friend', body: 'Choose Play a friend to fight someone on another phone, anywhere with an internet connection. One chooses Host a match and shows the code; the other chooses Join with a code and scans it or types the four words. Each player picks a fighter; the host picks the stage, stocks and how many extra computer fighters join. The host starts with Fight! once the other player is Ready.' },
  { title: 'Results', body: 'After a match you see each fighter\'s KOs, falls and damage dealt. Choose Rematch, Change setup or Menu. In Arcade, choose Next fight to go on.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I recover when knocked off the stage', 'Getting back to the stage'],
  ['what is Gearjack\'s down special turret', 'Fighters'],
  ['what happens if my shield breaks', 'Shield and dodges'],
  ['how does arcade mode work', 'Modes'],
];
