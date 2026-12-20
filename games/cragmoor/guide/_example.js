// Guide topics: (what your feature is). Copy this file to guide/<feature>.js (no underscore), write the topics,
// pick `order` (the topics of files with lower numbers come first: 100 basics ... 1100 worlds; take a number
// between two files to sit between them), then run node tools/precache.mjs to add it to guide/index.js.
// Write for players: what it does and how to use it, the touch controls and the keyboard's.

export const order = 850;
export const topics = [
  ['My feature',
    'One short paragraph a line: what it is, how to find or make it, what the buttons do.\n' +
    'A second line for the next idea.'],
];
// Optional: questions a player might ask and the topic that answers each (bots/manual.mjs checks the Ask
// helper finds it).
export const ask = [['how do I use my feature', 'My feature']];
