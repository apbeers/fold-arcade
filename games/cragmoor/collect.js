// Cragmoor: things to collect, as data (pure, no imports: defs.js, furniture.js, the world worker and the
// tests read it). Bugs, shells and fossils are all one item, the Specimen (SPECIMEN), with the kind in the
// stack's dmg; the furniture rewards and rare pieces are one item too, the Curio (CURIO). So a hundred-odd
// things to find take three item ids (the net is the third).
//
//   specimen dmg   0..15   bugs (BUGS[dmg])
//                 16..29   shells (SHELLS[dmg - 16])
//                     30   a message bottle (opened by using it: beach.js)
//                     32   an unknown fossil (a villager identifies it: museum.js)
//                 33..47   fossils (FOSSILS[dmg - 33])
//   curio dmg      CURIOS[dmg]: furniture placed like any piece (furniture.js puts them in the decor blocks)
//
// Only ever add to the end of these lists: saves hold the numbers.

export const NET = 249, SPECIMEN = 250, CURIO = 251;
export const SHELL0 = 16, BOTTLE = 30, UNKNOWN_FOSSIL = 32, FOSSIL0 = 33;

// Bugs: where and when each turns up (bugs.js), and how it looks (render.js: body, wings, glow).
// home: 'flowers' | 'grass' | 'trunk' | 'water' | 'sand' | 'any'; when: 'day' | 'night' | 'dawn' | 'dusk' | 'rain';
// shape: 'butterfly' | 'moth' | 'beetle' | 'firefly' | 'dragonfly'; rare: fewer of them
export const BUGS = [
  { key: 'flutterwing', name: 'Meadow Flutterwing', home: 'flowers', when: 'day', shape: 'butterfly', body: '#3a3020', wing: '#f4e8a0', spot: '#c8a040' },
  { key: 'emberadmiral', name: 'Ember Admiral', home: 'flowers', when: 'day', shape: 'butterfly', body: '#2a1a14', wing: '#e0602a', spot: '#2a1a14', biome: ['Meadow', 'Forest'] },
  { key: 'frostskipper', name: 'Frost Skipper', home: 'flowers', when: 'day', shape: 'butterfly', body: '#2a3040', wing: '#8ab8f0', spot: '#e8f4ff', biome: ['Tundra', 'Highlands'] },
  { key: 'lanternbeetle', name: 'Lantern Beetle', home: 'grass', when: 'night', shape: 'firefly', body: '#3a3a20', wing: '#6a6a40', glow: '#d8ff6a' },
  { key: 'ghostwick', name: 'Ghostwick', home: 'water', when: 'night', shape: 'firefly', body: '#30404a', wing: '#8aa0b0', glow: '#9ae8ff', rare: true },
  { key: 'barkback', name: 'Barkback Beetle', home: 'trunk', when: 'day', shape: 'beetle', body: '#6a4a2a', wing: '#8a6038', tree: 'ash' },
  { key: 'mossjaw', name: 'Mossjaw Stag', home: 'trunk', when: 'dusk', shape: 'beetle', body: '#2e4a2a', wing: '#4a6a3a', horns: true, tree: 'pine', rare: true },
  { key: 'reedrunner', name: 'Reedrunner', home: 'water', when: 'day', shape: 'dragonfly', body: '#2ec8b8', wing: '#d8f4f0' },
  { key: 'copperdarter', name: 'Copper Darter', home: 'water', when: 'dusk', shape: 'dragonfly', body: '#d8803a', wing: '#f8e0c0', rare: true },
  { key: 'rainmoth', name: 'Rain Moth', home: 'any', when: 'rain', shape: 'moth', body: '#5a5a66', wing: '#9a9aaa', spot: '#c8c8d8', rare: true },
  { key: 'dawnsylph', name: 'Dawn Sylph', home: 'flowers', when: 'dawn', shape: 'butterfly', body: '#4a2a3a', wing: '#f0a0c8', spot: '#fff0f8', rare: true },
  { key: 'dunescarab', name: 'Dune Scarab', home: 'sand', when: 'day', shape: 'beetle', body: '#e0b030', wing: '#f0d060', biome: ['Desert'] },
  // the wild lands' (kinds: land2.js K, swamps and mangroves); not in the Bugs set, so the museums stay as they are
  { key: 'bogfirefly', name: 'Bog Firefly', home: 'marsh', when: 'night', shape: 'firefly', body: '#2a3020', wing: '#5a6a40', glow: '#f8e86a', kinds: [15, 16], wild: true },
];

