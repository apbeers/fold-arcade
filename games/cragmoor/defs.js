// Everything Cragmoor is made of: blocks, items, tools, armor and crafting recipes.
// Pure data plus a few lookups, shared by the world worker, the game and the tests.
//
// Block and item ids share one number space: 1..127 are blocks (each also an item
// you can carry and place), 128..255 are items only. Textures are named tiles in one
// atlas; textures.js paints them.

export const CHUNK = 16;            // chunk width and depth, in blocks
export const HEIGHT = 128;          // world height
export const SEA = 40;              // sea level: water fills up to this y (exclusive)
export const MAX_LIGHT = 15;

// ---------------------------------------------------------------- tiles

export const TILES = [];
const tileIndex = new Map();
export function tile(name) {
  if (!tileIndex.has(name)) { tileIndex.set(name, TILES.length); TILES.push(name); }
  return tileIndex.get(name);
}

// ---------------------------------------------------------------- blocks

// Shapes: cube | cutout (cube you can see through: leaves, glass) | liquid | cross
// (plants) | torch | slab | door | ladder | bed | cactus | lantern.
export const BLOCKS = [];
export const B = {};      // key -> id

function block(id, key, name, o = {}) {
  const shape = o.shape || 'cube';
  const t = o.tex || key;
  const faces = typeof t === 'string' ? { top: t, bottom: t, side: t } : { top: t.top || t.side, bottom: t.bottom || t.top || t.side, side: t.side };
  const def = {
    id, key, name, shape,
    top: tile(faces.top), bottom: tile(faces.bottom), side: tile(faces.side),
    // Collides with players and mobs.
    solid: o.solid ?? !['cross', 'liquid', 'torch', 'ladder'].includes(shape),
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
    place: o.place ?? true,        // can be carried and placed
  };
  BLOCKS[id] = def;
  B[key] = id;
  return def;
}

const chance = (p, id, n = 1) => (r) => (r() < p ? [id, n] : null);

