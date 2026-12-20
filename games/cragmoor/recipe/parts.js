// World recipes: the parts a recipe can name, made from the game's own lists (kinds of land and place, wonders,
// eras, realms, creatures, items, stories, weather), with their aliases and descriptions. Shared by the
// sections (recipe/sections/), the catalog and the world maker. Pure.

import { RANGE, RANGE4, REALM_KINDS, BIOME_KEYS } from '../worldgen.js';
import { ERA_KEYS, ERA_PLACE_KINDS, ERA_ROLES } from '../eras/index.js';
import { KINDS as LAND_KINDS } from '../land2.js';
import { KIND_NAMES, VILLAGE_KINDS } from '../sites.js';
import { BIG_KINDS } from '../libraries.js';
import { I, B, ITEMS, BLOCKS, MEMORIAL } from '../defs.js';
import { LOOT } from '../structures.js';
import { STORIES } from '../stories/index.js';
import { GIANT_KINDS } from '../gen/giants.js';
import { WEATHER_GROUPS, CLIMATES, SEASONS } from '../climate.js';
import { isObj, squash, toNum, matchKey, sizeWord, TOOL_TIERS } from './util.js';

// ---------------------------------------------------------------- the parts, from the game's own lists
export const LAND_KEYS = ['size', 'variety', 'ocean', 'mountains', 'rivers', 'lakes', 'trees', 'plants', 'caves', 'ores', 'volcanic', 'wonders', 'underground'];
export const PLACE_NUMS = ['places', 'villages', 'structures'];
export const BIOMES = BIOME_KEYS.map((key, i) => key && { key, name: LAND_KINDS[i].name, about: LAND_KINDS[i].about }).filter(Boolean);
// Places a recipe can weigh: every kind sites.js names except the cottage (the story's home) and the camp
// outside Emberhold (a part of it). Big ones (one a region) can only be thinned out, not made more often.
export const NOT_WEIGHED = new Set(['cottage', 'warcamp', 'realm']);   // (a realm's number is realms.count)
const REALM_KINDS_ALL = REALM_KINDS;
export const PLACE_KINDS = Object.keys(KIND_NAMES).filter((k) => !NOT_WEIGHED.has(k));
export const VILLAGE_VARIANTS = Object.keys(VILLAGE_KINDS).map((v) => `village:${v}`);
export const BIG_PLACES = new Set([...BIG_KINDS, 'emberhold']);
export const PLACE_ABOUT = {
  village: 'villages with houses, farms, pens, villagers who trade', mine: 'an abandoned mine with rail tunnels', camp: 'an abandoned camp',
  stones: 'a ring of standing stones', tower: 'a ruined watchtower', dock: 'a fishing dock on the shore', lighthouse: 'a lighthouse on the coast',
  wreck: 'a shipwreck, sunk or beached', geode: 'a crystal geode underground', grove: 'a grove of giant toadstools', treasure: 'buried treasure (treasure maps)',
  castle: 'a castle on a hill: moat, drawbridge, keep, dungeon, vault', monastery: 'a mountain monastery', watchpost: 'a mountain watch post',
  hillfort: 'a hill fort', icecave: 'an ice cave', shrine: 'a frozen shrine on a peak', museum: 'a museum to fill with finds',
  temple: 'a jungle temple or desert pyramid with a lever puzzle', witch: "a witch's hut on stilts", spring: 'a hot spring',
  hermit: "a hermit's island", skyisle: 'a floating sky island', falls: 'a hidden room behind a waterfall', wizard: "a wizard's tower",
  city: 'a buried city deep underground', caverns: 'giant mushroom caverns underground', greatlib: 'a Great Library', emberhold: 'Emberhold, the one great fortress',
};
export const WONDER_ABOUT = { geyser: 'geysers that spout', vent: 'steaming hot vents', sinkhole: 'sinkholes and cenotes', arch: 'natural stone arches', bridge: 'stone bridges over rivers',
  stack: 'sea stacks and sea arches', falls: 'mountain waterfalls', boulder: 'glacial boulders', log: 'mossy fallen logs' };
