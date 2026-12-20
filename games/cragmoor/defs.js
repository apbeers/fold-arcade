// Everything Cragmoor is made of: blocks, items, tools, armor and crafting recipes.
// Pure data plus a few lookups, shared by the world worker, the game and the tests.
//
// Block and item ids share one number space (see "ids" below): blocks are 1..127 and
// 256..4095 (each also an item you can carry and place), items only are 128..255 and
// 4096 up. Textures are named tiles in one atlas; textures.js paints them.

import { KINDS, PAINTINGS, decorKind, decorBounds, CASE_KIND } from './furniture.js';
import { NET, SPECIMEN, CURIO, SPECIMEN_KINDS, CURIO_KINDS, CURIOS, UNKNOWN_FOSSIL, BREW, BREW_KINDS } from './collect.js';

export const CHUNK = 16;            // chunk width and depth, in blocks
export const HEIGHT = 128;          // world height
export const SEA = 40;              // sea level: water fills up to this y (exclusive)
export const MAX_LIGHT = 15;

// ---------------------------------------------------------------- ids
// One number space for blocks and items, so a bag slot, a chest or a loose item holds either.
// The first ranges are the ones every save already uses; the second ones are new room:
//   blocks:     1..127,   then 256..4095     (chunks keep block ids in 16 bits, Uint16Array)
//   items only: 128..255, then 4096..65535
// Never renumber a shipped id: saves keep them. Test with isBlock(id), never id < 128.
export const BLOCK_ID_MAX = 4096;          // block ids are below this
export const ITEM_ID_MAX = 65536;          // and every id below this
export const isBlock = (id) => Number.isInteger(id) && id >= 0 && (id < 128 || (id >= 256 && id < BLOCK_ID_MAX));
export const isItemOnly = (id) => Number.isInteger(id) && ((id >= 128 && id < 256) || (id >= BLOCK_ID_MAX && id < ITEM_ID_MAX));

// ---------------------------------------------------------------- tiles

// The atlas: 16 tiles a row, ATLAS_ROWS rows (textures.js paints it; mesh.js and render.js map into it).
export const ATLAS_ROWS = 64;
export const TILES = [];
const tileIndex = new Map();
export function tile(name) {
  if (!tileIndex.has(name)) { tileIndex.set(name, TILES.length); TILES.push(name); }
  return tileIndex.get(name);
}

// ---------------------------------------------------------------- blocks

// Shapes: cube | cutout (cube you can see through: leaves, glass) | liquid | cross
// (plants) | torch | slab | door | ladder | bed | cactus | lantern | fence | gate | crop.
export const BLOCKS = [];      // id -> def (sparse: see the id ranges above)
export const BLOCK_LIST = [];  // every block def, in the order made
export const B = {};      // key -> id
export const ITEMS = [];   // id -> def (blocks included; sparse)
export const I = {};       // key -> id
let UNKNOWN = null;             // the stand-in for a block id this version doesn't have (below)
const HIGH_ICONS = new Map();   // id (256 up) -> its place in the icon sheet after the first 384 cells (iconCell)

// Flat lookup tables for the hot loops (mesher, lighting, physics), by block id.
export const OPAQUE = new Uint8Array(BLOCK_ID_MAX);
export const FILTER = new Uint8Array(BLOCK_ID_MAX);
export const EMIT = new Uint8Array(BLOCK_ID_MAX);
export const SOLID = new Uint8Array(BLOCK_ID_MAX);
export const SHAPE = new Uint8Array(BLOCK_ID_MAX);   // index into SHAPES
export const SHAPES = ['none', 'cube', 'cutout', 'liquid', 'cross', 'torch', 'slab', 'door', 'ladder', 'bed', 'cactus', 'lantern', 'fence', 'gate', 'crop', 'carpet', 'lever', 'button', 'plate', 'pot', 'rail', 'campfire', 'decor', 'sign'];

function block(id, key, name, o = {}) {
  if (!isBlock(id)) throw new Error(`block ${key}: ${id} is not a block id (1-127 or 256-${BLOCK_ID_MAX - 1})`);
  if ((BLOCKS[id] && BLOCKS[id] !== UNKNOWN) || ITEMS[id]) throw new Error(`block ${key}: id ${id} is taken`);
  const shape = o.shape || 'cube';
  const t = o.tex || key;
  const faces = typeof t === 'string' ? { top: t, bottom: t, side: t } : { top: t.top || t.side, bottom: t.bottom || t.top || t.side, side: t.side };
  const def = {
    id, key, name, shape,
    top: tile(faces.top), bottom: tile(faces.bottom), side: tile(faces.side),
    // Collides with players and mobs.
    solid: o.solid ?? !['cross', 'liquid', 'torch', 'ladder', 'crop'].includes(shape),
    // Fills its whole cell and hides the faces next to it.
    opaque: o.opaque ?? shape === 'cube',
    // How much sky and block light it soaks up as light passes through (15 = blocks it).
    filter: o.filter ?? (shape === 'cube' ? 15 : 0),
    light: o.light || 0,
    hardness: o.hardness ?? 1,     // seconds to break by hand when no tool is needed
    tool: o.tool || null,          // pick | axe | shovel: the tool that breaks it fastest
    tier: o.tier || 0,             // tool tier needed for it to drop anything
    drop: o.drop === undefined ? id : o.drop,    // item id, null, or (rand) => [id, n] | null
    gravity: !!o.gravity,
    climb: !!o.climb,
    replace: !!o.replace,          // placing a block may overwrite it (air, water, tufts)
    needsSupport: !!o.needsSupport,
    tint: o.tint || null,
    bed: !!o.bed,                  // you can sleep in it
    color: o.color ?? null,        // index into COLORS (wool, carpets, beds)
    place: o.place ?? true,        // can be carried and placed
    icon: o.icon ? tile(o.icon) : null,   // inventory picture, when the block's faces don't make one
    crop: o.crop || null,          // { next: id of the next stage | null when ripe }
    // looks picked by meta & 3 (a cube only): [{ top, side, bottom }] tiles, like the def's own
    variants: o.variants ? o.variants.map((v) => { const f = typeof v === 'string' ? { side: v } : v; return { top: tile(f.top || f.side), bottom: tile(f.bottom || f.top || f.side), side: tile(f.side) }; }) : null,
  };
  if (!SHAPES.includes(shape)) throw new Error(`block ${key}: unknown shape ${shape}`);
  BLOCKS[id] = def;
  BLOCK_LIST.push(def);
  B[key] = id;
  OPAQUE[id] = def.opaque ? 1 : 0;
  FILTER[id] = def.filter;
  EMIT[id] = def.light;
  SOLID[id] = def.solid ? 1 : 0;
  SHAPE[id] = SHAPES.indexOf(shape);
  if (def.place) { ITEMS[id] = { id, key, name, block: id, stack: 64, icon: null }; I[key] = id; if (id >= 256) HIGH_ICONS.set(id, HIGH_ICONS.size); }
  return def;
}
// A block made after this file loads (the tests' high-id block, a mod): same as block() above.
// The world worker has its own copy of this file, so a block meant for play goes in this file.
export const addBlock = (id, key, name, o) => block(id, key, name, o);

const chance = (p, id, n = 1) => (r) => (r() < p ? [id, n] : null);

