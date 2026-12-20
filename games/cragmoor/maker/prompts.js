// The world maker's prompts (pure): the schemas the model is held to (worldSchema from the recipe's sections,
// only those the wish is about: route.js; storySchema for pass 2), the parts lists, the system texts and worked examples, the messages of each pass,
// and the token budget they must fit (PROMPT_BUDGET, checked by bots/cragmoor-maker.mjs).

import { STORY_PLACE_KINDS, COMMON_ITEMS, BIOMES, roughTokens } from '../recipe.js';
import { makerParts, fullWorldSchema, pickParts } from './route.js';
import { PLACE_WORDS } from '../recipe/sections/places.js';
import { KIND_NAMES, VILLAGE_KINDS } from '../sites.js';
import { DATA_STEPS } from '../stories/steps.js';

export const copy = (v) => JSON.parse(JSON.stringify(v));
export const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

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

// Pass 1: the recipe's compact schema without the story or a seed, with the parts that make a world feel like
// the description required, so a small model can't stop at `{}` (route.js fullWorldSchema). `keys`: only those
// sections (the ones a request is about, route.js); `parts`: the sections (a test adds made-up ones).
export function worldSchema(keys = null, parts = makerParts()) {
  const full = fullWorldSchema(), use = parts.filter((p) => !keys || keys.includes(p.key));
  const has = new Set(['name', 'about', ...use.map((p) => p.key)]);
  const props = {};
  for (const k of Object.keys(full.properties)) if (has.has(k)) props[k] = full.properties[k];
  for (const p of use) if (!(p.key in props)) props[p.key] = copy(p.schema);
  const required = full.required.filter((k) => has.has(k));
  for (const p of use) if (p.core && !required.includes(p.key)) required.push(p.key);
  return { ...full, properties: props, required };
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
// The parts a world can use, short: what the model needs to pick well, nothing more (each section's line,
// recipe/sections/).
export function worldCatalog(keys = null, parts = makerParts()) {
  return ['PARTS (use only these keys):', ...parts.filter((p) => !keys || keys.includes(p.key)).flatMap((p) => p.lines)].join('\n');
}
// The rules of writing a world, with the hints of the sections in this prompt (a section's `makerHints`).
export function worldSystem(keys = null, parts = makerParts()) {
  const hints = [...new Set(parts.filter((p) => !keys || keys.includes(p.key)).flatMap((p) => p.hints))];
  return [WORLD_SYSTEM, ...hints.map((h) => `- ${h}`)].join('\n');
}
// A worked example's recipe, only the sections in this prompt.
export const onlyKeys = (r, keys) => (keys ? Object.fromEntries(Object.entries(r).filter(([k]) => k === 'name' || k === 'about' || keys.includes(k))) : r);

export const WORLD_SYSTEM = `You design worlds for Cragmoor, a block game of exploring, digging, building, farming and village life. Turn the player's wish into a world recipe in JSON.

How to write it:
- Amounts: 0 none, 0.5 few, 1 normal, 2 more, 3 lots. Leave out what stays normal.
- Make the wish strong and clear: set the lands that fit to 2 or 3, and set lands, places and creatures that clash with it to 0.
- A theme needs more than biomes: pick its places, wonders, animals, house blocks (palette) and the colour of the air (fog).
- Invent everything: an original world name of 2 or 3 words, an intro of two vivid sentences spoken to the player ("You..."), and place-name halves that suit the theme (first halves like Frost, Gull, Ember; endings like holm, wick, ford), never names from books, films or other games.
- "No monsters", "cozy" or "peaceful" means hostile false. Creative only if asked.
- startKit: two to four things that suit the world.`;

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

export const clip = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Pass 1: the rules and the parts of the sections this wish is about (route.js: the required ones, then the
// asked-for ones while the prompt fits), the examples as turns before (those sections only), then the wish.
// { keys, messages, schema }: the model is held to those sections; the rest keep their defaults.
export function worldPrompt(wish, { parts = makerParts() } = {}) {
  const build = (keys) => {
    const sch = worldSchema(keys, parts);
    return [
      { role: 'system', content: `${worldSystem(keys, parts)}\n\n${worldCatalog(keys, parts)}` },
      ...[WORLD_EXAMPLE, WORLD_EXAMPLE2].flatMap((ex) => [{ role: 'user', content: `Wish: ${ex.wish}` }, { role: 'assistant', content: JSON.stringify(orderLike(sch, onlyKeys(ex.recipe, keys))) }]),
      { role: 'user', content: `Wish: ${clip(wish, 500)}` },
    ];
  };
  const keys = pickParts(wish, { parts, size: (k) => promptTokens(build(k)) });
  return { keys, messages: build(keys), schema: worldSchema(keys, parts) };
}
export const worldMessages = (wish, opts) => worldPrompt(wish, opts).messages;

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
