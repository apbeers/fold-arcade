// Structures built by world generation, inside one chunk each so every chunk can still be made on its own:
//   - ruined hamlets: a few broken cottages, a well and an overgrown field (meadows, forests, deserts, tundra)
//   - cave dungeons: a mossy room deep in the stone with a chest, dark enough for monsters
//   - sunken vaults: a big brick hall near the bottom of the world with a ladder shaft up to a marker on
//     the surface; the Cragmaw (mobs.js) guards it, and its chests stay shut until the Cragmaw falls
// Runs in the world worker (gen.js) and in the game (where a structure is, what a chest holds).

import { hash2, rng } from './noise.js';
import { CHUNK, HEIGHT, B, I, toolId, armorId, WOOL0 } from './defs.js';
import { siteChestKind, nearestTreasure, packSpot } from './sites.js';
import { genOf } from './worldgen.js';

// How many of the old things a world has (worldgen.js `structures`; 1 for land 1 and as designed).
const much = (seed) => genOf(seed)?.structures ?? 1;

const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
const VAULT_FLOOR = 6, VAULT_TOP = 13;

// Where things are, from the seed alone (no blocks needed).
export function vaultAt(seed, cx, cz) {
  if (hash2(seed + 41, cx, cz) >= 0.012 * much(seed)) return null;
  return { x: cx * CHUNK + 8, y: VAULT_FLOOR + 1, z: cz * CHUNK + 8, key: `${cx},${cz}` };
}
export function dungeonAt(seed, cx, cz) {
  if (hash2(seed + 47, cx, cz) >= 0.07 * much(seed) || vaultAt(seed, cx, cz)) return null;
  return { y: 14 + Math.floor(hash2(seed + 48, cx, cz) * 14) };   // its floor
}
export const hamletRoll = (seed, cx, cz) => hash2(seed + 43, cx, cz) < 0.03 * much(seed);
// The odd ruin of gen.js (a chunk of its own).
export const ruinRoll = (seed, cx, cz) => hash2(seed + 21, cx, cz) < 0.05 * much(seed);

// Build what belongs in this chunk. cols: the 256 columns from gen.js ({h, biome}).
export function buildStructures(seed, cx, cz, blocks, meta, cols, biomes, { hamlet: hamlets = true, fix6 = false } = {}) {
  const v = vaultAt(seed, cx, cz);
  if (v) vault(blocks, meta, cols, rng((seed ^ (cx * 73856093) ^ (cz * 19349663)) | 0), fix6, fix6 && !hamlets);
  const d = dungeonAt(seed, cx, cz);
  if (d && cols[8 + 8 * CHUNK].h > d.y + 10) dungeon(blocks, d.y, rng((seed + cx * 131 + cz * 71) | 0));
  if (hamlets && hamletRoll(seed, cx, cz)) hamlet(blocks, cols, biomes, rng((seed + cx * 57 + cz * 93) | 0));
}