// Items a recipe may give (a starting kit, a story's rewards): every item and placeable block, but not the
// world's own workings (air, water, half-doors, crops' stages, decor blocks made by their items).
export const NOT_GIVEN = /^(air|water|lava|mantle|doorlo|doorhi|grain\d|root\d|farmland|decor|decorlit|decorsoft|display|museumcase|digspot|charred|memorial|book|specimen|curio|brew|tmap|cart)$/;
export const ITEM_KEYS = Object.keys(I).filter((k) => !NOT_GIVEN.test(k) && ITEMS[I[k]]);
// a short list for a small prompt
export const COMMON_ITEMS = ['apple', 'bread', 'roast', 'torch', 'coal', 'iron', 'copper', 'stick', 'ashplanks', 'ashlog', 'stone', 'workbench', 'forge', 'chest',
  'bedroll', 'lantern', 'seeds', 'hoe', 'rod', 'boat', 'saddle', 'bow', 'arrow', 'shield', 'shears', 'compass', 'map', 'coin', 'shard', 'sunstone', 'journal', 'chronmap',
  'wood_pick', 'stone_pick', 'iron_pick', 'iron_axe', 'iron_sword', 'iron_shovel', 'iron_helm', 'iron_coat', 'honey', 'pie', 'glass', 'brick', 'wool_white', 'fence', 'rail', 'minecart'].filter((k) => ITEM_KEYS.includes(k));
// Blocks a village's houses can be built of.
export const BUILD_BLOCKS = Object.keys(B).filter((k) => /planks$|log$|brick|^stone$|rubble$|thatch|granite|basalt|obsidian|^clay$|bandclay|sandstone|packedice|glass|^wool_|^snow$|^ice$/.test(k) && !/ore/.test(k) && BLOCKS[B[k]]);
export const ROOF_SHAPES = ['gable', 'flat'];
export const MODES = ['survival', 'peaceful', 'creative'];
// A story written as data (stories/README.md): where its books may stand and lie, and where its places are.
export const SHELF_KINDS = ['library', 'great', 'wizard', 'deep', 'cottage'];
export const CHEST_KINDS = Object.keys(LOOT);
export const STORY_PLACE_KINDS = [...new Set([...Object.keys(KIND_NAMES).filter((k) => k !== 'warcamp'), ...VILLAGE_VARIANTS, 'library', ...ERA_PLACE_KINDS,
  ...REALM_KINDS_ALL.map((k) => `realm:${k}`), 'realmheart', 'realmgate'])];
// land 4's settlements (gen/, eras/): which eras, how many towns and cities, how big, walled, with harbours
export const SETTLE_NUMS = Object.keys(RANGE4);
// land 5's deep realms (gen/realms.js): towns of the deep folk in caverns far under ground
export { REALM_KINDS };
export const REALM_FOLK = ['deep', 'eras', 'mixed', ...ERA_KEYS];
export const REALM_NUMS = { count: 'realms', size: 'realmSize', depth: 'realmDepth', hidden: 'realmHidden' };   // recipe field -> its land setting
export const REALM_WORDS = { miners: "miners' town", mushroom: 'mushroom village', crystal: 'crystal city', forge: "smiths' forge hold", ruined: 'ruined deep city (empty: loot and danger)' };
export const REALM_ALIAS = { miner: 'miners', mine: 'miners', mines: 'miners', mining: 'miners', dwarf: 'forge', dwarves: 'forge', dwarven: 'forge', smith: 'forge', smiths: 'forge', smithy: 'forge', forges: 'forge', anvil: 'forge',
  mushrooms: 'mushroom', fungus: 'mushroom', fungi: 'mushroom', toadstool: 'mushroom', crystals: 'crystal', gem: 'crystal', gems: 'crystal', jewel: 'crystal', ruin: 'ruined', ruins: 'ruined', lost: 'ruined', abandoned: 'ruined', empty: 'ruined', dead: 'ruined' };
