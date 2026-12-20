// Changing a world already made: what a change means, in a player's words, and making it. Every part of a
// recipe has a class (recipe.js existingClass, from its section): 'live' changes at once, 'new-land' only land
// not made yet follows it (edit/history.js), 'locked' can't change (the section's lockedWhy says why). A
// change (from the Change this world screen, the chat or going back) is first proposed: the wanted recipe is
// repaired by the sections (recipe.js repairRecipe), locked parts are refused, and what's left is listed for
// the player to see before it's applied. W is the world: S (the one being played) or a save's JSON (one on
// the phone), which hold the same fields (recipe, edits, gen, day, name, goalHints, guestCreative, fireSpread).
//
//   proposeChange(W, wanted)  -> { recipe, now: [entry], newLand: [entry], refused: [entry], notes }
//   applyChange(W, proposal, how)   keeps a revision and makes it (how: 'screen', 'chat', 'undo')
//   entry = { sec, field, path, label, words, cls, why?, note? }

import { SECTIONS, sectionOf, existingClass, repairRecipe, RECIPE_SCHEMA, recipeFromGen, DEFAULT_RECIPE, presetInfo } from '../recipe.js';
import { STORIES } from '../stories/index.js';
import { editsOf, addRevision, useLand, localOfRecipe, genObj } from './history.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const land1 = (W) => !genObj(W);

// ---------------------------------------------------------------- the world's recipe now
// A world from before recipes has none: one made from its land and its story, with today's rules (what it
// already plays by).
export function recipeOf(W) {
  if (W?.recipe) return W.recipe;
  const r = recipeFromGen(genObj(W) || {}, DEFAULT_RECIPE);
  const id = W?.story?.id;
  r.story = typeof id === 'string' && STORIES[id] ? id : 'none';
  return repairRecipe(r).recipe;
}
// Who may change it: null, or why not (a copy of someone else's world: only its host changes it).
export function whyNotChange(W, { guest = false } = {}) {
  if (guest) return 'Only the host can change this world';
  if (W?.from?.kind === 'online') return 'This is your copy of an online server’s world: it can’t be changed from here';
  if (W?.from?.kind === 'nearby') return `This is your copy of ${W.from.host || 'a friend'}’s world: only they can change it`;
  return null;
}

// ---------------------------------------------------------------- classes and words
export function classOf(sec, field, W) {
  if (sec === 'name' || sec === 'about' || sec === 'preset') return 'live';
  const c = existingClass(sec, field);
  return c === 'new-land' && land1(W) ? 'locked' : c;
}
export function whyLocked(sec, field, W) {
  if (existingClass(sec, field) === 'new-land' && land1(W)) return 'This world’s land is from before land settings: it has none to change.';
  const w = sectionOf(sec)?.lockedWhy;
  return (typeof w === 'string' ? w : isObj(w) ? w[field] : null) || 'Fixed when the world was made.';
}
// What a class is called on the screens.
export const CLASS_WORDS = { live: 'Changes now', 'new-land': 'New land only', locked: 'Fixed' };
// Parts that only matter to someone arriving (they change at once, for them).
const NOTES = {
  'rules.mode': 'for players new to this world (everyone keeps their own mode)',
  'rules.startKit': 'what players new to this world start with',
  'world.intro': 'shown to players new to this world',
};
const SECTION_NAMES = { preset: 'Preset', world: 'World', land: 'Land', places: 'Places', settlements: 'Towns', realms: 'Deep realms', giants: 'Giant builds', creatures: 'Creatures', rules: 'Rules', story: 'Story', weather: 'Weather', seasons: 'Seasons', theme: 'Air', talk: 'Villagers talking' };
const FIELD_NAMES = {
  'world.name': 'Name', 'world.intro': 'Opening words', 'world.seed': 'Seed', name: 'Recipe name', about: 'About',
  'land.trees': 'Trees', 'land.plants': 'Grass and flowers', 'land.ores': 'Ores', 'land.caves': 'Caves', 'land.underground': 'Kinds of cave',
  'creatures.hostile': 'Monsters at night', 'creatures.animals': 'Animals', 'creatures.monsters': 'Monsters', 'creatures.spawns': 'Which creatures',
  'rules.mode': 'Game mode', 'rules.dayLength': 'Day length', 'rules.startKit': 'Starting things', 'rules.guestCreative': 'Creative for guests',
  'rules.keepInventory': 'Keep things on death', 'rules.goalHints': 'Goal hints', 'rules.fireSpread': 'Fire spreads', 'rules.pets': 'Pets',
  'weather.frequency': 'How often each weather', 'weather.wind': 'Wind', 'weather.climate': 'Climate', 'weather.biomes': 'Climate by land',
  'seasons.on': 'Seasons', 'seasons.length': 'Days a season', 'seasons.fixed': 'Always one season', 'seasons.winterCrops': 'Crops in winter',
  'theme.fog': 'Colour of the air', 'theme.haze': 'Thickness of the air',
};
const human = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());
export const sectionName = (sec) => SECTION_NAMES[sec] || human(sec);
export const fieldName = (sec, field) => FIELD_NAMES[field == null ? sec : `${sec}.${field}`] || (field == null ? sectionName(sec) : human(field));
export const labelOf = (sec, field) => (sec === 'name' || sec === 'about' || sec === 'preset' ? fieldName(sec) : field == null ? sectionName(sec) : `${sectionName(sec)}: ${fieldName(sec, field)}`);
export const schemaOf = (sec, field) => (field == null ? RECIPE_SCHEMA.properties[sec] : RECIPE_SCHEMA.properties[sec]?.properties?.[field]) || null;