// Shells on the beach (beach.js). w: how often (out of the total); look for the icon painter.
export const SHELLS = [
  { key: 'moorspire', name: 'Moorspire', w: 30, look: 'spire', a: '#e8d8c0', b: '#b8906a' },
  { key: 'ripplefan', name: 'Ripplefan', w: 30, look: 'fan', a: '#f0b8a0', b: '#c87860' },
  { key: 'tidecup', name: 'Tidecup', w: 26, look: 'cup', a: '#d8e0e8', b: '#8a98a8' },
  { key: 'sunwhorl', name: 'Sunwhorl', w: 18, look: 'whorl', a: '#f8d870', b: '#c89a30' },
  { key: 'pebblecowl', name: 'Pebblecowl', w: 18, look: 'cowl', a: '#c8a8d8', b: '#8a6a9a' },
  { key: 'starpetal', name: 'Starpetal', w: 6, look: 'star', a: '#ff9a7a', b: '#d8603a' },
  { key: 'moonshell', name: 'Pearl Moonshell', w: 3, look: 'pearl', a: '#f4f0ff', b: '#b8b0d8' },
];

// Fossils: what an unknown fossil turns out to be. look: the icon painter's shape.
export const FOSSILS = [
  { key: 'lizardskull', name: 'Moor-lizard Skull', look: 'skull' },
  { key: 'snailcoil', name: 'Shell-snail Coil', look: 'coil' },
  { key: 'drakeclaw', name: 'Crag Drake Claw', look: 'claw' },
  { key: 'fernwing', name: 'Fernwing Imprint', look: 'leafprint' },
  { key: 'boartusk', name: 'Old Boar Tusk', look: 'tusk' },
  { key: 'glassfin', name: 'Glassfin Spine', look: 'spine' },
  { key: 'molejaw', name: 'Burrow-mole Jaw', look: 'jaw' },
  { key: 'thunderplume', name: 'Thunderbird Plume', look: 'plume' },
  { key: 'stoneback', name: 'Stoneback Plate', look: 'plate' },
  { key: 'strideregg', name: 'Great Strider Egg', look: 'egg' },
];

// The Specimen's kinds by dmg: { key, name, tile, family, i } (holes between the families).
export const SPECIMEN_KINDS = [];
BUGS.forEach((b, i) => { SPECIMEN_KINDS[i] = { key: 'bug_' + b.key, name: b.name, tile: 'bug_' + b.key, family: 'bug', i }; });
SHELLS.forEach((s, i) => { SPECIMEN_KINDS[SHELL0 + i] = { key: 'shell_' + s.key, name: s.name, tile: 'shell_' + s.key, family: 'shell', i }; });
SPECIMEN_KINDS[BOTTLE] = { key: 'bottle', name: 'Message Bottle', tile: 'bottle', family: 'bottle', i: 0 };
SPECIMEN_KINDS[UNKNOWN_FOSSIL] = { key: 'unknownfossil', name: 'Unknown Fossil', tile: 'fossil_unknown', family: 'unknown', i: 0 };
FOSSILS.forEach((f, i) => { SPECIMEN_KINDS[FOSSIL0 + i] = { key: 'fossil_' + f.key, name: f.name, tile: 'fossil_' + f.key, family: 'fossil', i }; });

