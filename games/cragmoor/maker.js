// Cragmoor: the world maker. A player describes a world in their own words ("a frozen archipelago of fishing
// villages with a ghost story"), and the helper's language model on the phone (k.helper, kit/helper.js:
// Qwen2.5 1.5B, offline once downloaded) writes a world recipe for it (recipe.js), in two passes because the
// model reads and writes at most 4,096 tokens at once:
//
//   1. the world: land, places, creatures, rules, theme, name and intro, held to worldSchema() (the recipe's
//      compact schema without the story) while it's written, with the parts listed in the prompt;
//   2. a story, if the player asked for one: held to storySchema(), a simpler shape a small model writes well
//      (places by kinds the game has, 2-3 people, 4-10 steps of the kinds that work as data, a choice with an
//      ending for each option), turned into the stories/ format by draftToStory().
//
// Then repairRecipe() makes whatever came out into a recipe that works, and its notes say what it changed.
// Without the model (no WebGPU, not downloaded yet, a phone whose GPU can't hold it) closestRecipe() picks the
// built-in recipe nearest the description by its words, and tweaks it where the words are plain ("no monsters").
// The menus are title.js's (the Describe… pages); this file is pure (loads in Node, for bots/cragmoor-maker.mjs).

import {
  compactSchema, repairRecipe, roughTokens, BIOMES, PLACE_KINDS, VILLAGE_VARIANTS, BIG_PLACES, COMMON_ITEMS, BUILD_BLOCKS,
  STORY_PLACE_KINDS, BUILTIN_RECIPES, builtinRecipe, WEATHER_KEYS, CLIMATES, SEASONS, REALM_KINDS, RECIPE_SCHEMA,
} from './recipe.js';
import { DEFAULT_RECIPE, giantKey } from './recipe.js';
import { GIANT_KINDS, GIANT_NAMES, GIANT_ABOUT, SCALE_WORDS } from './gen/giants.js';
import { KIND_NAMES, VILLAGE_KINDS } from './sites.js';
import { WONDER_ROLLS as WONDER_KINDS } from './wonders.js';
import { SPAWNABLE, SPAWNS, MOBS } from './mobs.js';
import { DATA_STEPS } from './stories/steps.js';
import { ERAS, ERA, ERA_KEYS } from './eras/index.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// The model's budget: 4,096 tokens for the prompt and the answer together.
export const CONTEXT = 4096;
export const PROMPT_BUDGET = 3000;       // each pass's prompt stays under this (roughTokens), leaving room to write
export const WORLD_TOKENS = 900;         // pass 1's answer, at most
export const STORY_TOKENS = 1100;        // pass 2's answer, at most

// ---------------------------------------------------------------- the schemas the model is held to
// Reorders an object's keys as a schema lists them (the grammar writes properties in that order, so the
// examples in the prompt do too).
export function orderLike(schema, v) {
  if (Array.isArray(v)) return v.map((x, i) => orderLike(schema?.prefixItems?.[i] || schema?.items || {}, x));
  if (!isObj(v) || !schema?.properties) return v;
  const out = {};
  for (const k of Object.keys(schema.properties)) if (k in v) out[k] = orderLike(schema.properties[k], v[k]);
  for (const k of Object.keys(v)) if (!(k in out)) out[k] = v[k];
  return out;
}

// Pass 1: the recipe's compact schema, without the story (pass 2) or a seed, with the parts that make a world
// feel like the description required, so a small model can't stop at `{}`.
export function worldSchema() {
  const s = compactSchema();
  delete s.properties.story;
  delete s.properties.format;
  const pal = s.properties.places?.properties?.palette?.properties;   // the house blocks' list, written out again for the grammar
  if (pal && s.$defs?.block) for (const k of Object.keys(pal)) if (pal[k].$ref === '#/$defs/block') pal[k] = { ...s.$defs.block };
  delete s.$defs;
  const p = s.properties;
  delete p.world.properties.seed;
  p.name = { type: 'string', maxLength: 32 };
  p.about = { type: 'string', maxLength: 120 };
  p.world.properties.name = { type: 'string', maxLength: 32 };
  p.world.properties.intro = { type: 'string', maxLength: 300 };
  p.world.required = ['name', 'intro'];
  p.land.required = ['biomes'];
  const names = p.places.properties.names;
  for (const k of ['first', 'second']) Object.assign(names.properties[k], { minItems: 4, maxItems: 10 });
  names.required = ['first', 'second'];
  p.places.required = ['places', 'villages', 'kinds', 'wonders', 'names'];
  // each kind of place by name (compactSchema has them shorter), so ...
  p.places.properties.kinds = JSON.parse(JSON.stringify(RECIPE_SCHEMA.properties.places.properties.kinds), (k, v) => (k === 'description' ? undefined : v));
  // ...one-a-region places (villages of every kind among them) can be thinned out, not made more often
  for (const [k, v] of Object.entries(p.places.properties.kinds.properties)) if (BIG_PLACES.has(k) || k.startsWith('village:')) v.maximum = 1;
  p.creatures.required = ['hostile', 'spawns'];
  const kit = p.rules.properties.startKit;
  kit.maxItems = 5;
  kit.items = { type: 'array', prefixItems: [{ enum: COMMON_ITEMS.filter((k) => !['journal', 'chronmap', 'sunstone', 'shard'].includes(k)) }, { type: 'integer', minimum: 1, maximum: 16 }], minItems: 2, maxItems: 2 };
  p.rules.required = ['mode', 'startKit'];
  p.theme.required = ['fog', 'haze'];
  s.required = ['name', 'about', 'world', 'land', 'places', 'creatures', 'rules', 'theme'];
  // name, about and world first: the model decides what the world is before its numbers
  s.properties = orderLike({ properties: { name: 1, about: 1, world: 1, land: 1, places: 1, settlements: 1, giants: 1, realms: 1, creatures: 1, rules: 1, theme: 1 } }, p);
  return s;
}

// The kinds of place a story can send you to: the cottage where the world begins ('home'), and any kind of
// place or village but Emberhold (its siege needs the Moor Chronicle's code).
export const STORY_KINDS = ['home', ...STORY_PLACE_KINDS.filter((k) => k !== 'emberhold' && k !== 'cottage')];
// What a story's people can ask you to bring.
export const BRING_ITEMS = COMMON_ITEMS.filter((k) => !['journal', 'chronmap', 'workbench', 'forge', 'minecart', 'boat', 'map', 'compass', 'shard', 'sunstone'].includes(k));
// The step types pass 2 may write: data-only ones (stories/steps.js) a small model can fill in. A choice is
// the story's own field (below), made into a choose step.
export const STORY_STEP_TYPES = ['talk', 'visit', 'bring', 'read'].filter((t) => DATA_STEPS.includes(t));

