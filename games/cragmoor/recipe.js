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
// Pure: imports only the generation modules (no game state), so it loads anywhere: the game, Node, the
// server's world worker, a model's helper.

import { DEFAULT_GEN, RANGE, RANGE4, RANGE5, REALM_KINDS, BIOME_KEYS, GEN_VERSION, cleanGen, setDefaultWorld } from './worldgen.js';
import { ERAS, ERA_KEYS, ERA_PLACE_KINDS, ERA_ROLES } from './eras/index.js';
import { KINDS as LAND_KINDS } from './land2.js';
import { KIND_NAMES, VILLAGE_KINDS } from './sites.js';
import { BIG_KINDS } from './libraries.js';
import { WONDER_ROLLS as WONDER_KINDS, WONDER_NAMES } from './wonders.js';
import { SPAWNS, SPAWNABLE, MOBS } from './mobs.js';
import { I, B, ITEMS, BLOCKS, MEMORIAL, isBlock } from './defs.js';
import { LOOT } from './structures.js';
import { STORIES } from './stories/index.js';
import { STEP_DOCS, DATA_STEPS, CUSTOM_STORY } from './stories/steps.js';
import { saved } from './saved.js';
import { BUILTIN } from './recipes/index.js';
import { GIANT_KINDS, GIANT_ABOUT } from './gen/giants.js';
import { WEATHER_GROUPS, GROUP_WORDS, CLIMATES, CLIMATE_WORDS, SEASONS, DEFAULT_SEASONS } from './climate.js';

export const RECIPE_FORMAT = 1;
export const RECIPE_EXT = '.cragmoor-recipe.json';

// ---------------------------------------------------------------- the parts, from the game's own lists
const LAND_KEYS = ['size', 'variety', 'ocean', 'mountains', 'rivers', 'lakes', 'trees', 'plants', 'caves', 'ores', 'volcanic', 'wonders', 'underground'];
const PLACE_NUMS = ['places', 'villages', 'structures'];
export const BIOMES = BIOME_KEYS.map((key, i) => key && { key, name: LAND_KINDS[i].name, about: LAND_KINDS[i].about }).filter(Boolean);
// Places a recipe can weigh: every kind sites.js names except the cottage (the story's home) and the camp
// outside Emberhold (a part of it). Big ones (one a region) can only be thinned out, not made more often.
const NOT_WEIGHED = new Set(['cottage', 'warcamp', 'realm']);   // (a realm's number is realms.count)
const REALM_KINDS_ALL = REALM_KINDS;
export const PLACE_KINDS = Object.keys(KIND_NAMES).filter((k) => !NOT_WEIGHED.has(k));
export const VILLAGE_VARIANTS = Object.keys(VILLAGE_KINDS).map((v) => `village:${v}`);
export const BIG_PLACES = new Set([...BIG_KINDS, 'emberhold']);
const PLACE_ABOUT = {
  village: 'villages with houses, farms, pens, villagers who trade', mine: 'an abandoned mine with rail tunnels', camp: 'an abandoned camp',
  stones: 'a ring of standing stones', tower: 'a ruined watchtower', dock: 'a fishing dock on the shore', lighthouse: 'a lighthouse on the coast',
  wreck: 'a shipwreck, sunk or beached', geode: 'a crystal geode underground', grove: 'a grove of giant toadstools', treasure: 'buried treasure (treasure maps)',
  castle: 'a castle on a hill: moat, drawbridge, keep, dungeon, vault', monastery: 'a mountain monastery', watchpost: 'a mountain watch post',
  hillfort: 'a hill fort', icecave: 'an ice cave', shrine: 'a frozen shrine on a peak', museum: 'a museum to fill with finds',
  temple: 'a jungle temple or desert pyramid with a lever puzzle', witch: "a witch's hut on stilts", spring: 'a hot spring',
  hermit: "a hermit's island", skyisle: 'a floating sky island', falls: 'a hidden room behind a waterfall', wizard: "a wizard's tower",
  city: 'a buried city deep underground', caverns: 'giant mushroom caverns underground', greatlib: 'a Great Library', emberhold: 'Emberhold, the one great fortress',
};
const WONDER_ABOUT = { geyser: 'geysers that spout', vent: 'steaming hot vents', sinkhole: 'sinkholes and cenotes', arch: 'natural stone arches', bridge: 'stone bridges over rivers',
  stack: 'sea stacks and sea arches', falls: 'mountain waterfalls', boulder: 'glacial boulders', log: 'mossy fallen logs' };
// Items a recipe may give (a starting kit, a story's rewards): every item and placeable block, but not the
// world's own workings (air, water, half-doors, crops' stages, decor blocks made by their items).
const NOT_GIVEN = /^(air|water|lava|mantle|doorlo|doorhi|grain\d|root\d|farmland|decor|decorlit|decorsoft|display|museumcase|digspot|charred|memorial|book|specimen|curio|brew|tmap|cart)$/;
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
const SETTLE_NUMS = Object.keys(RANGE4);
// land 5's deep realms (gen/realms.js): towns of the deep folk in caverns far under ground
export { REALM_KINDS };
export const REALM_FOLK = ['deep', 'eras', 'mixed', ...ERA_KEYS];
const REALM_NUMS = { count: 'realms', size: 'realmSize', depth: 'realmDepth', hidden: 'realmHidden' };   // recipe field -> its land setting
const REALM_WORDS = { miners: "miners' town", mushroom: 'mushroom village', crystal: 'crystal city', forge: "smiths' forge hold", ruined: 'ruined deep city (empty: loot and danger)' };
const REALM_ALIAS = { miner: 'miners', mine: 'miners', mines: 'miners', mining: 'miners', dwarf: 'forge', dwarves: 'forge', dwarven: 'forge', smith: 'forge', smiths: 'forge', smithy: 'forge', forges: 'forge', anvil: 'forge',
  mushrooms: 'mushroom', fungus: 'mushroom', fungi: 'mushroom', toadstool: 'mushroom', crystals: 'crystal', gem: 'crystal', gems: 'crystal', jewel: 'crystal', ruin: 'ruined', ruins: 'ruined', lost: 'ruined', abandoned: 'ruined', empty: 'ruined', dead: 'ruined' };
export const CREWS = ['friendly', 'hostile'];
export const ROLE_KEYS = Object.keys(ERA_ROLES);
const ERA_ALIAS = { classic: 'frontier', village: 'frontier', villages: 'frontier', western: 'frontier', castle: 'medieval', castles: 'medieval', knights: 'medieval', knight: 'medieval', viking: 'norse', vikings: 'norse', nordic: 'norse', rome: 'roman', romans: 'roman', egypt: 'egyptian', pharaoh: 'egyptian', pharaohs: 'egyptian', pyramids: 'egyptian', japan: 'samurai', japanese: 'samurai', shogun: 'samurai', shogunate: 'samurai', ninja: 'samurai', aztecs: 'aztec', mesoamerican: 'aztec', maya: 'aztec', mayan: 'aztec', china: 'dynasty', chinese: 'dynasty', imperial: 'dynasty', pirate: 'pirates', piracy: 'pirates', buccaneer: 'pirates', buccaneers: 'pirates', ships: 'pirates', corsairs: 'pirates' };
export const STONE_KINDS = Object.keys(MEMORIAL);
export const STORY_KEYS = ['moor', ...Object.keys(STORIES).filter((k) => k !== 'moor'), 'none'];
export const NUM_RANGE = { ...RANGE, dayLength: [0.25, 4], animals: [0, 3], monsters: [0, 3], haze: [0, 1], wind: [0, 3], seasonLength: [1, 56], winterCrops: [0, 1], digMinutes: [1, 30] };
// Weather a recipe weighs (climate.js WEATHER_GROUPS), climates, seasons.
export const WEATHER_KEYS = Object.keys(WEATHER_GROUPS);
export { CLIMATES, SEASONS };
const WEATHER_ALIAS = { sun: 'clear', sunny: 'clear', sunshine: 'clear', partly: 'clear', partlycloudy: 'clear', overcast: 'cloudy', clouds: 'cloudy', cloud: 'cloudy', grey: 'cloudy',
  drizzle: 'rain', showers: 'rain', downpour: 'rain', downpours: 'rain', rains: 'rain', thunder: 'storm', thunderstorm: 'storm', thunderstorms: 'storm', storms: 'storm', lightning: 'storm',
  flurries: 'snow', snowfall: 'snow', blizzards: 'blizzard', sleet: 'hail', mist: 'fog', mists: 'fog', seafog: 'fog', foggy: 'fog', dust: 'sandstorm', duststorm: 'sandstorm', sandstorms: 'sandstorm' };
const CLIMATE_ALIAS = { arid: 'dry', desert: 'dry', parched: 'dry', rainy: 'wet', damp: 'wet', humid: 'wet', tropical: 'wet', frozen: 'cold', icy: 'cold', snowy: 'cold', arctic: 'cold', polar: 'cold', wintry: 'cold',
  windy: 'stormy', wild: 'stormy', harsh: 'stormy', gentle: 'calm', mild: 'calm', peaceful: 'calm', cozy: 'calm', cosy: 'calm', default: 'normal', none: 'normal', auto: 'normal' };
const SEASON_ALIAS = { fall: 'autumn', harvest: 'autumn', midsummer: 'summer', midwinter: 'winter', snow: 'winter', snowy: 'winter', spring: 'spring', bloom: 'spring' };

// ---------------------------------------------------------------- the default
export const DEFAULT_RECIPE = Object.freeze({
  format: RECIPE_FORMAT,
  name: 'Default',
  about: 'Every land and every place, as designed.',
  world: { name: '', intro: '', seed: '' },
  land: { ...Object.fromEntries(LAND_KEYS.map((k) => [k, DEFAULT_GEN[k]])), biomes: {} },
  places: { places: 1, villages: 1, structures: 1, storyPlaces: true, kinds: {}, wonders: {}, names: { first: [], second: [] }, palette: { wall: '', post: '', floor: '', roof: '', shape: '' } },
  settlements: { eras: {}, ...Object.fromEntries(Object.keys(RANGE4).map((k) => [k, DEFAULT_GEN[k]])), crews: 'friendly' },
  realms: { count: DEFAULT_GEN.realms, size: DEFAULT_GEN.realmSize, depth: DEFAULT_GEN.realmDepth, kinds: {}, folk: DEFAULT_GEN.realmFolk, hidden: DEFAULT_GEN.realmHidden },
  creatures: { hostile: true, animals: 1, monsters: 1, spawns: {} },
  rules: { mode: 'survival', dayLength: 1, startKit: [['apple', 3]], guestCreative: false, keepInventory: false, goalHints: false, fireSpread: true, pets: { digging: true, digMinutes: 6 } },
  story: 'moor',
  weather: { frequency: {}, wind: 1, climate: 'normal', biomes: {} },
  seasons: { ...DEFAULT_SEASONS },
  theme: { fog: '', haze: 0 },
  giants: { amount: 0, scale: 2, kinds: {} },
});
const copy = (v) => JSON.parse(JSON.stringify(v));
export const defaultRecipe = () => copy(DEFAULT_RECIPE);