// Curios: special furniture. The first six are the collection book's rewards (one per set, and one for every
// set); the rest are rare pieces the travelling seller brings and a five-star home wins. block: which decor block
// it sits in (furniture.js); parts: its box model, like furniture.js's KINDS (sixteenths of a block, front south).
const box = (x0, y0, z0, x1, y1, z1, t, o = {}) => ({ b: [x0, y0, z0, x1, y1, z1], t, ...o });
const PINE = 'pineplanks';
const PLINTH = (t) => [box(2, 0, 2, 14, 2, 14, t), box(3, 2, 3, 13, 3, 13, 'gilt')];
export const CURIOS = [
  { key: 'fishtank', name: 'Fish Tank', block: 'decor', parts: [
    box(0, 0, 2, 16, 3, 14, PINE), box(0.5, 3, 2.5, 15.5, 4, 13.5, 'sand'),
    box(4, 4, 7, 8, 6.5, 8, 'wool_orange'), box(9, 7, 6, 12, 9, 7, 'wool_yellow'), box(11, 4, 9, 12, 9, 10, 'fern', { cross: true }),
    box(0.5, 3, 2.5, 15.5, 14, 13.5, 'caseglass'), box(0, 14, 2, 16, 15, 14, PINE)] },
  { key: 'terrarium', name: 'Bug Terrarium', block: 'decor', parts: [
    box(2, 0, 2, 14, 2, 14, PINE), box(2.5, 2, 2.5, 13.5, 4, 13.5, { side: 'dirt', top: 'turf_top', bottom: 'dirt' }),
    box(4, 4, 4, 12, 11, 12, 'fern', { cross: true }), box(9, 8, 6, 11, 9, 7, 'wool_yellow'), box(5, 6, 9, 6.5, 7, 10, 'wool_blue'),
    box(2.5, 2, 2.5, 13.5, 13, 13.5, 'caseglass'), box(2, 13, 2, 14, 14, 14, PINE)] },
  { key: 'shelllamp', name: 'Shell Lamp', block: 'decorlit', parts: [
    box(5, 0, 5, 11, 1.5, 11, 'sandstone'), box(7, 1.5, 7, 9, 7, 9, PINE),
    box(3, 7, 3, 13, 14, 13, { side: 'shelllamp', top: 'shelllamp', bottom: 'torch_top' }), box(6, 14, 6, 10, 15.5, 10, 'shelllamp')] },
  { key: 'skeleton', name: 'Moor-lizard Skeleton', block: 'decor', parts: [
    box(0, 0, 3, 16, 2, 13, 'stonebrick'),
    box(7, 2, 7, 8, 7, 8, 'bone'), box(3, 6, 7, 13, 8, 9, 'bone'), box(12, 7, 6.5, 15.5, 10, 9.5, 'bone'),
    box(4, 2, 6, 5, 6, 7, 'bone'), box(4, 2, 9, 5, 6, 10, 'bone'), box(10, 2, 6, 11, 6, 7, 'bone'), box(10, 2, 9, 11, 6, 10, 'bone'),
    box(0.5, 5, 7.5, 3, 6, 8.5, 'bone'), box(5, 8, 7.5, 6, 10, 8.5, 'bone'), box(8, 8, 7.5, 9, 10.5, 8.5, 'bone')] },
  { key: 'fountain', name: 'Bloom Fountain', block: 'decor', parts: [
    box(1, 0, 1, 15, 4, 15, { side: 'stonebrick', top: 'water', bottom: 'stonebrick' }), box(6, 4, 6, 10, 9, 10, 'stoneslab'), box(4, 9, 4, 12, 10, 12, 'stoneslab_top'),
    box(1, 4, 1, 5, 10, 5, 'redbloom', { cross: true }), box(11, 4, 11, 15, 10, 15, 'goldbloom', { cross: true }), box(11, 4, 1, 15, 10, 5, 'frostbell', { cross: true }), box(1, 4, 11, 5, 10, 15, 'goldbloom', { cross: true })] },
  { key: 'cup', name: 'Collector’s Cup', block: 'decor', parts: [
    box(4, 0, 4, 12, 2, 12, 'stonebrick'), box(6.5, 2, 6.5, 9.5, 6, 9.5, 'gilt'), box(4, 6, 4, 12, 13, 12, 'gilt'), box(2.5, 8, 7, 4, 12, 9, 'gilt'), box(12, 8, 7, 13.5, 12, 9, 'gilt')] },
  { key: 'globe', name: 'Brass Globe', block: 'decor', parts: [
    box(5, 0, 5, 11, 1, 11, 'gilt'), box(7.5, 1, 7.5, 8.5, 4, 8.5, 'gilt'), box(4, 4, 4, 12, 12, 12, { side: 'globe', top: 'globe', bottom: 'globe' }), box(7.5, 12, 7.5, 8.5, 13.5, 8.5, 'gilt')] },
  { key: 'shipbottle', name: 'Ship in a Bottle', block: 'decor', parts: [
    box(3, 0, 6, 4, 2, 10, PINE), box(12, 0, 6, 13, 2, 10, PINE),
    box(5, 4, 7.5, 11, 5.5, 8.5, 'oldplanks'), box(7.5, 5.5, 7.8, 8.2, 9, 8.2, PINE), box(6, 6, 7.9, 10, 8.5, 8.1, 'wool_white'),
    box(1, 2, 5, 15, 10, 11, 'caseglass'), box(15, 5, 7, 16, 7, 9, 'barrel_top')] },
  { key: 'musicbox', name: 'Music Box', block: 'decor', parts: [
    box(3, 0, 4, 13, 5, 12, { side: 'ashplanks', top: 'gilt', bottom: 'ashplanks', front: 'ashplanks' }), box(3, 5, 11, 13, 12, 12, 'gilt'), box(7, 5, 7, 9, 7, 9, 'wool_pink')] },
  { key: 'starlantern', name: 'Star Lantern', block: 'decorlit', parts: [
    box(6, 0, 6, 10, 1, 10, 'gilt'), box(4, 1, 4, 12, 9, 12, { side: 'starlantern', top: 'starlantern', bottom: 'starlantern' }), box(6, 9, 6, 10, 10, 10, 'gilt'), box(7.5, 10, 7.5, 8.5, 12, 8.5, 'gilt')] },
  // the places of the fourth batch (explore.js): a witch's hut, the wizard's tower, the island hermit's and quest rewards
  { key: 'cauldron', name: 'Bubbling Cauldron', block: 'decorlit', parts: [
    box(2, 2, 2, 14, 11, 14, { side: 'cauldron', top: 'brewbubble', bottom: 'cauldron' }), box(1, 10, 1, 15, 12, 15, 'cauldron'),
    box(3, 0, 3, 5, 2, 5, 'cauldron'), box(11, 0, 3, 13, 2, 5, 'cauldron'), box(3, 0, 11, 5, 2, 13, 'cauldron'), box(11, 0, 11, 13, 2, 13, 'cauldron')] },
  { key: 'herbs', name: 'Hanging Herbs', block: 'decorsoft', wall: true, parts: [
    box(0, 14, 0, 16, 15, 2, PINE), box(1, 6, 1, 6, 14, 4, 'herbbunch', { cross: true }), box(6, 5, 1, 11, 14, 4, 'herbbunch', { cross: true }), box(11, 7, 1, 16, 14, 4, 'herbbunch', { cross: true })] },
  { key: 'crystalball', name: 'Seeing Crystal', block: 'decorlit', parts: [
    box(4, 0, 4, 12, 2, 12, 'gilt'), box(6, 2, 6, 10, 4, 10, 'gilt'), box(4, 4, 4, 12, 12, 12, { side: 'seeingglass', top: 'seeingglass', bottom: 'seeingglass' })] },
  { key: 'catbasket', name: 'Cat Basket', block: 'decor', parts: [
    box(1, 0, 2, 15, 1, 14, 'hay_top'), box(1, 1, 2, 15, 5, 3, 'hay_side'), box(1, 1, 13, 15, 5, 14, 'hay_side'), box(1, 1, 3, 2, 5, 13, 'hay_side'), box(14, 1, 3, 15, 5, 13, 'hay_side'),
    box(2, 1, 3, 14, 2.5, 13, 'wool_purple')] },
  { key: 'orrery', name: 'Brass Orrery', block: 'decor', parts: [
    box(5, 0, 5, 11, 1, 11, 'gilt'), box(7.5, 1, 7.5, 8.5, 9, 8.5, 'gilt'), box(6, 8, 6, 10, 12, 10, 'sunore'),
    box(0, 9, 7.5, 7, 10, 8.5, 'gilt'), box(0, 10, 7, 2, 12, 9, 'globe'), box(9, 9.5, 7.5, 16, 10.5, 8.5, 'gilt'), box(14, 10.5, 7, 16, 12.5, 9, 'starlantern')] },
  // the Lands and Wonders sets' rewards
  { key: 'cairn', name: 'Wayfarer’s Cairn', block: 'decor', parts: [
    box(2, 0, 2, 14, 3, 14, 'stone'), box(3.5, 3, 3, 12, 6, 12.5, 'basalt'), box(4.5, 6, 5, 11, 8.5, 11, 'sandstone'),
    box(5.5, 8.5, 5.5, 10, 11, 10, 'stone'), box(6.5, 11, 6.5, 9.5, 13, 9.5, 'saltcrust'), box(7.3, 13, 7.3, 8.7, 15.5, 8.7, 'skyironore')] },
  { key: 'geodelamp', name: 'Geode Lamp', block: 'decorlit', parts: [
    box(3, 0, 3, 13, 2, 13, 'basalt'), box(2, 2, 2, 14, 9, 14, 'geode'), box(4, 9, 4, 12, 11, 12, 'geode'),
    box(4.5, 3, 1.5, 11.5, 8, 2, 'crystal'), box(5, 9, 5, 11, 14, 11, 'crystal', { cross: true }), box(2, 9, 7, 14, 13, 9, 'crystalbud', { cross: true })] },
  // the dungeons' bosses' trophies (mobs/bosses.js `trophy`, dungeons/boss.js): one each, on a plinth
  { key: 'tr_gravelgut', name: 'Gravelgut’s Lamp-eye', block: 'decorlit', trophy: 'gravelgut', parts: [...PLINTH('darkplanks'),
    box(4, 3, 4, 12, 7, 12, 'rubble'), box(5, 7, 5, 11, 10, 11, 'oldplanks'), box(6, 8, 11, 10, 11, 12, { side: 'lantern', top: 'lantern', bottom: 'lantern' })] },
  { key: 'tr_hollowabbot', name: 'Hollow Abbot’s Censer', block: 'decorlit', trophy: 'hollowabbot', parts: [...PLINTH('stonebrick'),
    box(7.5, 3, 7.5, 8.5, 13, 8.5, 'gilt'), box(5, 13, 7.5, 11, 14, 8.5, 'gilt'), box(5.5, 6, 5.5, 10.5, 10, 10.5, { side: 'gilt', top: 'glowgel', bottom: 'gilt' })] },
  { key: 'tr_barrowjarl', name: 'Barrow Jarl’s Horned Helm', block: 'decor', trophy: 'barrowjarl', parts: [...PLINTH('pinelog'),
    box(4.5, 3, 4.5, 11.5, 9, 11.5, 'wool_silver'), box(4, 3, 4, 12, 4, 12, 'iron_helm'), box(2, 7, 7, 4.5, 12, 9, 'bone'), box(11.5, 7, 7, 14, 12, 9, 'bone')] },
  { key: 'tr_bonelegate', name: 'Bone Legate’s Standard', block: 'decor', trophy: 'bonelegate', parts: [...PLINTH('marble'),
    box(7.5, 3, 7.5, 8.5, 15, 8.5, PINE), box(4, 10, 7.6, 12, 14, 8.4, 'wool_red'), box(6, 14, 7, 10, 16, 9, 'gilt')] },
  { key: 'tr_gildedsleeper', name: 'Gilded Death Mask', block: 'decor', trophy: 'gildedsleeper', parts: [...PLINTH('sandstone'),
    box(5, 3, 6, 11, 12, 10, 'gilt'), box(3.5, 5, 6.5, 5, 11, 9.5, 'wool_blue'), box(11, 5, 6.5, 12.5, 11, 9.5, 'wool_blue'), box(6, 8, 10, 10, 9, 10.3, 'jade')] },
  { key: 'tr_ashblade', name: 'Ashblade’s Broken Sword', block: 'decor', trophy: 'ashblade', parts: [...PLINTH('lacquer'),
    box(3, 3, 7, 13, 4, 9, 'darkplanks'), box(4, 4, 7.6, 12, 5, 8.4, 'iron_sword'), box(3, 4, 7.4, 5, 6, 8.6, 'wool_red'), box(9, 5, 7.6, 12, 6, 8.4, 'charred')] },
  { key: 'tr_jadecoatl', name: 'Jade Serpent Mask', block: 'decor', trophy: 'jadecoatl', parts: [...PLINTH('relief'),
    box(4.5, 3, 5, 11.5, 10, 11, 'jade'), box(3, 9, 6, 13, 13, 7, 'wool_red'), box(4, 12, 5.5, 12, 14, 6.5, 'wool_yellow'), box(6, 5, 11, 10, 6, 11.4, 'gilt')] },
  { key: 'tr_kilnheart', name: 'Kilnheart Ember', block: 'decorlit', trophy: 'kilnheart', parts: [...PLINTH('jadetile'),
    box(4, 3, 4, 12, 4, 12, 'terracotta'), box(5, 4, 5, 11, 10, 11, { side: 'terracotta', top: 'magma', bottom: 'terracotta' }), box(6.5, 10, 6.5, 9.5, 13, 9.5, 'magma')] },
  { key: 'tr_brineharrow', name: 'Brineharrow’s Anchor', block: 'decor', trophy: 'brineharrow', parts: [...PLINTH('oldplanks'),
    box(7.3, 3, 7.3, 8.7, 15, 8.7, 'iron_helm'), box(4, 3, 7.3, 12, 4.5, 8.7, 'iron_helm'), box(3, 4.5, 7.3, 4.5, 7, 8.7, 'iron_helm'), box(11.5, 4.5, 7.3, 13, 7, 8.7, 'iron_helm'), box(5.5, 13, 7.3, 10.5, 14, 8.7, 'iron_helm')] },
];
export const TROPHIES = CURIOS.map((c, i) => (c.trophy ? i : -1)).filter((i) => i >= 0);
// Brews (item 252, explore.js's witch huts, the hermit, the Cooking Pot): drunk like food (hold X), each with its
// effect (brews.js). Only ever add to the end.
export const BREW = 252;
export const BREWS = [
  { key: 'mend', name: 'Mending Brew', col: '#e8506a', what: 'heals 8 health at once' },
  { key: 'sight', name: 'Glowsight Brew', col: '#7ae0ff', what: 'lets you see in the dark for 3 minutes' },
  { key: 'swift', name: 'Swiftfoot Brew', col: '#a8f05a', what: 'makes you quicker for 2 minutes' },
  { key: 'warm', name: 'Hearthwarm Brew', col: '#ff9a3a', what: 'keeps you warm and slows hunger for 5 minutes' },
];
export const BREW_KINDS = BREWS.map((b, i) => ({ key: 'brew_' + b.key, name: b.name, tile: 'brew_' + b.key, family: 'brew', i }));
export const CURIO_KINDS = CURIOS.map((c, i) => ({ key: 'curio_' + c.key, name: c.name, decor: c, family: 'curio', i }));
export const RARE_CURIOS = [6, 7, 8, 9];          // what the travelling seller and a five-star home give
export const HERMIT_CURIOS = [12, 14];       // the island hermit's own (the crystal, the orrery)
export const QUEST_CURIOS = [6, 7, 8, 9, 10, 11, 13];   // what villagers give for a finished task