export const CREWS = ['friendly', 'hostile'];
export const ROLE_KEYS = Object.keys(ERA_ROLES);
export const ERA_ALIAS = { classic: 'frontier', village: 'frontier', villages: 'frontier', western: 'frontier', castle: 'medieval', castles: 'medieval', knights: 'medieval', knight: 'medieval', viking: 'norse', vikings: 'norse', nordic: 'norse', rome: 'roman', romans: 'roman', egypt: 'egyptian', pharaoh: 'egyptian', pharaohs: 'egyptian', pyramids: 'egyptian', japan: 'samurai', japanese: 'samurai', shogun: 'samurai', shogunate: 'samurai', ninja: 'samurai', aztecs: 'aztec', mesoamerican: 'aztec', maya: 'aztec', mayan: 'aztec', china: 'dynasty', chinese: 'dynasty', imperial: 'dynasty', pirate: 'pirates', piracy: 'pirates', buccaneer: 'pirates', buccaneers: 'pirates', ships: 'pirates', corsairs: 'pirates' };
export const STONE_KINDS = Object.keys(MEMORIAL);
export const STORY_KEYS = ['moor', ...Object.keys(STORIES).filter((k) => k !== 'moor'), 'none'];
export const NUM_RANGE = { ...RANGE, dayLength: [0.25, 4], animals: [0, 3], monsters: [0, 3], haze: [0, 1], wind: [0, 3], seasonLength: [1, 56], winterCrops: [0, 1], digMinutes: [1, 30] };
// Weather a recipe weighs (climate.js WEATHER_GROUPS), climates, seasons.
export const WEATHER_KEYS = Object.keys(WEATHER_GROUPS);
export { CLIMATES, SEASONS };
export const WEATHER_ALIAS = { sun: 'clear', sunny: 'clear', sunshine: 'clear', partly: 'clear', partlycloudy: 'clear', overcast: 'cloudy', clouds: 'cloudy', cloud: 'cloudy', grey: 'cloudy',
  drizzle: 'rain', showers: 'rain', downpour: 'rain', downpours: 'rain', rains: 'rain', thunder: 'storm', thunderstorm: 'storm', thunderstorms: 'storm', storms: 'storm', lightning: 'storm',
  flurries: 'snow', snowfall: 'snow', blizzards: 'blizzard', sleet: 'hail', mist: 'fog', mists: 'fog', seafog: 'fog', foggy: 'fog', dust: 'sandstorm', duststorm: 'sandstorm', sandstorms: 'sandstorm' };
export const CLIMATE_ALIAS = { arid: 'dry', desert: 'dry', parched: 'dry', rainy: 'wet', damp: 'wet', humid: 'wet', tropical: 'wet', frozen: 'cold', icy: 'cold', snowy: 'cold', arctic: 'cold', polar: 'cold', wintry: 'cold',
  windy: 'stormy', wild: 'stormy', harsh: 'stormy', gentle: 'calm', mild: 'calm', peaceful: 'calm', cozy: 'calm', cosy: 'calm', default: 'normal', none: 'normal', auto: 'normal' };