// ---------------------------------------------------------------- the JSON Schema
const TOOL_TIERS = ['wood', 'stone', 'copper', 'iron', 'sunstone'];
const num = (lo, hi, about) => ({ type: 'number', minimum: lo, maximum: hi, description: about });
const str = (about, maxLength = 200) => ({ type: 'string', maxLength, description: about });
const weights = (keys, hi, about) => ({ type: 'object', description: about, properties: Object.fromEntries(keys.map((k) => [k, { type: 'number', minimum: 0, maximum: hi }])), additionalProperties: false });
const lines = (about) => ({ type: 'array', items: { type: 'string', maxLength: 400 }, description: about });
const kit = (about) => ({ type: 'array', maxItems: 12, description: about, items: { type: 'array', prefixItems: [{ $ref: '#/$defs/item' }, { type: 'integer', minimum: 1, maximum: 64 }], minItems: 2, maxItems: 2 } });
const flags = { type: 'object', additionalProperties: { type: 'string' }, description: '{ choiceId: optionId }' };
function storySchema() {
  const step = {
    type: 'object', required: ['id', 'type'],
    properties: {
      id: str('unique in the story', 40), type: { enum: DATA_STEPS },
      journal: str('the journal page while this is the step to do, in the player\'s own voice', 600), learned: str('added to the journal\'s Known page when done', 600),
      rumours: lines('what villagers say while it\'s the step to do'), ink: { type: 'array', items: { type: 'string' }, description: 'place ids marked on the map when done' },
      give: kit('what whoever did it gets'), requires: flags,
      who: str('character id (talk, bring, rally, choose options)', 40), say: lines('what they say'), book: str('book id (read)', 40), shelf: { type: 'boolean' },
      place: str('place id (visit, rebuild)', 40), arrive: lines('shown on arriving (visit)'), items: kit('what to bring (bring)'), need: { description: 'bring: lines said until you have the items; rally: how many allies' },
      choice: str('choice id (choose)', 40), at: str('place id where the choice is offered (choose)', 40), ask: lines('the question (choose at a place)'), title: str('', 60),
      options: { type: 'object', additionalProperties: { type: 'object', properties: { who: str('character id', 40), label: str('the button', 60), say: lines(''), learned: str('', 600), give: kit(''), item: { $ref: '#/$defs/item', description: 'an item they must hand over' }, confirm: str('', 200), done: str('how the journal\'s Choices page puts it, e.g. "gave the shard to the monks"', 120), requires: flags, fallback: { type: 'boolean' } }, required: ['label'] } },
    },
  };
  return {
    type: 'object', description: 'A story written as data (stories/README.md): books, places by kind, characters, chapters of steps, choices and endings.',
    required: ['title', 'chapters'],
    properties: {
      title: str('', 60), blurb: str('', 160),
      start: { type: 'object', properties: { letter: str('a book id in your bag when the world begins', 40) } },
      books: { type: 'array', maxItems: 60, items: { type: 'object', required: ['n', 'id', 'title', 'pages'], properties: {
        n: { type: 'integer', minimum: 1, maximum: 999 }, id: str('', 40), title: str('', 60), author: str('', 60), pages: lines('about 400 letters each'), chronicle: { type: 'integer', minimum: 1 },
        where: { type: 'object', properties: { shelves: { type: 'array', items: { enum: SHELF_KINDS } }, chests: { type: 'array', items: { enum: CHEST_KINDS } }, chance: num(0, 1, '') } } } } },
      places: { type: 'object', description: 'placeId -> where it is: the nearest place of these kinds to where the world begins', additionalProperties: { type: 'object', properties: {
        kinds: { type: 'array', items: { enum: STORY_PLACE_KINDS } }, then: { type: 'array', items: { enum: STORY_PLACE_KINDS } }, max: { type: 'integer', minimum: 100, maximum: 2600 },
        home: { type: 'boolean', description: 'the cottage near where the world begins' }, one: { enum: ['emberhold'] }, part: { enum: ['', 'camp', 'keep'] } } } },
      characters: { type: 'object', additionalProperties: { type: 'object', required: ['name', 'at'], properties: {
        name: str('', 40), title: str('', 60), at: str('place id', 40), color: { type: 'integer', minimum: 0, maximum: 11 }, from: str('step id from which they are there', 40),
        requires: flags, gone: flags, talk: { type: 'object', additionalProperties: lines(''), description: 'chapterId -> what they say then' } } } },
      chapters: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'object', required: ['id', 'title', 'steps'], properties: { id: str('', 30), title: str('', 60), label: str('', 30), steps: { type: 'array', minItems: 1, items: step } } } },
      choices: { type: 'object', additionalProperties: { type: 'object', properties: { title: str('', 60), flag: str('', 40) } } },
      end: str('said when the last step is done', 600), endings: { type: 'array', items: { type: 'object', properties: { requires: flags, text: str('', 600) } } },
      allies: { type: 'object', properties: { base: { type: 'integer' }, house: { type: 'integer' }, task: { type: 'integer' }, tasks: { type: 'integer' } } },
      stones: { type: 'object', properties: Object.fromEntries(STONE_KINDS.map((k) => [k, lines('')])) },
    },
  };
}
function buildSchema() {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://andrewbeers.me/fold-arcade/games/cragmoor/recipe.schema.json',
    title: 'Cragmoor world recipe',
    description: 'What a new Cragmoor world is made of. Every field is optional: anything left out is as designed. Numbers are amounts where 1 is as designed and 0 is none.',
    type: 'object',
    // every item a recipe names: an item key; book:<id>, one of its story's own books; or a tool or armour
    // of a material with a gift's enchantment (pick:iron:keen, helm:copper)
    $defs: { item: { oneOf: [{ enum: ITEM_KEYS }, { type: 'string', pattern: '^book:[a-z0-9_]{1,40}$' },
      { type: 'string', pattern: `^((pick|axe|shovel|sword|hoe):(${TOOL_TIERS.join('|')})|(helm|coat|legs|boots):[a-z]+)(:[a-z]+)?$` }] } },
    properties: {
      format: { const: RECIPE_FORMAT },
      name: str('the recipe\'s name', 40), about: str('one line about it', 160),
      world: { type: 'object', additionalProperties: false, properties: { name: str('the world\'s name (empty: one is made up)', 32), intro: str('shown when the world begins', 600), seed: str('a number or a word (empty: random)', 32) } },
      land: { type: 'object', additionalProperties: false, properties: {
        ...Object.fromEntries(LAND_KEYS.map((k) => [k, num(RANGE[k][0], RANGE[k][1], LAND_WORDS[k])])),
        biomes: weights(BIOME_KEYS.filter(Boolean), 3, 'kind of land -> 0 off, 1 normal, 2 more, 3 lots'),
      } },
      places: { type: 'object', additionalProperties: false, properties: {
        places: num(0, 3, 'places to find: camps, towers, temples, castles, deep places'), villages: num(0, 3, 'villages and their people'), structures: num(0, 3, 'old ruins, hamlets, dungeons, sunken vaults'),
        storyPlaces: { type: 'boolean', description: 'keep the places a story needs even where places are thinned out' },
        kinds: weights([...PLACE_KINDS, ...VILLAGE_VARIANTS], 2, 'kind of place -> 0 none, 1 as designed, 2 more (big places at most 1)'),
        wonders: weights(WONDER_KINDS, 3, 'wonder of nature -> 0 none, 1 as designed, 3 lots'),
        names: { type: 'object', additionalProperties: false, description: 'place names are a first half and a second half joined: Amber + moor = Ambermoor', properties: { first: { type: 'array', items: { type: 'string', maxLength: 12 }, maxItems: 32 }, second: { type: 'array', items: { type: 'string', maxLength: 12 }, maxItems: 32 } } },
        palette: { type: 'object', additionalProperties: false, description: 'what villages\' houses are built of (empty: by their land)', properties: { wall: { enum: ['', ...BUILD_BLOCKS] }, post: { enum: ['', ...BUILD_BLOCKS] }, floor: { enum: ['', ...BUILD_BLOCKS] }, roof: { enum: ['', ...BUILD_BLOCKS] }, shape: { enum: ['', ...ROOF_SHAPES] } } },
      } },
      settlements: { type: 'object', additionalProperties: false, description: 'villages, towns and cities of the eras (new worlds)', properties: {
        eras: weights(ERA_KEYS, 3, `era -> weight: which eras the settlements are built in (none: frontier, the classic villages): ${ERAS.map((e) => `${e.key} (${e.about})`).join('; ')}`),
        towns: num(...RANGE4.towns, 'walled market towns'), cities: num(...RANGE4.cities, 'great cities with districts, a centre, shops and walls'), citySize: num(...RANGE4.citySize, 'how big towns and cities are: 0.5 small, 1 normal, 2 vast, 3 huge, 4 colossal'),
        walls: num(...RANGE4.walls, 'how often towns and cities are walled'), ports: num(...RANGE4.ports, 'harbours, piers and ships at anchor on the water'), detail: num(...RANGE4.detail, 'how much is in and around each building'),
        crews: { enum: CREWS, description: 'pirate crews: friendly traders or hostile raiders' },
      } },
      realms: { type: 'object', additionalProperties: false, description: 'deep realms: towns in huge caverns far under ground, homes cut into the walls (new worlds)', properties: {
        count: num(...RANGE5.realms, 'how many deep realms'), size: num(...RANGE5.realmSize, 'how big their caverns are, and how many'), depth: num(...RANGE5.realmDepth, 'how deep they lie (2: down near the lava)'),
        kinds: weights(REALM_KINDS, 3, `kind of realm -> weight: ${REALM_KINDS.map((k) => `${k} (${REALM_WORDS[k]})`).join('; ')}`),
        folk: { enum: REALM_FOLK, description: "who builds them: deep (the deep folk's own look), eras (the world's eras), mixed, or an era" },
        hidden: num(...RANGE5.realmHidden, 'how many have no way in from the surface, found only by digging'),
      } },
      creatures: { type: 'object', additionalProperties: false, properties: {
        hostile: { type: 'boolean', description: 'monsters at night' }, animals: num(0, 3, 'how many animals at once'), monsters: num(0, 3, 'how many monsters at once'),
        spawns: weights(SPAWNABLE, 3, 'creature -> 0 never, 1 as designed, 3 lots'),
      } },
      rules: { type: 'object', additionalProperties: false, properties: {
        mode: { enum: MODES }, dayLength: num(0.25, 4, 'how long a day lasts (2: twice as long)'), startKit: kit('what you start with (not in Creative)'),
        guestCreative: { type: 'boolean', description: 'guests may play Creative' }, keepInventory: { type: 'boolean', description: 'keep your things when you die' }, goalHints: { type: 'boolean', description: 'hints for new players' },
        fireSpread: { type: 'boolean', description: 'fire spreads and burns things away (off: it only burns where lit)' },
        pets: { type: 'object', additionalProperties: false, description: 'tamed cats and dogs (pets.js)', properties: {
          digging: { type: 'boolean', description: 'a pet following you digs up small finds now and then' }, digMinutes: num(1, 30, 'about how many minutes between finds'),
        } },
      } },
      story: { description: 'a built-in story, none, or a story written here', oneOf: [{ enum: STORY_KEYS }, storySchema()] },
      weather: { type: 'object', additionalProperties: false, properties: {
        frequency: weights(WEATHER_KEYS, 3, `kind of weather -> 0 never, 1 as designed, 3 lots: ${WEATHER_KEYS.map((k) => `${k} (${GROUP_WORDS[k]})`).join(', ')}`),
        wind: num(0, 3, 'how windy: 0 calm, 1 as designed, 3 gales'),
        climate: { enum: CLIMATES, description: `the whole world's climate: ${CLIMATES.map((k) => `${k} (${CLIMATE_WORDS[k]})`).join(', ')}` },
        biomes: { type: 'object', additionalProperties: false, description: 'a kind of land -> its own climate (instead of the world\'s)', properties: Object.fromEntries(BIOME_KEYS.filter(Boolean).map((k) => [k, { enum: CLIMATES }])) },
      } },
      seasons: { type: 'object', additionalProperties: false, properties: {
        on: { type: 'boolean', description: 'spring, summer, autumn and winter come round (off: no seasons)' },
        length: { type: 'integer', minimum: 1, maximum: 56, description: 'days each season lasts (7: a 28-day year)' },
        fixed: { enum: [null, ...SEASONS], description: 'always this season (null: they change)' },
        start: { enum: SEASONS, description: 'the season a new world begins in' },
        winterCrops: num(0, 1, 'how fast crops grow in winter (0.4 as designed; 0 they wait for spring)'),
      } },
      giants: { type: 'object', additionalProperties: false, description: 'really big builds, from large to colossal (new worlds)', properties: {
        amount: num(0, 3, 'how many (0 none, 1 some, 3 lots)'),
        scale: { type: 'integer', minimum: 1, maximum: 3, description: 'how big: 1 large, 2 huge, 3 colossal' },
        kinds: weights(GIANT_KINDS, 3, `which, by weight (0 never, 1 some, 3 most): ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join('; ')}`),
      } },
      theme: { type: 'object', additionalProperties: false, properties: { fog: { type: 'string', pattern: '^(#[0-9a-fA-F]{6})?$', description: 'the colour of the air, #rrggbb (empty: as the land has it)' }, haze: num(0, 1, 'how thick that air is') } },
    },
    additionalProperties: false,
  };
}
const LAND_WORDS = {
  size: 'how big continents, ranges and biomes are (0.5 compact, 2 vast)', variety: 'how quickly one biome gives way to the next', ocean: 'how much is sea (2: islands)',
  mountains: 'mountain ranges, cliffs, plateaus', rivers: 'rivers', lakes: 'mountain lakes and oases', trees: 'trees', plants: 'grass, flowers, canes, coral',
  caves: 'how hollow the ground is', ores: 'ore in the rock', volcanic: 'volcanoes, geysers, hot vents', wonders: 'arches, sinkholes, sea stacks, salt flats, star craters, waterfalls',
  underground: 'lush caves, dripstone, crystal caverns, lava tubes, underground lakes',
};
export const RECIPE_SCHEMA = buildSchema();