// Pass 2: a story draft (draftToStory makes it a story).
export function storySchema() {
  const s = (n) => ({ type: 'string', maxLength: n });
  const lines = (n, max = 3) => ({ type: 'array', items: s(n), minItems: 1, maxItems: max });
  const id = { type: 'string', pattern: '^[a-z][a-z0-9_]{0,15}$' };
  const step = {
    talk: { who: id, say: lines(200, 3) },
    visit: { place: id, arrive: lines(220, 2) },
    bring: { who: id, item: { enum: BRING_ITEMS }, count: { type: 'integer', minimum: 1, maximum: 16 }, need: s(160), say: lines(200, 2) },
    read: { title: s(40), text: s(500) },
  };
  return {
    type: 'object',
    properties: {
      title: s(40),
      blurb: s(120),
      letter: s(400),
      places: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'object', properties: { id, kind: { enum: STORY_KINDS } }, required: ['id', 'kind'] } },
      people: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'object', properties: { id, name: s(30), title: s(40), place: id }, required: ['id', 'name', 'title', 'place'] } },
      steps: {
        type: 'array', minItems: 4, maxItems: 10,
        items: { anyOf: STORY_STEP_TYPES.map((t) => ({ type: 'object', properties: { type: { const: t }, ...step[t], journal: s(160), learned: s(160) }, required: ['type', ...Object.keys(step[t]), 'journal', 'learned'] })) },
      },
      choice: {
        type: 'object',
        properties: { who: id, question: s(80), options: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'object', properties: { label: s(40), say: s(200), ending: s(300) }, required: ['label', 'say', 'ending'] } } },
        required: ['who', 'question', 'options'],
      },
      end: s(300),
    },
    required: ['title', 'blurb', 'letter', 'places', 'people', 'steps', 'end'],
  };
}

// ---------------------------------------------------------------- the prompts
const PLACE_WORDS = {
  village: 'villages with farms and villagers who trade', mine: 'abandoned mine', camp: 'abandoned camp', stones: 'standing stones', tower: 'ruined watchtower',
  dock: 'fishing dock', lighthouse: 'lighthouse', wreck: 'shipwreck', geode: 'crystal geode', grove: 'giant toadstool grove', treasure: 'buried treasure',
  castle: 'hilltop castle', monastery: 'mountain monastery', watchpost: 'mountain watch post', hillfort: 'hill fort', icecave: 'ice cave', shrine: 'frozen shrine',
  museum: 'museum', temple: 'jungle temple or desert pyramid', witch: "witch's hut", spring: 'hot spring', hermit: "hermit's island", skyisle: 'floating sky island',
  falls: 'room behind a waterfall', wizard: "wizard's tower", city: 'buried city', caverns: 'mushroom caverns', greatlib: 'Great Library', emberhold: 'Emberhold fortress',
};
const ERA_WORDS = { frontier: 'classic timber villages', medieval: 'castles, walled towns, cathedrals', norse: 'Vikings: longhouses, longships', roman: 'Rome: forums, temples, aqueducts', egyptian: 'Egypt: pyramids, obelisks', samurai: 'Japan: castles, tea houses, blossom', aztec: 'stepped pyramids, lake cities', dynasty: 'China: pagodas, walled cities, canals', pirates: 'ports, forts, ships' };
const REALM_HINT = { forge: 'smiths, dwarven halls', ruined: 'empty: loot and danger' };
const WONDER_WORDS = { geyser: 'geysers', vent: 'hot vents', sinkhole: 'sinkholes', arch: 'stone arches', bridge: 'stone bridges', stack: 'sea stacks', falls: 'waterfalls', boulder: 'boulders', log: 'fallen logs' };
const LAND_LINES = {
  size: 'size 0.4-2.5 (how big lands are)', variety: 'variety 0.25-3 (how fast lands change)', ocean: 'ocean 0-2 (2 = islands)', mountains: 'mountains 0-2',
  rivers: 'rivers 0-2', lakes: 'lakes 0-3', trees: 'trees 0-2', plants: 'plants 0-2', caves: 'caves 0-2', ores: 'ores 0-3', volcanic: 'volcanic 0-3',
  wonders: 'wonders 0-3', underground: 'underground 0-2 (lush and crystal caves)',
};

// The parts a world can use, short: what the model needs to pick well, nothing more.
export function worldCatalog() {
  const creature = (k) => `${k}${MOBS[k]?.name && MOBS[k].name.toLowerCase() !== k ? ` (${MOBS[k].name}${SPAWNS.monsters[k] != null ? ', monster' : ''})` : SPAWNS.monsters[k] != null ? ' (monster)' : ''}`;
  return [
    'PARTS (use only these keys):',
    `land: ${Object.values(LAND_LINES).join('; ')}`,
    `land.biomes: ${BIOMES.map((b) => (b.name.toLowerCase() === b.key ? b.key : `${b.key} (${b.name})`)).join(', ')}`,
    'places: places, villages, structures (0-3)',
    `places.kinds (0-2; * = 0 or 1 only): ${PLACE_KINDS.map((k) => `${k}${BIG_PLACES.has(k) ? '*' : ''} (${PLACE_WORDS[k] || KIND_NAMES[k]})`).join(', ')}; village kinds* ${VILLAGE_VARIANTS.join(', ')}`,
    `places.wonders: ${WONDER_KINDS.map((k) => `${k} (${WONDER_WORDS[k] || k})`).join(', ')}`,
    `places.palette (house blocks): wall, post, floor, roof from ${BUILD_BLOCKS.filter((b) => !/^wool_(silver|charcoal|brown|orange|yellow|green|teal|purple|pink)$/.test(b)).join(', ')}; shape gable or flat`,
    `settlements: eras { era: weight } from ${ERAS.map((e) => `${e.key} (${ERA_WORDS[e.key] || e.name})`).join(', ')}; towns 0-3, cities 0-3, citySize 0.5-4 (3 huge, 4 colossal), walls 0-2, ports 0-2 (harbours, ships), crews friendly/hostile (pirates)`,
    `realms (towns in huge caverns deep under ground, homes cut into the walls): count 0-3, size 0.5-2, depth 0.5-2, hidden 0-1 (no way in from above), folk deep/eras/mixed or an era; kinds (0-3) ${REALM_KINDS.map((k) => `${k}${REALM_HINT[k] ? ` (${REALM_HINT[k]})` : ''}`).join(', ')}`,
    `creatures: hostile true/false, animals 0-3, monsters 0-3; spawns: ${SPAWNABLE.map(creature).join(', ')}`,
    `rules: mode survival/peaceful/creative, dayLength 0.25-4, startKit [[item, count]] from ${COMMON_ITEMS.filter((k) => !['journal', 'chronmap', 'sunstone', 'shard'].includes(k)).join(', ')}, keepInventory, goalHints, pets {digging, digMinutes 1-30}`,
    'theme: fog #rrggbb (the colour of the air), haze 0-1',
    `weather: climate ${CLIMATES.join('/')}, wind 0-3, frequency (0-3) of ${WEATHER_KEYS.join(', ')}; biomes { land: climate }`,
    `seasons: on true/false, length (days each, 7), fixed null or ${SEASONS.join('/')} (always that season), start, winterCrops 0-1`,
    `giants (really big builds): amount 0-3, scale 1 large/2 huge/3 colossal, kinds: ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join(', ')}`,
  ].join('\n');
}