const isAmount = (sc) => sc && sc.type === 'number' && sc.minimum === 0 && sc.maximum <= 3;
export function amountWord(v) { return v === 0 ? 'none' : v < 0.45 ? 'very few' : v < 0.85 ? 'fewer' : v <= 1.15 ? 'normal' : v < 1.6 ? 'more' : v < 2.3 ? 'lots' : 'loads'; }
// A value in plain words (sc: its schema).
export function valueWords(v, sc = null) {
  if (v === undefined || v === null) return sc?.enum?.includes(null) ? 'changing' : 'none';
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (typeof v === 'number') return isAmount(sc) ? amountWord(v) : `${Math.round(v * 100) / 100}`;
  if (typeof v === 'string') return v || (sc?.pattern ? 'as the land has it' : 'none');
  if (Array.isArray(v)) return v.length ? v.slice(0, 3).map((x) => (Array.isArray(x) ? `${x[1]} ${String(x[0]).replace(/_/g, ' ')}` : String(x))).join(', ') + (v.length > 3 ? ` and ${v.length - 3} more` : '') : 'nothing';
  if (isObj(v)) { const k = Object.keys(v); return k.length ? `${k.length} set` : 'as designed'; }
  return String(v);
}
// What changed between two values, in words: "normal → more", or for a group "rain: normal → lots; snow: none".
function changeWords(a, b, sc) {
  if (isObj(a) || isObj(b)) {
    const A = isObj(a) ? a : {}, B = isObj(b) ? b : {}, out = [];
    for (const k of [...new Set([...Object.keys(A), ...Object.keys(B)])]) {
      if (same(A[k], B[k])) continue;
      const s = sc?.properties?.[k] || (isObj(sc?.additionalProperties) ? sc.additionalProperties : null);
      const dflt = s?.type === 'number' && s.minimum === 0 ? 1 : undefined;
      out.push(isObj(A[k]) || isObj(B[k]) ? `${human(k).toLowerCase()}: ${changeWords(A[k], B[k], s)}` : `${human(k).toLowerCase()} ${valueWords(A[k] ?? dflt, s)} → ${valueWords(B[k] ?? dflt, s)}`);
    }
    return out.length > 3 ? `${out.slice(0, 3).join('; ')} and ${out.length - 3} more` : out.join('; ');
  }
  return `${valueWords(a, sc)} → ${valueWords(b, sc)}`;
}

// A preset's name (none: the base game, as worlds from before presets were made).
export const presetName = (k) => presetInfo(k)?.recipe.name || 'None';