block(0, 'air', 'Air', { shape: 'none', solid: false, opaque: false, filter: 0, replace: true, drop: null, place: false });
block(1, 'stone', 'Stone', { hardness: 1.5, tool: 'pick', tier: 1, drop: 14 });
block(2, 'dirt', 'Dirt', { hardness: 0.5, tool: 'shovel' });
block(3, 'turf', 'Turf', { tex: { top: 'turf_top', side: 'turf_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
block(4, 'sand', 'Sand', { hardness: 0.5, tool: 'shovel', gravity: true });
block(5, 'gravel', 'Gravel', { hardness: 0.6, tool: 'shovel', gravity: true });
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
block(31, 'tuft', 'Grass Tuft', { shape: 'cross', hardness: 0, replace: true, drop: chance(0.08, 44), needsSupport: true, tint: 'grass' });
block(32, 'redbloom', 'Ember Bloom', { shape: 'cross', hardness: 0, needsSupport: true });
block(33, 'goldbloom', 'Sun Bloom', { shape: 'cross', hardness: 0, needsSupport: true });
block(34, 'berrybush', 'Berry Bush', { shape: 'cross', hardness: 0.2, needsSupport: true, drop: (r) => [135, 1 + (r() < 0.5 ? 1 : 0)] });
block(35, 'bush', 'Bare Bush', { shape: 'cross', hardness: 0.2, needsSupport: true, drop: 34 });
block(36, 'cactus', 'Spineplant', { shape: 'cactus', tex: { top: 'cactus_top', side: 'cactus' }, opaque: false, filter: 0, hardness: 0.4, needsSupport: true });
block(37, 'magma', 'Magma', { hardness: 1, tool: 'pick', tier: 1, light: 13, drop: 14 });
block(38, 'stonebrick', 'Stone Brick', { hardness: 2, tool: 'pick', tier: 1 });
block(39, 'plankslab', 'Plank Slab', { shape: 'slab', tex: 'ashplanks', opaque: false, filter: 0, hardness: 1.5, tool: 'axe' });
block(40, 'stoneslab', 'Stone Slab', { shape: 'slab', tex: { top: 'stoneslab_top', side: 'stoneslab' }, opaque: false, filter: 0, hardness: 1.5, tool: 'pick', tier: 1 });
block(41, 'bedroll', 'Bedroll', { shape: 'bed', tex: { top: 'bed_top', side: 'bed_side', bottom: 'ashplanks' }, opaque: false, filter: 0, hardness: 0.5, needsSupport: true });
block(42, 'lantern', 'Lantern', { shape: 'lantern', tex: { side: 'lantern', top: 'lantern_top' }, light: 15, hardness: 0.5, needsSupport: true });
block(43, 'glowgel', 'Glowgel Block', { light: 15, hardness: 0.3 });
block(44, 'ashsapling', 'Ashwood Sapling', { shape: 'cross', hardness: 0, needsSupport: true });
block(45, 'pinesapling', 'Pine Sapling', { shape: 'cross', hardness: 0, needsSupport: true });
block(46, 'sandstone', 'Sandstone', { tex: { top: 'sandstone_top', side: 'sandstone' }, hardness: 1.5, tool: 'pick', tier: 1 });
block(47, 'snowturf', 'Snowy Turf', { tex: { top: 'snow', side: 'snowturf_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', drop: 2 });
block(48, 'deadbush', 'Dry Bush', { shape: 'cross', hardness: 0, replace: true, drop: chance(0.5, 128), needsSupport: true });
block(49, 'mossrubble', 'Mossy Rubble', { hardness: 2, tool: 'pick', tier: 1 });
block(50, 'thatch', 'Thatch', { hardness: 0.5 });

export const NUM_BLOCKS = BLOCKS.length;
for (let i = 0; i < NUM_BLOCKS; i++) if (!BLOCKS[i]) throw new Error(`block id ${i} missing`);

// Flat lookup tables for the hot loops (mesher, lighting, physics).
export const OPAQUE = new Uint8Array(256);
export const FILTER = new Uint8Array(256);
export const EMIT = new Uint8Array(256);
export const SOLID = new Uint8Array(256);
export const SHAPE = new Uint8Array(256);   // index into SHAPES
export const SHAPES = ['none', 'cube', 'cutout', 'liquid', 'cross', 'torch', 'slab', 'door', 'ladder', 'bed', 'cactus', 'lantern'];
for (const b of BLOCKS) {
  OPAQUE[b.id] = b.opaque ? 1 : 0;
  FILTER[b.id] = b.filter;
  EMIT[b.id] = b.light;
  SOLID[b.id] = b.solid ? 1 : 0;
  SHAPE[b.id] = SHAPES.indexOf(b.shape);
}

// Directions on the ground: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x).
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The boxes a block is made of, in block units [x0, y0, z0, x1, y1, z1]: for drawing,
// collisions and the selection outline. meta: door = facing | open << 2; torch and
// ladder = the wall they hang on (torch 0 = standing); slab = 0 bottom / 1 top.
export function blockBoxes(id, meta = 0) {
  const s = BLOCKS[id].shape;
  const p = 1 / 16;
  switch (s) {
    case 'slab': return meta & 1 ? [[0, 0.5, 0, 1, 1, 1]] : [[0, 0, 0, 1, 0.5, 1]];
    case 'bed': return [[0, 0, 0, 1, 6 * p, 1]];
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
// A thin panel against side d of the cell.
function panel(d, t) {
  if (d === 0) return [0, 0, 0, 1, 1, t];
  if (d === 1) return [1 - t, 0, 0, 1, 1, 1];
  if (d === 2) return [0, 0, 1 - t, 1, 1, 1];
  return [0, 0, 0, t, 1, 1];
}

// ---------------------------------------------------------------- items

export const ITEMS = [];   // id -> def (blocks included)
export const I = {};       // key -> id

for (const b of BLOCKS) if (b.place) {
  ITEMS[b.id] = { id: b.id, key: b.key, name: b.name, block: b.id, stack: 64, icon: null };
  I[b.key] = b.id;
}

function item(id, key, name, o = {}) {
  ITEMS[id] = { id, key, name, stack: o.stack ?? 64, icon: tile(o.icon || key), ...o, icon: tile(o.icon || key) };
  I[key] = id;
  return ITEMS[id];
}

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
export const toolId = (kind, tier) => 144 + TOOL_KINDS.indexOf(kind) * 5 + tier - 1;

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
export const stackSize = (id) => ITEMS[id]?.stack || 64;
export const isFuel = (id) => !!ITEMS[id]?.fuel || [8, 10, 12, 13, 50].includes(id);

// ---------------------------------------------------------------- recipes

// Ingredients are [item, n] or [tag, n]. Tags: log, planks, fuel.
export const TAGS = {
  log: [8, 10],
  planks: [12, 13],
  fuel: [129, 128, 12, 13, 8, 10],
  meat: [133],
};
export const matches = (want, id) => (typeof want === 'number' ? want === id : TAGS[want].includes(id));
export const TAG_NAMES = { log: 'Any Log', planks: 'Any Planks', fuel: 'Fuel' };

export const STATIONS = { bench: 'Workbench', forge: 'Forge' };
export const RECIPES = [];
function recipe(out, n, ins, at = null) { RECIPES.push({ out, n, ins, at }); }

// By hand
recipe(12, 4, [[8, 1]]);
recipe(13, 4, [[10, 1]]);
recipe(128, 4, [['planks', 2]]);
recipe(25, 1, [['planks', 4]]);
recipe(20, 4, [[128, 1], [129, 1]]);
recipe(20, 2, [[128, 1], [139, 1]]);
recipe(toolId('pick', 1), 1, [['planks', 3], [128, 2]]);
recipe(toolId('axe', 1), 1, [['planks', 3], [128, 2]]);
recipe(toolId('shovel', 1), 1, [['planks', 1], [128, 2]]);
recipe(toolId('sword', 1), 1, [['planks', 2], [128, 1]]);
recipe(50, 2, [[31, 4]]);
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
recipe(140, 1, [['planks', 6]], 'bench');
recipe(30, 3, [[128, 7]], 'bench');
recipe(39, 6, [['planks', 3]], 'bench');
recipe(40, 6, [[1, 3]], 'bench');
recipe(38, 4, [[1, 4]], 'bench');
recipe(46, 1, [[4, 4]], 'bench');
recipe(41, 1, [['planks', 3], [137, 3]], 'bench');
recipe(41, 1, [['planks', 3], [138, 3]], 'bench');
recipe(26, 1, [[14, 8]], 'bench');
recipe(43, 1, [[139, 4]], 'bench');
recipe(141, 1, [[135, 4], ['planks', 1]], 'bench');
recipe(armorId('helm', 'hide'), 1, [[137, 5]], 'bench');
recipe(armorId('coat', 'hide'), 1, [[137, 8]], 'bench');
recipe(armorId('legs', 'hide'), 1, [[137, 7]], 'bench');
recipe(armorId('boots', 'hide'), 1, [[137, 4]], 'bench');
// Forge: smelting (each needs fuel) and metalwork
recipe(130, 1, [[16, 1], ['fuel', 1]], 'forge');
recipe(131, 1, [[17, 1], ['fuel', 1]], 'forge');
recipe(19, 1, [[4, 1], ['fuel', 1]], 'forge');
recipe(1, 1, [[14, 1], ['fuel', 1]], 'forge');
recipe(24, 1, [[23, 1], ['fuel', 1]], 'forge');
recipe(134, 1, [['meat', 1], ['fuel', 1]], 'forge');
recipe(129, 1, [['log', 1], ['fuel', 1]], 'forge');
recipe(42, 1, [[131, 1], [20, 1]], 'forge');
for (const [mi, mat] of [[1, 130], [2, 131], [3, 132]]) {
  const m = ARMOR_MATS[mi];
  recipe(armorId('helm', m), 1, [[mat, 5]], 'forge');
  recipe(armorId('coat', m), 1, [[mat, 8]], 'forge');
  recipe(armorId('legs', m), 1, [[mat, 7]], 'forge');
  recipe(armorId('boots', m), 1, [[mat, 4]], 'forge');
}

// ---------------------------------------------------------------- mining

// Seconds to break block `id` holding item `held` (null = bare hands), and whether
// it drops anything.
export function breakInfo(id, held) {
  const b = BLOCKS[id];
  if (!Number.isFinite(b.hardness)) return { time: Infinity, drops: false };
  const tool = held != null ? ITEMS[held]?.tool : null;
  const right = tool && b.tool && tool.kind === b.tool;
  const drops = !b.tier || (right && tool.tier >= b.tier);
  let time = b.hardness * (drops ? 1.5 : 5);
  if (right) time /= tool.speed;
  if (b.hardness === 0) time = 0.05;
  return { time, drops };
}