export const WORLD_SYSTEM = `You design worlds for Cragmoor, a block game of exploring, digging, building, farming and village life. Turn the player's wish into a world recipe in JSON.

How to write it:
- Amounts: 0 none, 0.5 few, 1 normal, 2 more, 3 lots. Leave out what stays normal.
- Make the wish strong and clear: set the lands that fit to 2 or 3, and set lands, places and creatures that clash with it to 0.
- A theme needs more than biomes: pick its places, wonders, animals, house blocks (palette) and the colour of the air (fog).
- Invent everything: an original world name of 2 or 3 words, an intro of two vivid sentences spoken to the player ("You..."), and place-name halves that suit the theme (first halves like Frost, Gull, Ember; endings like holm, wick, ford), never names from books, films or other games.
- A people or age (Romans, Vikings, knights, pirates, pharaohs...) goes in settlements.eras; towns and cities when the wish has them.
- Dwarves, mines or folk living under ground: realms count 2-3, with their kinds.
- "No monsters", "cozy" or "peaceful" means hostile false. Creative only if asked.
- startKit: two to four things that suit the world.
- Weather and seasons only when the wish speaks of them ("always winter", "stormy coast", "no seasons").
- Giant, huge or colossal buildings (a giant castle, colossal statues, a great wall) go in giants, with scale 2 or 3. An enormous city: cities 1 or more and citySize 3 or 4.`;

// A worked example (original, not a built-in): its wish and the recipe a good answer is.
export const WORLD_EXAMPLE = {
  wish: 'Red canyons and dunes with a few lonely oasis towns of pyramid builders, and no monsters.',
  recipe: {
    name: 'Rustwater Reach', about: 'Red canyons and dunes, a few oasis towns, and quiet nights.',
    world: { name: 'Rustwater Reach', intro: 'You step down from the caravan into red dust and the smell of rain that never comes. Somewhere past the canyons, a spring keeps a town alive.' },
    land: { rivers: 0.4, lakes: 2.5, trees: 0.3, biomes: { badlands: 3, desert: 3, dunes: 2, savanna: 1, forest: 0, taiga: 0, snowy: 0, tundra: 0, icespikes: 0, glacier: 0, swamp: 0, jungle: 0 } },
    places: { places: 1, villages: 0.5, kinds: { temple: 2, spring: 0, icecave: 0, shrine: 0, lighthouse: 0, 'village:snowy': 0, 'village:fishing': 0 }, wonders: { arch: 3, sinkhole: 2, boulder: 0 },
      names: { first: ['Rust', 'Ochre', 'Dust', 'Ember', 'Sun', 'Kiln'], second: ['water', 'well', 'rock', 'gulch', 'reach', 'mesa'] }, palette: { wall: 'sandstone', roof: 'acaciaplanks', shape: 'flat' } },
    settlements: { eras: { egyptian: 1 }, towns: 1 },
    creatures: { hostile: false, spawns: { goat: 2, horse: 2, sheep: 0.3, frog: 0 } },
    rules: { mode: 'survival', startKit: [['bread', 3], ['torch', 4], ['iron_pick', 1]] },
    theme: { fog: '#e8b98a', haze: 0.25 },
    weather: { climate: 'dry', wind: 1.5, frequency: { sandstorm: 2, rain: 0.3 } },
  },
};

// A second, different one, so the model doesn't copy the first's shape (and sees Creative, and a long day).
export const WORLD_EXAMPLE2 = {
  wish: 'A dreamy blossom forest full of wizard towers and floating islands, long days, creative mode.',
  recipe: {
    name: 'Petalwick Hollow', about: 'Blossom woods under floating islands, wizards in every glade.',
    world: { name: 'Petalwick Hollow', intro: 'You wake under a pink canopy with petals still falling on your coat. High above the trees, islands of rock drift like slow clouds.' },
    land: { mountains: 0.6, plants: 2, underground: 1.5, biomes: { blossom: 3, flowers: 3, birch: 2, meadow: 2, desert: 0, badlands: 0, dunes: 0, glacier: 0, icespikes: 0, saltflats: 0, basalt: 0 } },
    places: { places: 1.5, villages: 1, kinds: { wizard: 2, skyisle: 2, grove: 2, falls: 2, witch: 0, wreck: 0, 'village:blossom': 1 }, wonders: { falls: 3, log: 2 },
      names: { first: ['Petal', 'Willow', 'Lumen', 'Dew', 'Bloom', 'Wisp'], second: ['wick', 'glade', 'hollow', 'dell', 'mere', 'bower'] }, palette: { wall: 'cherryplanks', post: 'cherrylog', roof: 'birchplanks' } },
    realms: { count: 0.5, kinds: { crystal: 2, mushroom: 2, forge: 0, ruined: 0 } },
    creatures: { hostile: true, monsters: 0.5, spawns: { cat: 2, fox: 2, hopper: 2, spitter: 0 } },
    rules: { mode: 'creative', dayLength: 2, startKit: [['lantern', 2], ['honey', 2]] },
    theme: { fog: '#f2d4e6', haze: 0.35 },
    weather: { climate: 'calm', wind: 0.5 },
    seasons: { fixed: 'spring' },
  },
};

const clip = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Pass 1's messages: the rules and parts, the example as a turn before, then the wish.
export function worldMessages(wish) {
  const sch = worldSchema();
  return [
    { role: 'system', content: `${WORLD_SYSTEM}\n\n${worldCatalog()}` },
    ...[WORLD_EXAMPLE, WORLD_EXAMPLE2].flatMap((ex) => [{ role: 'user', content: `Wish: ${ex.wish}` }, { role: 'assistant', content: JSON.stringify(orderLike(sch, ex.recipe)) }]),
    { role: 'user', content: `Wish: ${clip(wish, 500)}` },
  ];
}

export const STORY_SYSTEM = `You write short quests for Cragmoor, a block game of exploring and village life. Write one small story for the world below, as JSON.

How to write it:
- places: 2 to 4, each an id you make up and a kind from the list. "home" is the cottage where the player starts.
- people: 2 or 3 with original names, each at one of your places (by its id).
- letter: a short note the player finds at the start, from one of the people, that sets the story going.
- steps: 5 to 8, in order. Each step is one of:
  talk: talk to a person (who = their id); say = what they say.
  visit: go to a place (place = its id); arrive = what you find there.
  bring: bring items to a person: item, count (1-8), need = what they say until you have them, say = their thanks.
  read: a book or note you find: its title and text.
  Every step has journal (what to do next, in the player's words: "I should...") and learned (what you found out).
- choice (optional): near the end, one person asks the player to decide; 2 or 3 options, each with what they say and how the story ends.
- end: one or two sentences.
- Keep it kind and original: no names from books, films or other games. Use only ids you made in places and people.`;

const STORY_KIND_WORDS = { home: 'cottage where you start', 'village:fishing': 'fishing village', 'village:snowy': 'snowy village', library: 'village library' };
export function storyCatalog() {
  const word = (k) => STORY_KIND_WORDS[k] || PLACE_WORDS[k] || (k.startsWith('village:') ? `${VILLAGE_KINDS[k.slice(8)] || k}`.toLowerCase() : KIND_NAMES[k] || k);
  return [
    `PLACE KINDS: ${STORY_KINDS.map((k) => `${k} (${word(k)})`).join(', ')}`,
    `ITEMS to bring: ${BRING_ITEMS.join(', ')}`,
  ].join('\n');
}

