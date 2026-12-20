// Recipe section 'story': the story the world tells: a built-in one, none, or one written right in the recipe as data (recipe/story.js).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { STORIES } from '../../stories/index.js';
import { STEP_DOCS, DATA_STEPS } from '../../stories/steps.js';
import { ERA_ROLES } from '../../eras/index.js';
import { isObj, matchKey } from '../util.js';
import { STORY_KEYS, ROLE_KEYS, STORY_PLACE_KINDS, SHELF_KINDS, CHEST_KINDS } from '../parts.js';
import { storySchema, repairStory } from '../story.js';

export const key = 'story';
export const order = 80;
// before rules in repair: a starting kit may hold the story's own books (ctx.books)
export const orders = { repair: 65 };
export const top = true;             // a value, not a group of settings: 'moor', 'none' or a story object
export const existing = 'locked';    // a story under way keeps its own state (S.story)
export const lockedWhy = 'A story under way keeps going as it began (its places were planned with the land).';
export const defaults = () => 'moor';
export const schema = () => ({ description: 'a built-in story, none, or a story written here', oneOf: [{ enum: STORY_KEYS }, storySchema()] });
export function repair(out, ctx) {
  const { sec, notes, D, r } = ctx;
  ctx.books = [];
  if (r.story === undefined || r.story === null || r.story === '') out.story = D.story;
  else if (typeof r.story === 'string') {
    const k = matchKey(r.story, STORY_KEYS, Object.fromEntries(Object.entries(STORIES).map(([id, s]) => [id, s.title])))
      || STORY_KEYS.find((key) => key !== 'none' && new RegExp(`\\b${key}\\b`, 'i').test(r.story));   // ("the moor one")
    if (k) out.story = k;
    else { out.story = 'none'; notes.push(`story "${r.story}" isn't one the game has: no story`); }
  } else if (isObj(r.story)) {
    out.story = repairStory(r.story, notes);
    if (isObj(out.story)) ctx.books = out.story.books.map((b) => b.id);
  } else { out.story = 'none'; notes.push('story should be a story\'s name, "none", or a story written as data: no story'); }

  // a story's places stay where places are thinned out, unless the recipe says not
  if (out.story !== 'none' && sec.places.storyPlaces === undefined) out.places.storyPlaces = true;
}
export const catalog = () => ['', `## story: ${STORY_KEYS.map((k) => (k === 'none' ? 'none (free play)' : `${k} (${STORIES[k]?.title})`)).join(', ')}, or a story written as data`];
// at the very end of the full catalog: how to write one
export function catalogEnd({ compact }) {
  if (compact) return [];
  const out = ['', '## writing a story: { title, start: { letter: bookId }, books: [{ n, id, title, pages: [...] }], places: { id: { kinds: [...] } | { home: true } }, characters: { id: { name, at: placeId, talk: { chapterId: [...] } } }, chapters: [{ id, title, steps: [...] }], end }'];
  out.push('Each step: { id, type, journal, learned, rumours, give, requires } and its type\'s fields:');
  for (const t of DATA_STEPS) out.push(`${t}: ${STEP_DOCS[t].about} Fields: ${Object.entries(STEP_DOCS[t].fields).map(([k, v]) => `${k} (${v})`).join(', ')}`);
  out.push(`character roles (sets title, colour and place): ${ROLE_KEYS.map((k) => `${k} (${ERA_ROLES[k].title})`).join(', ')}`);
  out.push(`story place kinds: ${STORY_PLACE_KINDS.join(', ')}`, `book shelves: ${SHELF_KINDS.join(', ')}`, `chests: ${CHEST_KINDS.join(', ')}`);
  return out;
}
export function compact(s) { s.properties.story = { description: 'a built-in story or none', enum: STORY_KEYS }; }
// a recipe's own story: the places it sends you to stay, like the Moor Chronicle's
export function gen(r, g) {
  if (typeof r.story === 'object') {
    const keep = new Set();
    for (const pl of Object.values(r.story.places || {})) for (const k of [...(pl.kinds || []), ...(pl.then || [])]) keep.add(k === 'library' || k.startsWith('village:') ? 'village' : k);
    if (keep.size) g.keep = [...keep];
  }
}
export const maker = false;          // pass 2 of the world maker writes it (maker.js storySchema)
