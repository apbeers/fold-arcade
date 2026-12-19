// Cragmoor: every story the game knows, and the land's own books. A new story is one data file here
// (stories/README.md) and a line in STORIES; the engine (story.js) needs no change.

import { registerBooks } from '../books.js';
import { LIBRARY_BOOKS } from './library.js';
import moor from './moor.js';

// id -> story data. The first is the one new worlds get unless they pick another (title.js).
export const STORIES = { moor };
export const DEFAULT_STORY = 'moor';
// The Create New World choices: [id, name]. 'none' is free play.
export const STORY_CHOICES = [...Object.values(STORIES).map((s) => [s.id, s.title]), ['none', 'None (free play)']];

registerBooks(LIBRARY_BOOKS);
for (const s of Object.values(STORIES)) registerBooks(s.books, { base: s.bookBase, story: s.id });