// A worked example story (original), for pass 2's prompt.
export const STORY_EXAMPLE = {
  world: 'The Hollow Fells: misty hills, a market village and old standing stones.',
  wish: 'a gentle mystery about a missing bell',
  story: {
    title: 'The Silent Bell', blurb: 'The village bell has vanished, and the fair is in three days.',
    letter: 'Neighbour, the bell is gone from the green and nobody saw a thing. Come and find me at the forge. - Tamsin',
    places: [{ id: 'home', kind: 'home' }, { id: 'green', kind: 'village' }, { id: 'ring', kind: 'stones' }],
    people: [{ id: 'tamsin', name: 'Tamsin Reed', title: 'Smith', place: 'green' }, { id: 'oswin', name: 'Oswin Hale', title: 'Shepherd', place: 'ring' }],
    steps: [
      { type: 'talk', who: 'tamsin', say: ['The bell hung there last night. This morning, just the rope.', 'Oswin keeps his flock by the old stones. He sees everything that moves.'], journal: 'I should talk to Tamsin at the forge.', learned: 'The bell vanished overnight. The shepherd Oswin may have seen something.' },
      { type: 'visit', place: 'ring', arrive: ['Deep cart tracks run between the stones and into the mist.'], journal: 'I should find the standing stones where Oswin keeps his sheep.', learned: 'A heavy cart passed the stones in the night.' },
      { type: 'talk', who: 'oswin', say: ['A cart, aye. Two lads, laughing. They wanted the bell for their own fair over the hill.'], journal: 'I should ask Oswin about the cart.', learned: 'Two lads took the bell for a fair of their own.' },
      { type: 'read', title: 'A Scrap of Paper', text: 'Bell back by the full moon, we swear. Just wanted one good ring at our own fair. Sorry.', journal: 'There was a scrap of paper caught on the stones. I should read it.', learned: 'The lads meant to bring the bell back.' },
      { type: 'bring', who: 'tamsin', item: 'iron', count: 3, need: 'Three iron and I can mend the bracket they broke.', say: ['That will hold it for a hundred years.'], journal: 'Tamsin needs 3 iron to mend the bell bracket.', learned: 'The bracket is mended, ready for the bell.' },
    ],
    choice: { who: 'tamsin', question: 'What should happen to the lads?', options: [
      { label: 'Let them ring it at their fair', say: 'One good ring. Then home it comes.', ending: 'Two fairs rang the same bell that summer, and the lads carried it home themselves.' },
      { label: 'Bring the bell straight back', say: 'Right. Our fair, our bell.', ending: 'The bell rang over the green on fair day, loud enough to hear over the hill.' },
    ] },
    end: 'The bell is home, and the green is loud again.',
  },
};

// The world pass 1 wrote, in a few lines, so the story fits it.
function worldBrief(r) {
  const top = (o, n) => Object.entries(o || {}).filter(([, w]) => w >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const lands = top(r.land?.biomes, 4).map((k) => BIOMES.find((b) => b.key === k)?.name || k);
  const kinds = top(r.places?.kinds, 5).map((k) => (k.startsWith('village:') ? `${VILLAGE_KINDS[k.slice(8)] || k}` : PLACE_WORDS[k] || k));
  return `${clip(r.world?.name || r.name, 40)}: ${clip(r.about || '', 120)}${lands.length ? ` Lands: ${lands.join(', ')}.` : ''}${kinds.length ? ` Many: ${kinds.join(', ')}.` : ''}${r.creatures?.hostile === false ? ' No monsters.' : ''}`;
}
// Pass 2's messages: the rules and parts, the example, then this world and the wish.
export function storyMessages(wish, recipe) {
  const ex = orderLike(storySchema(), STORY_EXAMPLE.story);
  return [
    { role: 'system', content: `${STORY_SYSTEM}\n\n${storyCatalog()}` },
    { role: 'user', content: `World: ${STORY_EXAMPLE.world}\nWish: ${STORY_EXAMPLE.wish}` },
    { role: 'assistant', content: JSON.stringify(ex) },
    { role: 'user', content: `World: ${worldBrief(recipe || {})}\nWish: ${clip(wish, 500)}` },
  ];
}
// A prompt's size, roughly (recipe.js roughTokens), with a few tokens per message for the chat template.
export const promptTokens = (messages) => messages.reduce((n, m) => n + roughTokens(m.content) + 6, 0);

const THEMES = new Set(['frozen', 'volcanic', 'cozy', 'lantern', 'roman', 'norse', 'pirates', 'dynasty', 'egyptian', 'aztec', 'samurai', 'medieval', 'ages', 'deep']);
// The words in a description that ask for a story.
export const wantsStory = (text) => /\b(story|stories|quest|quests|mystery|mysteries|tale|legend|adventure|plot|saga|ghost|haunt\w*|missing|lost|curse\w*|rescue|treasure hunt|who ?dunn?it)\b/i.test(String(text || ''));

// ---------------------------------------------------------------- the story draft to a story
const slug = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16);
const squash = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const lineList = (v, n = 4) => (Array.isArray(v) ? v : v != null ? [v] : []).map((x) => clip(x, 400)).filter(Boolean).slice(0, n);
const PART = ['one', 'two', 'three'];