// The kinds of land (land2.js KINDS: keep in step) and the wonders the book's Lands and Wonders sets count
// (geysers.js notices them). Only ever add to the end.
export const LAND_KINDS = 32;
export const WONDERS = {
  volcano: 'Volcano', crater: 'Star crater', geyser: 'Geyser', vent: 'Hot vent', sinkhole: 'Sinkhole', cenote: 'Cenote',
  arch: 'Natural arch', bridge: 'Stone bridge', stack: 'Sea stack', seaarch: 'Sea arch', falls: 'Waterfall',
  boulder: 'Glacial boulder', log: 'Fallen log',
  lush: 'Lush cave', drip: 'Dripstone cave', crystal: 'Crystal cavern', tube: 'Lava tube', cavelake: 'Underground lake', lavapool: 'Deep lava pool',
};
// A wonder's picture in the book: a block that says it.
export const WONDER_ICON = { volcano: 'obsidian', crater: 'skyironore', geyser: 'sinter', vent: 'magma', sinkhole: 'dirt', cenote: 'vine', arch: 'sandstone',
  bridge: 'stonebrick', stack: 'stone', seaarch: 'coral', falls: 'packedice', boulder: 'granite', log: 'pinelog',
  lush: 'glowvine', drip: 'stalagmite', crystal: 'crystalbud', tube: 'basalt', cavelake: 'clay', lavapool: 'magma' };