// ---------------------------------------------------------------- repairing anything into a recipe
// Any input to a recipe that works, never refused. notes: what was changed, in plain words.
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const slug = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^\w:.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
const squash = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9:]/g, '');
const WORDS = { none: 0, off: 0, no: 0, zero: 0, never: 0, false: 0, few: 0.5, fewer: 0.6, less: 0.6, little: 0.4, some: 0.8, normal: 1, default: 1, on: 1, yes: 1, true: 1, more: 1.6, many: 2, lots: 2.2, loads: 3, max: 3, tons: 3, short: 0.6, shorter: 0.6, half: 0.5, long: 1.6, longer: 1.6, double: 2, twice: 2 };
function toNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') { const t = v.trim().toLowerCase(); if (t !== '' && Number.isFinite(+t)) return +t; if (t in WORDS) return WORDS[t]; const p = t.match(/^(\d+(?:\.\d+)?)\s*%$/); if (p) return +p[1] / 100; }
  return null;
}
function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') { const t = v.trim().toLowerCase(); if (['true', 'yes', 'on', '1'].includes(t)) return true; if (['false', 'no', 'off', '0', 'none'].includes(t)) return false; }
  return null;
}
const text = (v, n) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join('\n') : '').replace(/\r/g, '').slice(0, n);
function lineList(v, n = 40, len = 400) {
  if (typeof v === 'string') v = [v];
  return Array.isArray(v) ? v.map((x) => text(x, len)).filter((x) => x.trim()).slice(0, n) : [];
}
// a key named loosely ("Salt Flats", "salt_flats", "Witch hut") -> one of `keys`, by key or by name
function matchKey(k, keys, names = {}) {
  if (keys.includes(k)) return k;
  const s = squash(k);
  for (const key of keys) if (squash(key) === s || squash(names[key]) === s) return key;
  for (const key of keys) if (s.length > 3 && (squash(names[key]).startsWith(s) || s.startsWith(squash(key)))) return key;
  return null;
}
function weighMap(v, keys, names, hi, where, notes, clampBig = null) {
  const out = {};
  if (v == null) return out;
  if (Array.isArray(v)) {          // a list of kinds: those on (and nothing said of the rest)
    for (const k of v) { const key = matchKey(String(k), keys, names); if (key) { const w = Math.min(1.6, clampBig?.(key) ?? hi); if (w !== 1) out[key] = w; } else notes.push(`${where}: "${k}" isn't something the game has, so it was left out`); }
    return out;
  }
  if (!isObj(v)) { notes.push(`${where} should be a list of names and numbers: left as designed`); return out; }
  for (const [k, w] of Object.entries(v)) {
    const key = matchKey(k, keys, names);
    if (!key) { notes.push(`${where}: "${k}" isn't something the game has, so it was left out`); continue; }
    let n = toNum(w);
    if (n == null) { notes.push(`${where}: ${key} should be a number: left as designed`); continue; }
    const top = clampBig?.(key) ?? hi;
    if (n > top || n < 0) { notes.push(`${where}: ${key} ${n} is outside 0 to ${top}: set to ${Math.max(0, Math.min(top, n))}`); n = Math.max(0, Math.min(top, n)); }
    if (n !== 1) out[key] = Math.round(n * 100) / 100;
  }
  return out;
}
function numberIn(v, d, [lo, hi], where, notes) {
  if (v === undefined) return d;
  const n = toNum(v);
  if (n == null) { notes.push(`${where} should be a number: set to ${d}`); return d; }
  if (n < lo || n > hi) { const c = Math.max(lo, Math.min(hi, n)); notes.push(`${where} ${n} is outside ${lo} to ${hi}: set to ${c}`); return Math.round(c * 100) / 100; }
  return Math.round(n * 100) / 100;
}
function boolOf(v, d, where, notes) {
  if (v === undefined) return d;
  const b = toBool(v);
  if (b == null) { notes.push(`${where} should be true or false: set to ${d}`); return d; }
  return b;
}
// An item named in a recipe: 'apple', 'iron_pick', 'pick:iron:keen', 'book:<id>' (books: ids of the
// story's own). Loosely named items ("Iron Pickaxe") are matched by their names.
const ITEM_NAMES = Object.fromEntries(ITEM_KEYS.map((k) => [k, ITEMS[I[k]]?.name || k]));
export function itemSpec(spec, books = []) {
  const s = String(spec ?? '').trim();
  if (!s) return null;
  if (/^book:/.test(s)) return books.includes(s.slice(5)) ? s : null;
  const [a, b, c] = s.split(':');
  if (b && ['pick', 'axe', 'shovel', 'sword', 'hoe'].includes(a) && TOOL_TIERS.includes(b)) return c ? `${a}:${b}:${c}` : `${a}:${b}`;
  if (b && ['helm', 'coat', 'legs', 'boots'].includes(a) && I[`${b}_${a}`]) return c ? `${a}:${b}:${c}` : `${a}:${b}`;
  return matchKey(s, ITEM_KEYS, ITEM_NAMES);
}
function kitList(v, where, notes, books = []) {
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
const colour = (v) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim()) ? `#${v.trim().replace('#', '').toLowerCase()}` : '');

// Fields a recipe's sections hold, so a field put in the wrong place (or at the top) finds its home.
const HOME = {
  ...Object.fromEntries(LAND_KEYS.map((k) => [k, 'land'])), biomes: 'land',
  ...Object.fromEntries(PLACE_NUMS.map((k) => [k, 'places'])), storyPlaces: 'places', kinds: 'places', wonderKinds: 'places', names: 'places', palette: 'places',
  hostile: 'creatures', monsters: 'creatures', animals: 'creatures', spawns: 'creatures',
  mode: 'rules', dayLength: 'rules', startKit: 'rules', guestCreative: 'rules', keepInventory: 'rules', goalHints: 'rules', fireSpread: 'rules', pets: 'rules', digging: 'rules', digMinutes: 'rules',
  fog: 'theme', haze: 'theme', intro: 'world', seed: 'world',
  realmSize: 'realms', realmDepth: 'realms', realmKinds: 'realms', realmFolk: 'realms', realmHidden: 'realms', folk: 'realms',
  eras: 'settlements', era: 'settlements', ...Object.fromEntries(Object.keys(RANGE4).map((k) => [k, 'settlements'])), crews: 'settlements', pirates: 'settlements',
  frequency: 'weather', wind: 'weather', climate: 'weather', winterCrops: 'seasons', fixed: 'seasons', seasonLength: 'seasons',
};
// ('wonders' is both: land.wonders, how many, a number; places.wonders, which ones, a list. 'biomes' too:
// land.biomes weighs kinds of land with numbers, weather.biomes gives them climates by name)
// biomes: land's weights (numbers), or weather's climates (words; an empty one stays where it is)
const REALM_OWN = new Set(['count', 'size', 'depth', 'hidden', 'kinds', 'kind', 'folk']);   // (realms' own: size and kinds aren't land's or places' there)
const homeOf = (k, v, at) => (at === 'realms' && REALM_OWN.has(k) ? 'realms' : k === 'wonders' ? (isObj(v) || Array.isArray(v) ? 'places' : 'land')
  : k === 'biomes' ? (isObj(v) && (Object.values(v).some((x) => typeof x === 'string' && toNum(x) == null) || (at && !Object.keys(v).length)) ? at && !Object.keys(v).length ? at : 'weather' : 'land') : HOME[k]);