// The story pass 2 wrote (storySchema's shape, or near it) into the stories/ format (stories/README.md),
// ready for repairRecipe: ids made to match, a step's missing person or place taken as the nearest one,
// books for read steps given by the step before, the choice as a choose step with an ending per option.
export function draftToStory(d0) {
  const d = isObj(d0) ? d0 : {};
  // places, by id; 'home' is the cottage
  const places = {}, placeKinds = {};
  for (const p of (Array.isArray(d.places) ? d.places : []).filter(isObj).slice(0, 6)) {
    let id = slug(p.id || p.kind) || `place${Object.keys(places).length + 1}`;
    while (places[id]) id += '_';
    const kind = String(p.kind || '').toLowerCase().trim();
    placeKinds[id] = kind;
    places[id] = kind === 'home' || kind === 'cottage' ? { home: true }
      : { kinds: [kind], then: kind.startsWith('village') || kind === 'library' ? ['village'] : ['village:plain', 'village'] };
  }
  if (!Object.values(places).some((p) => p.home)) places.home = { home: true };
  const placeIds = Object.keys(places);
  const placeOf = (v, fallback = null) => {
    const s = slug(v);
    if (places[s]) return s;
    const q = squash(v);
    return placeIds.find((id) => q && (squash(id).includes(q) || q.includes(squash(id)))) || placeIds.find((id) => q && placeKinds[id] && q.includes(squash(placeKinds[id]))) || fallback;
  };
  // people
  const characters = {}, names = {};
  for (const [i, p] of (Array.isArray(d.people) ? d.people : []).filter(isObj).slice(0, 4).entries()) {
    let id = slug(p.id || p.name) || `person${i + 1}`;
    while (characters[id]) id += '_';
    const at = placeOf(p.place, placeIds.find((x) => !places[x].home) || 'home');
    characters[id] = { name: clip(p.name, 40) || `Stranger ${i + 1}`, title: clip(p.title, 60), at, color: (i * 4 + 2) % 12 };
    names[id] = squash(p.name);
  }
  if (!Object.keys(characters).length) characters.keeper = { name: 'The Keeper', title: '', at: 'home', color: 2 };
  const people = Object.keys(characters);
  const whoOf = (v) => {
    const s = slug(v), q = squash(v);
    if (characters[s]) return s;
    return people.find((id) => q && (names[id].includes(q) || q.includes(squash(id)) || squash(characters[id].name.split(' ')[0]) === q)) || people[0];
  };
  const out = { title: clip(d.title, 60) || 'A Story', blurb: clip(d.blurb, 160), books: [], places, characters, chapters: [], end: clip(d.end, 600) || undefined };
  let bookN = 1;
  if (clip(d.letter, 10)) {
    const from = characters[people[0]];
    out.books.push({ n: bookN++, id: 'letter', title: 'A Letter', author: from.name, pages: [clip(d.letter, 1200)] });
    out.start = { letter: 'letter' };
  }
  // the steps, in order
  const steps = [];
  for (const s0 of (Array.isArray(d.steps) ? d.steps : []).filter(isObj).slice(0, 10)) {
    const type = String(s0.type || '').toLowerCase();
    const st = { type, journal: clip(s0.journal, 600), learned: clip(s0.learned, 600) };
    if (type === 'talk') Object.assign(st, { who: whoOf(s0.who), say: lineList(s0.say, 4) });
    else if (type === 'visit') Object.assign(st, { place: placeOf(s0.place, placeIds.find((x) => !places[x].home) || placeIds[0]), arrive: lineList(s0.arrive, 3) });
    else if (type === 'bring') {
      const n = Math.max(1, Math.min(16, Math.round(Number(s0.count) || 1)));
      Object.assign(st, { who: whoOf(s0.who), items: [[String(s0.item || 'bread'), n]], need: lineList(s0.need, 2), say: lineList(s0.say, 3) });
    } else if (type === 'read') {
      const id = `book${bookN}`;
      out.books.push({ n: bookN++, id, title: clip(s0.title, 60) || 'A Note', pages: [clip(s0.text, 1200) || '…'] });
      Object.assign(st, { book: id });
    } else continue;      // anything else isn't a step a data story can run
    for (const k of Object.keys(st)) if (st[k] === '' || (Array.isArray(st[k]) && !st[k].length)) delete st[k];
    steps.push(st);
  }
  // a book to read comes from the step before (the first step's goes in the bag at the start, with the letter)
  steps.forEach((st, i) => {
    if (st.type !== 'read') return;
    if (i > 0) (steps[i - 1].give ||= []).push([`book:${st.book}`, 1]);
    else if (!out.start) out.start = { letter: st.book };
    else (out.startKit ||= []).push([`book:${st.book}`, 1]);
  });
  // the first step gives the journal and the map, with every place inked on it
  if (steps.length) {
    steps[0].give = [['journal', 1], ['chronmap', 1], ...(steps[0].give || [])];
    const ink = placeIds.filter((id) => !places[id].home);
    if (ink.length) steps[0].ink = ink;
  }
  // the choice: a choose step at the end, an ending for each option
  const ch = isObj(d.choice) ? d.choice : null;
  const opts = (Array.isArray(ch?.options) ? ch.options : []).filter(isObj).slice(0, 3);
  if (opts.length >= 2) {
    const who = whoOf(ch.who), q = clip(ch.question, 60) || 'A choice';
    const options = {};
    opts.forEach((o, i) => {
      const label = clip(o.label, 60) || `Option ${i + 1}`;
      options[`o${i + 1}`] = { who, label, say: lineList(o.say, 3), done: label.replace(/^\w/, (c) => c.toLowerCase()).slice(0, 120), learned: `I chose: ${label.replace(/^\w/, (c) => c.toLowerCase())}.` };
    });
    steps.push({ type: 'choose', choice: 'choice', title: q, journal: `${characters[who].name} asks: ${clip(ch.question, 300)} I should decide.`, options });
    out.endings = opts.map((o, i) => ({ requires: { choice: `o${i + 1}` }, text: clip(o.ending, 600) })).filter((e) => e.text);
  }
  // chapters of up to four steps
  const per = steps.length > 8 ? 4 : steps.length > 4 ? Math.ceil(steps.length / 2) : 4;
  for (let i = 0, c = 0; i < steps.length; i += per, c++) {
    const cid = `c${c + 1}`;
    out.chapters.push({ id: cid, title: c === 0 ? out.title : `Part ${PART[c] || c + 1}`, steps: steps.slice(i, i + per).map((st, j) => ({ id: `${cid}.s${i + j + 1}`, ...st })) });
  }
  if (!out.end) delete out.end;
  return out;
}

// The recipe from the two passes: the world, its story (or none), repaired. { recipe, notes }.
export function makeRecipe(world, draft = null) {
  const w = isObj(world) ? copy(world) : {};
  delete w.story;
  let extraKit = [];
  if (draft) {
    const story = draftToStory(draft);
    extraKit = story.startKit || [];
    delete story.startKit;
    w.story = story;
  } else w.story = 'none';
  if (extraKit.length) { w.rules = isObj(w.rules) ? w.rules : {}; w.rules.startKit = [...(Array.isArray(w.rules.startKit) ? w.rules.startKit : []), ...extraKit]; }
  w.format = 1;
  return repairRecipe(w);
}

