// Cragmoor: every book in the game, by number. A Book item (defs.js I.book) keeps its book's number in
// the stack's dmg, so books of different titles never stack, and a number must never change once shipped
// (saves keep it). Pure data: no game state, so the tests, the story and the shelves all read it.
//
// Books come from two places:
//   - stories/library.js: the land's own books (poems, recipes, local legends), on every library shelf
//     whether a story is on or not. Numbers 1 to 999.
//   - each story's data file (stories/<id>.js): its volumes and letters. A story gives itself a `bookBase`
//     (the Moor Chronicle's is 1000) and numbers its books from there (n: 1 is bookBase + 1).
//
// A book: { n, id, title, author, pages: [text, ...], story (the story's id, or null), where, chronicle }
//   where: { chests: [chest kinds], shelves: [shelf kinds], chance } where it may turn up (story.js)
//   chronicle: its place in the story's Lore page (1, 2, ...), for the volumes that tell the history

import { ITEMS, I } from './defs.js';

export const BOOKS = new Map();          // n -> book

// Add a list of books (a story's, or the library's). base: added to each book's own n.
export function registerBooks(list, { base = 0, story = null } = {}) {
  for (const b of list) {
    const n = base + b.n;
    if (!Number.isInteger(b.n) || b.n < 1) throw new Error(`book ${b.id}: n must be a whole number from 1`);
    if (BOOKS.has(n) && BOOKS.get(n).id !== b.id) throw new Error(`book ${b.id}: number ${n} is taken by ${BOOKS.get(n).id}`);
    if (!Array.isArray(b.pages) || !b.pages.length) throw new Error(`book ${b.id}: no pages`);
    BOOKS.set(n, { ...b, n, story, where: b.where || {} });
  }
}
// Take a story's books away again (a world's own story, from its recipe: another world's takes its place).
export function unregisterBooks(story) {
  for (const [n, b] of BOOKS) if (b.story === story) BOOKS.delete(n);
}
export const bookByN = (n) => BOOKS.get(n) || null;
export function bookById(id, story = undefined) {
  for (const b of BOOKS.values()) if (b.id === id && (story === undefined || b.story === story)) return b;
  return null;
}
// What a Book stack is called: its title (an unknown number: a book from a newer version).
export const bookTitle = (n) => BOOKS.get(n)?.title || 'Old Book';
// The books on shelves of this kind ('library', 'wizard', 'great', 'deep'), for a story id (or none).
export function shelfPool(kind, storyId) {
  const out = [];
  for (const b of BOOKS.values()) {
    if (b.story && b.story !== storyId) continue;
    if ((b.where.shelves || []).includes(kind)) out.push(b.n);
  }
  return out;
}

// The Book item's name is its title (defs.js slotName asks nameOf).
if (ITEMS[I.book]) ITEMS[I.book].nameOf = (slot) => bookTitle(slot.dmg || 0);