const SECTIONS = ['world', 'land', 'places', 'settlements', 'realms', 'creatures', 'rules', 'weather', 'seasons', 'theme'];
SECTIONS.push('giants');          // (a section added later: the giants, gen/giants.js)
const TOP = new Set(['format', 'name', 'about', 'story', ...SECTIONS]);

// ---- the giants (gen/giants.js): { amount, scale, kinds }, from numbers, words or a list of kinds
const GIANT_ALIAS = { castle: 'citadel', castles: 'citadel', fortress: 'citadel', fortresses: 'citadel', fort: 'citadel', keep: 'citadel', stronghold: 'citadel', palace: 'citadel', citadels: 'citadel',
  pyramids: 'pyramid', ziggurat: 'pyramid', ziggurats: 'pyramid', temples: 'temple', cathedral: 'temple', cathedrals: 'temple', shrine: 'temple', parthenon: 'temple',
  statues: 'statue', colossus: 'statue', monument: 'statue', monuments: 'statue', idol: 'statue', idols: 'statue', figure: 'statue',
  walls: 'wall', greatwall: 'wall', rampart: 'wall', ramparts: 'wall', bridges: 'bridge', viaduct: 'bridge', viaducts: 'bridge', aqueduct: 'bridge',
  ships: 'ship', galleon: 'ship', galleons: 'ship', ark: 'ship', boat: 'ship', boats: 'ship', warship: 'ship', ruin: 'ruins', arena: 'ruins', arenas: 'ruins', colosseum: 'ruins', amphitheatre: 'ruins', amphitheater: 'ruins', coliseum: 'ruins' };
const SIZE_WORDS = { small: 0.6, tiny: 0.5, little: 0.6, normal: 1, medium: 1, big: 1.5, bigger: 1.5, large: 1.5, vast: 2, great: 2, grand: 2, huge: 3, giant: 3, gigantic: 3.5, massive: 3, enormous: 3.5, immense: 3.5, colossal: 4, titanic: 4, mega: 4, epic: 3.5 };
const sizeWord = (t) => { let best = null; for (const w of String(t).toLowerCase().match(/[a-z]+/g) || []) if (SIZE_WORDS[w] != null) best = Math.max(best ?? 0, SIZE_WORDS[w]); return best; };
export const giantKey = (k) => (GIANT_KINDS.includes(k) ? k : GIANT_ALIAS[squash(k)] || GIANT_KINDS.find((g) => squash(k).startsWith(g)) || null);
// "a colossal castle and pyramids" / ["castle", "ship"] / true
function giantsFromWords(v) {
  if (typeof v === 'boolean' || typeof v === 'number') return { amount: Number(v) || 0 };
  const list = Array.isArray(v) ? v.map(String) : String(v).split(/[^a-z]+/i);
  const kinds = {};
  for (const w of list) { const k = giantKey(w.trim().toLowerCase()); if (k) kinds[k] = 1; }
  const sz = Array.isArray(v) ? null : sizeWord(v);
  return { kinds, ...(sz ? { scale: sz >= 3.5 ? 3 : sz >= 2.5 ? 2 : 1 } : {}) };
}
function repairGiants(Gi, out, notes) {
  if (!isObj(Gi) || !Object.keys(Gi).length) return;
  const D = DEFAULT_RECIPE.giants;
  let kinds = Gi.kinds ?? Gi.kind;
  if (typeof kinds === 'string' || Array.isArray(kinds)) kinds = giantsFromWords(kinds).kinds;
  const k = {};
  if (isObj(kinds)) for (const [name, w] of Object.entries(kinds)) {
    const key = giantKey(name);
    if (!key) { notes.push(`giants.kinds: "${name}" isn't a giant the game builds (${GIANT_KINDS.join(', ')}), so it was left out`); continue; }
    let n = toNum(w);
    if (n == null) n = toBool(w) ? 1 : 0;
    if (n > 3 || n < 0) { notes.push(`giants.kinds: ${key} ${n} is outside 0 to 3: set to ${Math.max(0, Math.min(3, n))}`); n = Math.max(0, Math.min(3, n)); }
    if (n > 0) k[key] = Math.round(Math.max(k[key] || 0, n) * 100) / 100;
  } else if (kinds != null) notes.push('giants.kinds should be giants and their weights, like { "citadel": 1 }: every kind');
  let scale = Gi.scale ?? Gi.size;
  if (typeof scale === 'string' && toNum(scale) == null) { const w = sizeWord(scale); scale = w == null ? undefined : w >= 3.5 ? 3 : w >= 2.5 ? 2 : 1; }
  out.giants.scale = Math.round(numberIn(scale, D.scale, [1, 3], 'giants.scale', notes));
  // kinds named but no amount: some of them; an amount and no kinds: every kind
  const amount = Gi.amount ?? Gi.count ?? Gi.many;
  out.giants.amount = numberIn(amount, Object.keys(k).length ? 1 : D.amount, [0, 3], 'giants.amount', notes);
  if (out.giants.amount > 0 && !Object.keys(k).length) for (const g of GIANT_KINDS) k[g] = 1;
  out.giants.kinds = Object.fromEntries(GIANT_KINDS.filter((g) => k[g]).map((g) => [g, k[g]]));
  for (const key of Object.keys(Gi)) if (!['kinds', 'kind', 'scale', 'size', 'amount', 'count', 'many'].includes(key)) notes.push(`giants.${key} isn't a giants setting, so it was left out`);
}