// The collection book's sets: each entry is an item (and its dmg). Fish and flowers are ordinary items.
const FISH_IDS = [189, 190, 191, 192, 193];
const FLOWER_IDS = [32, 33, 98, 34, 114, 36];
export const SETS = [
  { key: 'fish', name: 'Fish', reward: 0, entries: FISH_IDS.map((id) => ({ id, dmg: 0 })) },
  { key: 'bugs', name: 'Bugs', reward: 1, entries: BUGS.flatMap((b, i) => (b.wild ? [] : [{ id: SPECIMEN, dmg: i }])) },
  { key: 'shells', name: 'Shells', reward: 2, entries: SHELLS.map((_, i) => ({ id: SPECIMEN, dmg: SHELL0 + i })) },
  { key: 'fossils', name: 'Fossils', reward: 3, entries: FOSSILS.map((_, i) => ({ id: SPECIMEN, dmg: FOSSIL0 + i })) },
  { key: 'flowers', name: 'Flowers', reward: 4, entries: FLOWER_IDS.map((id) => ({ id, dmg: 0 })) },
  // places, not things: every kind of land you've walked into (S.biomesSeen, land2.js KINDS) and every wonder of
  // nature and kind of cave you've found (S.wondersSeen, geysers.js); book.js reads them, not your bag
  { key: 'lands', name: 'Lands', reward: 15, seen: 'lands', entries: Array.from({ length: LAND_KINDS }, (_, i) => ({ id: 0, dmg: i, land: i })) },
  { key: 'wonders', name: 'Wonders', reward: 16, seen: 'wonders', entries: Object.keys(WONDERS).map((w, i) => ({ id: 0, dmg: i, wonder: w })) },
  // the dungeons' bosses' trophies (land 7): `optional`, so it never stands between you and every set done (book.js)
  { key: 'trophies', name: 'Trophies', reward: 14, optional: true, entries: [] },
];
SETS.find((x) => x.key === 'trophies').entries = CURIOS.flatMap((c, i) => (c.trophy ? [{ id: CURIO, dmg: i }] : []));
export const ALL_SETS_REWARD = 5;
export const entryKey = (id, dmg = 0) => `${id}:${dmg || 0}`;
// The set a stack belongs to, or null.
const SET_OF = new Map();
SETS.forEach((s) => { if (!s.seen) s.entries.forEach((e, i) => SET_OF.set(entryKey(e.id, e.dmg), { set: s, i })); });
export const bookEntry = (slot) => (slot ? SET_OF.get(entryKey(slot.id, slot.dmg)) || null : null);
export const ENTRY_COUNT = SETS.reduce((n, s) => n + (s.seen || s.optional ? 0 : s.entries.length), 0);   // things to collect (Lands and Wonders aren't things)