block(0, 'air', 'Air', { shape: 'none', solid: false, opaque: false, filter: 0, replace: true, drop: null, place: false });
block(1, 'stone', 'Stone', { hardness: 1.5, tool: 'pick', tier: 1, drop: 14 });
block(2, 'dirt', 'Dirt', { hardness: 0.5, tool: 'shovel' });
block(3, 'turf', 'Turf', { tex: { top: 'turf_top', side: 'turf_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
block(4, 'sand', 'Sand', { hardness: 0.5, tool: 'shovel', gravity: true });
block(5, 'gravel', 'Gravel', { hardness: 0.6, tool: 'shovel', gravity: true, drop: (r) => [r() < 0.12 ? 4109 : 5, 1] });   // now and then a flint (fire.js)
block(6, 'mantle', 'Mantle Rock', { hardness: Infinity, drop: null, place: false });
block(7, 'water', 'Water', { shape: 'liquid', opaque: false, filter: 2, hardness: Infinity, replace: true, drop: null, place: false });
block(8, 'ashlog', 'Ashwood Log', { tex: { top: 'ashlog_top', side: 'ashlog' }, hardness: 2, tool: 'axe' });
block(9, 'ashleaves', 'Ashwood Leaves', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe',
  drop: (r) => { const x = r(); return x < 0.05 ? [136, 1] : x < 0.11 ? [44, 1] : null; } });
block(10, 'pinelog', 'Pine Log', { tex: { top: 'pinelog_top', side: 'pinelog' }, hardness: 2, tool: 'axe' });
block(11, 'pineleaves', 'Pine Needles', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe', drop: chance(0.08, 45) });
block(12, 'ashplanks', 'Ashwood Planks', { hardness: 2, tool: 'axe' });
block(13, 'pineplanks', 'Pine Planks', { hardness: 2, tool: 'axe' });
block(14, 'rubble', 'Rubble', { hardness: 2, tool: 'pick', tier: 1 });
block(15, 'coalore', 'Coal Seam', { hardness: 3, tool: 'pick', tier: 1, drop: (r) => [129, r() < 0.2 ? 2 : 1] });
block(16, 'copperore', 'Copper Ore', { hardness: 3, tool: 'pick', tier: 2 });
block(17, 'ironore', 'Iron Ore', { hardness: 3.5, tool: 'pick', tier: 3 });
block(18, 'sunore', 'Sunstone Vein', { hardness: 4, tool: 'pick', tier: 4, light: 4, drop: (r) => [132, r() < 0.15 ? 2 : 1] });
block(19, 'glass', 'Glass', { shape: 'cutout', hardness: 0.4 });
block(20, 'torch', 'Torch', { shape: 'torch', tex: { side: 'torch', top: 'torch_top' }, light: 14, hardness: 0, needsSupport: true });
block(21, 'snow', 'Snow', { hardness: 0.4, tool: 'shovel' });
block(22, 'ice', 'Ice', { shape: 'cutout', filter: 2, hardness: 0.6, tool: 'pick', drop: null });
block(23, 'clay', 'Clay', { hardness: 0.6, tool: 'shovel' });
block(24, 'brick', 'Brick', { hardness: 2.5, tool: 'pick', tier: 1 });
block(25, 'workbench', 'Workbench', { tex: { top: 'bench_top', side: 'bench_side', bottom: 'ashplanks' }, hardness: 2.5, tool: 'axe' });
block(26, 'forge', 'Forge', { tex: { top: 'forge_top', side: 'forge_side', bottom: 'rubble' }, hardness: 3.5, tool: 'pick', tier: 1, light: 9 });
block(27, 'chest', 'Chest', { tex: { top: 'chest_top', side: 'chest_side' }, hardness: 2.5, tool: 'axe' });
block(28, 'doorlo', 'Door', { shape: 'door', tex: 'door_lo', opaque: false, filter: 0, hardness: 2, tool: 'axe', drop: 140, place: false, needsSupport: true });
block(29, 'doorhi', 'Door', { shape: 'door', tex: 'door_hi', opaque: false, filter: 0, hardness: 2, tool: 'axe', drop: null, place: false });
block(30, 'ladder', 'Ladder', { shape: 'ladder', climb: true, hardness: 0.4, tool: 'axe', needsSupport: true });
block(31, 'tuft', 'Grass Tuft', { shape: 'cross', hardness: 0, replace: true, needsSupport: true, tint: 'grass',
  drop: (r) => { const x = r(); return x < 0.15 ? [143, 1] : x < 0.19 ? [165, 1] : x < 0.24 ? [44, 1] : null; } });
block(32, 'redbloom', 'Ember Bloom', { shape: 'cross', hardness: 0, needsSupport: true });
block(33, 'goldbloom', 'Sun Bloom', { shape: 'cross', hardness: 0, needsSupport: true });
block(34, 'berrybush', 'Berry Bush', { shape: 'cross', hardness: 0.2, needsSupport: true, drop: (r) => [135, 1 + (r() < 0.5 ? 1 : 0)] });
block(35, 'bush', 'Bare Bush', { shape: 'cross', hardness: 0.2, needsSupport: true, drop: 34 });
block(36, 'cactus', 'Spineplant', { shape: 'cactus', tex: { top: 'cactus_top', side: 'cactus' }, opaque: false, filter: 0, hardness: 0.4, needsSupport: true });
block(37, 'magma', 'Magma', { hardness: 1, tool: 'pick', tier: 1, light: 13, drop: 14 });
block(38, 'stonebrick', 'Stone Brick', { hardness: 2, tool: 'pick', tier: 1 });
block(39, 'plankslab', 'Plank Slab', { shape: 'slab', tex: 'ashplanks', opaque: false, filter: 0, hardness: 1.5, tool: 'axe' });
block(40, 'stoneslab', 'Stone Slab', { shape: 'slab', tex: { top: 'stoneslab_top', side: 'stoneslab' }, opaque: false, filter: 0, hardness: 1.5, tool: 'pick', tier: 1 });
block(41, 'bedroll', 'Bedroll', { shape: 'bed', bed: true, tex: { top: 'bed_top', side: 'bed_side', bottom: 'ashplanks' }, opaque: false, filter: 0, hardness: 0.5, needsSupport: true });
block(42, 'lantern', 'Lantern', { shape: 'lantern', tex: { side: 'lantern', top: 'lantern_top' }, light: 15, hardness: 0.5, needsSupport: true });
block(43, 'glowgel', 'Glowgel Block', { light: 15, hardness: 0.3 });
block(44, 'ashsapling', 'Ashwood Sapling', { shape: 'cross', hardness: 0, needsSupport: true });
block(45, 'pinesapling', 'Pine Sapling', { shape: 'cross', hardness: 0, needsSupport: true });
block(46, 'sandstone', 'Sandstone', { tex: { top: 'sandstone_top', side: 'sandstone' }, hardness: 1.5, tool: 'pick', tier: 1 });
block(47, 'snowturf', 'Snowy Turf', { tex: { top: 'snow', side: 'snowturf_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
block(48, 'deadbush', 'Dry Bush', { shape: 'cross', hardness: 0, replace: true, drop: chance(0.5, 128), needsSupport: true });
block(49, 'mossrubble', 'Mossy Rubble', { hardness: 2, tool: 'pick', tier: 1 });
block(50, 'thatch', 'Thatch', { hardness: 0.5 });
// Farming: tilled soil, two crops in four stages each, fences and gates.
// Tilled soil is dry (light) until water is within 4 blocks: then meta 1, wet (dark), and crops on it grow.
block(51, 'farmland', 'Tilled Soil', { tex: { top: 'farmland', side: 'dirt' }, hardness: 0.5, tool: 'shovel', drop: 2 });
export const WET_FARMLAND = tile('farmland_wet');
const crop = (id, key, name, tex, next, drop) => block(id, key, name, { shape: 'crop', tex, hardness: 0, needsSupport: true, place: false, drop, crop: { next } });
crop(52, 'grain0', 'Grain', 'grain0', 53, [143, 1]);
crop(53, 'grain1', 'Grain', 'grain1', 54, [143, 1]);
crop(54, 'grain2', 'Grain', 'grain2', 55, [143, 1]);
// picked ripe: the crop, and 1-3 seeds to plant again
crop(55, 'grain3', 'Ripe Grain', 'grain3', null, (r) => [[164, 1 + (r() < 0.25 ? 1 : 0)], [143, 1 + Math.floor(r() * 3)]]);
crop(56, 'root0', 'Sweetroot', 'root0', 57, [165, 1]);
crop(57, 'root1', 'Sweetroot', 'root1', 58, [165, 1]);
crop(58, 'root2', 'Sweetroot', 'root2', 59, [165, 1]);
crop(59, 'root3', 'Ripe Sweetroot', 'root3', null, (r) => [165, 1 + 1 + Math.floor(r() * 3)]);   // one to eat, 1-3 to plant
block(60, 'fence', 'Fence', { shape: 'fence', tex: 'ashplanks', icon: 'fence', opaque: false, filter: 0, hardness: 1.5, tool: 'axe' });
block(61, 'gate', 'Fence Gate', { shape: 'gate', tex: 'ashplanks', icon: 'gate', opaque: false, filter: 0, hardness: 1.5, tool: 'axe' });
// ---- wool, carpets and beds in twelve colours (sheep, dyes: see wool.js)
export const COLORS = [
  ['white', 'White', '#ece8de'], ['silver', 'Silver', '#a8acb2'], ['charcoal', 'Charcoal', '#3a3a40'], ['brown', 'Brown', '#7a5232'],
  ['red', 'Red', '#b8352e'], ['orange', 'Orange', '#e07a28'], ['yellow', 'Yellow', '#e8c43a'], ['green', 'Green', '#5a8a2e'],
  ['teal', 'Teal', '#2e8a8a'], ['blue', 'Blue', '#3a5ab8'], ['purple', 'Purple', '#7a44a8'], ['pink', 'Pink', '#e08aa8'],
];
export const WOOL0 = 62, CARPET0 = 74, BED0 = 86, DYE0 = 195;
COLORS.forEach(([key, name], c) => {
  block(WOOL0 + c, 'wool_' + key, name + ' Wool', { tex: 'wool_' + key, hardness: 0.6, color: c });
  block(CARPET0 + c, 'carpet_' + key, name + ' Carpet', { shape: 'carpet', tex: 'wool_' + key, opaque: false, filter: 0, solid: false, hardness: 0.1, needsSupport: true, color: c });
  block(BED0 + c, 'bed_' + key, name + ' Bed', { shape: 'bed', tex: { top: 'bedtop_' + key, side: 'bedside_' + key, bottom: 'ashplanks' }, opaque: false, filter: 0, hardness: 0.5, needsSupport: true, bed: true, color: c });
});
block(98, 'frostbell', 'Frostbell', { shape: 'cross', hardness: 0, needsSupport: true });
// switches (switches.js): open doors and gates within 2 blocks. meta & 7: 0 on the floor, 1-4 on a wall
// (DIRS + 1, like torches); meta & 8: on.
block(99, 'lever', 'Lever', { shape: 'lever', tex: 'pineplanks', icon: 'lever', opaque: false, filter: 0, solid: false, hardness: 0.3, needsSupport: true });
block(100, 'button', 'Button', { shape: 'button', tex: 'ashplanks', icon: 'button', opaque: false, filter: 0, solid: false, hardness: 0.3, needsSupport: true });
// bees (bees.js): a hive's meta is how much honey it holds, 0-5
block(102, 'hive', 'Beehive', { tex: { top: 'hive_top', side: 'hive_side', bottom: 'hive_top' }, hardness: 0.8, tool: 'axe' });
block(103, 'pot', 'Cooking Pot', { shape: 'pot', tex: { side: 'pot_side', top: 'pot_top', bottom: 'pot_side' }, opaque: false, filter: 0, hardness: 2, tool: 'pick', light: 6 });
block(101, 'plate', 'Pressure Plate', { shape: 'plate', tex: 'ashplanks', icon: 'plate', opaque: false, filter: 0, solid: false, hardness: 0.3, needsSupport: true });
// places (sites.js): villages, mines, camps, docks, geodes, mushroom groves
block(104, 'barrel', 'Barrel', { tex: { top: 'barrel_top', side: 'barrel_side' }, hardness: 2.5, tool: 'axe' });   // holds things, like a chest
block(105, 'cobweb', 'Cobweb', { shape: 'cross', solid: false, hardness: 1.2, tool: 'sword', drop: chance(0.6, 138) });   // slows you down
block(106, 'bell', 'Village Bell', { shape: 'lantern', tex: { side: 'bell', top: 'bell_top' }, hardness: 3, tool: 'pick', needsSupport: true });
// rails (carts.js): meta = which sides it joins (bit d for DIRS[d]), set as rails are laid
block(107, 'rail', 'Rail', { shape: 'rail', tex: 'rail_ns', icon: 'rail_ns', opaque: false, filter: 0, solid: false, hardness: 0.7, tool: 'pick', needsSupport: true });
block(108, 'hay', 'Hay Bale', { tex: { top: 'hay_top', side: 'hay_side' }, hardness: 0.5 });
block(109, 'path', 'Trodden Path', { tex: { top: 'path_top', side: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
block(110, 'campfire', 'Campfire', { shape: 'campfire', tex: { side: 'campfire', top: 'campfire_top' }, icon: 'campfire', opaque: false, filter: 0, solid: false, light: 14, hardness: 0.6, tool: 'axe', needsSupport: true });
block(111, 'crystal', 'Moor Crystal', { shape: 'cutout', light: 9, hardness: 1, tool: 'pick', drop: (r) => [226, 1 + (r() < 0.4 ? 1 : 0)] });
block(112, 'geode', 'Geode Shell', { hardness: 2.5, tool: 'pick', tier: 1 });
block(113, 'mushstem', 'Toadstool Stem', { tex: { top: 'mushstem_top', side: 'mushstem' }, hardness: 0.8, tool: 'axe' });
block(114, 'mushcap', 'Toadstool Cap', { hardness: 0.4, tool: 'axe', drop: chance(0.3, 114) });
block(115, 'oldplanks', 'Weathered Planks', { hardness: 1.8, tool: 'axe' });
// furniture and decorations (furniture.js): five blocks shared by every piece, meta = kind << 2 | facing.
// What each drops is the piece's own item (DECOR_ITEM), so the drop reads the meta.
const decorDrop = (id) => (r, m) => { const k = decorKind(id, m); return !k ? null : k.curio != null ? [CURIO, 1, k.curio] : [I[k.key], 1]; };
block(116, 'decor', 'Furniture', { shape: 'decor', tex: 'ashplanks', opaque: false, filter: 0, hardness: 0.8, tool: 'axe', needsSupport: true, place: false, drop: decorDrop(116) });
block(117, 'decorlit', 'Lamp', { shape: 'decor', tex: 'ashplanks', opaque: false, filter: 0, light: 14, hardness: 0.6, tool: 'axe', needsSupport: true, place: false, drop: decorDrop(117) });
block(118, 'decorsoft', 'Furnishing', { shape: 'decor', tex: 'rug', opaque: false, filter: 0, solid: false, hardness: 0.4, needsSupport: true, place: false, drop: decorDrop(118) });
block(119, 'painting', 'Painting', { shape: 'decor', tex: 'gilt', opaque: false, filter: 0, solid: false, hardness: 0.4, needsSupport: true, place: false, drop: decorDrop(119) });
block(120, 'display', 'Display', { shape: 'decor', tex: 'ashplanks', opaque: false, filter: 0, hardness: 0.8, tool: 'axe', needsSupport: true, place: false, drop: decorDrop(120) });

// burned places (sites.js: burned villages): one block, four looks by meta & 3: 0 charred planks, 1 a charred
// log, 2 ash on the ground, 3 scorched stone. Placed by hand it is always charred planks.
export const CHARRED = { planks: 0, log: 1, ash: 2, stone: 3 };
block(121, 'charred', 'Charred Wood', { tex: 'charred', hardness: 1.2, tool: 'axe',
  variants: ['charred', { side: 'charred_log', top: 'charred_log_top' }, 'ash', 'scorched'],
  drop: (r, m) => [[121, 1], [129, 1], r() < 0.3 ? [129, 1] : null, [14, 1]][m & 3] });

// collecting (collect.js): a dig spot, cracked earth with a fossil under it (beach.js puts them down each
// morning; meta & 3: 0 on grass, 1 on sand, 2 on snow), and the museum's glass case (museum.js).
block(122, 'digspot', 'Dig Spot', { tex: { top: 'digspot', side: 'turf_side', bottom: 'dirt' }, hardness: 0.5, tool: 'shovel', place: false,
  variants: [{ top: 'digspot', side: 'turf_side', bottom: 'dirt' }, { top: 'digspot_sand', side: 'sand' }, { top: 'digspot_snow', side: 'snowturf_side', bottom: 'dirt' }],
  drop: (r) => [[SPECIMEN, 1, UNKNOWN_FOSSIL], r() < 0.25 ? [224, 1] : null] });
block(123, 'museumcase', 'Museum Case', { shape: 'decor', tex: 'stonebrick', opaque: false, filter: 0, hardness: Infinity, place: false, drop: null });
void CASE_KIND;

// the fourth batch of places (explore.js): the wizard's Enchanting Table (enchant.js), glowing things for the
// places under ground (meta & 3: 0 a glowcap, the glowing fungus of the mushroom caverns; 1 a lamp stone of the
// buried city), and carved stone with a sun or a moon on it, the temples' hints (meta & 3: 0 sun, 1 moon, on
// stone brick; 2 sun, 3 moon, on sandstone).
block(124, 'enchanter', 'Enchanting Table', { tex: { top: 'ench_top', side: 'ench_side', bottom: 'stonebrick' }, light: 7, hardness: 3, tool: 'pick', tier: 1 });
export const GLOW = { cap: 0, lamp: 1 };
block(125, 'glowcap', 'Glowcap', { tex: 'glowcap', light: 13, hardness: 0.6, tool: 'axe',
  variants: ['glowcap', { side: 'lampstone', top: 'lampstone_top' }],
  drop: (r, m) => ((m & 3) === GLOW.lamp ? [[38, 1], [139, 1]] : [125, 1]) });
export const CARVING = { sun: 0, moon: 1, sandSun: 2, sandMoon: 3 };
block(126, 'carving', 'Carved Stone', { tex: 'carve_sun', hardness: 2, tool: 'pick', tier: 1, place: false,
  variants: ['carve_sun', 'carve_moon', { side: 'carve_sandsun', top: 'sandstone_top' }, { side: 'carve_sandmoon', top: 'sandstone_top' }],
  drop: (r, m) => [(m & 3) < 2 ? 38 : 46, 1] });

// The story's blocks (story.js, stories/): a wooden sign on a post (meta & 3: the way its board faces;
// meta & 4: a signpost by a road, whose words name the villages at either end, sites.js; a player's sign
// keeps what they wrote in S.signs) and a memorial stone (meta: which kind of place it stands at,
// libraries.js MEMORIAL_AT; its words come from the story, or the land's own if none).
block(256, 'sign', 'Sign', { shape: 'sign', tex: 'sign', icon: 'sign_item', solid: false, opaque: false, filter: 0, hardness: 0.8, tool: 'axe', drop: 256 });
export const MEMORIAL = { lighthouse: 0, burned: 1, shrine: 2, city: 3, caverns: 4, cottage: 5, greatlib: 6, wreck: 7, emberhold: 8 };
block(257, 'memorial', 'Memorial Stone', { tex: { side: 'memorial', top: 'memorial_top' }, hardness: Infinity, place: false, drop: null });

// Rails look: which picture a rail with these joins (bit d for DIRS[d]: 1 north, 2 east, 4 south, 8 west) shows.
// ---- the lands' blocks (land 2: land2.js, gen.js; trees.js builds the trees)
// Five woods, each a log, planks, leaves and a sapling, in that order from WOODS[w].log.
export const WOODS = [
  ['birch', 'Birch', 'Silverbirch'], ['dark', 'Gloamwood', 'Gloamwood'], ['acacia', 'Thornwood', 'Thornwood'],
  ['cherry', 'Blossomwood', 'Blossomwood'], ['mangrove', 'Mangrove', 'Mangrove'],
].map(([key, name, tree], w) => {
  const log = 258 + w * 4;
  block(log, key + 'log', name + ' Log', { tex: { top: key + 'log_top', side: key + 'log' }, hardness: 2, tool: 'axe' });
  block(log + 1, key + 'planks', name + ' Planks', { hardness: 2, tool: 'axe' });
  block(log + 2, key + 'leaves', name + ' Leaves', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe', drop: chance(0.07, log + 3) });
  block(log + 3, key + 'sapling', tree + ' Sapling', { shape: 'cross', hardness: 0, needsSupport: true });
  return { key, log, planks: log + 1, leaves: log + 2, sapling: log + 3 };
});
block(278, 'redsand', 'Red Sand', { hardness: 0.5, tool: 'shovel', gravity: true });
// banded clay: four colours by meta & 3 (the badlands' layers)
block(279, 'bandclay', 'Banded Clay', { tex: 'bandclay0', hardness: 1.2, tool: 'pick', tier: 1, variants: ['bandclay0', 'bandclay1', 'bandclay2', 'bandclay3'], drop: [279, 1] });
block(280, 'granite', 'Granite', { hardness: 2, tool: 'pick', tier: 1 });
block(281, 'mud', 'Mud', { hardness: 0.5, tool: 'shovel' });
block(282, 'packedice', 'Packed Ice', { hardness: 0.8, tool: 'pick' });
block(283, 'blueice', 'Blue Ice', { hardness: 1, tool: 'pick' });
block(284, 'moss', 'Moss', { tex: { top: 'moss', side: 'moss_side', bottom: 'dirt' }, hardness: 0.5, tool: 'shovel' });
block(285, 'heather', 'Heather', { shape: 'cross', hardness: 0, replace: true, needsSupport: true });
block(286, 'petals', 'Fallen Petals', { shape: 'carpet', tex: { top: 'petals', side: 'petals_side' }, icon: 'petals', opaque: false, filter: 0, solid: false, hardness: 0, replace: true, needsSupport: true });
block(287, 'lilypad', 'Lily Pad', { shape: 'carpet', tex: { top: 'lilypad', side: 'lilypad_side' }, icon: 'lilypad', opaque: false, filter: 0, solid: false, hardness: 0, needsSupport: true });
block(288, 'vine', 'Vine', { shape: 'cross', hardness: 0.2, climb: true, solid: false });
block(289, 'cane', 'Cane', { shape: 'cross', hardness: 0, needsSupport: true });
// coral: four colours by meta & 3 (warm reefs)
block(290, 'coral', 'Coral', { tex: 'coral0', hardness: 0.6, tool: 'pick', variants: ['coral0', 'coral1', 'coral2', 'coral3'], drop: [290, 1] });
block(291, 'tallgrass', 'Tall Grass', { shape: 'cross', hardness: 0, replace: true, needsSupport: true,
  drop: (r) => { const x = r(); return x < 0.18 ? [143, 1] : x < 0.205 ? [4240, 1] : x < 0.23 ? [4241, 1] : x < 0.255 ? [4242, 1] : null; } });   // (wild garden plants: pastimes/)
block(292, 'melon', 'Melon', { tex: { top: 'melon_top', side: 'melon' }, hardness: 0.8, tool: 'axe', drop: (r) => [4100, 3 + Math.floor(r() * 4)] });
block(293, 'woodcap', 'Woodcap', { shape: 'cross', hardness: 0, needsSupport: true });
// land 3's ground (gen3.js, wonders.js): volcanoes (basalt, ash, obsidian, lava: it glows, burns and can't be
// taken), geysers' and hot vents' sinter, salt flats, the star craters' star rock and skyiron, and the caves'
// dripstone with its spikes (stalagmites up, stalactites down: falling on one hurts), glowberry vines (they
// light the lush caves; their berries are food), hanging roots and crystal buds.
block(294, 'basalt', 'Basalt', { tex: { top: 'basalt_top', side: 'basalt' }, hardness: 1.8, tool: 'pick', tier: 1 });
block(295, 'ash', 'Volcanic Ash', { hardness: 0.5, tool: 'shovel', gravity: true });
block(296, 'obsidian', 'Obsidian', { hardness: 9, tool: 'pick', tier: 4 });
block(297, 'lava', 'Lava', { solid: false, light: 15, hardness: Infinity, replace: true, drop: null, place: false });
block(298, 'sinter', 'Sinter', { tex: { top: 'sinter_top', side: 'sinter' }, hardness: 1.2, tool: 'pick', tier: 1 });
block(299, 'saltcrust', 'Salt Crust', { tex: { top: 'saltcrust', side: 'saltcrust_side', bottom: 'sand' }, hardness: 0.6, tool: 'shovel' });
block(300, 'skyironore', 'Skyiron Ore', { hardness: 5, tool: 'pick', tier: 4, light: 5, drop: (r) => [4102, r() < 0.25 ? 2 : 1] });
block(301, 'starrock', 'Star Rock', { hardness: 3, tool: 'pick', tier: 3 });
block(302, 'dripstone', 'Dripstone', { hardness: 1.5, tool: 'pick', tier: 1 });
block(303, 'stalagmite', 'Stalagmite', { shape: 'cross', hardness: 0.8, tool: 'pick', needsSupport: true });
block(304, 'stalactite', 'Stalactite', { shape: 'cross', hardness: 0.8, tool: 'pick', drop: 303 });
block(305, 'glowvine', 'Glowberry Vine', { shape: 'cross', hardness: 0.2, climb: true, solid: false, light: 11, drop: (r) => [4103, 1 + (r() < 0.5 ? 1 : 0)] });
block(306, 'roots', 'Hanging Roots', { shape: 'cross', hardness: 0.1, solid: false, replace: true, drop: (r) => (r() < 0.3 ? [128, 1] : null) });
block(307, 'crystalbud', 'Crystal Bud', { shape: 'cross', hardness: 0.6, tool: 'pick', light: 7, drop: [226, 1] });
// fire (fire.js): a flickering flame on whatever burns. Not carried: flint and steel or a fire charge lights it.
block(308, 'fire', 'Fire', { shape: 'cross', solid: false, light: 15, hardness: 0, replace: true, drop: null, place: false });
// Snow lying on the ground in cold weather and winter (seasons.js: it settles while it snows, and melts in the
// warmth); kicked away by hand, nothing to carry
block(309, 'snowlayer', 'Snow Layer', { shape: 'carpet', tex: 'snow', opaque: false, filter: 0, solid: false, hardness: 0.1, tool: 'shovel', replace: true, needsSupport: true, drop: (r) => (r() < 0.5 ? [4202, 1] : null), place: false });   // a snowball, now and then
// Building blocks of the eras (land 4's towns and cities, eras/): plasters, roof tiles, marble and columns,
// mud brick and painted stone, paving, timber frame, lacquer and paper screens, jade, carved relief, woven mats
block(310, 'plaster', 'White Plaster', { hardness: 1.2, tool: 'pick', tier: 0 });
block(311, 'ochreplaster', 'Ochre Plaster', { hardness: 1.2, tool: 'pick', tier: 0 });
block(312, 'lacquer', 'Red Lacquer', { hardness: 1.5, tool: 'axe' });
block(313, 'rooftile', 'Clay Roof Tiles', { hardness: 1.2, tool: 'pick', tier: 0 });
block(314, 'slatetile', 'Slate Roof Tiles', { hardness: 1.4, tool: 'pick', tier: 0 });
block(315, 'jadetile', 'Jade Roof Tiles', { hardness: 1.4, tool: 'pick', tier: 0 });
block(316, 'inktile', 'Ink Roof Tiles', { hardness: 1.4, tool: 'pick', tier: 0 });
block(317, 'marble', 'Marble', { hardness: 1.8, tool: 'pick', tier: 1 });
block(318, 'column', 'Marble Column', { tex: { top: 'marble', side: 'column' }, hardness: 1.8, tool: 'pick', tier: 1 });
block(319, 'marblebrick', 'Marble Bricks', { hardness: 1.8, tool: 'pick', tier: 1 });
block(320, 'mudbrick', 'Mud Brick', { hardness: 1.0, tool: 'pick', tier: 0 });
block(321, 'glyphstone', 'Painted Stone', { tex: { top: 'sandstone_top', side: 'glyphstone' }, hardness: 1.6, tool: 'pick', tier: 1 });
block(322, 'cobbles', 'Cobbles', { hardness: 1.6, tool: 'pick', tier: 0 });
block(323, 'flagstone', 'Flagstones', { hardness: 1.6, tool: 'pick', tier: 0 });
block(324, 'timberframe', 'Timber Frame', { hardness: 1.4, tool: 'axe' });
block(325, 'paperscreen', 'Paper Screen', { hardness: 0.6, tool: 'axe' });
block(326, 'jade', 'Jade Stone', { hardness: 2, tool: 'pick', tier: 1 });
block(327, 'relief', 'Carved Relief', { hardness: 1.8, tool: 'pick', tier: 1 });
block(328, 'tatami', 'Woven Mat', { tex: { top: 'tatami', side: 'tatami_side' }, hardness: 0.6, tool: 'axe' });
block(329, 'giltstone', 'Gilded Stone', { hardness: 2, tool: 'pick', tier: 1 });
// The deep realms (land 5, gen/realms.js): the deep folk's bricks, the great crystal at a crystal city's heart,
// rope bridges' planks, glowroot (a crop that glows, grown on watered soil far from the sun) and spore loam
block(330, 'cavebrick', 'Deepstone Bricks', { hardness: 2, tool: 'pick', tier: 1 });
block(331, 'heartcrystal', 'Heart Crystal', { light: 15, hardness: 2, tool: 'pick', tier: 1, drop: (r) => [226, 2 + Math.floor(r() * 3)] });
block(332, 'ropeplank', 'Rope Bridge Planks', { shape: 'slab', tex: 'ropeplank', opaque: false, filter: 0, hardness: 1, tool: 'axe' });
const glowroot = (id, n, next, light, drop) => block(id, `glowroot${n}`, n === 3 ? 'Ripe Glowroot' : 'Glowroot', { shape: 'crop', tex: `glowroot${n}`, hardness: 0, needsSupport: true, place: false, light, drop, crop: { next } });
glowroot(333, 0, 334, 3, [4200, 1]);
glowroot(334, 1, 335, 5, [4200, 1]);
glowroot(335, 2, 336, 7, [4200, 1]);
glowroot(336, 3, null, 10, (r) => [4200, 2 + Math.floor(r() * 3)]);       // one to eat, the rest to plant
block(337, 'sporeloam', 'Spore Loam', { tex: { top: 'sporeloam', side: 'sporeloam_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
// the weather (weather/AGENTS.md): glass lightning makes of sand, a rod that takes the strikes near it, a vane
block(338, 'stormglass', 'Storm Glass', { shape: 'cutout', light: 4, hardness: 0.5, filter: 1 });
block(339, 'lightningrod', 'Lightning Rod', { shape: 'torch', tex: { side: 'lightningrod', top: 'lightningrod_top' }, hardness: 1.5, tool: 'pick', needsSupport: true });
block(340, 'weathervane', 'Weather Vane', { shape: 'torch', tex: { side: 'weathervane', top: 'weathervane_top' }, hardness: 1, tool: 'pick', needsSupport: true });
// pastimes (pastimes/AGENTS.md; blocks 360-399, items 4240-4299): a waystone to travel between, a town's
// noticeboard, a stove, three garden crops in four stages, fruit trees (a sapling, their leaves in leaf, in
// blossom and in fruit: the kind of tree in meta & 3, 0 apple, 1 pear, 2 cherry, 3 plum)
block(360, 'waystone', 'Waystone', { tex: { top: 'waystone_top', side: 'waystone', bottom: 'stonebrick' }, hardness: 3, tool: 'pick', tier: 1, light: 5 });
block(361, 'noticeboard', 'Rumour Board', { tex: { top: 'ashplanks', side: 'noticeboard', bottom: 'ashplanks' }, hardness: 1.2, tool: 'axe' });
block(362, 'stove', 'Stove', { tex: { top: 'stove_top', side: 'stove', bottom: 'stonebrick' }, hardness: 2.5, tool: 'pick', light: 7 });
const garden = (id, key, name, ripeName, item) => [0, 1, 2, 3].forEach((n) => block(id + n, `${key}${n}`, n === 3 ? ripeName : name, { shape: 'crop', tex: `${key}${n}`, hardness: 0, needsSupport: true, place: false,
  drop: n === 3 ? (r) => [item, 2 + Math.floor(r() * 3)] : [item, 1], crop: { next: n === 3 ? null : id + n + 1 } }));
garden(363, 'tomato', 'Tomato Plant', 'Ripe Tomatoes', 4240);
garden(367, 'onion', 'Onions', 'Ripe Onions', 4241);
garden(371, 'herbs', 'Herbs', 'Herbs in Flower', 4242);
block(375, 'fruitsapling', 'Fruit Sapling', { shape: 'cross', hardness: 0, needsSupport: true, drop: (r, meta) => [4247 + ((meta || 0) & 3), 1] });
block(376, 'orchardleaves', 'Fruit Tree Leaves', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe', variants: ['orchardleaves', 'orchardleaves', 'orchardleaves', 'orchardleaves'],
  drop: (r, meta) => (r() < 0.06 ? [4247 + ((meta || 0) & 3), 1] : null) });
block(377, 'blossom', 'Blossom', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe', variants: ['blossom_white', 'blossom_white', 'blossom_pink', 'blossom_pink'], drop: null });
block(378, 'fruitleaves', 'Fruiting Leaves', { shape: 'cutout', filter: 1, hardness: 0.25, tool: 'axe', variants: ['fruit_apple', 'fruit_pear', 'fruit_cherry', 'fruit_plum'],
  drop: (r, meta) => [4243 + ((meta || 0) & 3), 1] });
// pets (pets.js): a bed your cat or dog goes back to when told to (blocks 400 up: see AGENTS.md)
block(400, 'petbed', 'Pet Bed', { shape: 'bed', tex: { top: 'petbed_top', side: 'petbed_side', bottom: 'ashplanks' }, opaque: false, filter: 0, hardness: 0.5, needsSupport: true });
export const LOGS = new Set([8, 10, ...WOODS.map((w) => w.log)]);
export const LEAVES = new Set([9, 11, ...WOODS.map((w) => w.leaves)]);
// Broadleaf trees: their leaves turn in autumn and fall in winter (render.js, by a mark in the mesh: mesh.js).
// Pine and mangrove stay green all year.
export const DECIDUOUS = new Set([9, ...WOODS.filter((w) => w.key !== 'mangrove').map((w) => w.leaves)]);
export const SAPLINGS = new Set([44, 45, ...WOODS.map((w) => w.sapling)]);
export const isLog = (id) => LOGS.has(id);
export const isLeaves = (id) => LEAVES.has(id);
// Ground a plant (a cross) can grow on.
export const PLANT_GROUND = new Set([3, 2, 47, 4, 278, 281, 284, 337]);   // (337: the deep realms' spore loam)
// Grass and leaves take the colour of the land they're in (land 2; mesh.js, render.js): 1 grass, 2 leaves, 3 water.
export const TINT = new Uint8Array(BLOCK_ID_MAX);
for (const id of [3, 31, 291]) TINT[id] = 1;
for (const id of [9, 11, 288, 284]) TINT[id] = 2;
TINT[7] = 3;

export const RAIL_TILES = ['rail_ns', 'rail_ew', 'rail_ne', 'rail_nw', 'rail_se', 'rail_sw'].map(tile);
export function railLook(m) {
  const ns = m & 5, ew = m & 10;
  if (ns && ew) return (m & 1) ? ((m & 2) ? 2 : 3) : ((m & 2) ? 4 : 5);
  return ew && !ns ? 1 : 0;
}

// (the lookup tables OPAQUE, FILTER, EMIT, SOLID and SHAPE are filled by block() above)

// A block id this version doesn't have (one a newer version added, in a shared world with a phone that
// has the update): drawn as a plain block and left alone (it can't be mined), so it's kept as it is.
UNKNOWN = { ...BLOCKS[B.stonebrick], id: -1, key: 'unknown', name: 'Unknown Block', hardness: Infinity, tool: null, tier: 0, drop: null, place: false, variants: null };
for (let id = 1; id < BLOCK_ID_MAX; id++) if (isBlock(id) && !BLOCKS[id]) {
  BLOCKS[id] = UNKNOWN;
  OPAQUE[id] = 1; FILTER[id] = UNKNOWN.filter; EMIT[id] = 0; SOLID[id] = 1; SHAPE[id] = SHAPES.indexOf('cube');
}
export const isKnownBlock = (id) => isBlock(id) && !!BLOCKS[id] && BLOCKS[id] !== UNKNOWN;

// Directions on the ground: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x).
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The boxes a block is made of, in block units [x0, y0, z0, x1, y1, z1]: for drawing,
// collisions and the selection outline. meta: door = facing | open << 2; torch and
// ladder = the wall they hang on (torch 0 = standing); slab = 0 bottom / 1 top;
// fence = which sides it joins (bit d for DIRS[d]); gate = axis (0 runs along x, 1 along z) | open << 2.
export function blockBoxes(id, meta = 0) {
  const s = BLOCKS[id].shape;
  const p = 1 / 16;
  switch (s) {
    case 'decor': return decorBounds(id, meta);
    case 'sign': {
      // a post and a board across it, the board's face toward meta & 3
      const alongX = (meta & 1) === 0;
      return [[7 * p, 0, 7 * p, 9 * p, 10 * p, 9 * p], alongX ? [p, 7 * p, 7 * p, 15 * p, 15 * p, 9 * p] : [7 * p, 7 * p, p, 9 * p, 15 * p, 15 * p]];
    }
    case 'fence': {
      const out = [[6 * p, 0, 6 * p, 10 * p, 1, 10 * p]];
      for (let d = 0; d < 4; d++) if (meta & (1 << d)) {
        const [dx, dz] = DIRS[d];
        const x0 = dx < 0 ? 0 : dx > 0 ? 10 * p : 7 * p, x1 = dx < 0 ? 6 * p : dx > 0 ? 1 : 9 * p;
        const z0 = dz < 0 ? 0 : dz > 0 ? 10 * p : 7 * p, z1 = dz < 0 ? 6 * p : dz > 0 ? 1 : 9 * p;
        out.push([x0, 6 * p, z0, x1, 9 * p, z1], [x0, 12 * p, z0, x1, 15 * p, z1]);
      }
      return out;
    }
    case 'gate': {
      const alongX = !(meta & 1), open = meta & 4;
      const post = (a) => (alongX ? [a, 0, 7 * p, a + 2 * p, 1, 9 * p] : [7 * p, 0, a, 9 * p, 1, a + 2 * p]);
      const out = [post(0), post(14 * p)];
      if (open) {
        // the two halves swing back against the posts
        if (alongX) out.push([0, 5 * p, 9 * p, 2 * p, 15 * p, 15 * p], [14 * p, 5 * p, 9 * p, 1, 15 * p, 15 * p]);
        else out.push([9 * p, 5 * p, 0, 15 * p, 15 * p, 2 * p], [9 * p, 5 * p, 14 * p, 15 * p, 15 * p, 1]);
      } else {
        for (const [y0, y1] of [[6 * p, 9 * p], [12 * p, 15 * p]]) out.push(alongX ? [2 * p, y0, 7 * p, 14 * p, y1, 9 * p] : [7 * p, y0, 2 * p, 9 * p, y1, 14 * p]);
      }
      return out;
    }
    case 'crop': return [[0.1, 0, 0.1, 0.9, 0.25 + 0.2 * cropStage(id), 0.9]];
    case 'slab': return meta & 1 ? [[0, 0.5, 0, 1, 1, 1]] : [[0, 0, 0, 1, 0.5, 1]];
    case 'bed': return [[0, 0, 0, 1, 6 * p, 1]];
    case 'carpet': return [[0, 0, 0, 1, p, 1]];
    case 'rail': return [[0, 0, 0, 1, p, 1]];          // drawn by mesh.js from meta (which way it runs)
    case 'campfire': return [[2 * p, 0, 3 * p, 14 * p, 3 * p, 13 * p], [3 * p, 0, 2 * p, 13 * p, 3 * p, 14 * p], [5 * p, 3 * p, 5 * p, 11 * p, 5 * p, 11 * p]];
    case 'pot': return [[2 * p, 0, 2 * p, 14 * p, 10 * p, 14 * p]];
    case 'plate': return [[p, 0, p, 15 * p, meta & 8 ? 0.5 * p : p, 15 * p]];
    case 'button': case 'lever': {
      const on = meta & 8, wall = meta & 7, lever = SHAPES[SHAPE[id]] === 'lever';
      if (!wall) {
        if (!lever) return [[5 * p, 0, 6 * p, 11 * p, on ? p : 2 * p, 10 * p]];
        return [[5 * p, 0, 4 * p, 11 * p, 2 * p, 12 * p], [7 * p, 2 * p, on ? 9 * p : 5 * p, 9 * p, 9 * p, on ? 11 * p : 7 * p]];
      }
      const [dx, dz] = DIRS[wall - 1];
      // a box against the wall: a across it, b up it, d out from it
      const box = (a0, a1, b0, b1, d0, d1) => {
        const w0 = dx + dz > 0 ? 1 - d1 : d0, w1 = dx + dz > 0 ? 1 - d0 : d1;
        return dx ? [w0, b0, a0, w1, b1, a1] : [a0, b0, w0, a1, b1, w1];
      };
      if (!lever) return [box(5 * p, 11 * p, 6 * p, 10 * p, 0, on ? p : 2 * p)];
      return [box(5 * p, 11 * p, 4 * p, 12 * p, 0, 2 * p), box(7 * p, 9 * p, on ? 4 * p : 9 * p, on ? 7 * p : 12 * p, 2 * p, 8 * p)];
    }
    case 'cactus': return [[p, 0, p, 1 - p, 1, 1 - p]];
    case 'lantern': return [[5 * p, 0, 5 * p, 11 * p, 9 * p, 11 * p]];
    case 'torch': {
      if (!meta) return [[7 * p, 0, 7 * p, 9 * p, 10 * p, 9 * p]];
      const [dx, dz] = DIRS[meta - 1];
      const cx = 0.5 + dx * 6 * p, cz = 0.5 + dz * 6 * p;
      return [[cx - p, 4 * p, cz - p, cx + p, 14 * p, cz + p]];
    }
    case 'ladder': return [panel(meta & 3, p)];
    case 'door': {
      const open = (meta >> 2) & 1;
      return [panel(((meta & 3) + (open ? 1 : 0)) & 3, 3 * p)];
    }
    case 'cross': return [[0.15, 0, 0.15, 0.85, 0.8, 0.85]];
    default: return [[0, 0, 0, 1, 1, 1]];
  }
}
// What creatures and players bump into. Fences and closed gates stand a block and a half
// tall, so nothing jumps over them; an open gate lets everything through.
export function collisionBoxes(id, meta = 0) {
  const s = BLOCKS[id].shape;
  if (s === 'fence') return blockBoxes(id, meta).map((b) => [b[0], 0, b[2], b[3], 1.5, b[5]]);
  if (s === 'gate') {
    if (meta & 4) return [];
    return [meta & 1 ? [6 / 16, 0, 0, 10 / 16, 1.5, 1] : [0, 0, 6 / 16, 1, 1.5, 10 / 16]];
  }
  return blockBoxes(id, meta);
}
// 0..3 for the four looks of a crop.
export function cropStage(id) { let n = 3; for (let b = BLOCKS[id]; b.crop.next != null; b = BLOCKS[b.crop.next]) n--; return n; }
// What a block drops: a list of [item, n].
export function dropsOf(id, r = Math.random, meta = 0) {
  const d = BLOCKS[id]?.drop;
  const got = typeof d === 'function' ? d(r, meta) : d != null ? [d, 1] : null;
  if (!got) return [];
  return (Array.isArray(got[0]) ? got : [got]).filter((g) => g && g[1] > 0);
}
// Fences join fences, gates and whole blocks beside them.
export function joinsFence(id) { return id === 60 || id === 61 || (id > 0 && OPAQUE[id] === 1); }

// A thin panel against side d of the cell.
function panel(d, t) {
  if (d === 0) return [0, 0, 0, 1, 1, t];
  if (d === 1) return [1 - t, 0, 0, 1, 1, 1];
  if (d === 2) return [0, 0, 1 - t, 1, 1, 1];
  return [0, 0, 0, t, 1, 1];
}

// ---------------------------------------------------------------- items

// ITEMS and I are above, with BLOCKS: every block you can place is an item too.
function item(id, key, name, o = {}) {
  if (!isItemOnly(id)) throw new Error(`item ${key}: ${id} is not an item id (128-255 or ${BLOCK_ID_MAX} up)`);
  if (ITEMS[id] && ITEMS[id].key !== key) throw new Error(`item ${key}: id ${id} is taken by ${ITEMS[id].key}`);
  ITEMS[id] = { id, key, name, stack: o.stack ?? 64, icon: tile(o.icon || key), ...o, icon: tile(o.icon || key) };
  I[key] = id;
  if (id >= 256 && !HIGH_ICONS.has(id)) HIGH_ICONS.set(id, HIGH_ICONS.size);
  return ITEMS[id];
}
// An item made after this file loads (tests, mods), like item() above.
export const addItem = (id, key, name, o) => item(id, key, name, o);

item(128, 'stick', 'Stick', { fuel: true });
item(129, 'coal', 'Coal', { fuel: true });
item(130, 'copper', 'Copper Ingot');
item(131, 'iron', 'Iron Ingot');
item(132, 'sunstone', 'Sunstone');
item(133, 'rawmeat', 'Raw Meat', { food: 3 });
item(134, 'roast', 'Roast Meat', { food: 8 });
item(135, 'berries', 'Berries', { food: 2 });
item(136, 'apple', 'Crabapple', { food: 4 });
item(137, 'hide', 'Hide');
item(138, 'silk', 'Silk');
item(139, 'gel', 'Glowgel');
item(140, 'door', 'Door', { stack: 16, places: 'door' });
item(141, 'stew', 'Berry Stew', { food: 9, stack: 1 });
item(142, 'hoe', 'Hoe', { stack: 1, tool: { kind: 'hoe', tier: 1, speed: 1, dur: 250, dmg: 1 } });
item(143, 'seeds', 'Grain Seeds', { plants: 52 });
item(164, 'grain', 'Grain');
item(165, 'sweetroot', 'Sweetroot', { food: 3, plants: 56 });
item(166, 'egg', 'Egg', { stack: 16, throws: true });
item(167, 'bread', 'Bread', { food: 6 });
item(184, 'friedegg', 'Fried Egg', { food: 4 });
item(185, 'pie', 'Root Pie', { food: 10 });
item(186, 'saddle', 'Saddle', { stack: 1 });
item(187, 'boat', 'Boat', { stack: 1, vehicle: 'boat' });
item(188, 'rod', 'Fishing Rod', { stack: 1, rod: true, tool: { kind: 'rod', tier: 0, speed: 1, dur: 64, dmg: 1 } });
item(189, 'silverfin', 'Silverfin', { food: 2 });
item(190, 'mudcat', 'Mudcat', { food: 2 });
item(191, 'moortrout', 'Moor Trout', { food: 3 });
item(192, 'frostperch', 'Frostperch', { food: 3 });
item(193, 'glowgill', 'Glowgill', { food: 2 });
item(194, 'grilledfish', 'Grilled Fish', { food: 7 });
COLORS.forEach(([key, name], c) => item(DYE0 + c, 'dye_' + key, name + ' Dye', { dye: c }));
item(214, 'compass', 'Compass', { stack: 1 });
item(215, 'map', 'Map', { stack: 1 });
item(216, 'jar', 'Glass Jar', { stack: 16 });
item(217, 'honey', 'Honey Jar', { food: 6, stack: 16 });
item(218, 'comb', 'Honeycomb');
item(219, 'honeycake', 'Honey Cake', { food: 12, stack: 16 });
item(220, 'fishstew', 'Fish Stew', { food: 10, stack: 1 });
item(221, 'rootstew', 'Harvest Stew', { food: 10, stack: 1 });
item(222, 'glazed', 'Glazed Roast', { food: 14, stack: 16 });
item(212, 'mawheart', 'Maw Heart');
item(213, 'heartblade', 'Heartblade', { stack: 1, tool: { kind: 'sword', tier: 5, speed: 1, dur: 2500, dmg: 12 } });
item(208, 'bow', 'Bow', { stack: 1, bow: true, tool: { kind: 'bow', tier: 0, speed: 1, dur: 200, dmg: 1 } });
item(209, 'arrow', 'Arrow');
item(210, 'feather', 'Feather');
item(211, 'shield', 'Shield', { stack: 1, shield: true, tool: { kind: 'shield', tier: 0, speed: 1, dur: 180, dmg: 1 } });
item(207, 'shears', 'Shears', { stack: 1, tool: { kind: 'shears', tier: 0, speed: 1, dur: 120, dmg: 1 } });
item(223, 'minecart', 'Minecart', { stack: 1, vehicle: 'cart' });
item(224, 'coin', 'Moorcoin');                                  // what villagers trade in
item(225, 'tmap', 'Treasure Map', { stack: 1 });                // slot.dmg: where (sites.js packSpot)
item(226, 'shard', 'Crystal Shard');

// The story's items (story.js): a book (its title by the book's number in dmg: books.js; books never stack),
// the Wayfarer's Journal, the Chronicle Map (a map the story inks places on) and the heart-shard.
item(4096, 'book', 'Book', { stack: 1 });
item(4097, 'journal', 'Wayfarer\u2019s Journal', { stack: 1 });
item(4098, 'chronmap', 'Chronicle Map', { stack: 1 });
item(4099, 'heartshard', 'Heart-shard', { stack: 1 });
// the lands' food (land2.js): melon slices from a jungle's melons, a stew of woodcaps from the Gloamwood
item(4100, 'melonslice', 'Melon Slice', { food: 2 });
item(4101, 'woodcapstew', 'Woodcap Stew', { food: 8, stack: 1 });
// land 3: skyiron from the star craters (the best tools: SKYIRON below), glow berries from the lush caves,
// and the reef's fish
item(4102, 'skyiron', 'Skyiron');
item(4103, 'glowberries', 'Glow Berries', { food: 3 });
item(4108, 'reefdarter', 'Reef Darter', { food: 2 });
// fire (fire.js): flint from gravel, flint and steel to light fires (it wears out), fire charges (one fire each)
item(4109, 'flint', 'Flint');
item(4110, 'flintsteel', 'Flint and Steel', { stack: 1, lights: true, tool: { kind: 'lighter', tier: 0, speed: 1, dur: 64, dmg: 1 } });
item(4111, 'firecharge', 'Fire Charge', { stack: 16, lights: true });
// (4112-4199: the eras' furniture, below, and any more pieces after them)
// the deep realms (land 5): glowroot, the deep folk's crop: eat it, or plant it on watered soil
item(4200, 'glowroot', 'Glowroot', { food: 4, plants: 333 });
// the weather (weather/AGENTS.md): what falls from the sky on a meteor night, snowballs, a sled, instruments
item(4201, 'starfragment', 'Star Fragment');
item(4202, 'snowball', 'Snowball', { stack: 16, throws: true });
item(4203, 'sled', 'Sled', { stack: 1, sled: true });
item(4204, 'barometer', 'Barometer', { stack: 1, instrument: 'barometer' });
item(4205, 'almanac', 'Sky Almanac', { stack: 1, instrument: 'almanac' });
item(4230, 'charter', 'Town Charter', { stack: 1 });          // found your own town with it (community/owntown.js)

// pastimes (pastimes/AGENTS.md): garden crops (plant them on tilled soil), orchard fruit, fruit saplings (their
// kind in placeMeta: the sapling block's meta), and the dishes a Cooking Pot or Stove makes (pastimes/kitchen.js)
item(4240, 'tomato', 'Tomato', { food: 2, plants: 363 });
item(4241, 'onion', 'Onion', { food: 1, plants: 367 });
item(4242, 'herbs', 'Garden Herbs', { food: 1, plants: 371 });
item(4243, 'orchardapple', 'Apple', { food: 4 });
item(4244, 'pear', 'Pear', { food: 4 });
item(4245, 'cherries', 'Cherries', { food: 3 });
item(4246, 'plum', 'Plum', { food: 3 });
['Apple', 'Pear', 'Cherry', 'Plum'].forEach((n, i) => item(4247 + i, `sapling_${n.toLowerCase()}`, `${n} Sapling`, { block: 375, placeMeta: i, icon: 'fruitsapling_icon' }));
item(4251, 'gardenstew', 'Garden Stew', { food: 14, stack: 8, dish: true });
item(4252, 'tomatosoup', 'Tomato Soup', { food: 10, stack: 8, dish: true });
item(4253, 'herbbread', 'Herb Bread', { food: 8, stack: 16, dish: true });
item(4254, 'applepie', 'Apple Pie', { food: 12, stack: 8, dish: true });
item(4255, 'cherrypie', 'Cherry Pie', { food: 12, stack: 8, dish: true });
item(4256, 'plumjam', 'Plum Jam', { food: 8, stack: 16, dish: true });
item(4257, 'peartart', 'Pear Tart', { food: 11, stack: 8, dish: true });
item(4258, 'onionsoup', 'Onion Soup', { food: 9, stack: 8, dish: true });
item(4259, 'fishchowder', 'Fish Chowder', { food: 12, stack: 8, dish: true });
// Furniture (furniture.js): one item per piece, placed as its decor block facing you (the first 22: items
// 227-248; the eras' pieces from 4112 up).
KINDS.forEach((k, i) => item(i < 22 ? 227 + i : 4112 + i - 22, k.key, k.name, { stack: 16, places: 'decor', decor: k, icon: k.parts[0].t.front || k.parts[0].t.side || k.parts[0].t }));
// Collecting (collect.js): the bug net, and two items whose kind is the stack's dmg: specimens (bugs, shells,
// a message bottle, fossils) and curios (special furniture). kinds[dmg]: { name, tile or decor }.
item(NET, 'net', 'Bug Net', { stack: 1, net: true, tool: { kind: 'net', tier: 0, speed: 1, dur: 96, dmg: 1 } });
item(SPECIMEN, 'specimen', 'Specimen', { stack: 16, icon: 'bug_flutterwing', kinds: SPECIMEN_KINDS, kindBase: 0 });
item(CURIO, 'curio', 'Curio', { stack: 16, icon: 'gilt', places: 'decor', kinds: CURIO_KINDS, kindBase: 64 });
// Brews (collect.js BREWS, brews.js): drunk like food, the kind in dmg
item(BREW, 'brew', 'Brew', { stack: 8, food: 1, brew: true, icon: 'brew_mend', kinds: BREW_KINDS, kindBase: 112 });
for (const k of [...SPECIMEN_KINDS, ...BREW_KINDS]) if (k) k.t = tile(k.tile);

// every tile a piece is made of, and the paintings
for (const k of [...KINDS, ...CURIOS, CASE_KIND]) for (const p of k.parts) for (const t of typeof p.t === 'string' ? [p.t] : Object.values(p.t)) tile(t);
export const PAINTING_TILES = PAINTINGS.map((_, i) => tile('painting' + i));
if (TILES.length > 16 * ATLAS_ROWS) throw new Error('the texture atlas is full');

export const TIERS = ['', 'wood', 'stone', 'copper', 'iron', 'sunstone'];
export const TIER_NAMES = ['', 'Wooden', 'Stone', 'Copper', 'Iron', 'Sunstone'];
const TIER_DUR = [0, 60, 130, 220, 400, 1500];
const TIER_SPEED = [1, 2, 4, 5.5, 7, 10];
const TOOL_KINDS = ['pick', 'axe', 'shovel', 'sword'];
const TOOL_NAMES = { pick: 'Pickaxe', axe: 'Axe', shovel: 'Shovel', sword: 'Sword' };
const SWORD_DMG = [1, 4, 5, 6, 7, 9];

TOOL_KINDS.forEach((kind, ki) => {
  for (let t = 1; t <= 5; t++) {
    const id = 144 + ki * 5 + t - 1;
    item(id, `${TIERS[t]}_${kind}`, `${TIER_NAMES[t]} ${TOOL_NAMES[kind]}`, {
      stack: 1, icon: `${TIERS[t]}_${kind}`,
      tool: { kind, tier: t, speed: TIER_SPEED[t], dur: TIER_DUR[t], dmg: kind === 'sword' ? SWORD_DMG[t] : kind === 'axe' ? SWORD_DMG[t] - 1 : 1 + t * 0.5 },
    });
  }
});
// The skyiron tools (land 3's star craters): tier 6, past sunstone, at ids 4104-4107.
export const SKYIRON = {};
TOOL_KINDS.forEach((kind, ki) => {
  SKYIRON[kind] = 4104 + ki;
  item(4104 + ki, `skyiron_${kind}`, `Skyiron ${TOOL_NAMES[kind]}`, { stack: 1, icon: `skyiron_${kind}`, tool: { kind, tier: 6, speed: 13, dur: 2200, dmg: kind === 'sword' ? 11 : kind === 'axe' ? 10 : 4 } });
});
export const toolId = (kind, tier) => (tier === 6 ? SKYIRON[kind] : 144 + TOOL_KINDS.indexOf(kind) * 5 + tier - 1);

export const ARMOR_MATS = ['hide', 'copper', 'iron', 'sunstone'];
const ARMOR_MAT_NAMES = ['Hide', 'Copper', 'Iron', 'Sunstone'];
export const ARMOR_SLOTS = ['helm', 'coat', 'legs', 'boots'];
const ARMOR_SLOT_NAMES = ['Cap', 'Coat', 'Greaves', 'Boots'];
const ARMOR_POINTS = [[1, 3, 2, 1], [2, 4, 3, 1], [2, 6, 5, 2], [3, 8, 6, 3]];
const ARMOR_DUR = [80, 160, 240, 500];
ARMOR_SLOTS.forEach((slot, si) => {
  ARMOR_MATS.forEach((mat, mi) => {
    item(168 + si * 4 + mi, `${mat}_${slot}`, `${ARMOR_MAT_NAMES[mi]} ${ARMOR_SLOT_NAMES[si]}`, {
      stack: 1, icon: `${mat}_${slot}`, armor: { slot: si, points: ARMOR_POINTS[mi][si], dur: ARMOR_DUR[mi] + si * 20 },
    });
  });
});
export const armorId = (slot, mat) => 168 + ARMOR_SLOTS.indexOf(slot) * 4 + ARMOR_MATS.indexOf(mat);

export const itemName = (id) => ITEMS[id]?.name || '?';
// A stack's own kind (specimens, curios), or null.
export const kindOf = (slot) => (slot && ITEMS[slot.id]?.kinds?.[slot.dmg || 0]) || null;
// Enchantments (enchant.js): one per tool, weapon or armor piece, in the stack's ench. Its name goes first.
export const ENCH = {
  keen: { name: 'Keen', what: 'mines faster', speed: 1.6 },
  sturdy: { name: 'Sturdy', what: 'lasts twice as long', dur: 2 },
  sharp: { name: 'Sharp', what: '3 more damage', dmg: 3 },
  warded: { name: 'Warded', what: '2 more armor', armor: 2 },
};
// What a stack is called: its kind's name for specimens and curios, an enchantment's before it.
export const slotName = (slot) => (slot ? (ENCH[slot.ench] ? ENCH[slot.ench].name + ' ' : '') + (kindOf(slot)?.name || ITEMS[slot.id]?.nameOf?.(slot) || itemName(slot.id)) : '');
// Where its icon is in the icon sheet (textures.js paintIcons): ids below 256 by id, the kinds of
// specimens, curios and brews from cell 256 on (128 cells), then every id from 256 up in the order made.
export const iconCell = (slot) => {
  const it = slot && ITEMS[slot.id];
  if (it?.kinds?.[slot.dmg || 0]) return 256 + it.kindBase + (slot.dmg || 0);
  const id = slot?.id ?? 0;
  return id < 256 ? id : 384 + (HIGH_ICONS.get(id) ?? -384);
};
// cells in the icon sheet, a whole number of rows of 16
export const iconCells = () => 384 + Math.ceil(HIGH_ICONS.size / 16) * 16;
// A model to draw for a stack (render.js): the item id, or for a kind, id + MODEL_KIND * (dmg + 1).
export const MODEL_KIND = ITEM_ID_MAX;
export const modelOf = (id, dmg = 0) => (ITEMS[id]?.kinds?.[dmg || 0] ? id + MODEL_KIND * ((dmg || 0) + 1) : id);
export const modelId = (code) => (code >= MODEL_KIND ? code % MODEL_KIND : code);                  // its item id
export const modelKind = (code) => (code >= MODEL_KIND ? ITEMS[code % MODEL_KIND]?.kinds?.[Math.floor(code / MODEL_KIND) - 1] || null : null);
export const stackSize = (id) => ITEMS[id]?.stack || 64;
export const isFuel = (id) => !!ITEMS[id]?.fuel || [8, 10, 12, 13, 50].includes(id) || WOODS.some((w) => id === w.log || id === w.planks);

// ---------------------------------------------------------------- recipes

// Ingredients are [item, n] or [tag, n]. Tags: log, planks, fuel.
export const TAGS = {
  log: [8, 10, ...WOODS.map((w) => w.log)],
  planks: [12, 13, ...WOODS.map((w) => w.planks)],
  fuel: [129, 128, 12, 13, 8, 10, ...WOODS.flatMap((w) => [w.log, w.planks])],
  meat: [133],
  fish: [189, 190, 191, 192, 193, 4108],
  wool: Array.from({ length: 12 }, (_, c) => 62 + c),
  dye: Array.from({ length: 12 }, (_, c) => 195 + c),
};
export const matches = (want, id) => (typeof want === 'number' ? want === id : TAGS[want].includes(id));
export const TAG_NAMES = { log: 'Any Log', planks: 'Any Planks', fuel: 'Fuel', fish: 'Any Fish', wool: 'Any Wool', dye: 'Any Dye' };

export const STATIONS = { bench: 'Workbench', forge: 'Forge', pot: 'Cooking Pot' };
export const RECIPES = [];
function recipe(out, n, ins, at = null, dmg = 0) { RECIPES.push({ out, n, ins, at, dmg }); }

// By hand
recipe(12, 4, [[8, 1]]);
recipe(13, 4, [[10, 1]]);
for (const w of WOODS) recipe(w.planks, 4, [[w.log, 1]]);
recipe(128, 4, [['planks', 2]]);
recipe(25, 1, [['planks', 4]]);
recipe(20, 4, [[128, 1], [129, 1]]);
recipe(20, 2, [[128, 1], [139, 1]]);
recipe(toolId('pick', 1), 1, [['planks', 3], [128, 2]]);
recipe(toolId('axe', 1), 1, [['planks', 3], [128, 2]]);
recipe(toolId('shovel', 1), 1, [['planks', 1], [128, 2]]);
recipe(toolId('sword', 1), 1, [['planks', 2], [128, 1]]);
recipe(50, 2, [[31, 4]]);
recipe(142, 1, [['planks', 2], [128, 2]]);
recipe(60, 3, [['planks', 2], [128, 4]]);
recipe(61, 1, [['planks', 2], [128, 4], [60, 1]]);
recipe(143, 2, [[164, 1]]);
// Workbench
const mats = [[2, 14], [3, 130], [4, 131], [5, 132]];
for (const [tier, mat] of mats) {
  const at = tier >= 3 ? 'forge' : 'bench';
  recipe(toolId('pick', tier), 1, [[mat, 3], [128, 2]], at);
  recipe(toolId('axe', tier), 1, [[mat, 3], [128, 2]], at);
  recipe(toolId('shovel', tier), 1, [[mat, 1], [128, 2]], at);
  recipe(toolId('sword', tier), 1, [[mat, 2], [128, 1]], at);
}
recipe(27, 1, [['planks', 8]], 'bench');
recipe(104, 1, [['planks', 6], [39, 2]], 'bench');
recipe(107, 16, [[131, 6], [128, 1]], 'forge');
recipe(223, 1, [[131, 5]], 'forge');
recipe(108, 1, [[164, 9]]);
recipe(164, 9, [[108, 1]]);
recipe(110, 1, [['log', 3], [128, 3], [129, 1]]);
recipe(42, 2, [[226, 1], [131, 1]], 'forge');
recipe(140, 1, [['planks', 6]], 'bench');
recipe(30, 3, [[128, 7]], 'bench');
recipe(39, 6, [['planks', 3]], 'bench');
recipe(40, 6, [[1, 3]], 'bench');
recipe(38, 4, [[1, 4]], 'bench');
recipe(46, 1, [[4, 4]], 'bench');
recipe(41, 1, [['planks', 3], [137, 3]], 'bench');
recipe(186, 1, [[137, 5], [131, 1]], 'bench');        // saddle: hide and an iron buckle
recipe(187, 1, [['planks', 5]], 'bench');             // boat
recipe(41, 1, [['planks', 3], [138, 3]], 'bench');
recipe(26, 1, [[14, 8]], 'bench');
recipe(43, 1, [[139, 4]], 'bench');
recipe(141, 1, [[135, 4], ['planks', 1]], 'bench');
recipe(167, 1, [[164, 3]], 'bench');
recipe(185, 1, [[165, 2], [164, 2], [166, 1]], 'bench');
recipe(armorId('helm', 'hide'), 1, [[137, 5]], 'bench');
recipe(armorId('coat', 'hide'), 1, [[137, 8]], 'bench');
recipe(armorId('legs', 'hide'), 1, [[137, 7]], 'bench');
recipe(armorId('boots', 'hide'), 1, [[137, 4]], 'bench');
// Forge: smelting (each needs fuel) and metalwork
recipe(130, 1, [[16, 1], ['fuel', 1]], 'forge');
recipe(131, 1, [[17, 1], ['fuel', 1]], 'forge');
recipe(194, 1, [['fish', 1], ['fuel', 1]], 'forge');
recipe(188, 1, [[128, 3], [138, 2]]);
recipe(NET, 1, [[128, 3], [138, 3]]);                          // bug net: sticks and silk
recipe(NET, 1, [[128, 3], ['wool', 1]]);                       // or sticks and a bit of wool
recipe(19, 1, [[4, 1], ['fuel', 1]], 'forge');
recipe(1, 1, [[14, 1], ['fuel', 1]], 'forge');
recipe(24, 1, [[23, 1], ['fuel', 1]], 'forge');
recipe(134, 1, [['meat', 1], ['fuel', 1]], 'forge');
recipe(184, 1, [[166, 1], ['fuel', 1]], 'forge');
recipe(129, 1, [['log', 1], ['fuel', 1]], 'forge');
recipe(42, 1, [[131, 1], [20, 1]], 'forge');
// dyes from flowers and things, then mixed; wool dyed by hand; carpets; beds at the bench
const DY = Object.fromEntries(COLORS.map(([k], c) => [k, DYE0 + c]));
recipe(DY.red, 2, [[32, 1]]); recipe(DY.yellow, 2, [[33, 1]]); recipe(DY.blue, 2, [[98, 1]]);
recipe(DY.charcoal, 2, [[129, 1]]); recipe(DY.white, 2, [[166, 1]]); recipe(DY.green, 1, [[B.cactus, 1], ['fuel', 1]], 'forge');
recipe(DY.orange, 2, [[DY.red, 1], [DY.yellow, 1]]); recipe(DY.purple, 2, [[DY.red, 1], [DY.blue, 1]]);
recipe(DY.pink, 2, [[DY.red, 1], [DY.white, 1]]); recipe(DY.teal, 2, [[DY.blue, 1], [DY.green, 1]]);
recipe(DY.silver, 2, [[DY.charcoal, 1], [DY.white, 1]]); recipe(DY.brown, 2, [[DY.red, 1], [DY.green, 1]]);
// the lands' plants and stone (land2.js)
recipe(DY.purple, 2, [[B.heather, 1]]); recipe(DY.pink, 2, [[B.petals, 2]]);
recipe(128, 2, [[B.cane, 2]]);                                     // canes: sticks
recipe(B.mossrubble, 1, [[14, 1], [B.moss, 1]]);
recipe(19, 1, [[B.redsand, 1], ['fuel', 1]], 'forge');
recipe(B.melon, 1, [[4100, 9]]);
recipe(4101, 1, [[B.woodcap, 3], ['planks', 1]], 'bench');
recipe(B.packedice, 1, [[B.snow, 4]], 'bench');
recipe(B.stonebrick, 4, [[B.granite, 4]], 'bench');
// land 3's stone and the skyiron tools
recipe(B.stonebrick, 4, [[B.basalt, 4]], 'bench');
recipe(B.stonebrick, 4, [[B.dripstone, 4]], 'bench');
recipe(19, 1, [[B.ash, 2], ['fuel', 1]], 'forge');
recipe(B.dripstone, 1, [[B.stalagmite, 4]]);
// the eras' building blocks (eras/): all made at the bench from what the land has
recipe(B.plaster, 4, [[B.sand, 2], [B.clay, 1]], 'bench');
recipe(B.ochreplaster, 4, [[B.plaster, 4], [B.redsand, 1]], 'bench');
recipe(B.lacquer, 4, [[B.ashplanks, 4], [DY.red, 1]], 'bench');
recipe(B.rooftile, 4, [[B.clay, 2], [B.brick, 1]], 'bench');
recipe(B.slatetile, 4, [[B.stoneslab, 3], [B.basalt, 1]], 'bench');
recipe(B.jadetile, 4, [[B.rooftile, 4], [DY.green, 1]], 'bench');
recipe(B.inktile, 4, [[B.rooftile, 4], [DY.charcoal, 1]], 'bench');
recipe(B.marble, 2, [[B.stone, 1], [B.sand, 1]], 'forge');
recipe(B.column, 2, [[B.marble, 2]], 'bench');
recipe(B.marblebrick, 4, [[B.marble, 4]], 'bench');
recipe(B.mudbrick, 4, [[B.mud, 2], [B.cane, 1]], 'bench');
recipe(B.glyphstone, 4, [[B.sandstone, 4], [DY.blue, 1]], 'bench');
recipe(B.cobbles, 4, [[B.rubble, 4]], 'bench');
recipe(B.flagstone, 4, [[B.stone, 4]], 'bench');
recipe(B.timberframe, 4, [[B.plaster, 2], [B.darklog, 1]], 'bench');
recipe(B.paperscreen, 4, [[B.ashplanks, 1], [B.wool_white, 1]], 'bench');
recipe(B.jade, 2, [[B.stone, 2], [DY.green, 1]], 'bench');
recipe(B.relief, 4, [[B.stonebrick, 4]], 'bench');
recipe(B.tatami, 4, [[B.tallgrass, 4]], 'bench');
recipe(B.giltstone, 4, [[B.sandstone, 4], [I.sunstone, 1]], 'forge');
recipe(B.cavebrick, 4, [[B.stone, 3], [B.basalt, 1]], 'bench');
recipe(B.ropeplank, 6, [[B.plankslab, 3], [I.silk, 1]], 'bench');
recipe(SKYIRON.pick, 1, [[4102, 3], [128, 2]], 'forge');
recipe(SKYIRON.axe, 1, [[4102, 3], [128, 2]], 'forge');
recipe(SKYIRON.shovel, 1, [[4102, 1], [128, 2]], 'forge');
recipe(SKYIRON.sword, 1, [[4102, 2], [128, 1]], 'forge');
recipe(42, 3, [[4102, 1], [20, 1]], 'forge');                 // skyiron lanterns burn bright
recipe(339, 1, [[130, 3]], 'forge');                              // the weather's (weather/AGENTS.md)
recipe(340, 1, [[130, 2], [128, 2]], 'forge');
recipe(4204, 1, [[19, 1], [130, 2]], 'forge');
recipe(4205, 1, [[289, 3], [137, 1]]);
recipe(4203, 1, [['planks', 3], [128, 2]]);
recipe(4102, 1, [[4201, 2]], 'forge');                            // star fragments melt into skyiron
recipe(21, 1, [[4202, 4]]);                                        // four snowballs pack into snow
COLORS.forEach((_, c) => {
  if (c) recipe(WOOL0 + c, 1, [[WOOL0, 1], [DYE0 + c, 1]]);
  recipe(CARPET0 + c, 3, [[WOOL0 + c, 2]]);
  recipe(BED0 + c, 1, [[WOOL0 + c, 3], ['planks', 3]], 'bench');
});
recipe(400, 1, [[WOOL0, 2], ['planks', 1]], 'bench');   // a Pet Bed (pets.js)
recipe(207, 1, [[131, 2]]);
recipe(208, 1, [[128, 3], [138, 3]], 'bench');
recipe(209, 4, [[128, 1], [210, 1], [14, 1]]);
recipe(211, 1, [['planks', 6], [131, 1]], 'bench');
recipe(213, 1, [[212, 1], [132, 2], [128, 1]], 'forge');
recipe(99, 1, [[128, 1], [14, 1]]);                              // lever: a stick and rubble
recipe(100, 2, [['planks', 1]]);                                 // buttons
recipe(101, 1, [['planks', 2]]);                                 // pressure plate
recipe(214, 1, [[130, 4], [129, 1]], 'bench');
// bees and cooking: jars for honey, a hive to move bees, the Cooking Pot and what it makes
recipe(216, 3, [[19, 3]]);
recipe(102, 1, [['planks', 6], [218, 3]], 'bench');
recipe(103, 1, [[131, 3], [130, 2]], 'forge');
recipe(219, 1, [[164, 3], [217, 1], [166, 1]], 'pot');
recipe(220, 1, [['fish', 1], [165, 1], [164, 1]], 'pot');
recipe(221, 1, [[165, 2], [135, 2], [164, 1]], 'pot');
recipe(222, 1, [[134, 1], [217, 1]], 'pot');                 // compass: copper and coal
recipe(215, 1, [[137, 2], [129, 1], [214, 1]], 'bench');      // map: hide, coal and a compass   // the Heartblade, from the Cragmaw's heart
for (const [mi, mat] of [[1, 130], [2, 131], [3, 132]]) {
  const m = ARMOR_MATS[mi];
  recipe(armorId('helm', m), 1, [[mat, 5]], 'forge');
  recipe(armorId('coat', m), 1, [[mat, 8]], 'forge');
  recipe(armorId('legs', m), 1, [[mat, 7]], 'forge');
  recipe(armorId('boots', m), 1, [[mat, 4]], 'forge');
}

// furniture and decorations, at the Workbench
const FUR = (key, n, ins, at = 'bench') => recipe(I[key], n, ins, at);
FUR('chair', 1, [['planks', 4], [128, 2]]);
FUR('table', 1, [[39, 3], [128, 4]]);
FUR('shelf', 2, [[39, 2], [128, 1]]);
FUR('bookshelf', 1, [['planks', 6], [137, 3]]);
FUR('sofa', 1, [['wool', 4], ['planks', 2]]);
FUR('stool', 2, [['planks', 2], [128, 2]]);
FUR('cupboard', 1, [['planks', 7]]);
FUR('gardenbench', 1, [[39, 3], [128, 2]]);
FUR('flowerbox', 1, [['planks', 3], [2, 2], [32, 1], [33, 1]]);
FUR('vase', 1, [[19, 1], [33, 1]], null);
FUR('potfern', 1, [[23, 1], [45, 1]], null);
FUR('potbloom', 1, [[23, 1], [32, 1]], null);
FUR('potcactus', 1, [[23, 1], [36, 1]], null);
FUR('lamp', 1, [[20, 1], ['wool', 1], [128, 1]]);
FUR('paperlantern', 1, [[20, 1], [138, 2]], null);
FUR('rug', 2, [['wool', 3]], null);
FUR('curtains', 1, [['wool', 2], [128, 1]], null);
FUR('clock', 1, [[130, 2], [19, 1], ['planks', 1]]);
FUR('painting', 1, [[128, 4], ['wool', 1], ['dye', 1]]);
FUR('itemframe', 1, [[128, 4], [137, 1]], null);
FUR('stand', 1, [[39, 2], [128, 1]]);
FUR('pedestal', 1, [[38, 2], [40, 1]]);
FUR('crate', 1, [['planks', 5]]);
FUR('amphora', 1, [[23, 3]], 'forge');
FUR('cannon', 1, [[I.iron, 5], ['planks', 2]], 'forge');
FUR('lowtable', 1, [[39, 2], [128, 2]]);
FUR('stonelantern', 1, [[40, 3], [20, 1]]);
FUR('brazier', 1, [[I.iron, 2], [I.coal, 2]], 'forge');
FUR('banner', 1, [['wool', 2], [128, 1]], null);
// pastimes (pastimes/AGENTS.md): a waystone of your own, a noticeboard, a stove; fruit saplings from a sapling
// and fruit (apple and pear: crabapples; cherry and plum: berries)
recipe(360, 1, [[38, 6], [226, 2]], 'bench');
recipe(361, 1, [['planks', 4], [128, 2]], 'bench');
recipe(362, 1, [[38, 6], [131, 1], [129, 1]], 'bench');
recipe(4247, 1, [[136, 3], [44, 1]]);
recipe(4248, 1, [[136, 2], [164, 1], [44, 1]]);
recipe(4249, 1, [[135, 4], [44, 1]]);
recipe(4250, 1, [[135, 3], [136, 1], [44, 1]]);
// the Enchanting Table: a bookshelf, crystal and stone brick; brews in the Cooking Pot, each in a glass jar
recipe(124, 1, [[I.bookshelf, 1], [226, 4], [38, 4]], 'bench');
recipe(256, 3, [['planks', 3], [128, 1]], 'bench');                // signs
recipe(BREW, 1, [[216, 1], [135, 3], [217, 1]], 'pot', 0);      // mending: berries and honey
recipe(BREW, 1, [[216, 1], [193, 1], [139, 2]], 'pot', 1);      // glowsight: a glowgill and glowgel
recipe(BREW, 1, [[216, 1], [165, 2], [210, 1]], 'pot', 2);      // swiftfoot: sweetroot and a feather
recipe(BREW, 1, [[216, 1], [32, 2], [129, 1]], 'pot', 3);       // hearthwarm: ember blooms and coal

// fire: flint and steel (flint and an iron ingot), fire charges (coal and flint)
recipe(4110, 1, [[4109, 1], [131, 1]]);
recipe(4111, 2, [[4109, 1], [129, 1]]);
recipe(4230, 1, [[210, 1], ['planks', 2], [224, 5]], 'bench');      // a Town Charter: a feather, planks and 5 Moorcoins (community/owntown.js)

// ---------------------------------------------------------------- burning (fire.js)
// What burns: block.burn = { catch, last }. catch (0..1): how readily fire beside it spreads onto it;
// last: about how many seconds it burns before it's gone. Anything without burn never burns (stone, brick,
// glass, metal, sand, dirt, water, ice, chests and the like: what's kept in them is never lost to a fire).
// char: what a burned block may leave (CHARRED's look), else it's gone.
export const BURNS = [];
const burns = (ids, burn) => { for (const id of ids) { BLOCKS[id].burn = burn; BURNS.push(id); } };
const PLANKS = [12, 13, 115, ...WOODS.map((w) => w.planks)];
burns([...LOGS, 113], { catch: 0.12, last: 28, char: CHARRED.log });                                  // logs, toadstool stems
// planks of every wood, plank slabs, the workbench, doors, ladders, fences and gates, levers, buttons and plates
burns([...PLANKS, 39, 25, 28, 29, 30, 60, 61, 99, 100, 101], { catch: 0.3, last: 14, char: CHARRED.planks });
burns([...LEAVES, 114], { catch: 0.6, last: 4 });                                                     // leaves, toadstool caps
burns([108, 50], { catch: 0.75, last: 5 });                                                           // hay, thatch
burns([...COLORS.map((_, c) => WOOL0 + c)], { catch: 0.5, last: 6 });
burns([...COLORS.map((_, c) => CARPET0 + c), ...COLORS.map((_, c) => BED0 + c), 41, 286], { catch: 0.6, last: 3 });
burns([116, 117, 118, 102], { catch: 0.35, last: 8 });                                                // furniture, lamps, rugs and curtains, hives
burns([119], { catch: 0.6, last: 3 });
burns([312, 324], { catch: 0.25, last: 14, char: CHARRED.planks });                                  // lacquer, timber frame
burns([325, 328], { catch: 0.6, last: 4 });                                                           // paper screens, woven mats                                                                // paintings
burns([31, 32, 33, 34, 35, 44, 45, 48, 98, 285, 288, 289, 291, 293, 306, ...WOODS.map((w) => w.sapling), 52, 53, 54, 55, 56, 57, 58, 59],
  { catch: 0.9, last: 1.5 });                                                                          // grass, flowers, bushes, vines, canes, crops
export const BURN_CATCH = new Float32Array(BLOCK_ID_MAX);
for (const id of BURNS) BURN_CATCH[id] = BLOCKS[id].burn.catch;

// ---------------------------------------------------------------- mining

// Seconds to break block `id` holding item `held` (null = bare hands), and whether
// it drops anything.
export function breakInfo(id, held, ench = null) {
  const b = BLOCKS[id];
  if (!Number.isFinite(b.hardness)) return { time: Infinity, drops: false };
  const tool = held != null ? ITEMS[held]?.tool : null;
  const right = tool && b.tool && tool.kind === b.tool;
  const drops = !b.tier || (right && tool.tier >= b.tier);
  let time = b.hardness * (drops ? 1.5 : 5);
  if (right) time /= tool.speed * (ENCH[ench]?.speed || 1);     // a Keen tool
  if (b.hardness === 0) time = 0.05;
  return { time, drops };
}