export const SEASON_ALIAS = { fall: 'autumn', harvest: 'autumn', midsummer: 'summer', midwinter: 'winter', snow: 'winter', snowy: 'winter', spring: 'spring', bloom: 'spring' };
// story's own). Loosely named items ("Iron Pickaxe") are matched by their names.
export const ITEM_NAMES = Object.fromEntries(ITEM_KEYS.map((k) => [k, ITEMS[I[k]]?.name || k]));
export function itemSpec(spec, books = []) {
  const s = String(spec ?? '').trim();
  if (!s) return null;
  if (/^book:/.test(s)) return books.includes(s.slice(5)) ? s : null;
  const [a, b, c] = s.split(':');
  if (b && ['pick', 'axe', 'shovel', 'sword', 'hoe'].includes(a) && TOOL_TIERS.includes(b)) return c ? `${a}:${b}:${c}` : `${a}:${b}`;
  if (b && ['helm', 'coat', 'legs', 'boots'].includes(a) && I[`${b}_${a}`]) return c ? `${a}:${b}:${c}` : `${a}:${b}`;
  return matchKey(s, ITEM_KEYS, ITEM_NAMES);
}
export function kitList(v, where, notes, books = []) {
  if (v == null) return [];
  if (!Array.isArray(v)) v = isObj(v) ? Object.entries(v) : [v];
  const out = [];
  for (const e of v) {
    let spec, n;
    if (Array.isArray(e)) [spec, n] = e;
    else if (isObj(e)) { spec = e.item ?? e.id ?? e.key ?? e.name; n = e.count ?? e.n ?? e.amount ?? 1; } else { spec = e; n = 1; }
    const key = itemSpec(spec, books);
    if (!key) { notes.push(`${where}: "${spec}" isn't an item the game has, so it was left out`); continue; }
    const c = Math.max(1, Math.min(64, Math.round(toNum(n) ?? 1)));
    out.push([key, c]);
    if (out.length >= 12) break;
  }
  return out;
}
export const LAND_WORDS = {
  size: 'how big continents, ranges and biomes are (0.5 compact, 2 vast)', variety: 'how quickly one biome gives way to the next', ocean: 'how much is sea (2: islands)',
  mountains: 'mountain ranges, cliffs, plateaus', rivers: 'rivers', lakes: 'mountain lakes and oases', trees: 'trees', plants: 'grass, flowers, canes, coral',
  caves: 'how hollow the ground is', ores: 'ore in the rock', volcanic: 'volcanoes, geysers, hot vents', wonders: 'arches, sinkholes, sea stacks, salt flats, star craters, waterfalls',
  underground: 'lush caves, dripstone, crystal caverns, lava tubes, underground lakes',
};
// ---- the giants (gen/giants.js): { amount, scale, kinds }, from numbers, words or a list of kinds
export const GIANT_ALIAS = { castle: 'citadel', castles: 'citadel', fortress: 'citadel', fortresses: 'citadel', fort: 'citadel', keep: 'citadel', stronghold: 'citadel', palace: 'citadel', citadels: 'citadel',
  pyramids: 'pyramid', ziggurat: 'pyramid', ziggurats: 'pyramid', temples: 'temple', cathedral: 'temple', cathedrals: 'temple', shrine: 'temple', parthenon: 'temple',
  statues: 'statue', colossus: 'statue', monument: 'statue', monuments: 'statue', idol: 'statue', idols: 'statue', figure: 'statue',
  walls: 'wall', greatwall: 'wall', rampart: 'wall', ramparts: 'wall', bridges: 'bridge', viaduct: 'bridge', viaducts: 'bridge', aqueduct: 'bridge',
  ships: 'ship', galleon: 'ship', galleons: 'ship', ark: 'ship', boat: 'ship', boats: 'ship', warship: 'ship', ruin: 'ruins', arena: 'ruins', arenas: 'ruins', colosseum: 'ruins', amphitheatre: 'ruins', amphitheater: 'ruins', coliseum: 'ruins' };
export const giantKey = (k) => (GIANT_KINDS.includes(k) ? k : GIANT_ALIAS[squash(k)] || GIANT_KINDS.find((g) => squash(k).startsWith(g)) || null);
// "a colossal castle and pyramids" / ["castle", "ship"] / true
export function giantsFromWords(v) {
  if (typeof v === 'boolean' || typeof v === 'number') return { amount: Number(v) || 0 };
  const list = Array.isArray(v) ? v.map(String) : String(v).split(/[^a-z]+/i);
  const kinds = {};
  for (const w of list) { const k = giantKey(w.trim().toLowerCase()); if (k) kinds[k] = 1; }
  const sz = Array.isArray(v) ? null : sizeWord(v);
  return { kinds, ...(sz ? { scale: sz >= 3.5 ? 3 : sz >= 2.5 ? 2 : 1 } : {}) };
}
