// Snake's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to game.js when the game changes.
export const MANUAL = [
  { title: 'The goal', body: 'Steer the snake around the field and eat the red apples. Each apple is worth 10 points and makes the snake one segment longer. The game ends when the snake hits a wall or its own body, so the longer you get, the more careful you have to be. If you ever fill the whole field, the game ends with FIELD FULL!' },
  { title: 'Controls', body: 'Press A (or tap the game screen) to start. Steer with the d-pad, or a stick on a controller: up, down, left and right. You can press the next turn early: up to three turns are remembered and used one per move. Holding a direction keeps steering that way. The snake cannot reverse straight back into itself. START opens the pause menu.\n\nOn a keyboard: arrow keys or W A S D to steer, Z or Space for A, Enter for START.' },
  { title: 'Gold apples', body: 'Gold apples are the bonus apples. After every fifth apple a gold apple appears somewhere on the field. It is worth 50 bonus points and adds three segments. It only stays for about six seconds; it blinks and gives a short chime just before it disappears, so go for it quickly.' },
  { title: 'Speed', body: 'The snake starts slow and moves a little faster with every apple you eat, up to a top speed. Plan your route ahead: turns are easier to make before you are going fast.' },
  { title: 'Score and best', body: 'Your score is shown at the top left and your best score at the top right. When the game ends, your score goes on the high score board and the game tells you if it is a new best. Press A to play again.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. A game in progress is saved by itself, so if you close the app or switch away you can carry on later from where you were.' },
  { title: 'Tips', body: 'Stay near the edges early on and leave the middle open. Avoid trapping yourself in a corner pocket made by your own tail. When the snake is long, move in wide back-and-forth lines so there is always a way out.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I get the gold apple', 'Gold apples'],
  ['which buttons steer', 'Controls'],
  ['why does the snake get faster', 'Speed'],
];