// ---------------------------------------------------------------- a ruined hamlet
const SPOTS = [[1, 1], [9, 1], [1, 9]];      // cottage corners (5 x 5); the well and field fill the rest
function hamlet(blocks, cols, biomes, r) {
  const at = (x, z) => cols[x + z * CHUNK];
  const centers = SPOTS.map(([x, z]) => at(x + 2, z + 2));
  const ok = new Set([biomes.MEADOW, biomes.FOREST, biomes.DESERT, biomes.TUNDRA]);
  if (!centers.every((c) => ok.has(c.biome) && c.h > 41 && c.h < HEIGHT - 12)) return;
  const hs = centers.map((c) => c.h);
  if (Math.max(...hs) - Math.min(...hs) > 4) return;
  const biome = centers[0].biome;
  const wall = biome === biomes.DESERT ? B.sandstone : biome === biomes.TUNDRA ? B.pineplanks : B.ashplanks;
  const post = biome === biomes.DESERT ? B.sandstone : biome === biomes.TUNDRA ? B.pinelog : B.ashlog;
  const set = (x, y, z, id) => { if (x >= 0 && x < CHUNK && z >= 0 && z < CHUNK && y > 0 && y < HEIGHT) blocks[IDX(x, y, z)] = id; };
  SPOTS.forEach(([ox, oz], n) => {
    const b = hs[n];
    for (let z = -1; z <= 5; z++) for (let x = -1; x <= 5; x++) {
      for (let y = b + 1; y <= b + 6; y++) set(ox + x, y, oz + z, 0);
      for (let y = b; y > b - 4; y--) if (x >= 0 && x <= 4 && z >= 0 && z <= 4) set(ox + x, y, oz + z, y === b ? (n === 1 ? B.stonebrick : wall) : B.stone);
      else if (y === b) set(ox + x, b, oz + z, at(Math.min(15, Math.max(0, ox + x)), Math.min(15, Math.max(0, oz + z))).biome === biomes.DESERT ? B.sand : B.turf);
    }
    for (let z = 0; z <= 4; z++) for (let x = 0; x <= 4; x++) {
      const edge = x === 0 || x === 4 || z === 0 || z === 4, corner = (x === 0 || x === 4) && (z === 0 || z === 4);
      if (edge) for (let y = b + 1; y <= b + 3; y++) {
        if (!corner && r() < 0.15 + (y - b) * 0.08) continue;                  // fallen in places
        if (z === 0 && x === 2 && y < b + 3) continue;                          // the doorway
        const window = !corner && y === b + 2 && (x === 0 || x === 4) && z === 2;
        set(ox + x, y, oz + z, corner ? post : window ? (r() < 0.5 ? B.glass : 0) : wall);
      }
      if (r() > 0.4) set(ox + x, b + 4, oz + z, B.thatch);                       // what's left of the roof
    }
    if (n === 0 || r() < 0.5) set(ox + 3, b + 1, oz + 3, B.chest);
    if (n === 1) set(ox + 1, b + 1, oz + 3, B.workbench);
    if (n === 2 && r() < 0.6) set(ox + 1, b + 1, oz + 3, B.forge);
  });
  // the well
  const wb = at(12, 12).h;
  if (Math.abs(wb - hs[0]) <= 5) {
    for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) for (let y = wb + 1; y <= wb + 4; y++) set(x, y, z, 0);
    for (let z = 11; z <= 13; z++) for (let x = 11; x <= 13; x++) {
      const mid = x === 12 && z === 12;
      for (let y = wb - 3; y <= wb; y++) set(x, y, z, mid ? (y === wb - 3 ? B.clay : B.water) : B.stonebrick);
      set(x, wb + 1, z, mid ? 0 : (x !== 12 && z !== 12) ? B.fence : (r() < 0.6 ? B.stoneslab : 0));
      set(x, wb + 3, z, B.plankslab);
    }
    for (const [x, z] of [[11, 11], [13, 11], [11, 13], [13, 13]]) set(x, wb + 2, z, B.fence);
  }
  // the field, gone wild: a water channel between two rows of crops
  const fb = at(11, 7).h;
  if (Math.abs(fb - hs[1]) <= 3 && biome !== biomes.DESERT && biome !== biomes.TUNDRA) {
    for (let x = 9; x <= 14; x++) for (let z = 6; z <= 8; z++) {
      for (let y = fb + 1; y <= fb + 3; y++) set(x, y, z, 0);
      if (z === 7) { set(x, fb, z, B.water); set(x, fb - 1, z, B.clay); continue; }
      set(x, fb, z, B.farmland); set(x, fb - 1, z, B.dirt);
      const ripe = r() < 0.5 ? (r() < 0.6 ? B.grain3 : B.grain2) : (r() < 0.6 ? B.root3 : B.root2);
      if (r() < 0.8) set(x, fb + 1, z, ripe);
    }
  }
}

// ---------------------------------------------------------------- a cave dungeon
function dungeon(blocks, y0, r) {
  for (let z = 4; z <= 12; z++) for (let x = 4; x <= 12; x++) for (let y = y0; y <= y0 + 5; y++) {
    const shell = x === 4 || x === 12 || z === 4 || z === 12 || y === y0 || y === y0 + 5;
    if (shell) {
      // keep cave openings now and then, so it can be found from a cave
      if (blocks[IDX(x, y, z)] === 0 && y !== y0 && r() < 0.6) continue;
      blocks[IDX(x, y, z)] = r() < 0.55 ? B.mossrubble : r() < 0.7 ? B.stonebrick : B.rubble;
    } else blocks[IDX(x, y, z)] = 0;
  }
  blocks[IDX(8, y0 + 1, 11)] = B.chest;
  if (r() < 0.5) blocks[IDX(5, y0 + 1, 5)] = B.chest;
  for (const [x, z] of [[6, 6], [10, 6], [6, 10], [10, 10]]) if (r() < 0.5) blocks[IDX(x, y0 + 1, z)] = B.mossrubble;
}

