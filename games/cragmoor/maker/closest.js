// Without the model (pure): the built-in recipe nearest a player's words, by keyword (closestRecipe), and the
// themed recipes it picks from.

import { repairRecipe, BIOMES, BUILTIN_RECIPES, builtinRecipe } from '../recipe.js';
import { ERA, ERA_KEYS } from '../eras/index.js';
import { bigWishes } from './summary.js';
import { wantsStory } from './draft.js';

const THEMES = new Set(['frozen', 'volcanic', 'cozy', 'lantern', 'roman', 'norse', 'pirates', 'dynasty', 'egyptian', 'aztec', 'samurai', 'medieval', 'ages', 'deep']);

// ---------------------------------------------------------------- without the model: the closest built-in recipe
// Words that point at each built-in recipe (besides the words of its own name, about and intro).
export const MATCH_WORDS = {
  frozen: 'snow snowy ice icy frozen frost cold winter arctic polar glacier tundra blizzard north northern isles island seal',
  volcanic: 'volcano volcanic lava fire fiery ash ember embers magma obsidian basalt hot burning scorched hell inferno smoke dragon',
  cozy: 'cozy cosy peaceful calm gentle farm farming farms village villages villagers cottage cottages friendly cute relaxing quiet easy kids children safe garden',
  lantern: 'coast coastal sea seaside ocean lighthouse lighthouses fog foggy mist misty fishing harbour harbor port wreck shipwreck sailor mystery story',
  islands: 'islands island archipelago tropical beach beaches sea ocean water boat boats sailing reef',
  mountains: 'mountain mountains peak peaks alpine cliffs cliff highlands climbing tall valley valleys',
  empty: 'empty nothing blank plain simple bare quiet alone solitude no villages',
  wild: 'wild wilderness untamed nature jungle forest forests survival lonely no people uninhabited',
  bustling: 'busy bustling towns town cities city crowded lots of villages many villages castles trade traders',
  compact: 'small tiny compact close together short walk varied variety mixed',
  default: 'normal default classic standard everything',
  roman: 'roman romans rome empire legion legions forum forums senate aqueduct aqueducts arena gladiator gladiators toga column columns villa latin',
  norse: 'viking vikings norse longship longships longhouse mead hall fjord fjords rune runes jarl saga nordic',
  pirates: 'pirate pirates ship ships galleon treasure buccaneer corsair cannon cannons port ports harbour harbor sailing captain parrot plunder cove',
  dynasty: 'chinese china dynasty emperor pagoda pagodas jade silk tea lantern lanterns imperial dragon palace canal canals moon gate',
  egyptian: 'egypt egyptian pharaoh pharaohs pyramid pyramids sphinx obelisk obelisks nile river kings desert sand mummy tomb tombs',
  aztec: 'aztec aztecs maya mayan temple temples jungle pyramid causeway causeways lake chinampa ball court sun feathered',
  samurai: 'samurai japan japanese shogun shogunate ninja castle blossom cherry dojo tea house torii katana rice paddy',
  medieval: 'medieval castle castles knight knights king kingdom kingdoms cathedral walled town towns market middle ages mill',
  ages: 'every era eras ages history historical all mixed civilisations civilizations crossroads',
  deep: 'underground under ground beneath below deep depths dwarf dwarves dwarven delve delving cavern caverns cave caves mine mines miner miners mining subterranean forge forges smith smiths anvil crystal crystals gem gems mushroom mushrooms realm realms halls hold tunnels',
};
const STOP = new Set('a an the and or of with in on to for some lots lot more less few no not world worlds land lands place places full where there is are be very really'.split(' '));
export const words = (t) => String(t || '').toLowerCase().match(/[a-z]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) || [];
const stem = (w) => w.replace(/(ies|es|s|y)$/, '');

