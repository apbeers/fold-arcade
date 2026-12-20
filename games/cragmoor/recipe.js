// Cragmoor: world recipes. A recipe is one plain JSON object that says what a new world is made of: its land
// (worldgen.js settings, biome by biome), which places stand in it and how many (every kind of place, village
// and wonder of nature the game can build), the creatures that turn up, the rules (mode, day length, what you
// start with, keeping your things), its story (a built-in one, none, or one written right in the recipe as
// data), its weather (how often each kind comes, the wind, the climate: climate.js) and seasons (on or off, how
// long, one that never changes), and the colour of its air. The game's parts are fixed; a recipe recombines them into a theme world.
// recipes/README.md explains the format for people; this file is the format itself:
//
//   DEFAULT_RECIPE          every field, as designed (a recipe needs only what differs: the rest is filled in)
//   RECIPE_SCHEMA           a JSON Schema of it, made from the game's own lists (biomes, places, wonders,
//                           creatures, items, step types), so anything new shows up by itself
//   repairRecipe(any)       -> { recipe, notes }: any input (JSON text, half a recipe, wrong types, unknown
//                           keys, a broken story) made into a recipe that works, never refused; notes say
//                           what was changed, in plain words
//   recipeCatalog({ compact })  every part a recipe may name, one line each, for a model's prompt
//   recipeGen(recipe)       the world's land settings (worldgen.js `gen`) it makes
//   recipeFromGen(gen, base)  a recipe with these land settings (Customise land's sliders)
//   BUILTIN_RECIPES         the ready-made ones (recipes/)
//
// A world keeps its recipe (S.recipe, the saved field 'recipe', world scope); a world from before recipes has
// none and plays exactly as it always did. The recipe goes to guests in the welcome (together.js) and to an
// online server when it's made (dedicated.js). Its land is in `gen`, which never changes once a world is
// made; the rest is read as the game runs (mobs.js spawning, player.js dying, game.js the clock and the
// start, story.js a recipe's own story).
//
//
// The format is built from its sections, one file each in recipe/sections/ (a section owns its
// schema, repair, catalog lines, the world maker's line and the land settings it makes); recipe/parts.js
// holds the lists they share, recipe/util.js the helpers, recipe/story.js a story written as data.
// To add a part to recipes: a section file (copy recipe/sections/_example.js), never a line here.

import { GEN_VERSION, cleanGen, setDefaultWorld } from './worldgen.js';
import { STORIES } from './stories/index.js';
import { CUSTOM_STORY } from './stories/steps.js';
import { saved } from './saved.js';
import { BUILTIN } from './recipes/index.js';
import BASE from './recipes/base.js';
import { MODULES } from './recipe/sections/index.js';
import { copy, isObj, slug, text, str as STR, TOOL_TIERS } from './recipe/util.js';
import { ITEM_KEYS } from './recipe/parts.js';
import { HOME_SPECIAL } from './recipe/homes.js';

export { repairStory } from './recipe/story.js';
export {
  BIOMES, PLACE_KINDS, VILLAGE_VARIANTS, BIG_PLACES, ITEM_KEYS, COMMON_ITEMS, BUILD_BLOCKS, ROOF_SHAPES, MODES, SHELF_KINDS, CHEST_KINDS,
  STORY_PLACE_KINDS, REALM_KINDS, REALM_FOLK, CREWS, ROLE_KEYS, STONE_KINDS, STORY_KEYS, NUM_RANGE, WEATHER_KEYS, CLIMATES, SEASONS,
  itemSpec, giantKey,
} from './recipe/parts.js';

export const RECIPE_FORMAT = 1;
export const RECIPE_EXT = '.cragmoor-recipe.json';

// ---------------------------------------------------------------- the sections, in their orders
// [section, ...] sorted for one use: 'order' (the defaults, relocating fields), or one of a section's `orders`
const by = (use) => MODULES.slice().sort((a, b) => (a.orders?.[use] ?? a.order) - (b.orders?.[use] ?? b.order));
export const SECTIONS = by('order');
export const sectionOf = (key) => SECTIONS.find((s) => s.key === key) || null;
const GROUPS = SECTIONS.filter((s) => !s.top);           // the sections that are groups of settings (not story)
// What changing a part of a recipe means for a world already made: 'live', 'new-land' or 'locked' (_example.js).
export function existingClass(key, field = null) {
  const e = sectionOf(key)?.existing;
  return typeof e === 'string' ? e : e && field && e[field] ? e[field] : 'locked';
}

// ---------------------------------------------------------------- the default
// The base game (recipes/base.js): every section's settings as designed, in one file. Tuning the base game is
// editing that file; a section keeps only its meaning (schema, repair, catalog), never a default of its own.
export const BASE_RECIPE = BASE;
export const DEFAULT_RECIPE = Object.freeze({
  format: RECIPE_FORMAT,
  name: BASE.name,
  about: BASE.about,
  ...Object.fromEntries(SECTIONS.map((s) => [s.key, copy(BASE[s.key])])),
});
export const defaultRecipe = () => copy(DEFAULT_RECIPE);