export function repairRecipe(input) {
  const notes = [];
  let r = input;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { notes.push('That wasn\'t readable as a recipe: the default recipe instead'); r = {}; } }
  if (!isObj(r)) { if (r != null) notes.push('A recipe is an object of settings: the default recipe instead'); r = {}; }
  r = copy(r);
  // seasons as a word or yes/no: "winter" (always winter), false (none)
  if (r.seasons != null && !isObj(r.seasons)) {
    const b = toBool(r.seasons);
    r.seasons = b != null ? { on: b } : typeof r.seasons === 'string' ? { fixed: r.seasons } : r.seasons;
  }
  if (typeof r.weather === 'string') r.weather = { climate: r.weather };
  if (r.giants != null && !isObj(r.giants)) r.giants = giantsFromWords(r.giants);
  // fields at the top or in the wrong section: moved to their own
  const sec = {};
  if (typeof r.realms === 'number' || typeof r.realms === 'boolean') r.realms = { count: typeof r.realms === 'boolean' ? (r.realms ? 1 : 0) : r.realms };   // ("realms": 2, how many)
  for (const s of SECTIONS) sec[s] = isObj(r[s]) ? { ...r[s] } : {};
  for (const s of SECTIONS) if (r[s] != null && !isObj(r[s])) notes.push(`${s} should be a group of settings: left as designed`);
  for (const [k, v] of Object.entries(r)) {
    if (TOP.has(k)) continue;
    const h = homeOf(k, v);
    if (h) { sec[h][k] ??= v; notes.push(`${k} belongs in ${h}: moved there`); } else notes.push(`"${k}" isn't part of a recipe, so it was left out`);
  }
  for (const s of SECTIONS) for (const [k, v] of Object.entries(sec[s])) { if (s === 'giants') continue; const h = homeOf(k, v, s); if (h && h !== s) { sec[h][k] ??= v; delete sec[s][k]; notes.push(`${s}.${k} belongs in ${h}: moved there`); } }
  const D = DEFAULT_RECIPE, out = defaultRecipe();
  out.name = text(r.name, 40).trim() || (input && isObj(input) && Object.keys(input).length ? 'Custom' : D.name);
  out.about = text(r.about, 160).trim() || (out.name === D.name ? D.about : '');
  if (r.format != null && r.format !== RECIPE_FORMAT) notes.push(`format ${r.format} isn't one this version knows: read as format ${RECIPE_FORMAT}`);

  // world
  const w = sec.world;
  out.world.name = text(w.name, 32).trim();
  out.world.intro = text(w.intro, 600).trim();
  out.world.seed = w.seed == null ? '' : text(w.seed, 32).trim();
  for (const k of Object.keys(w)) if (!['name', 'intro', 'seed'].includes(k)) notes.push(`world.${k} isn't a world setting, so it was left out`);

  // land
  const L = sec.land;
  for (const k of LAND_KEYS) out.land[k] = numberIn(L[k], D.land[k], RANGE[k], `land.${k}`, notes);
  out.land.biomes = weighMap(L.biomes, BIOMES.map((b) => b.key), Object.fromEntries(BIOMES.map((b) => [b.key, b.name])), 3, 'land.biomes', notes);
  for (const k of Object.keys(L)) if (!LAND_KEYS.includes(k) && k !== 'biomes') notes.push(`land.${k} isn't a land setting, so it was left out`);

  // places
  const Pl = sec.places;
  for (const k of PLACE_NUMS) out.places[k] = numberIn(Pl[k], D.places[k], RANGE[k], `places.${k}`, notes);
  out.places.storyPlaces = boolOf(Pl.storyPlaces, D.places.storyPlaces, 'places.storyPlaces', notes);
  const placeNames = { ...KIND_NAMES, ...Object.fromEntries(Object.entries(VILLAGE_KINDS).map(([v, n]) => [`village:${v}`, n])) };
  out.places.kinds = weighMap(Pl.kinds, [...PLACE_KINDS, ...VILLAGE_VARIANTS], placeNames, 2, 'places.kinds', notes, (k) => (BIG_PLACES.has(k) || k.startsWith('village:') ? 1 : 2));
  out.places.wonders = weighMap(Pl.wonders ?? Pl.wonderKinds, WONDER_KINDS, WONDER_NAMES, 3, 'places.wonders', notes);
  const nm = isObj(Pl.names) ? Pl.names : Array.isArray(Pl.names) ? { first: Pl.names, second: [] } : {};
  const half = (l) => [...new Set((Array.isArray(l) ? l : typeof l === 'string' ? l.split(/[\s,]+/) : []).map((x) => String(x).trim()).filter((x) => /^[\p{L}' -]{1,12}$/u.test(x)))].slice(0, 32);
  out.places.names = { first: half(nm.first ?? nm.a), second: half(nm.second ?? nm.b) };
  if (out.places.names.first.length < 2 || out.places.names.second.length < 2) {
    if (out.places.names.first.length || out.places.names.second.length) notes.push('places.names needs at least two first halves and two second halves: names as designed');
    out.places.names = { first: [], second: [] };
  }
  const pal = isObj(Pl.palette) ? Pl.palette : {};
  for (const k of ['wall', 'post', 'floor', 'roof']) {
    if (pal[k] == null || pal[k] === '') continue;
    const b = matchKey(String(pal[k]), BUILD_BLOCKS, Object.fromEntries(BUILD_BLOCKS.map((x) => [x, BLOCKS[B[x]]?.name || x])));
    if (b) out.places.palette[k] = b; else notes.push(`places.palette.${k}: "${pal[k]}" isn't a block houses can be built of: left as their land has it`);
  }
  if (pal.shape) { if (ROOF_SHAPES.includes(pal.shape)) out.places.palette.shape = pal.shape; else notes.push(`places.palette.shape is gable or flat: left as designed`); }
  for (const k of Object.keys(Pl)) if (![...PLACE_NUMS, 'storyPlaces', 'kinds', 'wonders', 'wonderKinds', 'names', 'palette'].includes(k)) notes.push(`places.${k} isn't a places setting, so it was left out`);

  // settlements (land 4)
  const St = sec.settlements, eraNames = Object.fromEntries(ERAS.map((e) => [e.key, e.name]));
  const eraKey = (k) => ERA_ALIAS[squash(k)] || matchKey(String(k), ERA_KEYS, eraNames) || ERA_KEYS.find((e) => new RegExp(`\\b${e}\\b`, 'i').test(String(k))) || ERA_KEYS.find((e) => String(k).toLowerCase().split(/[^a-z]+/).some((w) => ERA_ALIAS[w] === e));
  let eras = St.eras ?? St.era;
  if (typeof eras === 'string') eras = eras.split(/\s*(?:,|\band\b|&|\+)\s*/);
  if (Array.isArray(eras)) eras = Object.fromEntries(eras.map((k) => [k, 1]));
  if (St.eras != null && St.era != null && isObj(eras)) { const k = typeof St.era === 'string' ? St.era : null; if (k) eras = { ...eras, [k]: eras[k] ?? 1 }; }
  if (isObj(eras)) {
    const named = {};
    for (const [k, v] of Object.entries(eras)) { const key = ERA_KEYS.includes(k) ? k : eraKey(k); if (key) named[key] = Math.max(named[key] || 0, toNum(v) ?? (toBool(v) ? 1 : 0)); else notes.push(`settlements.eras: "${k}" isn't an era the game has (${ERA_KEYS.join(', ')}), so it was left out`); }
    for (const k of ERA_KEYS) if (named[k] != null) { let n = named[k]; if (n > 3 || n < 0) { notes.push(`settlements.eras: ${k} ${n} is outside 0 to 3: set to ${Math.max(0, Math.min(3, n))}`); n = Math.max(0, Math.min(3, n)); } if (n > 0) out.settlements.eras[k] = Math.round(n * 100) / 100; }
  } else if (eras != null) notes.push('settlements.eras should be eras and their weights, like { "roman": 1 }: frontier villages');
  if (typeof St.citySize === 'string' && toNum(St.citySize) == null) { const w = sizeWord(St.citySize); if (w != null) St.citySize = Math.max(0.5, w); }
  for (const k of SETTLE_NUMS) out.settlements[k] = numberIn(St[k], D.settlements[k], RANGE4[k], `settlements.${k}`, notes);
  const crew = St.crews ?? (isObj(St.pirates) ? (toBool(St.pirates.hostile) ? 'hostile' : 'friendly') : undefined);
  if (crew != null) { const c = typeof crew === 'boolean' ? (crew ? 'hostile' : 'friendly') : /host|raid|enem|attack|fight|danger|mean|cruel/i.test(String(crew)) ? 'hostile' : 'friendly'; out.settlements.crews = c; }
  for (const k of Object.keys(St)) if (!['eras', 'era', ...SETTLE_NUMS, 'crews', 'pirates'].includes(k)) notes.push(`settlements.${k} isn't a settlements setting, so it was left out`);

  // the deep realms (land 5)
  const Rm = sec.realms;
  for (const [k, gk] of Object.entries(REALM_NUMS)) out.realms[k] = numberIn(Rm[k] ?? Rm[gk], D.realms[k], RANGE5[gk], `realms.${k}`, notes);
  let rk = Rm.kinds ?? Rm.realmKinds ?? Rm.kind;
  if (typeof rk === 'string') rk = rk.split(/\s*(?:,|\band\b|&|\+)\s*/);
  if (Array.isArray(rk)) rk = Object.fromEntries(rk.map((k) => [k, 1]));
  if (isObj(rk)) {
    const named = {};
    const realmKey = (k) => { const w = String(k).toLowerCase().match(/[a-z]+/g) || []; return REALM_KINDS.includes(w.join('')) ? w.join('') : w.map((x) => (REALM_KINDS.includes(x) ? x : REALM_ALIAS[x])).find(Boolean); };
    for (const [k, v] of Object.entries(rk)) { const key = realmKey(k); if (key) named[key] = Math.max(named[key] || 0, toNum(v) ?? (toBool(v) ? 1 : 0)); else notes.push(`realms.kinds: "${k}" isn't a kind of realm (${REALM_KINDS.join(', ')}), so it was left out`); }
    for (const k of REALM_KINDS) if (named[k] != null) { const n = Math.max(0, Math.min(3, named[k])); if (n !== named[k]) notes.push(`realms.kinds: ${k} ${named[k]} is outside 0 to 3: set to ${n}`); out.realms.kinds[k] = Math.round(n * 100) / 100; }
  } else if (rk != null) notes.push('realms.kinds should be kinds of realm and their weights, like { "forge": 2 }: every kind alike');
  const folk = Rm.folk ?? Rm.realmFolk;
  if (folk != null) {
    const f = squash(folk), era = ERA_KEYS.includes(f) ? f : ERA_ALIAS[f] || ERA_KEYS.find((e) => String(folk).toLowerCase().includes(e));
    if (REALM_FOLK.includes(f)) out.realms.folk = f;
    else if (/dwar|deep|own|native|default|none/.test(f)) out.realms.folk = 'deep';
    else if (/mix|both|some/.test(f)) out.realms.folk = 'mixed';
    else if (era) out.realms.folk = era;
    else if (/era|age|settle|world/.test(f)) out.realms.folk = 'eras';
    else notes.push(`realms.folk is deep, eras, mixed or an era (${ERA_KEYS.join(', ')}): the deep folk`);
  }
  for (const k of Object.keys(Rm)) if (!['count', 'size', 'depth', 'hidden', 'kinds', 'kind', 'folk', ...Object.values(REALM_NUMS), 'realmKinds', 'realmFolk'].includes(k)) notes.push(`realms.${k} isn't a realms setting, so it was left out`);

  // creatures
  const C = sec.creatures;
  out.creatures.hostile = boolOf(C.hostile, D.creatures.hostile, 'creatures.hostile', notes);
  out.creatures.animals = numberIn(C.animals, 1, NUM_RANGE.animals, 'creatures.animals', notes);
  out.creatures.monsters = numberIn(C.monsters, 1, NUM_RANGE.monsters, 'creatures.monsters', notes);
  out.creatures.spawns = weighMap(C.spawns, SPAWNABLE, Object.fromEntries(SPAWNABLE.map((k) => [k, MOBS[k]?.name || k])), 3, 'creatures.spawns', notes);
  for (const k of Object.keys(C)) if (!['hostile', 'animals', 'monsters', 'spawns'].includes(k)) notes.push(`creatures.${k} isn't a creatures setting, so it was left out`);

  // story (before rules: a starting kit may hold the story's books)
  let books = [];
  if (r.story === undefined || r.story === null || r.story === '') out.story = D.story;
  else if (typeof r.story === 'string') {
    const k = matchKey(r.story, STORY_KEYS, Object.fromEntries(Object.entries(STORIES).map(([id, s]) => [id, s.title])))
      || STORY_KEYS.find((key) => key !== 'none' && new RegExp(`\\b${key}\\b`, 'i').test(r.story));   // ("the moor one")
    if (k) out.story = k;
    else { out.story = 'none'; notes.push(`story "${r.story}" isn't one the game has: no story`); }
  } else if (isObj(r.story)) {
    out.story = repairStory(r.story, notes);
    if (isObj(out.story)) books = out.story.books.map((b) => b.id);
  } else { out.story = 'none'; notes.push('story should be a story\'s name, "none", or a story written as data: no story'); }

  // rules
  const R = sec.rules;
  if (R.mode !== undefined) { const m = matchKey(String(R.mode), MODES); if (m) out.rules.mode = m; else notes.push(`rules.mode is survival, peaceful or creative: survival`); }
  out.rules.dayLength = numberIn(R.dayLength, 1, NUM_RANGE.dayLength, 'rules.dayLength', notes);
  if (R.startKit !== undefined) out.rules.startKit = kitList(R.startKit, 'rules.startKit', notes, books);
  for (const k of ['guestCreative', 'keepInventory', 'goalHints', 'fireSpread']) out.rules[k] = boolOf(R[k], D.rules[k], `rules.${k}`, notes);
  // pets: an object, or just true / false for their digging; its fields at rules' top level find their way in
  const PR = isObj(R.pets) ? { ...R.pets } : R.pets !== undefined ? { digging: R.pets } : {};
  if (R.digging !== undefined) PR.digging ??= R.digging;
  if (R.digMinutes !== undefined) PR.digMinutes ??= R.digMinutes;
  out.rules.pets = { digging: boolOf(PR.digging, D.rules.pets.digging, 'rules.pets.digging', notes), digMinutes: numberIn(PR.digMinutes, D.rules.pets.digMinutes, NUM_RANGE.digMinutes, 'rules.pets.digMinutes', notes) };
  for (const k of Object.keys(PR)) if (!['digging', 'digMinutes'].includes(k)) notes.push(`rules.pets.${k} isn't a pet rule, so it was left out`);
  for (const k of Object.keys(R)) if (!['mode', 'dayLength', 'startKit', 'guestCreative', 'keepInventory', 'goalHints', 'fireSpread', 'pets', 'digging', 'digMinutes'].includes(k)) notes.push(`rules.${k} isn't a rule, so it was left out`);

  // weather
  const Wt = sec.weather;
  const freq = isObj(Wt.frequency) ? Object.fromEntries(Object.entries(Wt.frequency).map(([k, v]) => [WEATHER_ALIAS[squash(k)] || k, v])) : Wt.frequency;
  out.weather.frequency = weighMap(freq, WEATHER_KEYS, {}, 3, 'weather.frequency', notes);
  const WIND_WORDS = { none: 0, calm: 0, still: 0, light: 0.5, breezy: 0.7, breeze: 0.7, normal: 1, windy: 2, blustery: 2, strong: 2.2, gale: 3, gales: 3, gusty: 2, stormy: 2.5, hurricane: 3 };
  const windWord = typeof Wt.wind === 'string' ? WIND_WORDS[squash(Wt.wind)] : undefined;
  out.weather.wind = numberIn(windWord ?? Wt.wind, 1, NUM_RANGE.wind, 'weather.wind', notes);
  const climateOf = (v, where) => {
    const c = CLIMATES.includes(v) ? v : CLIMATE_ALIAS[squash(v)] || matchKey(String(v ?? ''), CLIMATES);
    if (!c) notes.push(`${where} "${v}" isn't a climate (${CLIMATES.join(', ')}): normal`);
    return c || 'normal';
  };
  if (Wt.climate != null && Wt.climate !== '') out.weather.climate = climateOf(Wt.climate, 'weather.climate');
  if (Wt.biomes != null) {
    if (!isObj(Wt.biomes)) notes.push('weather.biomes should be kinds of land and their climates: left as designed');
    else for (const [k, v] of Object.entries(Wt.biomes)) {
      const key = matchKey(k, BIOMES.map((b) => b.key), Object.fromEntries(BIOMES.map((b) => [b.key, b.name])));
      if (!key) { notes.push(`weather.biomes: "${k}" isn't a kind of land the game has, so it was left out`); continue; }
      const c = climateOf(v, `weather.biomes.${key}`);
      if (c !== 'normal') out.weather.biomes[key] = c;
    }
  }
  for (const k of Object.keys(Wt)) if (!['frequency', 'wind', 'climate', 'biomes'].includes(k)) notes.push(`weather.${k} isn't a weather setting, so it was left out`);

  // seasons
  const Se = sec.seasons, DS = D.seasons;
  out.seasons.on = boolOf(Se.on, DS.on, 'seasons.on', notes);
  out.seasons.length = Math.round(numberIn(Se.length ?? Se.seasonLength, DS.length, NUM_RANGE.seasonLength, 'seasons.length', notes));
  const seasonOf = (v, where, dflt) => {
    if (v == null || v === '' || v === false || ['none', 'no', 'off', 'null', 'changing', 'any'].includes(squash(v))) return dflt;
    const words = String(v).toLowerCase().split(/[^a-z]+/);       // "always winter", "endless summer"
    const x = SEASONS.includes(v) ? v : SEASON_ALIAS[squash(v)] || matchKey(String(v), SEASONS) || SEASONS.find((k) => words.includes(k)) || SEASON_ALIAS[words.find((w) => SEASON_ALIAS[w])];
    if (!x) notes.push(`${where} "${v}" isn't a season (${SEASONS.join(', ')}): ${dflt ?? 'none'}`);
    return x || dflt;
  };
  out.seasons.fixed = seasonOf(Se.fixed, 'seasons.fixed', null);
  out.seasons.start = seasonOf(Se.start, 'seasons.start', DS.start);
  out.seasons.winterCrops = numberIn(Se.winterCrops, DS.winterCrops, NUM_RANGE.winterCrops, 'seasons.winterCrops', notes);
  for (const k of Object.keys(Se)) if (!['on', 'length', 'seasonLength', 'fixed', 'start', 'winterCrops'].includes(k)) notes.push(`seasons.${k} isn't a seasons setting, so it was left out`);

  // theme
  const Th = sec.theme;
  if (Th.fog) { out.theme.fog = colour(Th.fog); if (!out.theme.fog) notes.push('theme.fog is a colour like #a0b0c0: left as the land has it'); }
  out.theme.haze = numberIn(Th.haze, 0, NUM_RANGE.haze, 'theme.haze', notes);
  if (out.theme.fog && !out.theme.haze) out.theme.haze = 0.35;
  for (const k of Object.keys(Th)) if (!['fog', 'haze'].includes(k)) notes.push(`theme.${k} isn't a theme setting, so it was left out`);
  // a story's places stay where places are thinned out, unless the recipe says not
  if (out.story !== 'none' && Pl.storyPlaces === undefined) out.places.storyPlaces = true;
  repairGiants(sec.giants, out, notes);
  return { recipe: out, notes };
}

// ---------------------------------------------------------------- a story written as data
// Checks a story against the engine (story.js; stories/README.md) and fixes what it can: every reference
// (a step's character, book, place; a character's place; a place's kinds) must be to something that exists,
// every step of a type a data-only story can use. What can't be fixed is left out, with a note. A story with
// no steps left is no story.
export function repairStory(st, notes = []) {
  const say = (t) => notes.push(`story: ${t}`);
  const s = copy(st);
  const out = { id: CUSTOM_STORY, title: text(s.title, 60).trim() || 'A Story', blurb: text(s.blurb, 160).trim(), bookBase: 9000, start: {}, books: [], places: {}, characters: {}, chapters: [], choices: {} };
  // books
  const ids = new Set(), ns = new Set();
  for (const [i, b] of (Array.isArray(s.books) ? s.books : isObj(s.books) ? Object.entries(s.books).map(([id, v]) => ({ id, ...v })) : []).entries()) {
    if (!isObj(b)) { say(`book ${i + 1} isn't a book: left out`); continue; }
    let id = slug(b.id || b.title || `book${i + 1}`) || `book${i + 1}`;
    while (ids.has(id)) id += '_';
    let n = Number.isInteger(b.n) && b.n >= 1 && b.n <= 999 && !ns.has(b.n) ? b.n : 0;
    if (!n) { n = 1; while (ns.has(n)) n++; }
    const pages = lineList(b.pages ?? b.text, 30, 1200);
    if (!pages.length) { say(`book ${id} has no pages: left out`); continue; }
    ids.add(id); ns.add(n);
    const where = isObj(b.where) ? b.where : {};
    const bk = { n, id, title: text(b.title, 60).trim() || 'An Old Book', author: text(b.author, 60).trim(), pages };
    if (Number.isInteger(b.chronicle) && b.chronicle > 0) bk.chronicle = b.chronicle;
    const sh = (Array.isArray(where.shelves) ? where.shelves : []).filter((k) => SHELF_KINDS.includes(k));
    const ch = (Array.isArray(where.chests) ? where.chests : []).filter((k) => CHEST_KINDS.includes(k));
    if (sh.length || ch.length) bk.where = { ...(sh.length ? { shelves: sh } : {}), ...(ch.length ? { chests: ch, chance: Math.max(0, Math.min(1, toNum(where.chance) ?? 0.1)) } : {}) };
    out.books.push(bk);
  }
  const letter = s.start?.letter ?? s.letter;
  if (letter != null) { if (ids.has(slug(letter))) out.start.letter = slug(letter); else say(`the starting letter "${letter}" isn't one of its books: none`); }
  // places
  const placeNames = { ...KIND_NAMES, ...Object.fromEntries(Object.entries(VILLAGE_KINDS).map(([v, n]) => [`village:${v}`, n])), library: 'Library' };
  const kindList = (l) => (Array.isArray(l) ? l : typeof l === 'string' ? [l] : []).map((k) => matchKey(String(k), STORY_PLACE_KINDS, placeNames)).filter(Boolean);
  for (const [pid0, p0] of Object.entries(isObj(s.places) ? s.places : {})) {
    const pid = slug(pid0);
    let p = p0;
    if (typeof p === 'string' || Array.isArray(p)) p = { kinds: p };
    if (!isObj(p) || !pid) { say(`place ${pid0} isn't a place: left out`); continue; }
    if (toBool(p.home) || p.kinds === 'home' || p.kinds === 'cottage' && !p.then) { out.places[pid] = { home: true }; continue; }
    if (p.one === 'emberhold' || p.kinds === 'emberhold' && !p.then) { out.places[pid] = { one: 'emberhold', ...(['camp', 'keep'].includes(p.part) ? { part: p.part } : {}) }; continue; }
    const kinds = kindList(p.kinds ?? p.kind), then = kindList(p.then);
    const asked = [p.kinds ?? p.kind, p.then].flatMap((l) => (Array.isArray(l) ? l : l != null ? [l] : []));
    const unknown = asked.filter((k) => !kindList([k]).length);
    if (unknown.length) say(`place ${pid}: ${unknown.map((k) => `"${k}"`).join(', ')} isn't a kind of place the game has${kinds.length || then.length ? ', so the others are used' : ''}`);
    if (!kinds.length && !then.length) { say(`place ${pid} has no kinds of place the game has: left out`); continue; }
    out.places[pid] = { kinds: kinds.length ? kinds : then, ...(then.length && kinds.length ? { then } : {}), ...(toNum(p.max) ? { max: Math.max(100, Math.min(2600, Math.round(toNum(p.max)))) } : {}) };
  }
  const placeOk = (id) => id != null && out.places[slug(id)] ? slug(id) : null;
  // characters (who they are; `from` once the steps are known)
  const chars = {};
  for (const [cid0, c] of Object.entries(isObj(s.characters) ? s.characters : {})) {
    const cid = slug(cid0);
    if (!isObj(c) || !cid) { say(`character ${cid0} isn't a character: left out`); continue; }
    // an era's role (eras/: a jarl, a senator, a captain...): its title and colour, and its place if none is given
    const role = ERA_ROLES[slug(c.role)] ? slug(c.role) : null;
    if (c.role != null && !role) say(`${c.name || cid}'s role "${c.role}" isn't one the eras have (${ROLE_KEYS.join(', ')}): none`);
    let at = placeOk(c.at ?? c.place);
    if (!at && role && c.at == null) { at = `${role}_place`; out.places[at] ||= { kinds: [ERA_ROLES[role].at], then: ['village'] }; }
    if (!at) {
      // somewhere to be after all: the story's home (the cottage where the world begins), made if need be
      at = Object.keys(out.places).find((id) => out.places[id].home) || (out.places.home ? null : ((out.places.home = { home: true }), 'home'));
      if (!at) { say(`${c.name || cid} has no place to be (at: "${c.at}"): left out`); continue; }
      say(`${c.name || cid}'s place "${c.at ?? ''}" isn't one of the story's places: at ${at} instead`);
    }
    chars[cid] = { name: text(c.name, 40).trim() || cid, title: text(c.title, 60).trim() || (role ? ERA_ROLES[role].title : ''), at, color: Number.isInteger(c.color) ? Math.max(0, Math.min(11, c.color)) : role ? ERA_ROLES[role].color : 1, from: c.from ?? null, ...(role ? { role } : {}),
      ...(isObj(c.requires) ? { requires: flagMap(c.requires) } : {}), ...(isObj(c.gone) ? { gone: flagMap(c.gone) } : {}),
      talk: Object.fromEntries(Object.entries(isObj(c.talk) ? c.talk : {}).map(([k, v]) => [slug(k), lineList(v, 8)]).filter(([, v]) => v.length)) };
  }
  out.characters = chars;
  // a character by id; one who isn't there is the first character instead (said), so the step still works
  const who = (id) => {
    if (id != null && chars[slug(id)]) return slug(id);
    const first = Object.keys(chars)[0];
    if (first && id != null && id !== '') say(`"${id}" isn't one of the story's characters: ${chars[first].name} instead`);
    return id != null && id !== '' ? first || null : null;
  };
  // chapters and steps
  let chapters = Array.isArray(s.chapters) ? s.chapters : Array.isArray(s.steps) ? [{ id: 'c1', title: out.title, steps: s.steps }] : [];
  chapters = chapters.filter(isObj);
  const stepIds = new Set(), chapIds = new Set();
  for (const [ci, c] of chapters.entries()) {
    let cid = slug(c.id) || `c${ci + 1}`;
    while (chapIds.has(cid)) cid += '_';
    const ch = { id: cid, title: text(c.title, 60).trim() || `Chapter ${ci + 1}`, ...(c.label ? { label: text(c.label, 30) } : {}), steps: [] };
    for (const [si, st0] of (Array.isArray(c.steps) ? c.steps : []).entries()) {
      const step = repairStep(st0, `${cid}.${si + 1}`, { chars, who, placeOk, ids, say });
      if (!step) continue;
      while (stepIds.has(step.id)) step.id += '_';
      stepIds.add(step.id);
      ch.steps.push(step);
    }
    if (ch.steps.length) { chapIds.add(cid); out.chapters.push(ch); } else if (Array.isArray(c.steps) && c.steps.length) say(`chapter ${ch.title} has no steps left: left out`);
  }
  if (!out.chapters.length) { say('no steps the game can run: no story'); return 'none'; }
  for (const c of Object.values(chars)) {
    if (c.from != null && !stepIds.has(c.from)) { if (c.from !== '') say(`${c.name} appears from step "${c.from}", which isn't a step: there from the start`); c.from = null; }
    if (c.from == null) delete c.from;
    for (const k of Object.keys(c.talk)) if (!chapIds.has(k)) delete c.talk[k];
  }
  // choices: one for every choose step
  const given = isObj(s.choices) ? s.choices : {};
  for (const step of out.chapters.flatMap((c) => c.steps)) if (step.type === 'choose') {
    const g = isObj(given[step.choice]) ? given[step.choice] : {};
    out.choices[step.choice] = { title: text(g.title, 60).trim() || step.title || step.choice.replace(/^\w/, (x) => x.toUpperCase()), flag: step.choice };
  }
  // the end
  if (s.end) out.end = text(s.end, 600);
  if (Array.isArray(s.endings)) { const e = s.endings.filter(isObj).map((x) => ({ requires: flagMap(x.requires || {}), text: text(x.text, 600) })).filter((x) => x.text); if (e.length) out.endings = e; }
  if (isObj(s.allies)) { const a = {}; for (const k of ['base', 'house', 'task', 'tasks']) if (toNum(s.allies[k]) != null) a[k] = Math.max(0, Math.round(toNum(s.allies[k]))); if (Object.keys(a).length) out.allies = a; }
  if (isObj(s.stones)) { const st2 = {}; for (const [k, v] of Object.entries(s.stones)) if (STONE_KINDS.includes(k) && lineList(v).length) st2[k] = lineList(v, 8); if (Object.keys(st2).length) out.stones = st2; }
  for (const k of ['siege', 'achievements', 'moved', 'bookBase', 'id']) if (s[k] != null && k !== 'id' && k !== 'bookBase') say(`${k} needs the game's own code, so it was left out`);
  return out;
}
const flagMap = (v) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).map(([k, x]) => [slug(k), slug(x)]).filter(([k, x]) => k && x));
function repairStep(st, fallbackId, { who, placeOk, ids, say }) {
  if (!isObj(st)) { say(`step ${fallbackId} isn't a step: left out`); return null; }
  const sink = { push: (t) => say(t) };
  const id = slug(st.id) || fallbackId;
  const type = String(st.type || '').toLowerCase();
  if (!STEP_DOCS[type]) { say(`step ${id}'s type "${st.type}" isn't one of ${DATA_STEPS.join(', ')}: left out`); return null; }
  if (!DATA_STEPS.includes(type)) { say(`step ${id} (${type}) needs the game's own code: left out`); return null; }
  const books = [...ids];
  const out = { id, type };
  for (const k of ['journal', 'learned']) if (st[k]) out[k] = text(st[k], 600);
  const rum = lineList(st.rumours ?? st.rumors, 6); if (rum.length) out.rumours = rum;
  const ink = (Array.isArray(st.ink) ? st.ink : st.ink ? [st.ink] : []).map(placeOk).filter(Boolean); if (ink.length) out.ink = ink;
  const give = kitList(st.give, `step ${id}'s give`, sink, books); if (give.length) out.give = give;
  if (isObj(st.requires)) out.requires = flagMap(st.requires);
  const need = (cond, what) => { if (!cond) say(`step ${id} (${type}) ${what}: left out`); return !!cond; };
  if (type === 'talk') { out.who = who(st.who); if (!need(out.who, `talks to "${st.who}", who isn't a character`)) return null; const l = lineList(st.say, 10); if (l.length) out.say = l; }
  if (type === 'read') { out.book = ids.has(slug(st.book)) ? slug(st.book) : null; if (!need(out.book, `reads "${st.book}", which isn't one of its books`)) return null; if (toBool(st.shelf)) out.shelf = true; }
  if (type === 'visit' || type === 'rebuild') { out.place = placeOk(st.place); if (!need(out.place, `goes to "${st.place}", which isn't one of its places`)) return null; const a = lineList(st.arrive, 8); if (a.length && type === 'visit') out.arrive = a; }
  if (type === 'bring') {
    out.who = who(st.who); if (!need(out.who, `brings things to "${st.who}", who isn't a character`)) return null;
    out.items = kitList(st.items, `step ${id}'s items`, sink, books); if (!need(out.items.length, 'asks for nothing the game has')) return null;
    for (const k of ['need', 'say']) { const l = lineList(st[k], 8); if (l.length) out[k] = l; }
  }
  if (type === 'rally') {
    out.who = who(st.who); if (!need(out.who, `rallies at "${st.who}", who isn't a character`)) return null;
    out.need = Math.max(0, Math.min(40, Math.round(toNum(st.need) ?? 4)));
    for (const k of ['say', 'need_say']) { const l = lineList(st[k], 8); if (l.length) out[k] = l; }
  }
  if (type === 'choose') {
    out.choice = slug(st.choice) || id.replace(/\W/g, '_');
    if (st.at != null) { out.at = placeOk(st.at); if (!out.at) say(`step ${id}'s choice is offered at "${st.at}", which isn't one of its places: by its people instead`); }
    if (!out.at) delete out.at;
    for (const k of ['title', 'sub']) if (st[k]) out[k] = text(st[k], 60);
    const ask = lineList(st.ask, 6); if (ask.length) out.ask = ask;
    const opts = Array.isArray(st.options) ? Object.fromEntries(st.options.filter(isObj).map((o, i) => [o.id || `opt${i + 1}`, o])) : isObj(st.options) ? st.options : {};
    out.options = {};
    for (const [oid0, o] of Object.entries(opts)) {
      const oid = slug(oid0);
      if (!isObj(o) || !oid) continue;
      const ow = who(o.who);
      if (!ow && !out.at) { say(`step ${id}'s option ${oid} is offered by "${o.who}", who isn't a character: left out`); continue; }
      const opt = { label: text(o.label, 60).trim() || oid, ...(ow ? { who: ow } : {}) };
      for (const k of ['learned', 'confirm', 'done']) if (o[k]) opt[k] = text(o[k], k === 'done' ? 120 : 600);
      const l = lineList(o.say, 8); if (l.length) opt.say = l;
      const g = kitList(o.give, `step ${id}'s option ${oid}`, sink, books); if (g.length) opt.give = g;
      if (o.item) { const it = itemSpec(o.item, books); if (it) opt.item = it; }
      if (isObj(o.requires)) opt.requires = flagMap(o.requires);
      if (Array.isArray(o.after)) opt.after = o.after.map(slug).filter(Boolean);
      if (toBool(o.fallback)) opt.fallback = true;
      out.options[oid] = opt;
    }
    if (!need(Object.keys(out.options).length >= 1, 'has no options anyone can offer')) return null;
  }
  return out;
}

// ---------------------------------------------------------------- what a recipe makes
// The world's land settings (worldgen.js `gen`). The Default recipe's are exactly presetGen('default').
export function recipeGen(recipe) {
  const r = recipe || DEFAULT_RECIPE, p = r.places;
  const story = r.story && r.story !== 'none';
  const g = { v: GEN_VERSION, ...Object.fromEntries(LAND_KEYS.map((k) => [k, r.land[k]])), ...Object.fromEntries(PLACE_NUMS.map((k) => [k, p[k]])),
    story: !!(p.storyPlaces || story), biomes: { ...r.land.biomes } };
  const kinds = { ...p.kinds };
  if (Object.keys(kinds).length) g.kinds = kinds;
  if (Object.keys(p.wonders || {}).length) g.wkinds = { ...p.wonders };
  if (p.names?.first?.length >= 2 && p.names?.second?.length >= 2) g.names = { a: p.names.first, b: p.names.second };
  const pal = Object.fromEntries(Object.entries(p.palette || {}).filter(([, v]) => v));
  if (Object.keys(pal).length) g.palette = pal;
  // land 4's settlements (cleanGen keeps them only in a land 4 world's settings)
  const st = r.settlements || DEFAULT_RECIPE.settlements;
  if (g.v >= 4) { g.eras = { ...st.eras }; for (const k of SETTLE_NUMS) g[k] = st[k]; g.crews = st.crews; }
  // land 5's deep realms (the same: only in a land 5 world's)
  const rm = r.realms || DEFAULT_RECIPE.realms;
  if (g.v >= 5) { for (const [k, gk] of Object.entries(REALM_NUMS)) g[gk] = rm[k]; g.realmKinds = { ...rm.kinds }; g.realmFolk = rm.folk; }
  const gi = r.giants;
  if (g.v >= 4 && gi?.amount > 0 && Object.keys(gi.kinds || {}).length) g.giants = { k: { ...gi.kinds }, n: gi.amount, s: gi.scale };
  // a recipe's own story: the places it sends you to stay, like the Moor Chronicle's
  if (typeof r.story === 'object') {
    const keep = new Set();
    for (const pl of Object.values(r.story.places || {})) for (const k of [...(pl.kinds || []), ...(pl.then || [])]) keep.add(k === 'library' || k.startsWith('village:') ? 'village' : k);
    if (keep.size) g.keep = [...keep];
  }
  return cleanGen(g);
}
// Every world without a recipe of its own is made from the default one.
setDefaultWorld(() => recipeGen(DEFAULT_RECIPE));
// A recipe with these land settings (Customise land): base's everything else.
export function recipeFromGen(gen, base = DEFAULT_RECIPE) {
  const r = copy(base), g = cleanGen(gen && typeof gen === 'object' ? gen : {});
  for (const k of LAND_KEYS) r.land[k] = g[k];
  r.land.biomes = { ...g.biomes };
  for (const k of PLACE_NUMS) r.places[k] = g[k];
  r.places.storyPlaces = !!g.story;
  r.places.kinds = { ...(g.kinds || {}) };
  r.places.wonders = { ...(g.wkinds || {}) };
  if (g.names) r.places.names = { first: g.names.a, second: g.names.b };
  if (g.v >= 4) { r.settlements = { eras: { ...g.eras }, ...Object.fromEntries(SETTLE_NUMS.map((k) => [k, g[k]])), crews: g.crews }; }
  if (g.v >= 5) r.realms = { count: g.realms, size: g.realmSize, depth: g.realmDepth, kinds: { ...g.realmKinds }, folk: g.realmFolk, hidden: g.realmHidden };   // (DEFAULT_RECIPE's order)
  if (g.v >= 4) r.giants = g.giants ? { amount: g.giants.n, scale: g.giants.s, kinds: { ...g.giants.k } } : { ...copy(DEFAULT_RECIPE.giants), scale: r.giants?.scale ?? 2 };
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
  const out = [];
  const line = (k, about) => out.push(compact || !about ? k : `${k}: ${about}`);
  out.push('# Cragmoor world recipe: the parts', 'Amounts: 0 none, 1 as designed, 2 twice as much. Leave out anything that stays as designed.', '');
  out.push('## land (numbers)');
  for (const k of LAND_KEYS) out.push(`${k} ${RANGE[k][0]}-${RANGE[k][1]}: ${LAND_WORDS[k]}`);
  out.push('', '## land.biomes (0 off, 1 normal, 2 more, 3 lots)');
  for (const b of BIOMES) line(b.key, `${b.name}. ${b.about || ''}`.trim());
  out.push('', '## places (numbers 0-3): places, villages, structures; storyPlaces true/false', '## places.kinds (0 none, 1 normal, 2 more; big places at most 1)');
  for (const k of PLACE_KINDS) line(k, `${KIND_NAMES[k]}${PLACE_ABOUT[k] ? `, ${PLACE_ABOUT[k]}` : ''}${BIG_PLACES.has(k) ? ' (big)' : ''}`);
  if (!compact) for (const v of VILLAGE_VARIANTS) line(v, VILLAGE_KINDS[v.slice(8)]);
  out.push('', '## places.wonders (0 none, 1 normal, 3 lots)');
  for (const k of WONDER_KINDS) line(k, WONDER_ABOUT[k] || WONDER_NAMES[k]);
  out.push('', `## places.palette blocks: ${BUILD_BLOCKS.join(', ')}; shape: gable, flat`, '## places.names: { first: [...], second: [...] } halves joined into place names');
  out.push('', `## settlements: eras { era: weight } (none: frontier), ${SETTLE_NUMS.map((k) => `${k} ${RANGE4[k][0]}-${RANGE4[k][1]}`).join(', ')}, crews friendly|hostile (pirates)`);
  for (const e of ERAS) line(e.key, compact ? e.name : `${e.name}: ${e.about}`);
  out.push('', `## realms (deep towns in caverns under ground): count 0-3, size 0.5-2, depth 0.5-2, hidden 0-1, folk ${REALM_FOLK.slice(0, 3).join('|')}|an era, kinds { kind: 0-3 }`);
  for (const k of REALM_KINDS) line(k, REALM_WORDS[k]);
  out.push('', '## creatures: hostile true/false, animals 0-3, monsters 0-3', '## creatures.spawns (0 never, 1 normal, 3 lots)');
  for (const k of SPAWNABLE) line(k, `${MOBS[k]?.name || k}${SPAWNS.monsters[k] != null ? ' (monster, at night)' : SPAWNS.wild.includes(k) ? ' (wild lands only)' : ''}`);
  out.push('', '## rules: mode survival|peaceful|creative, dayLength 0.25-4, startKit [[item, count]], guestCreative, keepInventory, goalHints, fireSpread (true/false), pets { digging true/false, digMinutes 1-30 }');
  out.push(`## items: ${(compact ? COMMON_ITEMS : ITEM_KEYS).join(', ')}`);
  out.push('', `## story: ${STORY_KEYS.map((k) => (k === 'none' ? 'none (free play)' : `${k} (${STORIES[k]?.title})`)).join(', ')}, or a story written as data`);
  out.push(`## weather: frequency { ${WEATHER_KEYS.join(', ')}: 0 never, 1 normal, 3 lots }, wind 0-3 (0 calm, 3 gales), climate ${CLIMATES.join('|')}, biomes { land: climate }`);
  if (!compact) for (const k of WEATHER_KEYS) line(`weather.frequency.${k}`, GROUP_WORDS[k]);
  if (!compact) for (const k of CLIMATES) line(`climate ${k}`, CLIMATE_WORDS[k]);
  out.push(`## seasons: on true/false, length 1-56 (days each; 7 makes a 28-day year), fixed null|${SEASONS.join('|')} (always that season), start ${SEASONS.join('|')}, winterCrops 0-1 (crop growth in winter)`);
  out.push('## theme: fog #rrggbb, haze 0-1', '## world: name, intro (text shown at the start), seed');
  out.push(compact ? `## giants: amount 0-3, scale 1 large|2 huge|3 colossal, kinds { ${GIANT_KINDS.join('|')}: 0-3 }` : `## giants (really big builds): amount 0-3 (0 none), scale 1 large|2 huge|3 colossal, kinds { kind: 0-3 }: ${GIANT_KINDS.map((k) => `${k} (${GIANT_ABOUT[k]})`).join(', ')}`);
  if (!compact) {
    out.push('', '## writing a story: { title, start: { letter: bookId }, books: [{ n, id, title, pages: [...] }], places: { id: { kinds: [...] } | { home: true } }, characters: { id: { name, at: placeId, talk: { chapterId: [...] } } }, chapters: [{ id, title, steps: [...] }], end }');
    out.push('Each step: { id, type, journal, learned, rumours, give, requires } and its type\'s fields:');
    for (const t of DATA_STEPS) out.push(`${t}: ${STEP_DOCS[t].about} Fields: ${Object.entries(STEP_DOCS[t].fields).map(([k, v]) => `${k} (${v})`).join(', ')}`);
    out.push(`character roles (sets title, colour and place): ${ROLE_KEYS.map((k) => `${k} (${ERA_ROLES[k].title})`).join(', ')}`);
    out.push(`story place kinds: ${STORY_PLACE_KINDS.join(', ')}`, `book shelves: ${SHELF_KINDS.join(', ')}`, `chests: ${CHEST_KINDS.join(', ')}`);
  }
  return out.join('\n');
}
// A rough count of a text's tokens (about four characters each), for fitting a prompt.
export const roughTokens = (s) => Math.ceil(String(typeof s === 'string' ? s : JSON.stringify(s)).length / 4);
// A smaller schema for a small model's prompt: the same shape, without the story's insides or descriptions.
export function compactSchema() {
  const s = copy(RECIPE_SCHEMA);
  const strip = (o) => { if (!o || typeof o !== 'object') return; delete o.description; delete o.$id; delete o.$schema; for (const v of Object.values(o)) strip(v); };
  strip(s);
  s.properties.story = { description: 'a built-in story or none', enum: STORY_KEYS };
  s.$defs.item = { enum: COMMON_ITEMS };      // (the common ones: any other item key is still repaired in)
  s.properties.weather.properties.biomes = { type: 'object', additionalProperties: { enum: CLIMATES } };   // (a land kind's key, as land.biomes)
  s.properties.settlements.properties.eras = { type: 'object', propertyNames: { enum: ERA_KEYS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } };   // (shorter: the same eras)
  // weights by key, shorter (the same keys and range: this keeps the compact schema in a small model's budget)
  const byKey = (w) => ({ type: 'object', propertyNames: { enum: Object.keys(w.properties) }, additionalProperties: Object.values(w.properties)[0] });
  s.properties.land.properties.biomes = byKey(s.properties.land.properties.biomes);
  if (s.properties.giants) s.properties.giants.properties.kinds = { type: 'object', propertyNames: { enum: GIANT_KINDS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } };
  // the house blocks' list once, not four times (wall, post, floor, roof): room in the prompt for more
  const pal = s.properties.places.properties.palette?.properties;
  if (pal?.wall?.enum) { s.$defs.block = { enum: pal.wall.enum }; for (const k of ['wall', 'post', 'floor', 'roof']) if (JSON.stringify(pal[k]) === JSON.stringify(s.$defs.block)) pal[k] = { $ref: '#/$defs/block' }; }
  s.properties.realms.properties.kinds = { type: 'object', propertyNames: { enum: REALM_KINDS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } };
  // (shorter: the same kinds of place; the world maker's schema lists them one by one again, maker.js worldSchema)
  s.properties.places.properties.kinds = { type: 'object', propertyNames: { enum: [...PLACE_KINDS, ...VILLAGE_VARIANTS] }, additionalProperties: { type: 'number', minimum: 0, maximum: 2 } };
  return s;
}
