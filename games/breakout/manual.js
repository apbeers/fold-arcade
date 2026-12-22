// Breakout's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to game.js when the game changes.
export const MANUAL = [
  { title: 'The goal', body: 'Bounce the ball off your paddle to smash every brick on the screen. Clear all the bricks to finish the level and move on to the next one. You lose a life when every ball falls past your paddle.' },
  { title: 'Controls', body: 'Move the paddle left and right with the d-pad or a stick. Hold B to move the paddle faster. You can also hold a finger on the game screen: the paddle slides under it, and lifting the finger launches the ball or starts a game. Press A to start a game and to launch the ball; between lives and levels the ball waits on the paddle until you press A. START opens the pause menu.\n\nOn a keyboard: arrow keys or A and D to move, Z or Space for A, X for B, Enter for START.' },
  { title: 'Aiming the ball', body: 'Where the ball hits the paddle decides where it goes. Hit it with the middle of the paddle to send it nearly straight up; hit it near an edge to send it out at a sharp angle. The ball speeds up a little with every brick it breaks.' },
  { title: 'Bricks and points', body: 'Bricks are worth more the higher they are: red 50, orange 40, yellow 30, green 20 and blue 10 points. Grey bricks are hard: they take two hits and are worth 60. Clearing a level gives a bonus of 100 points times the level number.' },
  { title: 'Combos', body: 'Break bricks one after another without the ball touching your paddle to build a combo: each brick in the combo rings a little higher. Every fifth brick in a combo pays a bonus of ten points times the combo, so 50 at five, 100 at ten and so on. The combo starts again when the ball hits the paddle or you lose a life.' },
  { title: 'Power-ups', body: 'Sometimes a broken brick drops a capsule. Catch it with the paddle to use it.\nW (blue): wide paddle for about 12 seconds.\nM (green): multiball, every ball in play splits into three.\nS (yellow): slow ball for about 10 seconds.\n+ (red): an extra life, up to nine.\nPower-ups end when you lose a life.' },
  { title: 'Lives and levels', body: 'You start with three lives, shown as hearts at the top right. There are four brick layouts; after the fourth they repeat, and each new level starts the ball a little faster. When the last life is gone your score goes on the high score board. Press A to play again.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. Your bricks, score, lives and level are saved by themselves. When you come back the ball is back on the paddle, ready to launch.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['what does the M capsule do', 'Power-ups'],
  ['how many points is a grey brick', 'Bricks and points'],
  ['how do I aim the ball at an angle', 'Aiming the ball'],
  ['how does the combo bonus work', 'Combos'],
];