// ---------------------------------------------------------------- the sunken vault
// town (land 6): a town is built over it, so no marker posts on top (they stood in front of its doors)
function vault(blocks, meta, cols, r, fix6 = false, town = false) {
  const y0 = VAULT_FLOOR, y1 = VAULT_TOP;
  for (let z = 1; z <= 14; z++) for (let x = 1; x <= 14; x++) for (let y = y0 - 1; y <= y1; y++) {
    const shell = x === 1 || x === 14 || z === 1 || z === 14 || y <= y0 || y === y1;
    blocks[IDX(x, y, z)] = shell ? (y === y0 && (x + z) % 2 ? B.mossrubble : B.stonebrick) : 0;
  }
  // pillars with lanterns, and glowing gel in the floor
  for (const [x, z] of [[4, 4], [11, 4], [4, 11], [11, 11]]) {
    for (let y = y0 + 1; y < y1; y++) blocks[IDX(x, y, z)] = B.stonebrick;
    blocks[IDX(x, y0 + 4, z + (z < 8 ? 1 : -1))] = B.lantern;
    if (fix6) blocks[IDX(x, y0 + 3, z + (z < 8 ? 1 : -1))] = B.stonebrick;     // (land 6: on a bracket, not hung in the air)
  }
  for (const [x, z] of [[7, 7], [8, 8], [7, 8], [8, 7]]) blocks[IDX(x, y0, z)] = B.glowgel;
  blocks[IDX(6, y0 + 1, 13)] = B.chest; blocks[IDX(9, y0 + 1, 13)] = B.chest;
  // a ladder shaft at (3, 3) up to the surface, walled in, with a marker on top
  const top = cols[3 + 3 * CHUNK].h;
  for (let y = y0 + 1; y <= top + 1; y++) {
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) {
      if (x === 3 && z === 3) continue;
      if (y >= y1 || (x === 3 && z === 2)) blocks[IDX(x, y, z)] = y > top ? 0 : B.stonebrick;
    }
    blocks[IDX(3, y, 3)] = y <= top ? B.ladder : 0;
    meta[IDX(3, y, 3)] = 0;                                   // against the wall at z - 1
  }
  if (!town) for (const [x, z] of [[2, 2], [4, 2], [2, 4], [4, 4]]) { blocks[IDX(x, top + 1, z)] = B.mossrubble; blocks[IDX(x, top + 2, z)] = (x + z) % 4 === 0 ? B.lantern : 0; }
  void r;
}

// ---------------------------------------------------------------- what chests hold
// Which kind of structure a chest at (x, y, z) belongs to (the chest was put there by gen).
export function chestKind(seed, x, y, z, h) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const site = siteChestKind(seed, x, y, z);
  if (site) return site;
  if (vaultAt(seed, cx, cz) && y <= VAULT_TOP) return 'vault';
  const d = dungeonAt(seed, cx, cz);
  if (d && y > d.y && y < d.y + 5) return 'dungeon';
  if (hamletRoll(seed, cx, cz) && y > h - 6) return 'hamlet';
  return 'ruin';
}

