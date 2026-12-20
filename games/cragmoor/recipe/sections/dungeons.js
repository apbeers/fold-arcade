// Recipe section 'dungeons': the eras' dungeons (land 7 and later, gen/dungeons.js, dungeons/): how many, how big,
// how many trapped rooms, which eras' kinds (a Norse barrow, Roman catacombs, an Egyptian tomb...), how hard their
// bosses fight and whether they have bosses at all. Where they are is planned from the seed with the land (locked);
// difficulty and bosses are read as the game runs (live).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { DEFAULT_GEN, RANGE7 } from '../../worldgen.js';
import { STYLE_KEYS, STYLES } from '../../dungeons/styles.js';
import { num, weights, isObj, numberIn, boolOf, weighMap, squash } from '../util.js';
import { ERA_ALIAS } from '../parts.js';

export const key = 'dungeons';
export const order = 55;
export const existing = { count: 'locked', size: 'locked', traps: 'locked', kinds: 'locked', difficulty: 'live', bosses: 'live' };
export const lockedWhy = 'Dungeons are planned from the seed with the land: changed, they would move under land already made.';
export const homes = ['dungeonSize', 'dungeonTraps', 'dungeonKinds', 'difficulty', 'bosses'];
export const DIFFICULTY = ['easy', 'normal', 'hard'];
export const defaults = () => ({ count: DEFAULT_GEN.dungeons, size: DEFAULT_GEN.dungeonSize, traps: DEFAULT_GEN.dungeonTraps, kinds: {}, difficulty: 'normal', bosses: true });
// "dungeons": 2 / false / "lots": made a group first
export function before(r) {
  const d = r.dungeons;
  if (typeof d === 'number' || typeof d === 'boolean' || typeof d === 'string') r.dungeons = { count: typeof d === 'boolean' ? (d ? 1 : 0) : d };
  else if (Array.isArray(d)) r.dungeons = { kinds: d };
}
const KIND_WORDS = Object.fromEntries(STYLE_KEYS.map((k) => [k, STYLES[k].kindName]));
export const schema = () => ({ type: 'object', additionalProperties: false, description: "the eras' dungeons: rooms under ground with traps, puzzles, treasure and a boss (new worlds)", properties: {
  count: num(...RANGE7.dungeons, 'how many (0 none, 1 some, 3 lots)'),
  size: num(...RANGE7.dungeonSize, 'how many rooms each (0.5 small, 2 sprawling)'),
  traps: num(...RANGE7.dungeonTraps, 'how many trapped rooms (0 none, 2 lots)'),
  kinds: weights(STYLE_KEYS, 3, `which eras' dungeons, by weight (else the world's own eras): ${STYLE_KEYS.map((k) => `${k} (${KIND_WORDS[k]})`).join('; ')}`),
  difficulty: { enum: DIFFICULTY, description: 'how hard the bosses fight' },
  bosses: { type: 'boolean', description: 'a boss in the deepest room' },
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Dg = sec.dungeons;
  if (!isObj(Dg)) return;
  out.dungeons.count = numberIn(Dg.count ?? Dg.amount ?? Dg.many, D.dungeons.count, RANGE7.dungeons, 'dungeons.count', notes);
  out.dungeons.size = numberIn(Dg.size ?? Dg.dungeonSize, D.dungeons.size, RANGE7.dungeonSize, 'dungeons.size', notes);
  out.dungeons.traps = numberIn(Dg.traps ?? Dg.dungeonTraps, D.dungeons.traps, RANGE7.dungeonTraps, 'dungeons.traps', notes);
  let kinds = Dg.kinds ?? Dg.kind ?? Dg.dungeonKinds;
  if (typeof kinds === 'string') kinds = kinds.split(/\s*(?:,|\band\b|&|\+)\s*/);
  const eraKey = (k) => { const s = squash(k); return STYLE_KEYS.includes(s) ? s : ERA_ALIAS[s] || STYLE_KEYS.find((e) => s.startsWith(squash(KIND_WORDS[e])) || s.startsWith(squash(STYLES[e].title)) || s.includes(e)) || null; };
  if (Array.isArray(kinds)) kinds = Object.fromEntries(kinds.map((k) => [eraKey(k) || String(k), 1]));
  if (isObj(kinds)) {
    const named = {};
    for (const [k, v] of Object.entries(kinds)) named[eraKey(k) || k] = v;
    const w = weighMap(named, STYLE_KEYS, KIND_WORDS, 3, 'dungeons.kinds', notes);
    // (weighMap leaves out a weight of 1; here a kind named is a kind wanted)
    out.dungeons.kinds = Object.fromEntries(STYLE_KEYS.filter((k) => named[k] != null && (w[k] ?? 1) > 0).map((k) => [k, w[k] ?? 1]));
  } else if (kinds != null) notes.push('dungeons.kinds should be eras and their weights, like { "norse": 2 }: the world\'s own eras');
  const diff = Dg.difficulty ?? Dg.hard;
  if (diff != null) {
    const s = squash(diff);
    out.dungeons.difficulty = DIFFICULTY.includes(s) ? s : /easy|gentle|soft|kind|low/.test(s) ? 'easy' : /hard|tough|brutal|deadly|high|cruel/.test(s) ? 'hard' : /normal|medium|fair|default/.test(s) ? 'normal' : (notes.push(`dungeons.difficulty is easy, normal or hard: ${D.dungeons.difficulty}`), D.dungeons.difficulty);
  }
  out.dungeons.bosses = boolOf(Dg.bosses ?? Dg.boss, D.dungeons.bosses, 'dungeons.bosses', notes);
  for (const k of Object.keys(Dg)) if (!['count', 'amount', 'many', 'size', 'dungeonSize', 'traps', 'dungeonTraps', 'kinds', 'kind', 'dungeonKinds', 'difficulty', 'hard', 'bosses', 'boss'].includes(k)) notes.push(`dungeons.${k} isn't a dungeons setting, so it was left out`);
}
export const catalog = ({ compact }) => [compact ? `## dungeons: count 0-3, size 0.5-2, traps 0-2, difficulty easy|normal|hard, bosses true/false, kinds { ${STYLE_KEYS.join('|')}: 0-3 }`
  : `## dungeons (under ground: traps, puzzles, treasure, a boss): count 0-3, size 0.5-2, traps 0-2, difficulty easy|normal|hard, bosses true/false, kinds { era: 0-3 }: ${STYLE_KEYS.map((k) => `${k} (${KIND_WORDS[k]})`).join(', ')}`];
export function compact(s) { if (s.properties.dungeons) s.properties.dungeons.properties.kinds = { type: 'object', propertyNames: { enum: STYLE_KEYS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } }; }
// (only in a land 7 world's settings)
export function gen(r, g, D) {
  const d = r.dungeons || D.dungeons;
  if (g.v >= 7) { g.dungeons = d.count; g.dungeonSize = d.size; g.dungeonTraps = d.traps; g.dungeonKinds = { ...d.kinds }; }
}
export function fromGen(g, r) {
  if (g.v >= 7) r.dungeons = { count: g.dungeons, size: g.dungeonSize, traps: g.dungeonTraps, kinds: { ...g.dungeonKinds }, difficulty: r.dungeons?.difficulty ?? 'normal', bosses: r.dungeons?.bosses ?? true };
}
export const makerLines = () => [`dungeons (rooms under ground: traps, puzzles, treasure, a boss): count 0-3, size 0.5-2, traps 0-2, difficulty easy/normal/hard, bosses true/false, kinds (0-3) ${STYLE_KEYS.join(', ')}`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'dungeon dungeons boss bosses crypt tomb tombs catacomb catacombs barrow vault trap traps puzzle puzzles treasure lair labyrinth';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['Dungeons, tombs or bosses asked for: dungeons count 2-3; "no bosses" or a gentle world: bosses false.'];
