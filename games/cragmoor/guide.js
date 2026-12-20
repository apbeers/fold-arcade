// Cragmoor: the Guide tab's topics, gathered from guide/ (one file per feature, each with an `order`).
// Drawn and driven by screens.js; manual.js makes the player manual (and the Ask helper's text) from it.
// Add or update a topic whenever you add a feature players need to learn: a file in guide/ (copy
// guide/_example.js), never a line here.

import { MODULES } from './guide/index.js';

// [[title, text], ...] in order: by each file's `order`, then as written in the file
export const GUIDE = MODULES.slice().sort((a, b) => a.order - b.order).flatMap((m) => m.topics);
// Questions a player might ask, each with the topic that must answer it (a file's optional `ask`:
// [[question, title], ...]); bots/manual.mjs checks the Ask helper ranks that topic first.
export const ASK = MODULES.flatMap((m) => m.ask || []);

// Wrap a topic's text to lines that fit `width` (measured with the canvas).
export function wrapGuide(ctx, body, width) {
  const lines = [];
  for (const para of body.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > width && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line, '');
  }
  return lines;
}