export const LOOT = {
  ruin: [[B.torch, 4, 12], [I.iron, 1, 4], [I.copper, 2, 6], [I.coal, 3, 9], [I.roast, 1, 4], [I.apple, 2, 5], [I.gel, 1, 4], [I.sunstone, 1, 2], [I.hide, 2, 5], [B.bedroll, 1, 1]],
  hamlet: [[I.bread, 1, 4], [I.seeds, 2, 6], [I.apple, 1, 4], [I.grain, 2, 5], [I.sweetroot, 1, 4], [I.copper, 1, 4], [B.torch, 2, 8], [I.egg, 1, 3], [I.hoe, 1, 1], [I.rod, 1, 1], [I.saddle, 1, 1], [I.shears, 1, 1], [I.painting, 1, 1], [I.stool, 1, 2]],
  dungeon: [[I.iron, 2, 6], [I.coal, 3, 10], [I.gel, 2, 5], [I.silk, 2, 6], [I.arrow, 4, 12], [I.roast, 2, 4], [I.saddle, 1, 1], [I.bow, 1, 1], [I.sunstone, 1, 3], [I.feather, 2, 6]],
  // the places in sites.js
  camp: [[I.roast, 1, 3], [I.bread, 1, 3], [I.apple, 1, 4], [B.torch, 4, 10], [I.coin, 2, 6], [I.rod, 1, 1], [I.arrow, 3, 9], [B.bedroll, 1, 1], [I.tmap, 1, 1]],
  stones: [[I.coin, 4, 10], [I.sunstone, 1, 2], [I.gel, 2, 5], [I.shard, 1, 3], [I.tmap, 1, 1], [I.compass, 1, 1]],
  tower: [[I.arrow, 6, 16], [I.bow, 1, 1], [I.shield, 1, 1], [I.coin, 3, 8], [I.iron, 1, 4], [toolId('sword', 3), 1, 1], [I.tmap, 1, 1], [I.map, 1, 1]],
  dock: [[I.silverfin, 2, 5], [I.moortrout, 1, 4], [I.rod, 1, 1], [I.coin, 2, 6], [I.boat, 1, 1], [I.silk, 2, 5], [I.grilledfish, 1, 3]],
  lighthouse: [[I.coin, 3, 8], [I.glowgel ?? B.glowgel, 1, 3], [I.compass, 1, 1], [I.map, 1, 1], [I.tmap, 1, 1], [I.fishstew, 1, 2]],
  wreck: [[I.coin, 6, 16], [I.tmap, 1, 1], [I.tmap, 1, 1], [I.iron, 2, 5], [I.sunstone, 1, 2], [I.compass, 1, 1], [I.grilledfish, 1, 3], [B.barrel, 1, 1], [I.painting, 1, 1]],
  treasure: [[I.coin, 12, 30], [I.sunstone, 2, 5], [I.iron, 4, 9], [I.shard, 2, 6], [toolId('sword', 5), 1, 1], [toolId('pick', 5), 1, 1], [I.saddle, 1, 1], [I.honeycake, 1, 3]],
  geode: [[I.shard, 3, 8], [I.sunstone, 1, 3], [I.coin, 2, 5]],
  mine: [[I.coal, 4, 12], [I.iron, 2, 6], [I.copper, 3, 8], [B.rail, 6, 16], [I.minecart, 1, 1], [B.torch, 4, 12], [I.coin, 2, 6], [toolId('pick', 3), 1, 1], [I.bread, 1, 3], [I.tmap, 1, 1]],
  village_farmer: [[I.bread, 2, 5], [I.seeds, 3, 8], [I.grain, 3, 8], [I.sweetroot, 2, 6], [I.egg, 1, 4], [I.coin, 1, 4], [I.hoe, 1, 1], [I.potfern, 1, 1]],
  village_smith: [[I.iron, 2, 5], [I.coal, 4, 10], [I.copper, 2, 6], [I.coin, 2, 6], [toolId('axe', 3), 1, 1], [toolId('sword', 3), 1, 1], [I.shield, 1, 1]],
  village_fisher: [[I.silverfin, 2, 6], [I.moortrout, 1, 4], [I.rod, 1, 1], [I.coin, 1, 4], [I.grilledfish, 1, 4], [I.boat, 1, 1]],
  village_shepherd: [[WOOL0, 2, 6], [I.shears, 1, 1], [I.dye_red ?? I.coin, 1, 3], [I.dye_blue ?? I.coin, 1, 3], [I.coin, 1, 4], [I.bread, 1, 3], [I.rug, 1, 2], [I.curtains, 1, 1]],
  village_cartographer: [[I.map, 1, 1], [I.compass, 1, 1], [I.tmap, 1, 1], [I.coin, 2, 6], [I.feather, 2, 5], [I.painting, 1, 1], [I.clock, 1, 1]],
  village_cook: [[I.bread, 2, 6], [I.pie, 1, 3], [I.stew, 1, 2], [I.honeycake, 1, 2], [I.honey, 1, 3], [I.coin, 1, 4], [I.vase, 1, 1], [I.potbloom, 1, 1]],
  // villages that are no longer lived in: a ruined one's chests were never found, a burned one's are sooty
  village_ruined: [[I.coin, 4, 12], [I.iron, 2, 5], [I.sunstone, 1, 2], [I.tmap, 1, 1], [toolId('pick', 4), 1, 1], [toolId('sword', 4), 1, 1], [armorId('helm', 'iron'), 1, 1], [I.saddle, 1, 1], [I.painting, 1, 1], [I.compass, 1, 1], [I.shard, 1, 3], [I.bread, 1, 3]],
  village_burned: [[I.coal, 4, 12], [I.coin, 2, 6], [I.iron, 1, 3], [I.copper, 2, 5], [I.bread, 1, 3], [I.roast, 1, 2], [toolId('axe', 3), 1, 1], [I.shears, 1, 1], [I.seeds, 2, 6]],
  // castles: the quarters, the dungeon's cells, and the vault with the best of everything
  castle: [[I.coin, 4, 10], [I.iron, 2, 6], [I.arrow, 6, 16], [I.bow, 1, 1], [I.shield, 1, 1], [toolId('sword', 4), 1, 1], [armorId('coat', 'iron'), 1, 1], [armorId('helm', 'iron'), 1, 1], [I.bread, 2, 4], [I.glazed, 1, 2], [I.painting, 1, 1], [I.clock, 1, 1], [I.map, 1, 1]],
  castle_dungeon: [[I.coin, 2, 6], [I.iron, 1, 4], [I.silk, 2, 6], [I.arrow, 4, 10], [I.bow, 1, 1], [I.roast, 1, 3], [I.gel, 1, 3], [I.tmap, 1, 1], [I.feather, 2, 5], [I.saddle, 1, 1]],
  castle_vault: [[I.coin, 16, 40], [I.sunstone, 3, 7], [I.iron, 4, 10], [toolId('sword', 5), 1, 1], [toolId('pick', 5), 1, 1], [armorId('coat', 'sunstone'), 1, 1], [armorId('helm', 'sunstone'), 1, 1], [armorId('legs', 'sunstone'), 1, 1], [armorId('boots', 'sunstone'), 1, 1], [I.shard, 3, 8], [I.saddle, 1, 1], [I.honeycake, 2, 4]],
  // the mountains
  monastery: [[I.honey, 1, 3], [I.honeycake, 1, 2], [I.bread, 2, 5], [I.coin, 3, 8], [I.compass, 1, 1], [I.map, 1, 1], [I.tmap, 1, 1], [I.shard, 1, 3], [I.bookshelf, 1, 1], [I.clock, 1, 1], [I.potfern, 1, 1], [I.sunstone, 1, 2]],
  watchpost: [[I.arrow, 6, 14], [I.bow, 1, 1], [I.roast, 1, 3], [B.torch, 4, 10], [I.coin, 2, 6], [I.map, 1, 1], [I.compass, 1, 1], [I.shield, 1, 1], [B.lantern, 1, 2]],
  shrine: [[I.shard, 4, 10], [I.sunstone, 3, 6], [I.coin, 10, 24], [toolId('pick', 5), 1, 1], [toolId('axe', 5), 1, 1], [toolId('sword', 5), 1, 1], [armorId('helm', 'sunstone'), 1, 1], [armorId('boots', 'sunstone'), 1, 1], [I.honeycake, 1, 3], [B.crystal, 2, 4]],
  icecave: [[I.shard, 2, 6], [I.frostperch, 2, 5], [I.coin, 2, 8], [I.sunstone, 1, 2], [I.iron, 1, 4], [toolId('pick', 4), 1, 1], [I.compass, 1, 1], [B.crystal, 1, 3]],
  hillfort: [[I.arrow, 6, 16], [I.bow, 1, 1], [I.roast, 1, 4], [I.bread, 1, 3], [B.torch, 4, 10], [I.coin, 2, 6], [I.shield, 1, 1], [toolId('sword', 3), 1, 1], [I.tmap, 1, 1], [I.hide, 2, 5]],
  // the fourth batch (explore.js): [id, lo, hi, dmg, ench] (a brew's or curio's kind in dmg; an enchantment)
  temple: [[I.coin, 3, 9], [I.shard, 1, 3], [I.gel, 1, 3], [I.bread, 1, 3], [I.arrow, 4, 10], [I.tmap, 1, 1], [I.sunstone, 1, 2], [I.brew, 1, 1, 1]],
  temple_vault: [[I.coin, 14, 32], [I.sunstone, 3, 6], [I.shard, 4, 9], [toolId('sword', 5), 1, 1, 0, 'sharp'], [toolId('pick', 4), 1, 1, 0, 'keen'], [armorId('helm', 'sunstone'), 1, 1], [armorId('coat', 'iron'), 1, 1, 0, 'warded'], [I.curio, 1, 1, 6], [I.curio, 1, 1, 7], [I.brew, 1, 2, 0], [I.honeycake, 1, 3], [B.crystal, 1, 3]],
  witch: [[I.brew, 1, 2, 0], [I.brew, 1, 2, 1], [I.brew, 1, 2, 2], [I.brew, 1, 2, 3], [I.honey, 1, 3], [I.feather, 2, 5], [I.gel, 1, 4], [I.silk, 2, 5], [I.coin, 2, 6], [I.curio, 1, 1, 11]],
  hermit: [[I.grilledfish, 2, 4], [I.coin, 3, 8], [I.tmap, 1, 1], [I.rod, 1, 1], [I.compass, 1, 1], [I.shard, 1, 3], [I.silverfin, 1, 4]],
  skyisle: [[I.coin, 8, 20], [I.shard, 3, 7], [I.sunstone, 2, 4], [I.feather, 4, 10], [I.honeycake, 1, 3], [toolId('axe', 5), 1, 1, 0, 'sturdy'], [armorId('boots', 'sunstone'), 1, 1], [I.brew, 1, 2, 2], [I.tmap, 1, 1]],
  falls: [[I.coin, 6, 14], [I.shard, 2, 5], [I.sunstone, 1, 3], [I.tmap, 1, 1], [I.rod, 1, 1], [I.moortrout, 2, 4], [toolId('shovel', 4), 1, 1, 0, 'keen'], [I.brew, 1, 1, 1], [I.compass, 1, 1]],
  wizard: [[I.shard, 3, 8], [I.coin, 4, 12], [I.bookshelf, 1, 2], [I.brew, 1, 2, 1], [I.brew, 1, 1, 0], [I.clock, 1, 1], [I.map, 1, 1], [I.sunstone, 1, 2], [toolId('pick', 4), 1, 1, 0, 'sturdy'], [I.glowgel ?? B.glowgel, 1, 3]],
  city: [[I.coin, 4, 12], [I.iron, 2, 6], [I.shard, 2, 5], [I.sunstone, 1, 3], [B.glowcap, 2, 4], [I.painting, 1, 1], [toolId('sword', 4), 1, 1], [armorId('helm', 'iron'), 1, 1], [I.tmap, 1, 1], [I.vase, 1, 1], [I.clock, 1, 1]],
  city_vault: [[I.coin, 20, 48], [I.sunstone, 4, 8], [I.shard, 5, 10], [toolId('sword', 5), 1, 1, 0, 'sharp'], [toolId('pick', 5), 1, 1, 0, 'keen'], [armorId('coat', 'sunstone'), 1, 1, 0, 'warded'], [armorId('legs', 'sunstone'), 1, 1], [I.curio, 1, 1, 14], [I.curio, 1, 1, 12], [B.crystal, 2, 4], [I.honeycake, 2, 4]],
  caverns: [[B.glowcap, 2, 6], [B.mushcap, 2, 5], [B.mushstem, 2, 5], [I.stew, 1, 2], [I.coin, 2, 6], [I.brew, 1, 2, 1], [I.shard, 1, 3], [B.torch, 4, 10], [I.bread, 1, 3], [I.tmap, 1, 1]],
  // the story's places (libraries.js): the cottage near where you begin, a Great Library's chests
  cottage: [[I.bread, 1, 3], [I.honey, 1, 2], [I.apple, 2, 5], [B.torch, 4, 8], [I.compass, 1, 1], [I.coin, 1, 4], [I.potfern, 1, 1]],
  greatlib: [[I.coin, 6, 14], [I.map, 1, 1], [I.compass, 1, 1], [I.tmap, 1, 1], [I.shard, 1, 4], [I.bookshelf, 1, 2], [I.clock, 1, 1], [I.lamp, 1, 1], [I.sunstone, 1, 2], [I.brew, 1, 1, 1]],
  // Emberhold (emberhold.js): the barracks and armoury, the Regent's treasury in the keep, the war camp's stores
  emberhold: [[I.arrow, 6, 16], [I.bow, 1, 1], [I.shield, 1, 1], [I.iron, 2, 6], [I.coin, 3, 9], [I.bread, 2, 4], [I.roast, 1, 3], [toolId('sword', 4), 1, 1], [armorId('helm', 'iron'), 1, 1], [armorId('boots', 'iron'), 1, 1], [B.torch, 4, 10], [B.lantern, 1, 2]],
  emberhold_vault: [[I.coin, 18, 40], [I.sunstone, 3, 7], [I.shard, 3, 8], [toolId('sword', 5), 1, 1, 0, 'sharp'], [armorId('coat', 'sunstone'), 1, 1, 0, 'warded'], [armorId('helm', 'sunstone'), 1, 1], [I.painting, 1, 1], [I.clock, 1, 1], [I.honeycake, 2, 4], [B.crystal, 1, 3]],
  warcamp: [[I.bread, 2, 5], [I.roast, 2, 4], [I.arrow, 8, 16], [B.torch, 4, 10], [I.shield, 1, 1], [armorId('helm', 'iron'), 1, 1], [I.apple, 2, 5], [I.stew, 1, 2]],
  // the deep realms (land 5, gen/realms.js): the deep folk's homes and stalls; a ruined deep city's, long hidden
  realm: [[I.glowroot, 2, 6], [B.glowcap, 1, 4], [I.coal, 3, 8], [I.iron, 1, 4], [I.coin, 2, 6], [B.lantern, 1, 2], [B.torch, 4, 10], [I.shard, 1, 3], [B.rail, 4, 10], [I.woodcapstew, 1, 1], [B.cavebrick, 4, 12]],
  realm_ruined: [[I.coin, 6, 16], [I.shard, 3, 7], [I.sunstone, 1, 3], [I.iron, 2, 6], [toolId('pick', 5), 1, 1], [toolId('sword', 4), 1, 1, 0, 'sharp'], [armorId('helm', 'iron'), 1, 1], [I.tmap, 1, 1], [B.heartcrystal, 1, 2], [I.glowroot, 1, 3], [I.curio, 1, 1, 12]],
  vault: [[I.sunstone, 2, 6], [I.iron, 4, 10], [I.gel, 3, 8], [I.arrow, 8, 16], [I.saddle, 1, 1], [toolId('pick', 5), 1, 1], [toolId('sword', 5), 1, 1], [I.shield, 1, 1]],
};
const RICHEST = ['vault', 'treasure', 'castle_vault', 'emberhold_vault', 'shrine', 'temple_vault', 'city_vault', 'skyisle'], RICH = ['dungeon', 'wreck', 'emberhold', 'warcamp', 'village_ruined', 'castle', 'monastery', 'falls', 'wizard', 'city', 'witch', 'greatlib', 'realm_ruined'];
// More things a chest may hold, added after its own (a story's books: story.js). Each: (kind, r, at) =>
// a slot or null, r a random number source of its own (so a chest's own things never change).
export const LOOT_EXTRA = [];
// The kinds of place a world's recipe weighs chests by (recipe.js loot.places): each chest kind's group.
export const LOOT_GROUPS = {
  villages: ['village_farmer', 'village_smith', 'village_fisher', 'village_shepherd', 'village_cartographer', 'village_cook', 'hamlet', 'cottage'],
  ruins: ['ruin', 'village_ruined', 'village_burned', 'stones', 'realm_ruined'],
  wrecks: ['wreck', 'dock', 'lighthouse', 'hermit'],
  mines: ['mine', 'geode', 'caverns', 'icecave'],
  temples: ['temple', 'temple_vault', 'shrine', 'monastery', 'witch', 'wizard', 'greatlib', 'skyisle', 'falls'],
  castles: ['castle', 'castle_dungeon', 'castle_vault', 'tower', 'watchpost', 'hillfort', 'emberhold', 'emberhold_vault', 'warcamp', 'camp'],
  dungeons: ['dungeon', 'vault'],
  treasure: ['treasure'],
  cities: ['city', 'city_vault'],
  realms: ['realm'],
};
const GROUP_OF = Object.fromEntries(Object.entries(LOOT_GROUPS).flatMap(([g, ks]) => ks.map((k) => [k, g])));
export const lootGroup = (kind) => GROUP_OF[kind] || 'ruins';
// The rare things a chest may hold (recipe.js loot.rare weighs them): sunstone, crystal, curios, the best tools and armour.
const RARE = new Set([I.sunstone, I.shard, I.curio, B.crystal, B.heartcrystal, ...['pick', 'axe', 'sword', 'shovel'].map((t) => toolId(t, 5)), ...['helm', 'coat', 'legs', 'boots'].map((a) => armorId(a, 'sunstone'))]);
// A chest's things. tune (the world's recipe loot: { richness, places, maps, rare }): left out, or all 1, exactly
// as designed (the same random numbers in the same order; a second source of its own decides the rest).
export function chestLoot(seed, x, y, z, kind, tune = null) {
  const r = rng((seed ^ Math.imul(x, 7919) ^ Math.imul(y, 104729) ^ Math.imul(z, 1299709)) | 0);
  const pool = LOOT[kind] || LOOT.ruin;
  const slots = new Array(27).fill(null);
  let n = (RICHEST.includes(kind) ? 6 : RICH.includes(kind) ? 4 : 3) + Math.floor(r() * 4);
  const rich = tune ? (tune.richness ?? 1) * (tune.places?.[lootGroup(kind)] ?? 1) : 1, maps = tune?.maps ?? 1, rare = tune?.rare ?? 1;
  if (rich !== 1) n = Math.min(27, Math.round(n * rich));
  const r3 = maps !== 1 || rare !== 1 ? rng((seed ^ Math.imul(x, 3613) ^ Math.imul(y, 9091) ^ Math.imul(z, 5869) ^ 0x1007) | 0) : null;
  for (let i = 0; i < n; i++) {
    let [id, lo, hi, dmg, ench] = pool[Math.floor(r() * pool.length)];
    if (id === I.sunstone && kind === 'ruin' && r() < 0.6) continue;
    if (r3) {
      if (id === I.tmap && maps < 1 && r3() >= maps) continue;                       // fewer treasure maps
      if ((RARE.has(id) || ench) && rare < 1 && r3() >= rare) continue;              // fewer rare things
      if (!RARE.has(id) && !ench && rare > 1 && r3() < (rare - 1) * 0.2) {            // more: a common thing becomes a rare one
        const best = pool.filter((e) => RARE.has(e[0]) || e[4]);
        if (best.length) [id, lo, hi, dmg, ench] = best[Math.floor(r3() * best.length)];
      }
    }
    const slot = { id, n: lo + Math.floor(r() * (hi - lo + 1)) };
    if (dmg) slot.dmg = dmg;
    if (ench) slot.ench = ench;
    if (id === I.tmap) {
      // a treasure map leads to the nearest buried chest (none near: something else instead)
      const t = nearestTreasure(seed, x, z, 24);
      if (!t) continue;
      slot.dmg = packSpot(t.cx, t.cz);
    }
    slots[Math.floor(r() * 27)] = slot;
  }
  // more treasure maps (loot.maps above 1): now and then one more, to the nearest buried chest
  if (r3 && maps > 1 && kind !== 'treasure' && r3() < (maps - 1) * 0.35) {
    const t = nearestTreasure(seed, x, z, 24), free = slots.findIndex((v) => !v);
    if (t && free >= 0) slots[free] = { id: I.tmap, n: 1, dmg: packSpot(t.cx, t.cz) };
  }
  if (LOOT_EXTRA.length) {
    const r2 = rng((seed ^ Math.imul(x, 4111) ^ Math.imul(y, 7907) ^ Math.imul(z, 6151) ^ 0xb00c) | 0);
    for (const f of LOOT_EXTRA) {
      const slot = f(kind, r2, { seed, x, y, z });
      const free = slots.findIndex((v) => !v);
      if (slot && free >= 0) slots[free] = slot;
    }
  }
  return slots;
}

// The nearest chunk with a structure of this kind ('vault', 'dungeon' or 'hamlet') to block (x, z), for
// the bots and screenshots. A hamlet roll can still fail its checks on rough ground.
export function nearestStructure(seed, x, z, kind, radius = 24) {
  const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK), out = [];
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
    const cx = cx0 + dx, cz = cz0 + dz;
    const hit = kind === 'vault' ? vaultAt(seed, cx, cz) : kind === 'dungeon' ? dungeonAt(seed, cx, cz) : hamletRoll(seed, cx, cz);
    if (hit) out.push({ ...(typeof hit === 'object' ? hit : {}), cx, cz, x: cx * CHUNK, z: cz * CHUNK, d: dx * dx + dz * dz });   // x, z: the chunk's corner
  }
  return out.sort((a, b) => a.d - b.d);
}