// ---------------------------------------------------------------- the JSON Schema
const ITEM_DEF = { oneOf: [{ enum: ITEM_KEYS }, { type: 'string', pattern: '^book:[a-z0-9_]{1,40}$' },
  { type: 'string', pattern: `^((pick|axe|shovel|sword|hoe):(${TOOL_TIERS.join('|')})|(helm|coat|legs|boots):[a-z]+)(:[a-z]+)?$` }] };
function buildSchema() {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://andrewbeers.me/fold-arcade/games/cragmoor/recipe.schema.json',
    title: 'Cragmoor world recipe',
    description: 'What a new Cragmoor world is made of. Every field is optional: anything left out is as designed. Numbers are amounts where 1 is as designed and 0 is none.',
    type: 'object',
    // every item a recipe names: an item key; book:<id>, one of its story's own books; or a tool or armour
    // of a material with a gift's enchantment (pick:iron:keen, helm:copper)
    $defs: { item: ITEM_DEF },
    properties: {
      format: { const: RECIPE_FORMAT },
      name: STR('the recipe\'s name', 40), about: STR('one line about it', 160),
      ...Object.fromEntries(by('schema').map((s) => [s.key, s.schema()])),
    },
    additionalProperties: false,
  };
}
export const RECIPE_SCHEMA = buildSchema();

// ---------------------------------------------------------------- repairing anything into a recipe
// Fields a recipe's sections hold, so a field put in the wrong place (or at the top) finds its home.
const HOME = Object.fromEntries(GROUPS.flatMap((s) => (s.homes || []).map((k) => [k, s.key])));
const homeOf = (k, v, at) => HOME_SPECIAL(k, v, at) ?? HOME[k];
// A section's own fields stay in it, even where another section's field has the same name (nature.trees, land.trees).
const OWN = Object.fromEntries(GROUPS.map((s) => [s.key, new Set(Object.keys(s.schema()?.properties || {}))]));
const TOP = new Set(['format', 'name', 'about', ...SECTIONS.map((s) => s.key)]);

export function repairRecipe(input) {
  const notes = [];
  let r = input;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { notes.push('That wasn\'t readable as a recipe: the default recipe instead'); r = {}; } }
  if (!isObj(r)) { if (r != null) notes.push('A recipe is an object of settings: the default recipe instead'); r = {}; }
  r = copy(r);
  for (const s of SECTIONS) s.before?.(r);          // loose values made into groups ("seasons": "winter")
  // fields at the top or in the wrong section: moved to their own
  const sec = {};
  for (const s of GROUPS) sec[s.key] = isObj(r[s.key]) ? { ...r[s.key] } : {};
  for (const s of GROUPS) if (r[s.key] != null && !isObj(r[s.key])) notes.push(`${s.key} should be a group of settings: left as designed`);
  for (const [k, v] of Object.entries(r)) {
    if (TOP.has(k)) continue;
    const h = homeOf(k, v);
    if (h) { sec[h][k] ??= v; notes.push(`${k} belongs in ${h}: moved there`); } else notes.push(`"${k}" isn't part of a recipe, so it was left out`);
  }
  for (const s of GROUPS) {
    if (s.key === 'giants') continue;               // (its own words, like "kinds", stay its own)
    for (const [k, v] of Object.entries(sec[s.key])) { const h = HOME_SPECIAL(k, v, s.key) ?? (OWN[s.key].has(k) ? s.key : HOME[k]); if (h && h !== s.key) { sec[h][k] ??= v; delete sec[s.key][k]; notes.push(`${s.key}.${k} belongs in ${h}: moved there`); } }
  }
  const D = DEFAULT_RECIPE, out = defaultRecipe();
  out.name = text(r.name, 40).trim() || (input && isObj(input) && Object.keys(input).length ? 'Custom' : D.name);
  out.about = text(r.about, 160).trim() || (out.name === D.name ? D.about : '');
  if (r.format != null && r.format !== RECIPE_FORMAT) notes.push(`format ${r.format} isn't one this version knows: read as format ${RECIPE_FORMAT}`);
  const ctx = { sec, notes, D, r, books: [] };
  for (const s of by('repair')) s.repair(out, ctx);
  return { recipe: out, notes };
}