// The built-in recipe nearest a description, by its words: { key, recipe, score, notes }; plain wishes in the
// words ("no monsters", "peaceful", "creative", "no story") are applied on top (notes say which).
export function closestRecipe(text, { preset = null } = {}) {
  const asked = words(text).map(stem);
  let best = { key: 'default', score: 0 };
  for (const { key, recipe } of BUILTIN_RECIPES) {
    const own = new Set([...words(`${recipe.name} ${recipe.about} ${recipe.world?.intro || ''}`), ...words(MATCH_WORDS[key] || '')].map(stem));
    // the recipe's lands and places count too
    for (const [b, w] of Object.entries(recipe.land?.biomes || {})) if (w >= 2) for (const x of words(BIOMES.find((y) => y.key === b)?.name || b)) own.add(stem(x));
    let score = 0;
    for (const w of asked) if (own.has(w)) score += MATCH_WORDS[key]?.includes(w) ? 2 : 1;
    if (score && THEMES.has(key)) score += 1;      // a themed world wins a tie with a land preset
    if (score > best.score) best = { key, score };
  }
  const recipe = builtinRecipe(best.key, preset);     // (on the preset picked, if any)
  const notes = [];
  const t = String(text || '').toLowerCase();
  if (/\b(no|without) (monsters|enemies|mobs)\b|\bpeaceful\b|\bsafe\b/.test(t) && recipe.creatures.hostile !== false) { recipe.creatures.hostile = false; notes.push('No monsters, as you asked.'); }
  if (/\bcreative\b/.test(t) && recipe.rules.mode !== 'creative') { recipe.rules.mode = 'creative'; notes.push('Creative mode, as you asked.'); }
  else if (/\bpeaceful\b/.test(t) && recipe.rules.mode === 'survival') { recipe.rules.mode = 'peaceful'; notes.push('Peaceful mode, as you asked.'); }
  if (/\b(no|without) (story|quest)\b|\bfree play\b/.test(t) && recipe.story !== 'none') { recipe.story = 'none'; notes.push('No story, as you asked.'); }
  else if (recipe.story === 'none' && wantsStory(t)) { recipe.story = 'moor'; recipe.places.storyPlaces = true; notes.push('The Moor Chronicle for a story, as you asked.'); }
  // the weather and the seasons, in plain words
  const ever = t.match(/\b(?:always|endless|eternal|forever|everlasting|never-ending) (winter|summer|spring|autumn|fall)\b/);
  if (ever) { recipe.seasons = { ...recipe.seasons, fixed: ever[1] === 'fall' ? 'autumn' : ever[1] }; notes.push(`Always ${recipe.seasons.fixed}, as you asked.`); }
  else if (/\bno seasons\b|\bwithout seasons\b/.test(t)) { recipe.seasons = { ...recipe.seasons, on: false }; notes.push('No seasons, as you asked.'); }
  if (/\b(always sunny|no rain|sunny|dry weather)\b/.test(t)) { recipe.weather = { ...recipe.weather, frequency: { ...recipe.weather?.frequency, clear: 2.5, rain: 0.2, storm: 0.2 } }; notes.push('Mostly sunny, as you asked.'); }
  else if (/\b(stormy|storms|thunderstorms?|rainy|lots of rain)\b/.test(t)) { recipe.weather = { ...recipe.weather, frequency: { ...recipe.weather?.frequency, rain: 2, storm: 2 } }; notes.push('Plenty of rain and storms, as you asked.'); }
  if (/\b(windy|gales?|blustery)\b/.test(t)) { recipe.weather = { ...recipe.weather, wind: 2.5 }; notes.push('Windy, as you asked.'); }
  for (const n of skyWords(t, recipe)) notes.push(`${n}, as you asked.`);
  // an age or people named that the recipe hasn't got: its settlements too; towns and cities if asked
  const era = ERA_KEYS.find((k) => k !== 'frontier' && words(MATCH_WORDS[k]).slice(0, 4).some((w) => new RegExp(`\\b${w}\\b`).test(t)));
  if (era && !Object.keys(recipe.settlements?.eras || {}).length) { recipe.settlements = { ...recipe.settlements, eras: { [era]: 1 } }; notes.push(`${ERA[era].name} settlements, as you asked.`); }
  if (/\b(city|cities)\b/.test(t) && !(recipe.settlements?.cities >= 1)) { recipe.settlements = { ...recipe.settlements, cities: 1.2, towns: Math.max(1, recipe.settlements?.towns || 0) }; notes.push('Cities, as you asked.'); }
  else if (/\btowns?\b/.test(t) && !(recipe.settlements?.towns >= 1)) { recipe.settlements = { ...recipe.settlements, towns: 1.4 }; notes.push('Towns, as you asked.'); }
  if (/\b(hostile|dangerous|raiding|enemy) (pirates?|crews?)\b/.test(t)) recipe.settlements = { ...recipe.settlements, crews: 'hostile' };
  // folk living under ground: deep realms (land 5), more of them if asked
  if (/\b(underground|under ground|subterranean|dwar(f|ves|ven)|deep (folk|realms?|halls|cities|towns)|cavern (towns?|cities|villages?)|below ground)\b/.test(t) && !(recipe.realms?.count >= 2)) { recipe.realms = { ...recipe.realms, count: 2.5 }; notes.push('Deep realms under ground, as you asked.'); }
  else if (/\bno (deep )?realms\b|\bnothing under ?ground\b/.test(t) && recipe.realms?.count > 0) { recipe.realms = { ...recipe.realms, count: 0 }; notes.push('No deep realms, as you asked.'); }
  if (/\bkeep (my|your) (things|stuff|items)\b/.test(t)) { recipe.rules.keepInventory = true; notes.push('You keep your things when you fall.'); }
  bigWishes(recipe, t, notes);
  return { key: best.key, recipe: repairRecipe(recipe).recipe, score: best.score, notes };
}
// The themed recipes to offer without the model (the land presets are on Create New World already).
export const THEMED = BUILTIN_RECIPES.filter((b) => ['frozen', 'volcanic', 'cozy', 'lantern', 'roman', 'norse', 'pirates', 'dynasty', 'egyptian', 'aztec', 'samurai', 'medieval', 'ages', 'deep', 'islands', 'mountains', 'wild', 'bustling', 'compact', 'empty', 'default'].includes(b.key)).map((b) => b.key);

