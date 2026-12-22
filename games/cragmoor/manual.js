// Cragmoor's player manual: shown and searched by the kit's Guide (kit/manual.js).
// It is built from the in-game Guide (guide.js), so there is one text to keep up to date:
// add or change topics there, never here.
import { GUIDE } from './guide.js';

export const MANUAL = GUIDE.map(([title, body]) => ({ title, body }));

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I tame a horse and ride it', 'Horses and boats'],
  ['how do I catch fish', 'Fishing'],
  ['how do I make a pickaxe and workbench on my first day', 'First day'],
  ['where do I find a dungeon with chests', 'Ruins and dungeons'],
  ['how do I dye wool', 'Sheep and colours'],
  ['how do I change the graphics so it runs smooth', 'Graphics'],
];
