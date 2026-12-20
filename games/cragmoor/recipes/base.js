// The base game: every setting of a Cragmoor world, as designed, in one place. Tuning the base game means
// editing the numbers here (nothing else): every world whose recipe leaves a setting out plays with the value
// here, and each built-in recipe (recipes/) is only what it changes on top of this. A recipe section
// (recipe/sections/<key>.js) owns the setting's meaning, range, repair and what changing it does to a made
// world; its default lives here, under the section's key (bots/cragmoor-recipes.mjs checks every field has
// one, and that no section keeps a default of its own). Plain data only: no imports, so anything may read it.
//
// Amounts: 1 is as designed, 0 none, 2 twice as much. Changing `land`, `places`, `settlements`, `realms` or
// `giants` changes the land of NEW worlds (land pins in the tests will say so); a world already made keeps
// the land it was made with. Everything else is read as the game runs, so it changes every world whose recipe
// doesn't set it.

export default {
  format: 1,
  name: 'Default',
  about: 'Every land and every place, as designed.',
  // the world's name, the words shown when it begins, its seed (empty: random)
  world: { name: '', intro: '', seed: '' },
  // the shape of the ground (worldgen.js DEFAULT_GEN: must stay equal to it, or the default world's land changes)
  land: { size: 1, variety: 1, ocean: 1, mountains: 1, rivers: 1, lakes: 1, trees: 1, plants: 1, caves: 1, ores: 1, volcanic: 1, wonders: 1, underground: 1, biomes: {} },
  // which places stand in the world and how many; place names; what village houses are built of ('' : by their land)
  places: { places: 1, villages: 1, structures: 1, storyPlaces: true, kinds: {}, wonders: {}, names: { first: [], second: [] }, palette: { wall: '', post: '', floor: '', roof: '', shape: '' } },
  // the eras' villages, towns and cities (land 4 and later; DEFAULT_GEN's values)
  settlements: { eras: {}, towns: 0, cities: 0, citySize: 1, walls: 1, ports: 1, detail: 1, crews: 'friendly' },
  // the deep realms (land 5 and later; DEFAULT_GEN's values)
  realms: { count: 1, size: 1, depth: 1, kinds: {}, folk: 'deep', hidden: 0.25 },
  // monsters at night, how many animals and monsters, which creatures turn up (creature -> 0 never .. 3 lots)
  creatures: { hostile: true, animals: 1, monsters: 1, spawns: {} },
  // the mode, the day's length (2: twice as long), what you start with, keeping your things, fire, pets
  rules: { mode: 'survival', dayLength: 1, startKit: [['apple', 3]], guestCreative: false, keepInventory: false, goalHints: false, fireSpread: true, pets: { digging: true, digMinutes: 6 } },
  // the story the world tells: a built-in story's key, 'none', or a story written as data
  story: 'moor',
  // how often each kind of weather comes, the wind, the climate (climate.js)
  weather: { frequency: {}, wind: 1, climate: 'normal', biomes: {} },
  // what the weather does beyond how often each kind comes (weather/)
  skies: { clouds: 1, systems: 1, fronts: true, weatherMatters: true, life: true, water: true, sea: true, events: 1, redMoon: true, winter: true, microclimates: true, seasonal: true },
  // spring, summer, autumn and winter: days each lasts, one that never changes, the first, winter crop growth
  seasons: { on: true, length: 7, fixed: null, start: 'spring', winterCrops: 0.4 },
  // how villagers talk (talk/)
  talk: { chattiness: 1, gossip: 1, hints: 1, unreliable: 0.1, voices: false, model: true, people: {} },
  // pastimes (pastimes/): waystone travel and its cost, roads' speed, noticeboards and bounties, fruit, dishes' buffs, skills and how fast they grow
  pastimes: { fastTravel: true, travelCost: 1, roads: true, boards: true, bounties: 1, fruit: 1, buffs: true, skills: true, skillPace: 1 },
  // living towns (towns/)
  towns: { life: 1, repair: 1, growth: 1, decline: 1, settlers: 1, commissions: true, trust: 3, traders: 1, bandits: 0, economy: 1, festivals: true },
  // what players build together (community/)
  community: { charters: true, movers: 1, projects: 1, projectSize: 1, roles: true, perks: 1, addWorld: 'on', addPieces: 8 },
  // the colour of the air ('' : the land's own) and how thick it is
  theme: { fog: '', haze: 0 },
  // really big builds (land 4 and later): how many, how big (1 large .. 3 colossal), which kinds
  giants: { amount: 0, scale: 2, kinds: {} },
};