// ---------------------------------------------------------------- what differs
// Every part that differs between recipes a and b: [{ sec, field, path, label, words, cls, why?, note? }].
export function diffRecipes(a, b, W) {
  const out = [];
  const add = (sec, field, x, y) => {
    const path = field == null ? sec : `${sec}.${field}`, cls = classOf(sec, field, W);
    const e = { sec, field, path, label: labelOf(sec, field), words: sec === 'story' ? 'another story' : sec === 'preset' ? `${presetName(x)} → ${presetName(y)}` : changeWords(x, y, schemaOf(sec, field)), cls };
    if (cls === 'locked') e.why = whyLocked(sec, field, W);
    if (NOTES[path]) e.note = NOTES[path];
    out.push(e);
  };
  for (const k of ['name', 'about', 'preset']) if (!same(a?.[k], b?.[k])) add(k, null, a?.[k], b?.[k]);
  for (const s of SECTIONS) {
    const x = a?.[s.key], y = b?.[s.key];
    if (same(x, y)) continue;
    if (s.key === 'story' || !isObj(x) || !isObj(y)) { add(s.key, null, x, y); continue; }
    for (const f of [...new Set([...Object.keys(x), ...Object.keys(y)])]) if (!same(x[f], y[f])) add(s.key, f, x[f], y[f]);
  }
  return out;
}

// ---------------------------------------------------------------- proposing and making a change
// The world as it would be with `wanted` (any recipe, whole or not: repaired first): only its live and
// new-land parts are taken; locked ones are refused, with why.
export function proposeChange(W, wanted) {
  const base = recipeOf(W);
  const { recipe: want, notes } = repairRecipe(isObj(wanted) ? { ...copy(base), ...copy(wanted), story: base.story } : base);
  const asked = diffRecipes(base, want, W);
  const out = copy(base);
  for (const e of asked) {
    if (e.cls === 'locked') continue;
    if (e.field == null) out[e.sec] = copy(want[e.sec]); else out[e.sec][e.field] = copy(want[e.sec][e.field]);
  }
  const recipe = repairRecipe(out).recipe;
  const made = diffRecipes(base, recipe, W);
  return { recipe, now: made.filter((e) => e.cls === 'live'), newLand: made.filter((e) => e.cls === 'new-land'), refused: asked.filter((e) => e.cls === 'locked'), notes };
}
export const changeCount = (p) => (p ? p.now.length + p.newLand.length : 0);
const applied = [];
// fn(W, proposal, how) after a change is made to the world being played (edit/sync.js tells the others)
export function onApplied(fn) { applied.push(fn); }
// Make a proposed change: a revision kept, the recipe changed; new-land parts start a land revision for land
// not made yet; the fields the game keeps beside the recipe follow it. Returns the revision's number.
export function applyChange(W, p, how = 'screen', { live = false } = {}) {
  if (!changeCount(p)) return null;
  const before = recipeOf(W);
  const n = addRevision(W, before, p.recipe, how);
  W.recipe = copy(p.recipe);
  if (p.newLand.length) useLand(localOfRecipe(W.recipe, W), editsOf(W));
  const R = W.recipe.rules, was = before.rules;
  if (R.goalHints !== was.goalHints) W.goalHints = !!R.goalHints;
  if (R.guestCreative !== was.guestCreative) W.guestCreative = !!R.guestCreative;
  if (R.fireSpread !== was.fireSpread) W.fireSpread = null;          // (Options' own choice gives way: fire.js)
  if (W.recipe.world.name && W.recipe.world.name !== before.world.name) W.name = W.recipe.world.name.slice(0, 32);
  if (live) for (const fn of applied) { try { fn(W, p, how); } catch (e) { console.warn('Cragmoor: after a change', e); } }
  return n;
}
// Going back to revision n: proposed like any change (land already made keeps what it has).
export function proposeUndo(W, recipe) { return recipe ? proposeChange(W, recipe) : null; }
// A short line for a revision in the history list.
export function revisionLine(prev, rev, W) {
  if (!prev) return 'As the world was made';
  const d = diffRecipes(prev.r ? { ...prev.r, story: null } : null, rev.r ? { ...rev.r, story: null } : null, W).map((e) => fieldName(e.sec, e.field));
  const how = rev.how === 'undo' ? 'Went back' : rev.how === 'chat' ? 'Changed in the chat' : 'Changed';
  return `${how}: ${d.slice(0, 3).join(', ').toLowerCase() || 'nothing'}${d.length > 3 ? '…' : ''}`;
}