// ---------------------------------------------------------------- without the model: the closest built-in recipe
// Words that point at each built-in recipe (besides the words of its own name, about and intro).
const MATCH_WORDS = {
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
const words = (t) => String(t || '').toLowerCase().match(/[a-z]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) || [];
const stem = (w) => w.replace(/(ies|es|s|y)$/, '');

// The built-in recipe nearest a description, by its words: { key, recipe, score, notes }; plain wishes in the
// words ("no monsters", "peaceful", "creative", "no story") are applied on top (notes say which).
export function closestRecipe(text) {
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
  const recipe = builtinRecipe(best.key);
  const notes = [];
  const t = String(text || '').toLowerCase();
  if (/\b(no|without) (monsters|enemies|mobs)\b|\bpeaceful\b|\bsafe\b/.test(t) && recipe.creatures.hostile !== false) { recipe.creatures.hostile = false; notes.push('No monsters, as you asked.'); }
  if (/\bcreative\b/.test(t) && recipe.rules.mode !== 'creative') { recipe.rules.mode = 'creative'; notes.push('Creative mode, as you asked.'); }
  else if (/\bpeaceful\b/.test(t) && recipe.rules.mode === 'survival') { recipe.rules.mode = 'peaceful'; notes.push('Peaceful mode, as you asked.'); }
  if (/\b(no|without) (story|quest)\b|\bfree play\b/.test(t) && recipe.story !== 'none') { recipe.story = 'none'; notes.push('No story, as you asked.'); }
  // the weather and the seasons, in plain words
  const ever = t.match(/\b(?:always|endless|eternal|forever|everlasting|never-ending) (winter|summer|spring|autumn|fall)\b/);
  if (ever) { recipe.seasons = { ...recipe.seasons, fixed: ever[1] === 'fall' ? 'autumn' : ever[1] }; notes.push(`Always ${recipe.seasons.fixed}, as you asked.`); }
  else if (/\bno seasons\b|\bwithout seasons\b/.test(t)) { recipe.seasons = { ...recipe.seasons, on: false }; notes.push('No seasons, as you asked.'); }
  if (/\b(always sunny|no rain|sunny|dry weather)\b/.test(t)) { recipe.weather = { ...recipe.weather, frequency: { ...recipe.weather?.frequency, clear: 2.5, rain: 0.2, storm: 0.2 } }; notes.push('Mostly sunny, as you asked.'); }
  else if (/\b(stormy|storms|thunderstorms?|rainy|lots of rain)\b/.test(t)) { recipe.weather = { ...recipe.weather, frequency: { ...recipe.weather?.frequency, rain: 2, storm: 2 } }; notes.push('Plenty of rain and storms, as you asked.'); }
  if (/\b(windy|gales?|blustery)\b/.test(t)) { recipe.weather = { ...recipe.weather, wind: 2.5 }; notes.push('Windy, as you asked.'); }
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

// ---------------------------------------------------------------- a recipe in a few plain lines (the summary page)
const amount = (v) => (v <= 0 ? 'no' : v < 0.75 ? 'few' : v < 1.4 ? null : v < 2.2 ? 'more' : 'lots of');
const LAND_NOUN = { ocean: 'sea', mountains: 'mountains', rivers: 'rivers', lakes: 'lakes', trees: 'trees', plants: 'plants', caves: 'caves', ores: 'ore', volcanic: 'volcanoes', wonders: 'wonders', underground: 'deep caves' };
const placeName = (k) => { const n = (k.startsWith('village:') ? VILLAGE_KINDS[k.slice(8)] : KIND_NAMES[k]) || k; return (/s$/.test(n) ? n : `${n}s`).toLowerCase(); };
export function summarize(r) {
  const land = [];
  if (r.land.size <= 0.7) land.push('compact'); else if (r.land.size >= 1.5) land.push('vast');
  for (const [k, noun] of Object.entries(LAND_NOUN)) { const a = amount(r.land[k] ?? 1); if (a) land.push(`${a} ${noun}`); }
  const lands = Object.entries(r.land.biomes || {}).filter(([, w]) => w >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => BIOMES.find((b) => b.key === k)?.name || k);
  const off = Object.values(r.land.biomes || {}).filter((w) => w === 0).length;
  const p = r.places, places = [];
  const va = amount(p.villages), pa = amount(p.places);
  const st = r.settlements || {}, eraNames = Object.keys(st.eras || {}).map((k) => ERA[k]?.name).filter(Boolean);
  places.push(`${va ? `${va} ` : ''}${eraNames.length ? `${eraNames.slice(0, 3).join(', ')} ` : ''}villages`);
  if (st.towns > 0) places.push(`${amount(st.towns) || 'some'} towns`);
  if (st.cities > 0) places.push(`${amount(st.cities) || 'some'} ${st.citySize >= 3.5 ? 'colossal ' : st.citySize >= 2.5 ? 'huge ' : ''}cities`);
  if (pa) places.push(`${pa} places`);
  const more = Object.entries(p.kinds || {}).filter(([k, w]) => w >= 1.5 && !BIG_PLACES.has(k)).map(([k]) => placeName(k)).slice(0, 4);
  const wonders = Object.entries(p.wonders || {}).filter(([, w]) => w >= 2).map(([k]) => WONDER_WORDS[k] || k).slice(0, 3);
  const c = r.creatures, life = [];
  life.push(c.hostile === false ? 'no monsters' : amount(c.monsters) ? `${amount(c.monsters)} monsters` : 'monsters at night');
  const many = Object.entries(c.spawns || {}).filter(([, w]) => w >= 1.5).map(([k]) => (MOBS[k]?.name || k).toLowerCase()).slice(0, 3);
  if (many.length) life.push(`more ${many.join(', ')}`);
  life.push(r.rules.mode);
  if (r.rules.dayLength !== 1) life.push(r.rules.dayLength > 1 ? 'long days' : 'short days');
  if (r.rules.keepInventory) life.push('keep your things');
  const we = r.weather || {}, se = r.seasons || {};
  if (we.climate && we.climate !== 'normal') life.push(`${we.climate} weather`);
  if (we.wind >= 2) life.push('windy'); else if (we.wind <= 0.3) life.push('still air');
  if (se.on === false) life.push('no seasons'); else if (se.fixed) life.push(`always ${se.fixed}`);
  const story = typeof r.story === 'object' ? `${r.story.title} · ${storySteps(r)} steps${r.story.endings?.length ? ` · ${r.story.endings.length} endings` : ''}`
    : r.story === 'none' ? 'None (free play)' : r.story === 'moor' ? 'The Moor Chronicle' : String(r.story);
  return {
    land: `${lands.length ? lands.join(', ') : 'Every kind of land'}${off ? ` (${off} kinds off)` : ''}${land.length ? `; ${land.join(', ')}` : ''}`,
    places: `${places.join(', ')}${more.length ? `; more ${more.join(', ')}` : ''}${wonders.length ? `; ${wonders.join(', ')}` : ''}${giantsLine(r) ? `; ${giantsLine(r)}` : ''}`,
    life: life.join(', '),
    story,
  };
}
export const storySteps = (r) => (typeof r?.story === 'object' ? r.story.chapters.reduce((n, c) => n + c.steps.length, 0) : 0);

// ---------------------------------------------------------------- the whole thing, with the model
// Writes a world from a description with helper (k.helper): pass 1, then pass 2 if story. onStep({ pass,
// of, phase, progress, tokens, text }) follows along. Resolves to { recipe, notes, storyNote }; rejects
// like helper.generate (AbortError, HelperUnavailable, HelperJSONError: pass 1's answer unreadable).
export async function makeWorld(helper, { text, story = wantsStory(text), signal = null, onStep = null } = {}) {
  const of = story ? 2 : 1;
  const world = await helper.generate({
    messages: worldMessages(text), schema: worldSchema(), maxTokens: WORLD_TOKENS, temperature: 0.8, signal,
    onProgress: (p) => onStep?.({ pass: 1, of, ...p }),
  });
  let draft = null, storyNote = '';
  if (story) {
    try {
      draft = await helper.generate({
        messages: storyMessages(text, repairRecipe({ ...(isObj(world) ? world : {}), story: 'none' }).recipe), schema: storySchema(), maxTokens: STORY_TOKENS, temperature: 0.8, signal,
        onProgress: (p) => onStep?.({ pass: 2, of, ...p }),
      });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      storyNote = e?.name === 'HelperJSONError' ? 'The story came out garbled, so this world has none: Try again for another.' : `The story couldn’t be written (${e?.message || e}), so this world has none.`;
    }
  }
  const out = makeRecipe(world, draft);
  if (story && draft && typeof out.recipe.story !== 'object') storyNote = 'The story had nothing the game could use, so this world has none: Try again for another.';
  return { ...out, storyNote };
}

// ---------------------------------------------------------------- really big things (gen/giants.js) in plain words
const SCALE_OF = { big: 1, large: 1, great: 1, grand: 1, tall: 1, huge: 2, giant: 2, enormous: 2, massive: 2, gigantic: 2, towering: 2, vast: 2, colossal: 3, titanic: 3, mega: 3, immense: 3, monumental: 3, epic: 3 };
const plural = (n) => { const l = n.toLowerCase(); return /s$/.test(l) ? l : /y$/.test(l) ? `${l.slice(0, -1)}ies` : `${l}s`; };
// The giants in a recipe, in a few words: "huge citadels and statues", or ''.
export function giantsLine(r) {
  const g = r?.giants;
  if (!(g?.amount > 0)) return '';
  const ks = Object.entries(g.kinds || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (!ks.length) return '';
  const names = ks.length >= GIANT_KINDS.length ? ['giant builds of every kind'] : ks.slice(0, 4).map((k) => GIANT_NAMES[k].toLowerCase());
  return `${amount(g.amount) ? `${amount(g.amount)} ` : ''}${(SCALE_WORDS[g.scale] || 'Huge').toLowerCase()} ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}`;
}
// Size words before a building ("a colossal castle", "giant statues", "an enormous city") into the recipe:
// giants by kind and scale, and cities' size. Notes say what was done.
export function bigWishes(recipe, t, notes = []) {
  const ws = String(t || '').toLowerCase().replace(/mega-/g, 'mega ').match(/[a-z]+/g) || [];
  const kinds = {};
  let scale = 0, city = 0;
  ws.forEach((w, i) => {
    const sc = SCALE_OF[w];
    if (!sc) return;
    for (let j = i + 1; j <= i + 3 && j < ws.length; j++) {
      const n = ws[j];
      if (/^(city|cities|metropolis|capital|capitals|towns?)$/.test(n)) { city = Math.max(city, sc); return; }
      const k = giantKey(n);
      if (k) { kinds[k] = 1; scale = Math.max(scale, sc); return; }
    }
  });
  if (/\bmetropol(is|ises)\b|\bmegacit(y|ies)\b/.test(t)) city = Math.max(city, 3);
  if (Object.keys(kinds).length) {
    const g = recipe.giants = { ...copy(DEFAULT_RECIPE.giants), ...(recipe.giants || {}) };
    g.kinds = { ...(g.kinds || {}), ...kinds };
    g.amount = Math.max(g.amount || 0, 1);
    g.scale = Math.max(scale, Math.min(g.scale || 0, 3)) || 2;
    if (/\b(lots of|many|everywhere|dozens)\b/.test(t)) g.amount = 2;
    notes.push(`${SCALE_WORDS[g.scale]} ${Object.keys(kinds).map((k) => plural(GIANT_NAMES[k])).join(', ')}, as you asked.`);
  }
  if (city) {
    const st = recipe.settlements = { ...(recipe.settlements || {}) };
    st.citySize = Math.max(st.citySize || 1, city >= 3 ? 4 : city === 2 ? 3 : 2);
    if (/cit|metropol|capital/.test(t)) st.cities = Math.max(st.cities || 0, 1.2);
    st.towns = Math.max(st.towns || 0, 1);
    notes.push(`${st.citySize >= 4 ? 'Colossal' : st.citySize >= 3 ? 'Huge' : 'Big'} cities, as you asked.`);
  }
  return recipe;
}

// ---------------------------------------------------------------- changing a world that's already written
// The parts of a recipe that differ from the default, for a prompt: what the world is, short (no story, no seed).
export function recipeBrief(r) {
  const diff = (a, d) => {
    if (!isObj(a)) return JSON.stringify(a) === JSON.stringify(d) ? undefined : a;
    const out = {};
    for (const [k, v] of Object.entries(a)) { const x = diff(v, isObj(d) ? d[k] : undefined); if (x !== undefined && !(isObj(x) && !Object.keys(x).length)) out[k] = x; }
    return out;
  };
  const r2 = copy(r || {});
  delete r2.story; delete r2.format;
  if (r2.world) delete r2.world.seed;
  const out = diff(r2, DEFAULT_RECIPE);
  for (const k of ['name', 'about']) if (r2[k]) out[k] = r2[k];
  return orderLike(worldSchema(), out);
}
// Messages to change a world: the rules and parts, one example, the world as it is, and the change.
export function reviseMessages(recipe, request) {
  const sch = worldSchema();
  return [
    { role: 'system', content: `${WORLD_SYSTEM}\n- When asked to change a world: write the whole world again with the change made, keeping everything else (its name too, unless asked).\n\n${worldCatalog()}` },
    { role: 'user', content: `Wish: ${WORLD_EXAMPLE.wish}` }, { role: 'assistant', content: JSON.stringify(orderLike(sch, WORLD_EXAMPLE.recipe)) },
    { role: 'user', content: `The world now: ${JSON.stringify(recipeBrief(recipe))}\nChange: ${clip(request, 400)}` },
  ];
}
// Changes a written world with the model: { recipe, notes } (the story is kept as it was). Rejects like
// helper.generate.
export async function reviseWorld(helper, recipe, request, { signal = null, onStep = null } = {}) {
  const world = await helper.generate({
    messages: reviseMessages(recipe, request), schema: worldSchema(), maxTokens: WORLD_TOKENS, temperature: 0.6, signal,
    onProgress: (p) => onStep?.({ pass: 1, of: 1, ...p }),
  });
  const w = isObj(world) ? copy(world) : {};
  w.story = recipe.story;
  if (recipe.world?.seed != null) w.world = { ...(isObj(w.world) ? w.world : {}), seed: recipe.world.seed };
  const out = repairRecipe({ ...w, format: 1 });
  // the plain words always count, whatever the model made of them
  const notes = [];
  bigWishes(out.recipe, String(request).toLowerCase(), notes);
  return notes.length ? { recipe: repairRecipe(out.recipe).recipe, notes: [...out.notes, ...notes] } : out;
}

// Without the model: a change in plain words, made to the recipe as far as the words go. { recipe, notes, changed }.
const MORE = /^(more|lots|plenty|add|extra|many|loads)$/, LESS = /^(less|fewer|smaller)$/, NONE = /^(no|without|remove|drop)$/;
export function tweakRecipe(recipe0, text) {
  const r = copy(recipe0), t = String(text || '').toLowerCase(), notes = [];
  const ws = t.match(/[a-z]+/g) || [];
  const set = (obj, k, v, what) => { obj[k] = v; notes.push(what); };
  // more / less / no + a thing the recipe weighs
  ws.forEach((w, i) => {
    const how = MORE.test(w) ? 'more' : LESS.test(w) ? 'less' : NONE.test(w) ? 'none' : null;
    if (!how) return;
    for (let j = i + 1; j <= i + 2 && j < ws.length; j++) {
      const nn = ws[j], n = nn.replace(/ves$/, 'f').replace(/ies$/, 'y').replace(/(ches|shes|xes)$/, (m) => m.slice(0, -2)).replace(/s$/, '');
      const val = (old, top = 3) => (how === 'none' ? 0 : how === 'more' ? Math.min(top, Math.max(2, (old ?? 1) + 1)) : Math.max(0.2, (old ?? 1) / 2));
      const say = (name) => `${how === 'none' ? 'No' : how === 'more' ? 'More' : 'Fewer'} ${name}.`;
      const biome = BIOMES.filter((b) => [b.key, b.name.toLowerCase()].some((x) => x === n || x === nn || x.startsWith(n)) || (n === 'snow' && /snow|tundra|ice|glacier/.test(b.key)) || (n === 'sand' && /desert|dunes/.test(b.key)));
      if (biome.length) { for (const b of biome) r.land.biomes[b.key] = val(r.land.biomes[b.key]); notes.push(say(biome.map((b) => b.name.toLowerCase()).join(', '))); return; }
      const landKey = { mountain: 'mountains', river: 'rivers', lake: 'lakes', tree: 'trees', forest: 'trees', plant: 'plants', flower: 'plants', cave: 'caves', ore: 'ores', volcano: 'volcanic', wonder: 'wonders', sea: 'ocean', ocean: 'ocean', water: 'ocean', island: 'ocean' }[n];
      if (landKey) return set(r.land, landKey, val(r.land[landKey], landKey === 'lakes' || landKey === 'ores' || landKey === 'volcanic' || landKey === 'wonders' ? 3 : 2), say(nn));
      if (n === 'monster' || n === 'enemy') { if (how === 'none') { r.creatures.hostile = false; notes.push('No monsters.'); } else { r.creatures.hostile = true; r.creatures.monsters = val(r.creatures.monsters); notes.push(say('monsters')); } return; }
      if (n === 'animal') return set(r.creatures, 'animals', val(r.creatures.animals), say('animals'));
      if (n === 'realm' || n === 'dwarf' || n === 'dwarve' || n === 'underground' || n === 'cavern') { r.realms = { ...copy(DEFAULT_RECIPE.realms), ...r.realms }; return set(r.realms, 'count', val(r.realms.count), say('deep realms')); }
      if (n === 'village') return set(r.places, 'villages', val(r.places.villages), say('villages'));
      if (n === 'town') return set(r.settlements, 'towns', val(r.settlements.towns), say('towns'));
      if (n === 'city' || nn === 'cities') return set(r.settlements, 'cities', val(r.settlements.cities), say('cities'));
      if (n === 'place') return set(r.places, 'places', val(r.places.places), say('places'));
      const mob = Object.keys(r.creatures.spawns || {}).concat(SPAWNABLE).find((k) => k === n || (MOBS[k]?.name || '').toLowerCase() === n);
      if (mob) { r.creatures.spawns = { ...r.creatures.spawns, [mob]: val(r.creatures.spawns?.[mob]) }; notes.push(say(`${(MOBS[mob]?.name || mob).toLowerCase()}s`)); return; }
      const gk = giantKey(n) || giantKey(nn);
      if (gk && (r.giants?.kinds?.[gk] || how === 'more')) {
        const g = r.giants = { ...copy(DEFAULT_RECIPE.giants), ...r.giants };
        g.kinds = { ...g.kinds, [gk]: val(g.kinds[gk]) };
        if (how === 'more') g.amount = Math.max(1, g.amount);
        notes.push(say(plural(GIANT_NAMES[gk])));
        return;
      }
      const kind = PLACE_KINDS.find((k) => k === n || (KIND_NAMES[k] || '').toLowerCase().startsWith(n));
      if (kind) { r.places.kinds = { ...r.places.kinds, [kind]: val(r.places.kinds?.[kind], BIG_PLACES.has(kind) ? 1 : 2) }; notes.push(say(placeName(kind))); return; }
    }
  });
  // bigger / smaller things
  const bigger = t.match(/\b(bigger|larger|taller|grander)\s+(\w+)/);
  if (bigger) {
    const gk = giantKey(bigger[2]);
    if (/^(city|cities|towns?)$/.test(bigger[2])) set(r.settlements, 'citySize', Math.min(4, (r.settlements.citySize || 1) + 1), 'Bigger cities.');
    else if (/^(realms?|caverns?|caves?)$/.test(bigger[2])) { r.realms = { ...copy(DEFAULT_RECIPE.realms), ...r.realms }; set(r.realms, 'size', Math.min(2, (r.realms.size || 1) + 0.5), 'Bigger deep realms.'); }
    else if (gk || /^(castles?|builds?|buildings?|structures?|things?)$/.test(bigger[2])) {
      const g = r.giants = { ...copy(DEFAULT_RECIPE.giants), ...r.giants };
      if (gk) g.kinds = { ...g.kinds, [gk]: Math.max(1, g.kinds[gk] || 0) };
      if (!Object.keys(g.kinds).length) for (const k of GIANT_KINDS) g.kinds[k] = 1;
      g.amount = Math.max(1, g.amount); g.scale = Math.min(3, (recipe0.giants?.amount > 0 ? g.scale : 1) + 1);
      notes.push(`${SCALE_WORDS[g.scale]} ${gk ? plural(GIANT_NAMES[gk]) : 'builds'}.`);
    }
  }
  bigWishes(r, t, notes);
  // plain wishes, as closestRecipe reads them
  if (/\b(no|without) (monsters|enemies|mobs)\b|\bpeaceful\b/.test(t) && r.creatures.hostile !== false) { r.creatures.hostile = false; notes.push('No monsters.'); }
  if (/\bcreative\b/.test(t) && r.rules.mode !== 'creative') { r.rules.mode = 'creative'; notes.push('Creative mode.'); }
  else if (/\bsurvival\b/.test(t) && r.rules.mode !== 'survival') { r.rules.mode = 'survival'; notes.push('Survival mode.'); }
  const ever = t.match(/\b(?:always|endless|eternal|forever) (winter|summer|spring|autumn|fall)\b/);
  if (ever) { r.seasons = { ...r.seasons, fixed: ever[1] === 'fall' ? 'autumn' : ever[1] }; notes.push(`Always ${r.seasons.fixed}.`); }
  if (/\b(stormy|storms|rainy|more rain)\b/.test(t)) { r.weather = { ...r.weather, frequency: { ...r.weather?.frequency, rain: 2, storm: 2 } }; notes.push('More rain and storms.'); }
  if (/\b(sunny|no rain)\b/.test(t)) { r.weather = { ...r.weather, frequency: { ...r.weather?.frequency, clear: 2.5, rain: 0.2, storm: 0.2 } }; notes.push('Mostly sunny.'); }
  if (/\b(no|without) (story|quest)\b/.test(t) && r.story !== 'none') { r.story = 'none'; notes.push('No story.'); }
  const era = ERA_KEYS.find((k) => k !== 'frontier' && words(MATCH_WORDS[k]).slice(0, 4).filter((w) => !giantKey(w)).some((w) => new RegExp(`\\b${w}\\b`).test(t)));
  if (era && !r.settlements.eras?.[era]) { r.settlements.eras = { ...r.settlements.eras, [era]: 1.5 }; notes.push(`${ERA[era].name} settlements.`); }
  const name = String(text || '').match(/\b(?:call(?:ed)? it|name(?:d)? it|rename it(?: to)?)\s+["“]?([^"”.!,;]{2,32}?)(?=\s+(?:and|with|but|please)\b|["”.!,;]|$)/i);
  if (name) { r.name = name[1].trim(); r.world = { ...r.world, name: r.name }; notes.push(`Named ${r.name}.`); }
  const out = repairRecipe(r);
  return { recipe: out.recipe, notes, changed: notes.length > 0 };
}
