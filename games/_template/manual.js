// __TITLE__'s player manual. Every game ships one: the kit shows it as the Guide in the pause
// menu, and the game helper (Ask) answers players' questions from exactly this text, offline.
// Plain text, short sections (a few to a dozen), written for players: the goal, the controls,
// each mechanic, modes, tips. Rewrite it as the game grows, and keep it true to the code.
export const MANUAL = [
  { title: 'The goal', body: 'Collect the gold dots to score points. Touching a red dot ends the game. A new red dot appears as your score grows, so the field gets more dangerous the longer you play.' },
  { title: 'Controls', body: 'Move with the d-pad or a stick. Press A to start and to play again after a game over. START opens the pause menu.\n\nOn a keyboard: arrow keys or W A S D to move, Z or Space for A, Enter for START.' },
  { title: 'Score and best', body: 'Your score is shown at the top of the screen with your best score. When the game ends your score goes on the high score board.' },
  { title: 'Playing online', body: 'On the title screen press B to play online: you get a code of four words (and a QR code) for your friends. They press Y and type or scan it. Everyone collects the same dots for one score. If the phone hosting the game leaves, another phone carries on. The chat button sends quick messages.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. A game in progress is saved by itself, so you can close the app and carry on later.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I move', 'Controls'],
  ['what does a red dot do', 'The goal'],
  ['can I play with a friend online', 'Playing online'],
];