// The skies in plain words (closestRecipe and the chat's changes, maker/revise.js): "endless storms", "gentle
// weather only", "weather doesn't matter", "meteor showers", "no snowball fights"... Changes r; returns notes.
export function skyWords(t, r) {
  const out = [], sk = (o) => { r.skies = { ...r.skies, ...o }; }, fq = (o) => { r.weather = { ...r.weather, frequency: { ...r.weather?.frequency, ...o } }; };
  if (/\b(endless|constant|non-?stop|eternal|always) (storms?|thunderstorms?|rain)\b|\bworld of (endless )?storms\b/.test(t)) { fq({ storm: 3, rain: 2.5, clear: 0.3, hail: 2 }); sk({ clouds: 2, systems: 3 }); out.push('Endless storms'); }
  if (/\bgentle weather\b|\bmild weather\b|\bcalm weather\b|\bno (bad|harsh) weather\b/.test(t)) { r.weather = { ...r.weather, climate: 'calm' }; fq({ storm: 0, blizzard: 0, hail: 0, sandstorm: 0 }); sk({ clouds: 0.5, systems: 0.4, weatherMatters: false }); out.push('Gentle weather only'); }
  if (/\bweather (doesn.?t|does not|won.?t) (matter|hurt)\b|\bno (cold|freezing)\b/.test(t)) { sk({ weatherMatters: false }); out.push('The weather won\'t hurt you'); }
  if (/\b(harsh|deadly|survival) weather\b|\bweather (matters|hurts)\b/.test(t)) { sk({ weatherMatters: true }); out.push('The weather matters'); }
  if (/\b(meteor|shooting star|eclipse|red moon|harvest moon)s?\b/.test(t)) { sk({ events: 2.5 }); out.push('Lots of sky events'); }
  if (/\b(towering|huge|giant) (storm )?clouds\b|\bthunderheads\b/.test(t)) { sk({ clouds: 2.5 }); out.push('Towering clouds'); }
  return out;
}