// ---------------------------------------------------------------- what a recipe makes
// The world's land settings (worldgen.js `gen`). The Default recipe's are exactly land 3's defaults.
export function recipeGen(recipe) {
  const r = recipe || DEFAULT_RECIPE;
  const g = { v: GEN_VERSION };
  for (const s of SECTIONS) s.gen?.(r, g, DEFAULT_RECIPE);
  return cleanGen(g);
}
// Every world without a recipe of its own is made from the default one.
setDefaultWorld(() => recipeGen(DEFAULT_RECIPE));
// A recipe with these land settings (Customise land): base's everything else.
export function recipeFromGen(gen, base = DEFAULT_RECIPE) {
  const r = copy(base), g = cleanGen(gen && typeof gen === 'object' ? gen : {});
  for (const s of SECTIONS) s.fromGen?.(g, r, DEFAULT_RECIPE);
  return r;
}
// The story a recipe tells: a built-in's id, 'none', or CUSTOM_STORY (its own).
export const recipeStory = (r) => (!r ? 'moor' : typeof r.story === 'object' ? CUSTOM_STORY : r.story || 'moor');
// Its story's name, for the menus.
export const recipeStoryName = (r) => (typeof r?.story === 'object' ? r.story.title : r?.story === 'none' ? 'None' : STORIES[r?.story]?.title || 'None');
// A world's seed from a recipe's: a number as it is, a word made into one, none: null (random).
export function recipeSeed(r) {
  const v = String(r?.world?.seed ?? '').trim();
  if (!v) return null;
  if (/^-?\d+$/.test(v)) return Math.abs(Number(v)) % 2 ** 31;
  let h = 7;
  for (const c of v) h = (h * 31 + c.codePointAt(0)) % 2 ** 31;
  return h;
}
// A recipe that is just the default (nothing worth keeping with a world).
export const isDefaultRecipe = (r) => JSON.stringify(r) === JSON.stringify(DEFAULT_RECIPE);
// The file a recipe is saved as.
export function recipeFile(r) {
  const name = (slug(r?.name || 'world').replace(/[_:.]+/g, '-') || 'world');
  return { name: `${name}${RECIPE_EXT}`, text: JSON.stringify(r, null, 2) };
}

// ---------------------------------------------------------------- the built-in recipes (recipes/)
// [{ key, recipe }]: key never changes once shipped (a world made from one keeps its recipe whole anyway)
export const BUILTIN_RECIPES = BUILTIN.map((b) => ({ key: b.key, recipe: repairRecipe(b.recipe).recipe }));
export const builtinRecipe = (key) => { const b = BUILTIN_RECIPES.find((x) => x.key === key); return b ? copy(b.recipe) : null; };

// ---------------------------------------------------------------- saved with the world
// The recipe a world was made from (world scope): null for worlds from before recipes (today's rules).
export const recipeField = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? repairRecipe(v).recipe : null);
saved('recipe', { fresh: () => null, clean: (v) => recipeField(v) });

// ---------------------------------------------------------------- the catalog, for a model's prompt
// Every part a recipe may name, one line each: `key: what it is`. compact: shorter descriptions, the
// common items only, and no story-writing parts (for a small prompt).
export function recipeCatalog({ compact = false } = {}) {
  const out = ['# Cragmoor world recipe: the parts', 'Amounts: 0 none, 1 as designed, 2 twice as much. Leave out anything that stays as designed.', ''];
  const line = (list, k, about) => list.push(compact || !about ? k : `${k}: ${about}`);
  for (const s of by('catalog')) out.push(...(s.catalog?.({ compact, line }) || []));
  for (const s of by('catalog')) out.push(...(s.catalogEnd?.({ compact, line }) || []));
  return out.join('\n');
}
// A rough count of a text's tokens (about four characters each), for fitting a prompt.
export const roughTokens = (s) => Math.ceil(String(typeof s === 'string' ? s : JSON.stringify(s)).length / 4);
// A smaller schema for a small model's prompt: the same shape, without the story's insides or descriptions.
export function compactSchema() {
  const s = copy(RECIPE_SCHEMA);
  const strip = (o) => { if (!o || typeof o !== 'object') return; delete o.description; delete o.$id; delete o.$schema; for (const v of Object.values(o)) strip(v); };
  strip(s);
  // weights by key, shorter (the same keys and range)
  const byKey = (w) => ({ type: 'object', propertyNames: { enum: Object.keys(w.properties) }, additionalProperties: Object.values(w.properties)[0] });
  for (const sec of SECTIONS) sec.compact?.(s, { byKey });
  return s;
}

// ---------------------------------------------------------------- the world maker's parts (maker.js)
// The sections the maker writes, in its order: their one-line parts and its schema's rules.
export const makerSections = () => by('maker').filter((s) => s.maker !== false);
export const makerCatalogLines = () => makerSections().flatMap((s) => s.makerLines?.() || []);
// Tightens the maker's schema `s` (a compactSchema, story and format taken out): each section's rules, the
// sections it must write, and the order it writes them in (name, about and world first: the model decides
// what the world is before its numbers).
export function makerSchemaRules(s) {
  const p = s.properties;
  for (const sec of SECTIONS) sec.makerSchema?.(p, s, RECIPE_SCHEMA);
  return { required: ['name', 'about', ...SECTIONS.filter((x) => x.makerRequired).map((x) => x.key)], order: ['name', 'about', ...by('makerSchema').map((x) => x.key)] };
}
