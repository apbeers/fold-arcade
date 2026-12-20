// Places to discover, made by world generation from the seed alone, so every phone (and the online
// server) builds the same ones and every chunk can still be made on its own:
//
//   Big places, at most one per region of 8 x 8 chunks, planned whole and built a chunk-slice at a time:
//     - villages: houses along paths round a well and bell, fields, animal pens, lamp posts; each
//       house has a trade (villagers.js lives in them)
//     - abandoned mines: a headframe and ladder shaft down to timbered tunnels with rails, cobwebs,
//       storerooms with chests
//     - villages come in kinds, by the seed and the land: plain, desert and snowy villages, ruined ones
//       (overgrown, empty, better chests), burned ones (charred, one survivor at the well who asks for
//       help to rebuild: villagers.js) and fishing villages on stilts over a shore (landmarks.js)
//     - castles, monasteries and watch posts on mountain peaks with a stair cut up to them (landmarks.js)
//   Roads join villages in neighbouring regions (bridges over water).
//   Small places, one chunk each: camps, standing stones, broken watchtowers, fishing docks,
//   lighthouses, shipwrecks, crystal geodes, toadstool groves and buried treasure; and (landmarks.js)
//   hill forts, ice caves under snowy mountains and frozen shrines on the very tallest peaks; and small
//   museums on flat grassland, with a glass case for everything in the collection book (museum.js).
//
// Runs in the world worker (gen.js) and in the game (where places are, what a chest holds, names).
// Pure: no game state. Plans are cached per seed.

import { hash2, rng } from './noise.js';
import { CHUNK, HEIGHT, SEA, B, BED0, WOOL0, CARPET0, DIRS, CHARRED, MEMORIAL } from './defs.js';
import { SETS } from './collect.js';
import { column } from './gen.js';
import { genOf, onGenChange, STORY_KINDS, STORY_RANGE, kindWeight } from './worldgen.js';
import { K } from './land2.js';
import { vaultAt, hamletRoll, ruinRoll } from './structures.js';
import { planCastle, planFishing, planMountain, buildCastle, buildFishing, buildMountain, LANDMARKS, SMALL_MORE, smallLandmark, landmarkClear } from './landmarks.js';
import { planDeep, buildDeep, smallExplore, SMALL_EXPLORE, EXPLORE_SMALL, exploreChestKind, exploreClear } from './explore.js';
import { homeChunk, homeSite, buildCottage, planGreatLibrary, buildGreatLibrary, greatLibraryClear, libraryInside } from './libraries.js';
import { emberholdIn, emberholdPlan, emberholdNear, buildEmberhold, emberholdClear, emberholdChestKind } from './emberhold.js';
import { settleRegion } from './gen/settlements.js';
import { realmRegion, realmsNear, inRealm } from './gen/realms.js';
import { dungeonsNear, dungeonChestKind } from './gen/dungeons.js';
import { giantRegion, giantOverlaps, giantClear, giantChestKind } from './gen/giants.js';
import { TRADES } from './eras/trades.js';

const IDX = (x, y, z) => x + z * CHUNK + y * CHUNK * CHUNK;
const MEADOW = 0, FOREST = 1, DESERT = 2, TUNDRA = 3, HIGH = 4, SHORE = 5, LAKE = 6;
export const REGION = 8;                 // chunks per region side

// ---------------------------------------------------------------- names
const NA = ['Amber', 'Mossy', 'Frost', 'Hollow', 'Copper', 'Misty', 'Sunken', 'Bramble', 'Ember', 'Silver', 'Windy', 'Quiet', 'Heather', 'Rook', 'Thistle', 'Old'];
const NB = ['moor', 'vale', 'reach', 'fen', 'crag', 'glen', 'down', 'barrow', 'heath', 'tor', 'mere', 'ford', 'stead', 'wick', 'thorpe', 'brook'];
const SHIPS = ['Gull', 'Merrow', 'Lantern', 'Heron', 'Brackish Kate', 'Wren', 'Saltpenny', 'Otter', 'Grey Maid', 'Swift'];
export function placeName(seed, kind, x, z) {
  const r = rng((seed ^ Math.imul(x, 92821) ^ Math.imul(z, 68917) ^ kind.length * 7) | 0);
  const own = genOf(seed)?.names, A = own?.a || NA, Z = own?.b || NB;     // a recipe's own halves (worldgen.js names)
  const word = A[Math.floor(r() * A.length)] + Z[Math.floor(r() * Z.length)];
  const name = word[0] + word.slice(1).toLowerCase();
  switch (kind) {
    case 'village': return name;
    case 'mine': return `${name} Delvings`;
    case 'camp': return 'Abandoned camp';
    case 'stones': return `Stones of ${name}`;
    case 'tower': return `${name} Watch`;
    case 'dock': return `${name} Landing`;
    case 'lighthouse': return `${name} Light`;
    case 'wreck': return `Wreck of the ${SHIPS[Math.floor(r() * SHIPS.length)]}`;
    case 'geode': return 'Crystal hollow';
    case 'grove': return 'Toadstool grove';
    case 'castle': return `${name} Castle`;
    case 'monastery': return `${name} Monastery`;
    case 'watchpost': return `${name} Post`;
    case 'hillfort': return `${name} Fort`;
    case 'icecave': return 'Ice cave';
    case 'jungle': return `Temple of ${name}`;
    case 'pyramid': return `Pyramid of ${name}`;
    case 'witch': return `${name} Hut`;
    case 'spring': return `${name} Springs`;
    case 'hermit': return `${name} Isle`;
    case 'skyisle': return `${name} Sky Isle`;
    case 'falls': return `${name} Falls`;
    case 'wizard': return `${name} Spire`;
    case 'city': return `Lost city of ${name}`;
    case 'caverns': return `${name} Caverns`;
    case 'shrine': return 'Frozen shrine';
    case 'museum': return `${name} Museum`;
    case 'cottage': return `${name} Cottage`;
    case 'greatlib': return `Great Library of ${name}`;
    case 'emberhold': return 'Emberhold';
    default: return name;
  }
}
export const KIND_NAMES = {
  village: 'Village', mine: 'Abandoned mine', camp: 'Camp', stones: 'Standing stones', tower: 'Watchtower', dock: 'Fishing dock',
  lighthouse: 'Lighthouse', wreck: 'Shipwreck', geode: 'Geode', grove: 'Toadstool grove', treasure: 'Buried treasure',
  castle: 'Castle', monastery: 'Mountain monastery', watchpost: 'Mountain watch post', hillfort: 'Hill fort', icecave: 'Ice cave', shrine: 'Frozen shrine',
  museum: 'Museum', temple: 'Ancient temple', witch: 'Witch hut', spring: 'Hot spring', hermit: "Hermit's isle", skyisle: 'Sky island',
  falls: 'Hidden falls', wizard: "Wizard's tower", city: 'Buried city', caverns: 'Mushroom caverns',
  cottage: 'Cottage', greatlib: 'Great Library', emberhold: 'Fortress', warcamp: 'Camp', realm: 'Deep realm', dungeon: 'Dungeon',
};
// The kinds of village (s.variant), as the banner and the Places list say them.
export const VILLAGE_KINDS = { plain: 'Village', desert: 'Desert village', snowy: 'Snowy village', ruined: 'Ruined village', burned: 'Burned village', fishing: 'Fishing village',
  jungle: 'Jungle village', savanna: 'Savanna village', blossom: 'Blossom village', mesa: 'Mesa village', taiga: 'Taiga village', moor: 'Moor village' };

// ---------------------------------------------------------------- caches
const caches = new Map();
onGenChange((seed) => caches.delete(seed));      // another land or other settings for this seed: plan again
function cache(seed) {
  let c = caches.get(seed);
  if (!c) { if (caches.size > 4) caches.clear(); c = { big: new Map(), base: new Map(), small: new Map(), cols: new Map() }; caches.set(seed, c); }
  return c;
}
export function col(seed, x, z) {
  const c = cache(seed).cols, k = x * 65536 + z;
  let v = c.get(k);
  if (!v) { if (c.size > 60000) c.clear(); v = column(seed, x, z); c.set(k, v); }
  return v;
}
export const flatEnough = (seed, x0, z0, x1, z1, max = 3) => {
  const hs = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) >> 1, (z0 + z1) >> 1]].map(([x, z]) => col(seed, x, z));
  if (hs.some((c) => c.h <= SEA || c.biome === LAKE)) return false;
  const h = hs.map((c) => c.h);
  return Math.max(...h) - Math.min(...h) <= max;
};

// The world's settings (worldgen.js) thin places out: density 0 none, 1 all as designed (a place's own roll,
// salt, against it). With the story on, the places it sends you to (STORY_KINDS) near the middle stay.
// A recipe may also weigh each kind of place (worldgen.js kinds): 0 turns a kind off, even one the story
// would keep (its search finds another place), unless the world's own story needs it (keep).
function kept(seed, G, density, salt, a, b, s) {
  if (!G || !s) return true;
  const w = kindWeight(G, s);
  if (density >= 1 && w >= 1) return true;
  const story = G.story && (STORY_KINDS.has(s.kind) || G.keep?.includes(s.kind)) && Math.hypot(s.x, s.z) < STORY_RANGE;
  if (story && (w > 0 || G.keep?.includes(s.kind))) return true;
  return hash2(seed + salt, a, b) < density * Math.min(1, w);
}
// Land 2's villages look like their land (the kind in the name, as 'desert' and 'snowy' are).
const VILLAGE_LOOKS = {
  [K.JUNGLE]: { variant: 'jungle', style: { wall: B.ashplanks, post: B.ashlog, floor: B.ashplanks, roofId: B.ashleaves } },
  [K.SAVANNA]: { variant: 'savanna', style: { wall: B.acaciaplanks, post: B.acacialog, floor: B.acaciaplanks, roofId: B.thatch } },
  [K.CHERRY]: { variant: 'blossom', style: { wall: B.cherryplanks, post: B.darklog, floor: B.darkplanks, roofId: B.cherryleaves } },
  [K.BADLANDS]: { variant: 'mesa', style: { wall: B.bandclay, post: B.acacialog, floor: B.acaciaplanks, roof: 'flat', roofId: B.stoneslab, awning: true } },
  [K.DUNES]: { variant: 'desert' },
  [K.TAIGA]: { variant: 'taiga', style: { wall: B.darkplanks, post: B.pinelog, floor: B.pineplanks, roofId: B.darkplanks } },
  [K.SNOWY]: { variant: 'snowy' }, [K.SPIKES]: { variant: 'snowy' },
  [K.MOOR]: { variant: 'moor', style: { wall: B.granite, post: B.darklog, floor: B.darkplanks, roofId: B.thatch } },
  [K.BIRCH]: { variant: 'plain', style: { wall: B.birchplanks, post: B.birchlog, floor: B.birchplanks, roofId: B.darkplanks } },
  [K.GLOAM]: { variant: 'plain', style: { wall: B.darkplanks, post: B.darklog, floor: B.darkplanks, roofId: B.mossrubble } },
};

// ---------------------------------------------------------------- big places
// The big place of region (rx, rz), or null: the world's one Emberhold (emberhold.js) where it stands, else
// the region's own.
export function bigSite(seed, rx, rz) {
  const c = cache(seed).big, key = `${rx},${rz}`;
  if (c.has(key)) return c.get(key);
  const G = genOf(seed);
  let site = ((!G || G.story || G.places > 0) && (G?.kinds?.emberhold ?? 1) > 0 ? emberholdIn(seed, rx, rz) : null) || bigSiteBase(seed, rx, rz);
  // a giant (gen/giants.js) gives way to Emberhold, which chooses its ground by the regions' own places
  if (site?.giant && (G?.kinds?.emberhold ?? 1) > 0 && emberholdNear(seed, site.x, site.z, site.r + 80)) site = null;
  c.set(key, site);
  return site;
}
// A region's own big place, as it was before Emberhold (emberhold.js chooses where to stand by these).
export function bigSiteBase(seed, rx, rz) {
  const c = cache(seed).base, key = `${rx},${rz}`;
  if (c.has(key)) return c.get(key);
  let site = null;
  const roll = hash2(seed + 301, rx, rz), G = genOf(seed);
  // land 4: the eras' villages, towns and cities first (gen/settlements.js); the region's other places as
  // before where there's none (but no classic villages: those are the Frontier era's now)
  const v4 = G?.v >= 4;
  if (v4) {
    // a recipe's giants first (gen/giants.js); anything else that would overlap one gives way
    const g4 = G.giants ? giantRegion(seed, rx, rz, G) : undefined;
    if (g4 !== undefined) { if (c.size > 4000) c.clear(); c.set(key, g4); return g4; }
    let s4 = settleRegion(seed, rx, rz, G);
    if (s4 && G.giants && giantOverlaps(seed, rx, rz, s4, G)) s4 = null;
    if (s4 !== undefined) { if (c.size > 4000) c.clear(); c.set(key, s4); return s4; }
  }
  // (more villages: some regions that would have had a mine or a castle get one)
  const vcut = G && G.villages > 1 ? Math.min(0.75, 0.5 * G.villages) : 0.5;
  // a few places in the region to try, so hilly regions still get a village on a flat bit
  for (let t = 0; t < 4 && !site; t++) {
    const cx = rx * REGION + 2 + Math.floor(hash2(seed + 302 + t * 7, rx, rz) * 4), cz = rz * REGION + 2 + Math.floor(hash2(seed + 303 + t * 7, rx, rz) * 4);
    const x = cx * CHUNK + 8, z = cz * CHUNK + 8, here = col(seed, x, z);
    if (!v4 && roll < vcut && [MEADOW, FOREST, DESERT, TUNDRA].includes(here.biome) && here.h > SEA + 1 && here.h < HEIGHT - 24 && flatEnough(seed, x - 10, z - 10, x + 10, z + 10, 4)) site = planVillage(seed, rx, rz, x, z, here);
    if (!site && t === 0 && roll >= 0.35 && roll < 0.75 && here.biome !== LAKE && here.biome !== SHORE && here.h > 34 && here.h < HEIGHT - 20) site = planMine(seed, rx, rz, x, z, here);
  }
  // the regions left over (rolls 0.75 up, so older worlds keep their villages and mines): castles,
  // fishing villages and mountain places, each falling back to another where the land won't do
  if (!site && roll < 0.35) site = planFishing(seed, rx, rz, REGION);     // no flat land for a village: the shore?
  if (!site && roll >= 0.75) {
    const order = roll < 0.85 ? [planCastle, planMountain] : roll < 0.92 ? [planFishing, planCastle] : [planMountain, planFishing];
    for (const plan of order) if (!site) site = plan(seed, rx, rz, REGION);
  }
  // regions still empty: a buried city or mushroom caverns deep under ground (nothing above them moves)
  // (land 5: not where a deep realm is, gen/realms.js)
  if (!site && !(G?.v >= 5 && realmRegion(seed, rx, rz, G))) site = planDeep(seed, rx, rz, REGION);
  // and some of the regions left after that: a Great Library (libraries.js)
  if (!site) site = planGreatLibrary(seed, rx, rz);
  // the world's settings may thin them out (villages and fishing villages by villages, the rest by places)
  if (site && G && !kept(seed, G, site.kind === 'village' ? G.villages : G.places * (v4 ? 0.7 : 1), 309, rx, rz, site)) site = null;
  if (site && v4 && G.giants && giantOverlaps(seed, rx, rz, site, G)) site = null;
  if (c.size > 4000) c.clear();
  c.set(key, site);
  return site;
}
// The world's places there is only one of, by kind: 'emberhold' (and its camp, part 'camp').
export function oneSite(seed, kind, part) {
  if (kind !== 'emberhold') return null;
  const s = emberholdPlan(seed);
  if (!s || !part) return s;
  if (part === 'camp') return { kind: 'warcamp', key: `warcamp:${s.rx},${s.rz}`, name: 'Hollin’s Camp', x: s.camp.x, y: s.camp.y, z: s.camp.z, r: 9 };
  if (part === 'keep') { const [x, y, z] = s.throne; return { kind: 'keep', key: `keep:${s.rx},${s.rz}`, name: 'the keep of Emberhold', x, y, z, r: 6 }; }
  return null;
}
const regionOf = (cx) => Math.floor(cx / REGION);

// Big places whose ground reaches chunk (cx, cz); deep ones (under ground) only with deep, so the small
// places over them stay where they were.
export function bigSitesTouching(seed, cx, cz, deep = false) {
  const out = [];
  const rx = regionOf(cx), rz = regionOf(cz);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = bigSite(seed, rx + dx, rz + dz);
    if (s && (deep || !s.deep) && cx * CHUNK + 15 >= s.x0 && cx * CHUNK <= s.x1 && cz * CHUNK + 15 >= s.z0 && cz * CHUNK <= s.z1) out.push(s);
  }
  return out;
}

// ---- a village
const PROFS = ['farmer', 'smith', 'fisher', 'shepherd', 'cartographer', 'cook'];
function planVillage(seed, rx, rz, x, z, here) {
  const r = rng((seed ^ Math.imul(rx, 7349) ^ Math.imul(rz, 9157) ^ 0x5eed) | 0);
  const biome = here.biome;
  const style = biome === DESERT ? { wall: B.sandstone, post: B.sandstone, floor: B.sandstone, roof: 'flat', roofId: B.stoneslab }
    : biome === TUNDRA ? { wall: B.pineplanks, post: B.pinelog, floor: B.pineplanks, roof: 'gable', roofId: B.pineplanks }
    : biome === FOREST ? { wall: B.pineplanks, post: B.ashlog, floor: B.ashplanks, roof: 'gable', roofId: B.thatch }
    : { wall: B.ashplanks, post: B.ashlog, floor: B.ashplanks, roof: 'gable', roofId: B.thatch };
  // the kind of village: most are lived in, some ruined or burned (hash2 of its own, so the layout below
  // is the same whichever kind it is)
  const vr = hash2(seed + 305, rx, rz);
  const look = here.kind > 6 ? VILLAGE_LOOKS[here.kind] : null;     // land 2's own looks
  if (look?.style) Object.assign(style, look.style);
  const pal = genOf(seed)?.palette;          // a recipe's own building blocks (worldgen.js palette)
  const variant = vr < 0.16 ? 'ruined' : vr < 0.3 ? 'burned' : look ? look.variant : biome === DESERT ? 'desert' : biome === TUNDRA ? 'snowy' : 'plain';
  if (variant === 'desert') style.awning = true;
  if (variant === 'snowy' && !look?.style) { style.snowy = true; style.wall = B.pineplanks; style.post = B.pinelog; style.floor = B.pineplanks; style.roofId = B.pineplanks; }
  if (pal) {
    for (const [k, f] of [['wall', 'wall'], ['post', 'post'], ['floor', 'floor'], ['roof', 'roofId']]) if (B[pal[k]] > 0) style[f] = B[pal[k]];
    if (pal.shape) style.roof = pal.shape;
  }
  const parts = [], arms = [];
  parts.push({ type: 'square', x0: x - 4, z0: z - 4, x1: x + 4, z1: z + 4, y: here.h });
  let houseN = 0;
  for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIRS[d];
    const len = 20 + Math.floor(r() * 12);
    arms.push({ dx, dz, len });
    for (const along of [9, 19, 29]) {
      if (along + 3 > len + 4) break;
      for (const side of [-1, 1]) {
        if (r() < 0.12) continue;
        // a 7 x 7 plot beside the path, its door facing it
        const sx = -dz * side, sz = dx * side;             // sideways
        const cxp = x + dx * along + sx * 6, czp = z + dz * along + sz * 6;
        const x0 = cxp - 3, z0 = czp - 3, x1 = cxp + 3, z1 = czp + 3;
        if (!flatEnough(seed, x0, z0, x1, z1)) continue;
        const ground = col(seed, cxp, czp).h;
        if (ground <= SEA || ground > HEIGHT - 16) continue;
        const door = DIRS.findIndex(([ex, ez]) => ex === -sx && ez === -sz);   // toward the path
        const pick = r();
        if (houseN >= 3 && pick < 0.22) parts.push({ type: 'farm', x0, z0, x1, z1, y: ground, door });
        else if (houseN >= 3 && pick < 0.36) parts.push({ type: 'pen', x0, z0, x1, z1, y: ground, door, animal: ['cow', 'hen', 'sheep', 'pig'][Math.floor(r() * 4)] });
        else parts.push({ type: 'house', x0, z0, x1, z1, y: ground, door, prof: PROFS[houseN++ % PROFS.length], color: Math.floor(r() * 12) });
      }
    }
  }
  const houses = parts.filter((p) => p.type === 'house');
  if (houses.length < 4) return null;
  // some villages keep a library in one of their first six houses (its own roll, so nothing else moves)
  if (variant !== 'burned' && houses.length >= 5 && hash2(seed + 307, rx, rz) < 0.5) houses[Math.floor(hash2(seed + 308, rx, rz) * Math.min(6, houses.length))].library = true;
  // lamp posts along the paths
  const lamps = [];
  for (const a of arms) for (let t = 6; t <= a.len; t += 8) lamps.push([x + a.dx * t + (a.dz ? 2 : 0), z + a.dz * t + (a.dx ? 2 : 0)]);
  let x0 = x - 4, z0 = z - 4, x1 = x + 4, z1 = z + 4;
  for (const p of parts) { x0 = Math.min(x0, p.x0 - 1); z0 = Math.min(z0, p.z0 - 1); x1 = Math.max(x1, p.x1 + 1); z1 = Math.max(z1, p.z1 + 1); }
  for (const a of arms) { x0 = Math.min(x0, x + a.dx * a.len - 2); x1 = Math.max(x1, x + a.dx * a.len + 2); z0 = Math.min(z0, z + a.dz * a.len - 2); z1 = Math.max(z1, z + a.dz * a.len + 2); }
  const base = placeName(seed, 'village', x, z);
  return {
    kind: 'village', key: `village:${rx},${rz}`, name: villageName(base, variant), kindName: VILLAGE_KINDS[variant], variant, x, z, y: here.h, r: 30,
    x0, z0, x1, z1, biome, style, parts, arms, lamps, houses,
  };
}

// "Ashford (burned village)": the kind in the name, except for a plain village
export const villageName = (base, variant) => (variant === 'plain' ? base : `${base} (${VILLAGE_KINDS[variant].toLowerCase()})`);

// ---- an abandoned mine
function planMine(seed, rx, rz, x, z, here) {
  const r = rng((seed ^ Math.imul(rx, 5651) ^ Math.imul(rz, 3989) ^ 0x3a17) | 0);
  const y0 = Math.max(14, Math.min(here.h - 14, here.h - 20 - Math.floor(r() * 10)));   // the tunnel floor
  if (here.h - y0 < 10) return null;
  const segs = [], rooms = [], rails = new Map();
  const addSeg = (ax, az, bx, bz, railed) => {
    segs.push({ x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), alongX: az === bz });
    if (!railed) return;
    const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)), sx = Math.sign(bx - ax), sz = Math.sign(bz - az);
    for (let i = 0; i <= n; i++) if (r() > 0.04 || i === 0) rails.set(`${ax + sx * i},${az + sz * i}`, 1);
  };
  for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIRS[d];
    const len = 18 + Math.floor(r() * 22);
    addSeg(x + dx * 2, z + dz * 2, x + dx * len, z + dz * len, true);
    for (let t = 8 + Math.floor(r() * 4); t < len - 3; t += 9 + Math.floor(r() * 6)) {
      if (r() < 0.35) continue;
      const side = r() < 0.5 ? -1 : 1, sx = -dz * side, sz = dx * side;
      const bl = 7 + Math.floor(r() * 14);
      const ax = x + dx * t, az = z + dz * t, bx = ax + sx * bl, bz = az + sz * bl;
      addSeg(ax, az, bx, bz, r() < 0.7);
      if (r() < 0.5) rooms.push({ x: bx + sx * 3, z: bz + sz * 3, chest: true });
      else if (r() < 0.5) rooms.push({ x: bx, z: bz, cave: true });   // fallen in
    }
    if (r() < 0.6) rooms.push({ x: x + dx * (len + 3), z: z + dz * (len + 3), chest: r() < 0.7 });
  }
  // which way each rail joins its neighbours
  const railMeta = new Map();
  for (const k of rails.keys()) {
    const [rx2, rz2] = k.split(',').map(Number);
    let m = 0;
    for (let d = 0; d < 4; d++) if (rails.has(`${rx2 + DIRS[d][0]},${rz2 + DIRS[d][1]}`)) m |= 1 << d;
    railMeta.set(k, m || 5);
  }
  let x0 = x - 3, z0 = z - 3, x1 = x + 3, z1 = z + 3;
  for (const s of segs) { x0 = Math.min(x0, s.x0 - 2); z0 = Math.min(z0, s.z0 - 2); x1 = Math.max(x1, s.x1 + 2); z1 = Math.max(z1, s.z1 + 2); }
  for (const m of rooms) { x0 = Math.min(x0, m.x - 4); z0 = Math.min(z0, m.z - 4); x1 = Math.max(x1, m.x + 4); z1 = Math.max(z1, m.z + 4); }
  return {
    kind: 'mine', key: `mine:${rx},${rz}`, name: placeName(seed, 'mine', x, z), x, z, y: here.h, floor: y0, r: 14,
    x0, z0, x1, z1, segs, rooms, rails: railMeta, seed2: Math.floor(r() * 1e9),
  };
}

// ---------------------------------------------------------------- roads between villages
export function roadsNear(seed, cx, cz) {
  const out = [], rx = regionOf(cx), rz = regionOf(cz);
  for (let dz = -2; dz <= 1; dz++) for (let dx = -2; dx <= 1; dx++) {
    const a = bigSite(seed, rx + dx, rz + dz);
    if (a?.kind !== 'village') continue;
    for (const [ox, oz] of [[1, 0], [0, 1]]) {
      const b = bigSite(seed, rx + dx + ox, rz + dz + oz);
      if (b?.kind !== 'village' || Math.hypot(b.x - a.x, b.z - a.z) > 260) continue;
      const bx0 = Math.min(a.x, b.x) - 2, bx1 = Math.max(a.x, b.x) + 2, bz0 = Math.min(a.z, b.z) - 2, bz1 = Math.max(a.z, b.z) + 2;
      if (cx * CHUNK + 15 < bx0 || cx * CHUNK > bx1 || cz * CHUNK + 15 < bz0 || cz * CHUNK > bz1) continue;
      out.push([a, b]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- small places
// The small place in chunk (cx, cz), or null.
export function smallSite(seed, cx, cz) {
  const c = cache(seed).small, key = cx * 65536 + cz;
  if (c.has(key)) return c.get(key);
  if (c.size > 20000) c.clear();
  const s = planSmall(seed, cx, cz);
  c.set(key, s);
  return s;
}
function planSmall(seed, cx, cz) {
  // the cottage near where you begin (libraries.js) takes a chunk no other place uses
  const home = homeChunk(seed), G = genOf(seed);
  if (home.cx === cx && home.cz === cz && (!G || G.story)) {
    const x = cx * CHUNK + 8, z = cz * CHUNK + 8, h = col(seed, x, z);
    return homeSite(seed, cx, cz, (kind, o = {}) => ({ kind, key: `${kind}:${cx},${cz}`, name: placeName(seed, kind, x, z), x, z, y: h.h, cx, cz, r: 10, ...o }));
  }
  return planSmallBase(seed, cx, cz);
}
// The small place a chunk would have without the cottage. The world's settings (worldgen.js `places`) thin
// them out, or give an empty chunk a second roll.
export function planSmallBase(seed, cx, cz) {
  const G = genOf(seed);
  let s = planSmallRoll(seed, cx, cz, 311);
  if (!G) return s;
  if (!s && G.places > 1 && hash2(seed + 317, cx, cz) < (G.places - 1) * 0.5) s = planSmallRoll(seed, cx, cz, 319);
  // a recipe that wants more of some kinds (worldgen.js kinds above 1): an empty chunk tries again for one
  if (!s && G.kinds && Object.values(G.kinds).some((w) => w > 1)) {
    for (const salt of [321, 325]) {
      const t = planSmallRoll(seed, cx, cz, salt), w = t ? kindWeight(G, t) : 0;
      if (w > 1 && hash2(seed + salt + 2, cx, cz) < w - 1) { s = t; break; }
    }
  }
  if (s && !kept(seed, G, G.places, 313, cx, cz, s)) s = null;
  return s;
}
function planSmallRoll(seed, cx, cz, salt) {
  // the older places keep their chunks (structures.js: hamlets, vaults; gen.js: the odd ruin)
  if (hamletRoll(seed, cx, cz) || vaultAt(seed, cx, cz) || ruinRoll(seed, cx, cz)) return null;
  if (bigSitesTouching(seed, cx, cz).length) return null;
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8, h = col(seed, x, z), roll = hash2(seed + salt, cx, cz);
  const site = (kind, o = {}) => ({ kind, key: `${kind}:${cx},${cz}`, name: placeName(seed, kind, x, z), x, z, y: h.h, cx, cz, r: 10, ...o });
  const pick = hash2(seed + salt + 1, cx, cz);
  // the fourth batch (explore.js) has the rolls from 0.75 up, which no older place used
  if (roll >= 0.75) return smallExplore(seed, cx, cz, h, roll, site);
  // the shore: docks, lighthouses, wrecks
  if (h.biome === SHORE || (h.h >= SEA && h.h <= SEA + 3)) {
    const wet = DIRS.findIndex(([dx, dz]) => col(seed, x + dx * 7, z + dz * 7).h < SEA - 2);
    if (wet >= 0 && h.h >= SEA && h.h <= SEA + 3) {
      if (roll < 0.2) return site('dock', { dir: wet });
      if (roll < 0.27) return site('lighthouse', { dir: wet });
    }
  }
  if (h.biome === LAKE && h.h >= SEA - 9 && h.h <= SEA - 3 && roll < 0.02) return site('wreck', { r: 12 });
  if (h.biome === SHORE && h.h >= SEA && roll < 0.015) return site('wreck', { r: 12, beached: true });
  if (h.h <= SEA) return roll < 0.03 ? geodeSite(seed, cx, cz, site) : null;
  // the land
  if (roll < 0.012 && h.biome !== DESERT && flatEnough(seed, x - 4, z - 4, x + 4, z + 4, 2)) return site('camp');
  if (roll < 0.024 && (h.biome === MEADOW || h.biome === HIGH || h.biome === TUNDRA) && flatEnough(seed, x - 5, z - 5, x + 5, z + 5, 3)) return site('stones', { r: 12 });
  if (roll < 0.036 && flatEnough(seed, x - 3, z - 3, x + 3, z + 3, 3)) return site('tower', { r: 12 });
  if (roll < 0.09 && h.biome === FOREST && pick < 0.7) return site('grove', { r: 12 });
  if (roll >= 0.09 && roll < 0.096) return site('treasure', { y: h.h - 3, r: 0 });
  if (roll >= 0.096 && roll < 0.115) return geodeSite(seed, cx, cz, site);
  // a museum (rolls 0.2 to 0.24 on low flat grassland: the shrines there need the tallest peaks, so no
  // place that was there before moves); it fits in its own chunk, so it's always built whole
  if (roll >= 0.2 && roll < 0.24 && (h.biome === MEADOW || h.biome === FOREST) && h.h > SEA + 1 && h.h < SEA + 30 && flatEnough(seed, x - 6, z - 5, x + 6, z + 5, 3)) return site('museum', { r: 9 });
  return smallLandmark(seed, cx, cz, h, roll, site);     // hill forts, ice caves, frozen shrines (rolls 0.115 up)
}
function geodeSite(seed, cx, cz, site) {
  const y = 16 + Math.floor(hash2(seed + 313, cx, cz) * 18);
  const top = col(seed, cx * CHUNK + 8, cz * CHUNK + 8).h;
  if (top < y + 10) return null;
  return site('geode', { y, r: 7, deep: true });
}

// Places near chunk (cx, cz), within rad chunks: for discovering them and the map.
export function sitesNear(seed, cx, cz, rad = 2) {
  const out = [], seen = new Set();
  for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
    const s = smallSite(seed, cx + dx, cz + dz);
    if (s) out.push(s);
  }
  const rx = regionOf(cx), rz = regionOf(cz);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = bigSite(seed, rx + dx, rz + dz);
    if (s && !seen.has(s.key)) { seen.add(s.key); out.push(s); }
  }
  // land 5: the deep realms (gen/realms.js) whose heart is near
  for (const s of realmsNear(seed, cx * CHUNK + 8, cz * CHUNK + 8, genOf(seed), (rad + 1) * CHUNK + 140)) out.push(s);
  // land 7: the eras' dungeons (gen/dungeons.js) whose gate is near
  for (const s of dungeonsNear(seed, cx * CHUNK + 8, cz * CHUNK + 8, genOf(seed), (rad + 1) * CHUNK + 24)) out.push(s);
  return out;
}
// The nearest buried treasure to block (x, z), searching rad chunks round; for treasure maps.
export function nearestTreasure(seed, x, z, rad = 20) {
  const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK);
  let best = null;
  for (let r = 3; r <= rad && !best; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const s = smallSite(seed, cx0 + dx, cz0 + dz);
      if (s?.kind === 'treasure' && (!best || Math.hypot(s.x - x, s.z - z) < Math.hypot(best.x - x, best.z - z))) best = s;
    }
  }
  return best;
}
// A treasure map's slot.dmg holds its chunk: packed and unpacked here.
export const packSpot = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
export const unpackSpot = (n) => [Math.floor(n / 65536) - 32768, (n % 65536) - 32768];

// Trees and plants stay out of places.
export function siteClear(seed, x, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const s = smallSite(seed, cx, cz);
  if (s && ['camp', 'stones', 'tower', 'dock', 'lighthouse', 'hillfort', 'shrine', 'museum', 'cottage'].includes(s.kind)) return true;
  if (s && EXPLORE_SMALL.includes(s.kind) && exploreClear(s, x, z)) return true;
  for (const b of bigSitesTouching(seed, cx, cz, true)) {
    if (b.deep) { if (exploreClear(b, x, z)) return true; continue; }
    if (b.kind === 'village' && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true;
    if (b.kind === 'mine' && Math.abs(x - b.x) <= 4 && Math.abs(z - b.z) <= 4) return true;
    if (LANDMARKS.includes(b.kind) && landmarkClear(b, x, z)) return true;
    if (b.kind === 'greatlib' && greatLibraryClear(b, x, z)) return true;
    if (b.kind === 'emberhold' && emberholdClear(b, x, z)) return true;
    if (b.giant && giantClear(b, x, z)) return true;
  }
  return false;
}

// What kind of chest is at (x, y, z), if a place put one there: village houses by trade, 'mine', 'dock', ...
export function siteChestKind(seed, x, y, z) {
  // land 7: a dungeon's chests by tier (gen/dungeons.js)
  { const k = dungeonChestKind(seed, x, y, z, genOf(seed)); if (k) return k; }
  // land 5: a deep realm's chests first (gen/realms.js; a geode or a ruin in the rock beside one has its own)
  for (const r of realmsNear(seed, x, z, genOf(seed), 260)) if (inRealm(r, x, y, z)) {
    const c = r.chests.find(([a, b, d]) => a === x && b === y && d === z);
    if (c) return c[3] || (r.variant === 'ruined' ? 'realm_ruined' : 'realm');
  }
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const s = smallSite(seed, cx, cz);
  if (s && EXPLORE_SMALL.includes(s.kind)) { const k = exploreChestKind(s, x, y, z); if (k) return k; }
  else if (s) {
    if (s.kind === 'treasure' && y === s.y) return 'treasure';
    if (s.kind === 'geode' && Math.abs(y - s.y) < 6) return 'geode';
    if (s.kind !== 'treasure' && s.kind !== 'geode' && Math.abs(y - s.y) < 14) return s.kind;
  }
  for (const b of bigSitesTouching(seed, cx, cz, true)) {
    if (b.deep) { const k = exploreChestKind(b, x, y, z); if (k) return k; continue; }
    if (b.kind === 'mine' && Math.abs(y - b.floor) < 5) return 'mine';
    if (b.kind === 'village') {
      const h = b.parts.find((p) => p.type === 'house' && x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
      if (h && Math.abs(y - h.y) < (b.era ? 14 : 6)) return b.variant === 'ruined' || b.variant === 'burned' ? `village_${b.variant}` : `village_${b.era ? TRADES[h.prof]?.loot || 'farmer' : h.prof}`;
      if (b.era && b.plan.docks.some((d) => d.ship && Math.abs(x - d.ship.x) <= d.ship.len && Math.abs(z - d.ship.z) <= d.ship.len)) return 'wreck';
    }
    if (b.kind === 'castle' && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && Math.abs(y - b.y) < 16) {
      const v = b.vault;
      if (y < b.y - 1) return x >= v.x0 && x <= v.x1 && z >= v.z0 && z <= v.z1 ? 'castle_vault' : 'castle_dungeon';
      return 'castle';
    }
    if (b.kind === 'greatlib' && greatLibraryClear(b, x, z) && Math.abs(y - b.y) < 8) return 'greatlib';
    if (b.kind === 'emberhold') { const k = emberholdChestKind(b, x, y, z); if (k) return k; }
    if (b.giant) { const k = giantChestKind(b, x, y, z); if (k) return k; }
    if ((b.kind === 'monastery' || b.kind === 'watchpost') && Math.abs(x - b.x) <= 9 && Math.abs(z - b.z) <= 9 && Math.abs(y - b.y) < 14) return b.kind;
  }
  return null;
}

// ---------------------------------------------------------------- building
// A writer for one chunk: world coordinates in, everything outside the chunk ignored.
export function writer(cx, cz, blocks, meta) {
  const X0 = cx * CHUNK, Z0 = cz * CHUNK;
  const inside = (x, z) => x >= X0 && x < X0 + CHUNK && z >= Z0 && z < Z0 + CHUNK;
  return {
    X0, Z0, inside,
    set(x, y, z, id, m = 0) { if (!inside(x, z) || y < 1 || y >= HEIGHT) return; const i = IDX(x - X0, y, z - Z0); blocks[i] = id; meta[i] = m; },
    get(x, y, z) { return inside(x, z) && y >= 0 && y < HEIGHT ? blocks[IDX(x - X0, y, z - Z0)] : -1; },
    box(x0, y0, z0, x1, y1, z1, id, m = 0) {
      for (let x = Math.max(x0, X0); x <= Math.min(x1, X0 + 15); x++) for (let z = Math.max(z0, Z0); z <= Math.min(z1, Z0 + 15); z++) for (let y = y0; y <= y1; y++) this.set(x, y, z, id, m);
    },
    touches(x0, z0, x1, z1) { return x1 >= X0 && x0 <= X0 + 15 && z1 >= Z0 && z0 <= Z0 + 15; },
  };
}
// Solid ground under a footprint: fill any gap below with dirt (stone deeper), clear above.
export function groundUnder(w, x0, z0, x1, z1, y, top, clear = 7) {
  for (let x = Math.max(x0, w.X0); x <= Math.min(x1, w.X0 + 15); x++) for (let z = Math.max(z0, w.Z0); z <= Math.min(z1, w.Z0 + 15); z++) {
    for (let yy = y + 1; yy <= y + clear; yy++) w.set(x, yy, z, 0);
    w.set(x, y, z, top);
    for (let yy = y - 1; yy > y - 6 && yy > 1; yy--) { const b = w.get(x, yy, z); if (b === 0 || b === B.water || b === B.tuft) w.set(x, yy, z, yy > y - 3 ? B.dirt : B.stone); }
  }
}
// A fence ring round a rectangle, joined, with a gate on side `door`. keep(x, z): false leaves a post out
// (a ruined or burned village's broken fences).
function fenceRing(w, x0, z0, x1, z1, y, door, keep = () => true) {
  const ring = new Set();
  for (let x = x0; x <= x1; x++) { ring.add(`${x},${z0}`); ring.add(`${x},${z1}`); }
  for (let z = z0; z <= z1; z++) { ring.add(`${x0},${z}`); ring.add(`${x1},${z}`); }
  for (const k of [...ring]) { const [x, z] = k.split(',').map(Number); if (!keep(x, z)) ring.delete(k); }
  const [gx, gz] = door === 0 ? [(x0 + x1) >> 1, z0] : door === 2 ? [(x0 + x1) >> 1, z1] : door === 1 ? [x1, (z0 + z1) >> 1] : [x0, (z0 + z1) >> 1];
  for (const k of ring) {
    const [x, z] = k.split(',').map(Number);
    if (x === gx && z === gz) { w.set(x, y, z, B.gate, door === 0 || door === 2 ? 0 : 1); continue; }
    let m = 0;
    for (let d = 0; d < 4; d++) if (ring.has(`${x + DIRS[d][0]},${z + DIRS[d][1]}`)) m |= 1 << d;
    w.set(x, y, z, B.fence, m);
  }
}

// Build every place's part in chunk (cx, cz). cols: the chunk's 256 columns ({ h, biome }).
export function buildSites(seed, cx, cz, blocks, meta, cols) {
  const w = writer(cx, cz, blocks, meta);
  w.v3 = (genOf(seed)?.v || 1) >= 3;                // land 3's fixes (stilts to the ground)
  w.v6 = (genOf(seed)?.v || 1) >= 6;                // land 6's (the sweep's: nothing left hanging in the air)
  const colAt = (x, z) => (w.inside(x, z) ? cols[(x - w.X0) + (z - w.Z0) * CHUNK] : col(seed, x, z));
  for (const [a, b] of roadsNear(seed, cx, cz)) road(w, a, b, colAt);
  for (const s of bigSitesTouching(seed, cx, cz, true)) {
    if (s.deep) buildDeep(w, s);
    else if (s.era || s.giant) continue;            // land 4's settlements and giants: their stages build them (gen/)
    else if (s.kind === 'village') { if (s.variant === 'fishing') buildFishing(w, s, colAt, seed); else village(w, s, colAt, seed); }
    else if (s.kind === 'mine') mine(w, s, colAt, seed);
    else if (s.kind === 'castle') buildCastle(w, s, colAt);
    else if (s.kind === 'greatlib') buildGreatLibrary(w, s);
    else if (s.kind === 'emberhold') buildEmberhold(w, s, colAt);
    else buildMountain(w, s, colAt);
  }
  // small places reach a few blocks past their own chunk (a pier), so neighbours' are built too
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = smallSite(seed, cx + dx, cz + dz);
    if (!s) continue;
    const r = rng((seed ^ Math.imul(s.cx, 1931) ^ Math.imul(s.cz, 7717) ^ 0x51e) | 0);
    (SMALL[s.kind] || SMALL_MORE[s.kind] || SMALL_EXPLORE[s.kind])?.(w, s, r, colAt);
  }
}

// ---- roads: a trodden path three wide between two villages, plank bridges over water
function road(w, a, b, colAt) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
  const done = new Set();
  for (let i = 0; i <= n; i++) {
    const px = Math.round(a.x + (b.x - a.x) * i / n), pz = Math.round(a.z + (b.z - a.z) * i / n);
    if (Math.hypot(px - a.x, pz - a.z) < (a.era ? a.r + 2 : 24) || Math.hypot(px - b.x, pz - b.z) < (b.era ? b.r + 2 : 24)) continue;   // the villages have their own paths
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const x = px + ox, z = pz + oz;
      if (!w.inside(x, z) || done.has(x * 65536 + z)) continue;
      done.add(x * 65536 + z);
      const c = colAt(x, z);
      if (c.h < SEA) { w.set(x, SEA, z, B.plankslab); continue; }   // a bridge over the water
      const top = w.get(x, c.h, z);
      if ([B.turf, B.dirt, B.sand, B.snowturf, B.gravel, B.stone, B.snow].includes(top)) {
        w.set(x, c.h, z, B.path);
        const up = w.get(x, c.h + 1, z);
        if (up === B.tuft || up === B.redbloom || up === B.goldbloom || up === B.frostbell || up === B.deadbush) w.set(x, c.h + 1, z, 0);
      }
    }
  }
  // a signpost beside the road near each end, naming the villages it joins (roadSignAt)
  for (const sg of roadSigns(a, b)) {
    if (!w.inside(sg.x, sg.z)) continue;
    const c = colAt(sg.x, sg.z);
    if (c.h < SEA) continue;
    w.set(sg.x, c.h + 1, sg.z, B.sign, sg.face | 4);
    if (w.get(sg.x, c.h + 2, sg.z) > 0) w.set(sg.x, c.h + 2, sg.z, 0);
  }
}
// Where a road's two signposts stand: 25 blocks out from each village, three blocks to the side, facing
// back toward the village they stand near (so you read them on your way out).
function roadSigns(a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
  const out = [];
  for (const [from, to, s] of [[a, b, 1], [b, a, -1]]) {
    const x = Math.round(from.x + ux * s * 25 - uz * 3), z = Math.round(from.z + uz * s * 25 + ux * 3);
    const face = DIRS.reduce((best, [dx, dz], i) => (dx * (from.x - x) + dz * (from.z - z) > DIRS[best][0] * (from.x - x) + DIRS[best][1] * (from.z - z) ? i : best), 0);
    out.push({ x, z, face, from, to });
  }
  return out;
}
// The signpost by a road at (x, z): { from, to } (the village it stands near and the one the road leads
// to), or null when there's none there.
export function roadSignAt(seed, x, z) {
  for (const [a, b] of roadsNear(seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK))) for (const sg of roadSigns(a, b)) if (sg.x === x && sg.z === z) return sg;
  return null;
}

// ---- a village
// v: the variant. Ruined: grass and leaves taking over, walls and roofs fallen in, cobwebs. Burned: charred
// walls (CHARRED meta), ash on the ground, scorched stone, roofs gone. hv: a fixed random number per spot.
function village(w, s, colAt, seed) {
  const st = s.style, v = s.variant, ruined = v === 'ruined', burned = v === 'burned';
  const hv = (x, z, k) => hash2(seed + 900 + k, x, z);
  const sand = st.floor === B.sandstone;
  // paths: from the square out along each arm, three wide
  for (const a of s.arms) for (let t = 4; t <= a.len; t++) for (let o = -1; o <= 1; o++) {
    const x = s.x + a.dx * t + (a.dz ? o : 0), z = s.z + a.dz * t + (a.dx ? o : 0);
    if (!w.inside(x, z)) continue;
    const c = colAt(x, z);
    if (c.h < SEA) { if (!ruined || hv(x, z, 1) > 0.3) w.set(x, SEA, z, burned ? B.charred : B.plankslab); continue; }
    for (let y = c.h + 1; y <= c.h + 4; y++) { const b = w.get(x, y, z); if (b > 0 && b !== B.water) w.set(x, y, z, 0); }
    if (ruined && hv(x, z, 2) < 0.45) { w.set(x, c.h, z, sand ? B.sand : B.turf); if (!sand && hv(x, z, 3) < 0.5) w.set(x, c.h + 1, z, B.tuft); continue; }
    if (burned && hv(x, z, 2) < 0.35) { w.set(x, c.h, z, B.charred, CHARRED.ash); continue; }
    w.set(x, c.h, z, sand ? B.sandstone : B.path);
  }
  // the square: paved, a well in the middle, the bell beside it
  const sq = s.parts[0], y = sq.y;
  if (w.touches(sq.x0, sq.z0, sq.x1, sq.z1)) {
    groundUnder(w, sq.x0, sq.z0, sq.x1, sq.z1, y, B.path, 6);
    for (let x = sq.x0; x <= sq.x1; x++) for (let z = sq.z0; z <= sq.z1; z++) {
      if ((x + z) % 3 === 0) { if (burned && hv(x, z, 4) < 0.6) w.set(x, y, z, B.charred, CHARRED.stone); else w.set(x, y, z, B.stonebrick); }
      else if (ruined && hv(x, z, 4) < 0.5) { w.set(x, y, z, sand ? B.sand : B.turf); if (!sand && hv(x, z, 5) < 0.4) w.set(x, y + 1, z, B.tuft); }
      else if (burned && hv(x, z, 4) < 0.4) w.set(x, y, z, B.charred, CHARRED.ash);
    }
    const brick = (x, yy, z) => (burned && hv(x, z, yy) < 0.5 ? [B.charred, CHARRED.stone] : ruined && hv(x, z, yy) < 0.4 ? [B.mossrubble, 0] : [B.stonebrick, 0]);
    for (let x = s.x - 1; x <= s.x + 1; x++) for (let z = s.z - 1; z <= s.z + 1; z++) {
      const mid = x === s.x && z === s.z;
      for (let yy = y - 3; yy <= y; yy++) { if (mid) w.set(x, yy, z, yy === y - 3 ? B.clay : B.water); else w.set(x, yy, z, ...brick(x, yy, z)); }
      if (!mid) w.set(x, y + 1, z, (x !== s.x && z !== s.z) ? B.fence : 0);
      if (!burned && (!ruined || hv(x, z, 6) < 0.5)) w.set(x, y + 3, z, B.plankslab);
    }
    for (const [x, z] of [[s.x - 1, s.z - 1], [s.x + 1, s.z - 1], [s.x - 1, s.z + 1], [s.x + 1, s.z + 1]]) if (!burned) w.set(x, y + 2, z, B.fence);
    w.set(s.x + 3, y + 1, s.z + 3, ...brick(s.x + 3, y + 1, s.z + 3)); w.set(s.x + 3, y + 2, s.z + 3, B.bell);
    if (burned) w.set(s.x - 3, y + 1, s.z + 3, B.memorial, MEMORIAL.burned);
  }
  for (const p of s.parts) {
    if (p.type === 'square' || !w.touches(p.x0 - 2, p.z0 - 2, p.x1 + 2, p.z1 + 2)) continue;
    const r = rng((seed ^ Math.imul(p.x0, 31) ^ Math.imul(p.z0, 17)) | 0);
    if (p.type === 'house') house(w, p, st, r, v);
    else if (p.type === 'farm') farm(w, p, r, v);
    else pen(w, p, r, v);
  }
  for (const [x, z] of s.lamps) {
    if (!w.inside(x, z)) continue;
    const c = colAt(x, z);
    if (c.h < SEA) continue;
    if (ruined) { w.set(x, c.h + 1, z, B.fence); if (hv(x, z, 7) < 0.5) w.set(x, c.h + 2, z, B.fence); continue; }
    if (burned) { w.set(x, c.h + 1, z, B.charred, CHARRED.log); if (hv(x, z, 7) < 0.5) w.set(x, c.h + 2, z, B.charred, CHARRED.log); continue; }
    w.set(x, c.h + 1, z, B.fence); w.set(x, c.h + 2, z, B.fence); w.set(x, c.h + 3, z, B.lantern);
  }
}

// A house: walls, windows, a door toward the path, a roof, and inside a bed, a chest, a light and the
// tools of the trade. p.stilts: built over water on posts (fishing villages). v: the village's variant.
export function house(w, p, st, r, v = 'plain') {
  const { x0, z0, x1, z1, y, door } = p;
  const ruined = v === 'ruined', burned = v === 'burned';
  const alongX = r() < 0.5;            // the roof's ridge (drawn first, so plain houses stay as they always were)
  if (p.stilts) stilts(w, p);
  else groundUnder(w, x0 - 1, z0 - 1, x1 + 1, z1 + 1, y, B.path, 9);
  w.box(x0, y, z0, x1, y, z1, st.floor);
  const [ddx, ddz] = DIRS[door];
  const mx = (x0 + x1) >> 1, mz = (z0 + z1) >> 1;
  const doorX = ddx ? (ddx > 0 ? x1 : x0) : mx, doorZ = ddz ? (ddz > 0 ? z1 : z0) : mz;
  const scorch = st.wall === B.sandstone ? CHARRED.stone : CHARRED.planks;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const edgeX = x === x0 || x === x1, edgeZ = z === z0 || z === z1;
    if (!edgeX && !edgeZ) continue;
    for (let yy = y + 1; yy <= y + 3; yy++) {
      if (x === doorX && z === doorZ && yy <= y + 2) continue;
      const corner = edgeX && edgeZ;
      const win = !corner && yy === y + 2 && ((edgeX && Math.abs(z - mz) === 1) || (edgeZ && Math.abs(x - mx) === 1));
      const roll = r(), pick = r();
      if (ruined) {
        if (win || roll < 0.08 + (yy - y) * 0.14) continue;                 // fallen in, empty windows
        w.set(x, yy, z, corner ? st.post : pick < 0.3 ? (st.wall === B.sandstone ? B.mossrubble : B.oldplanks) : st.wall);
      } else if (burned) {
        if (win || roll < 0.05 + (yy - y) * 0.2) continue;
        w.set(x, yy, z, B.charred, corner && scorch === CHARRED.planks ? CHARRED.log : scorch);
      } else w.set(x, yy, z, corner ? st.post : win ? B.glass : st.wall);
    }
  }
  if (!burned && (!ruined || r() < 0.5)) { w.set(doorX, y + 1, doorZ, B.doorlo, door); w.set(doorX, y + 2, doorZ, B.doorhi, door); }
  // the roof (a ruined one mostly fallen in, a burned one down to a few charred beams)
  const keepRoof = () => { const k = r(); return ruined ? k < 0.5 : burned ? k < 0.4 : true; };
  const roofId = burned ? B.charred : st.roofId;
  // what's left of a burned roof rests on the walls; a ruined one has lost its eaves
  const held = (x, yy, z) => !(burned || (ruined && yy === y + 4)) || w.get(x, yy - 1, z) > 0;
  const roofBox = (ax, yy, az, bx, bz, id) => { for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) if (keepRoof() && held(x, yy, z)) w.set(x, yy, z, id, burned ? scorch : 0); };
  if (st.roof === 'flat') {
    roofBox(x0, y + 4, z0, x1, z1, burned ? B.charred : st.wall);
    if (!ruined && !burned) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) w.set(x, y + 5, z, (x + z) % 2 ? B.stoneslab : 0);
  } else {
    const snow = st.snowy && !ruined && !burned;
    for (let i = 0; i <= 4; i++) {
      const yy = y + 4 + i;
      if (alongX) {
        if (z0 - 1 + i > z1 + 1 - i) break;
        roofBox(x0 - 1, yy, z0 - 1 + i, x1 + 1, z0 - 1 + i, roofId); roofBox(x0 - 1, yy, z1 + 1 - i, x1 + 1, z1 + 1 - i, roofId);
        if (snow) { w.box(x0 - 1, yy + 1, z0 - 1 + i, x1 + 1, yy + 1, z0 - 1 + i, B.snow); w.box(x0 - 1, yy + 1, z1 + 1 - i, x1 + 1, yy + 1, z1 + 1 - i, B.snow); }
        if (!burned) for (const xx of [x0, x1]) for (let zz = z0 + i; zz <= z1 - i; zz++) if (!ruined || r() < 0.6) w.set(xx, yy, zz, st.wall);
      } else {
        if (x0 - 1 + i > x1 + 1 - i) break;
        roofBox(x0 - 1 + i, yy, z0 - 1, x0 - 1 + i, z1 + 1, roofId); roofBox(x1 + 1 - i, yy, z0 - 1, x1 + 1 - i, z1 + 1, roofId);
        if (snow) { w.box(x0 - 1 + i, yy + 1, z0 - 1, x0 - 1 + i, yy + 1, z1 + 1, B.snow); w.box(x1 + 1 - i, yy + 1, z0 - 1, x1 + 1 - i, yy + 1, z1 + 1, B.snow); }
        if (!burned) for (const zz of [z0, z1]) for (let xx = x0 + i; xx <= x1 - i; xx++) if (!ruined || r() < 0.6) w.set(xx, yy, zz, st.wall);
      }
    }
  }
  // inside: a bed, a chest, a light and the tools of the trade (away from the door)
  const far = (k) => [mx - ddx * k, mz - ddz * k];
  const side = (k, s2) => [mx - ddx * k + (ddz ? s2 : 0), mz - ddz * k + (ddx ? s2 : 0)];
  const [kx, kz] = side(2, 2); w.set(kx, y + 1, kz, p.prof === 'fisher' ? B.barrel : B.chest);
  if (burned) {
    // ash over the floor; the middle stays clear for whoever moves back in
    for (let x = x0 + 1; x < x1; x++) for (let z = z0 + 1; z < z1; z++) if (r() < 0.5) w.set(x, y, z, B.charred, CHARRED.ash);
    return;
  }
  const [bx, bz] = side(2, -2); if (!ruined || r() < 0.4) w.set(bx, y + 1, bz, BED0 + (p.color % 12));
  if (p.library) libraryInside(w, p, side, door);
  const [tx, tz] = far(2);
  const tool = { farmer: B.hay, smith: B.forge, fisher: B.barrel, shepherd: WOOL0 + (p.color % 12), cartographer: B.workbench, cook: B.pot }[p.prof];
  if (!p.library) w.set(tx, y + 1, tz, tool);
  const [lx, lz] = side(0, 2);
  const [cx2, cz2] = side(0, -1);
  if (ruined) {
    w.set(x0 + 1, y + 3, z0 + 1, B.cobweb); if (r() < 0.6) w.set(x1 - 1, y + 3, z1 - 1, B.cobweb);
    // leaves growing over the walls and in through the gaps
    const leaf = st.post === B.pinelog ? B.pineleaves : B.ashleaves;
    for (let n = 0; n < 6; n++) {
      const ex = r() < 0.5 ? (r() < 0.5 ? x0 : x1) : x0 + Math.floor(r() * (x1 - x0 + 1));
      const ez = ex === x0 || ex === x1 ? z0 + Math.floor(r() * (z1 - z0 + 1)) : (r() < 0.5 ? z0 : z1);
      const ey = y + 1 + Math.floor(r() * 4);
      if (w.get(ex, ey, ez) === 0) w.set(ex, ey, ez, leaf);
    }
    return;
  }
  w.set(lx, y + 1, lz, B.torch);
  w.set(cx2, y + 1, cz2, CARPET0 + ((p.color + 5) % 12));
  // a desert house has a striped awning over its door; a snowy one a lantern by it
  const [ox, oz] = [doorX + ddx, doorZ + ddz], [sx, sz] = [ddz, ddx];
  if (st.awning) {
    for (let o = -1; o <= 1; o++) for (let k = 0; k <= 1; k++) w.set(ox + sx * o + ddx * k, y + 3, oz + sz * o + ddz * k, WOOL0 + ((o + 1) % 2 ? 4 : 0));
    for (const o of [-1, 1]) { w.set(ox + sx * o + ddx, y + 1, oz + sz * o + ddz, B.fence); w.set(ox + sx * o + ddx, y + 2, oz + sz * o + ddz, B.fence); }
  }
  if (st.snowy) { w.set(ox + sx * 2, y + 1, oz + sz * 2, B.fence); w.set(ox + sx * 2, y + 2, oz + sz * 2, B.lantern); }
}
// A house over water: four log posts down to the bottom, the floor above the water.
// (Land 3, w.v3: the posts go on down through ice, lily pads, coral and water plants to the ground.)
const STILT_THROUGH = new Set([0, B.water, B.ice, B.lilypad, B.coral, B.tuft, B.tallgrass, B.cane, B.vine]);
function stilts(w, p) {
  const { x0, z0, x1, z1, y } = p;
  for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) for (let yy = y + 1; yy <= y + 9; yy++) w.set(x, yy, z, 0);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) >> 1, z0], [(x0 + x1) >> 1, z1]]) {
    for (let yy = y - 1; yy > 1; yy--) { const b = w.get(x, yy, z); if (w.v3 ? !STILT_THROUGH.has(b) : b !== 0 && b !== B.water) break; w.set(x, yy, z, B.pinelog); }
  }
}

function farm(w, p, r, v) {
  const { x0, z0, x1, z1, y, door } = p;
  groundUnder(w, x0, z0, x1, z1, y, B.dirt, 5);
  const alongX = door === 1 || door === 3;
  for (let x = x0 + 1; x <= x1 - 1; x++) for (let z = z0 + 1; z <= z1 - 1; z++) {
    const mid = alongX ? z === ((z0 + z1) >> 1) : x === ((x0 + x1) >> 1);
    if (mid) { w.set(x, y, z, v === 'burned' ? B.charred : B.water, v === 'burned' ? CHARRED.ash : 0); w.set(x, y - 1, z, B.clay); continue; }
    const k = r(), stage = Math.floor(r() * 3);
    if (v === 'burned') { w.set(x, y, z, B.charred, CHARRED.ash); continue; }
    if (v === 'ruined') { w.set(x, y, z, B.turf); if (k < 0.6) w.set(x, y + 1, z, k < 0.08 ? B.berrybush : B.tuft); continue; }
    w.set(x, y, z, B.farmland);
    const kind = k < 0.55 ? [B.grain3, B.grain2, B.grain1] : [B.root3, B.root2, B.root1];
    w.set(x, y + 1, z, kind[stage]);
  }
  fenceRing(w, x0, z0, x1, z1, y + 1, door, v === 'plain' || v === 'desert' || v === 'snowy' ? undefined : (x, z) => hash2(x0 * 7 + z0, x, z) > 0.4);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) w.set(x, y, z, v === 'burned' ? B.charred : B.dirt, v === 'burned' ? CHARRED.ash : 0);
}

function pen(w, p, r, v) {
  const { x0, z0, x1, z1, y, door } = p;
  const broken = v === 'ruined' || v === 'burned';
  groundUnder(w, x0, z0, x1, z1, y, v === 'burned' ? B.dirt : B.turf, 5);
  fenceRing(w, x0, z0, x1, z1, y + 1, door, broken ? (x, z) => hash2(x0 * 7 + z0, x, z) > 0.45 : undefined);
  if (v === 'burned') { w.set(x0 + 1, y + 1, z0 + 1, B.charred, CHARRED.ash); return; }
  w.set(x0 + 1, y + 1, z0 + 1, B.hay); if (!broken) w.set(x0 + 1, y + 1, z0 + 2, B.hay);
  w.set(x1 - 1, y + 1, z1 - 1, broken ? B.tuft : B.water);
  void r;
}

// ---- an abandoned mine
function mine(w, s, colAt, seed) {
  const y0 = s.floor;
  const r = (x, z, k = 0) => hash2(s.seed2 + k, x, z);
  for (const g of s.segs) {
    if (!w.touches(g.x0 - 1, g.z0 - 1, g.x1 + 1, g.z1 + 1)) continue;
    for (let x = g.x0 - (g.alongX ? 0 : 1); x <= g.x1 + (g.alongX ? 0 : 1); x++) for (let z = g.z0 - (g.alongX ? 1 : 0); z <= g.z1 + (g.alongX ? 1 : 0); z++) {
      if (!w.inside(x, z)) continue;
      const along = g.alongX ? x : z, edge = g.alongX ? z !== g.z0 : x !== g.x0;
      const floorB = w.get(x, y0, z);
      if (floorB === 0 || floorB === B.water || floorB === B.magma) w.set(x, y0, z, B.oldplanks);
      for (let yy = y0 + 1; yy <= y0 + 3; yy++) w.set(x, yy, z, 0);
      const support = ((along % 4) + 4) % 4 === 0;
      if (support) {
        if (edge) { w.set(x, y0 + 1, z, B.fence); w.set(x, y0 + 2, z, B.fence); }
        w.set(x, y0 + 3, z, B.oldplanks);
      } else if (edge && r(x, z, 1) < 0.07) w.set(x, y0 + 3, z, B.cobweb);
      else if (edge && r(x, z, 2) < 0.02) w.set(x, y0 + 1, z, B.torch);
      else if (edge && r(x, z, 3) < 0.03) w.set(x, y0 + 1, z, B.gravel);
      const rm = s.rails.get(`${x},${z}`);
      if (rm != null && w.get(x, y0 + 1, z) === 0) w.set(x, y0 + 1, z, B.rail, rm);
    }
  }
  for (const m of s.rooms) {
    if (!w.touches(m.x - 3, m.z - 3, m.x + 3, m.z + 3)) continue;
    for (let x = m.x - 2; x <= m.x + 2; x++) for (let z = m.z - 2; z <= m.z + 2; z++) {
      if (!w.inside(x, z)) continue;
      if (m.cave) { for (let yy = y0 + 1; yy <= y0 + 2; yy++) if (r(x, z, yy) < 0.5) w.set(x, yy, z, B.gravel); continue; }
      const fb = w.get(x, y0, z);
      if (fb === 0 || fb === B.water || fb === B.magma) w.set(x, y0, z, B.oldplanks);
      for (let yy = y0 + 1; yy <= y0 + 3; yy++) w.set(x, yy, z, 0);
      if ((x === m.x - 2 || x === m.x + 2) && (z === m.z - 2 || z === m.z + 2)) for (let yy = y0 + 1; yy <= y0 + 3; yy++) w.set(x, yy, z, B.oldplanks);
    }
    if (m.chest) { w.set(m.x, y0 + 1, m.z + 1, B.chest); w.set(m.x - 1, y0 + 1, m.z + 1, B.barrel); w.set(m.x + 1, y0 + 1, m.z - 1, B.torch); }
    if (r(m.x, m.z, 9) < 0.5) w.set(m.x - 1, y0 + 3, m.z - 1, B.cobweb);
  }
  // the shaft: a ladder up to the headframe
  const top = colAt(s.x, s.z).h;
  if (w.touches(s.x - 3, s.z - 3, s.x + 3, s.z + 3)) {
    for (let x = s.x - 2; x <= s.x + 2; x++) for (let z = s.z - 2; z <= s.z + 2; z++) {
      if (!w.inside(x, z)) continue;
      const fb = w.get(x, y0, z); if (fb === 0 || fb === B.water) w.set(x, y0, z, B.oldplanks);
      for (let yy = y0 + 1; yy <= y0 + 3; yy++) w.set(x, yy, z, 0);
    }
    // a one-block shaft lined with old planks, the ladder on its north wall
    for (let yy = y0 + 4; yy <= top; yy++) {
      for (let x = s.x - 1; x <= s.x + 1; x++) for (let z = s.z - 1; z <= s.z + 1; z++) if (x !== s.x || z !== s.z) w.set(x, yy, z, B.oldplanks);
    }
    w.set(s.x, y0 + 1, s.z - 1, B.oldplanks); w.set(s.x, y0 + 2, s.z - 1, B.oldplanks); w.set(s.x, y0 + 3, s.z - 1, B.oldplanks);
    for (let yy = y0 + 1; yy <= top; yy++) w.set(s.x, yy, s.z, B.ladder, 0);
    // the headframe: a plank floor, four posts and a beam, a lantern
    for (let x = s.x - 2; x <= s.x + 2; x++) for (let z = s.z - 2; z <= s.z + 2; z++) {
      if (Math.abs(x - s.x) <= 1 && Math.abs(z - s.z) <= 1) { if (!(x === s.x && z === s.z + 1) && !(x === s.x && z === s.z)) w.set(x, top, z, B.oldplanks); continue; }
      w.set(x, top, z, B.oldplanks);
      for (let yy = top + 1; yy <= top + 5; yy++) w.set(x, yy, z, 0);
    }
    for (const [x, z] of [[s.x - 2, s.z - 2], [s.x + 2, s.z - 2], [s.x - 2, s.z + 2], [s.x + 2, s.z + 2]]) for (let yy = top + 1; yy <= top + 4; yy++) w.set(x, yy, z, B.pinelog);
    w.box(s.x - 2, top + 5, s.z, s.x + 2, top + 5, s.z, B.pinelog);
    // (land 6: the beam rests on beams across the posts' tops; it hung in the air between them)
    if (w.v6) for (const a of [-2, 2]) w.box(s.x + a, top + 5, s.z - 2, s.x + a, top + 5, s.z + 2, B.pinelog);
    w.set(s.x + 2, top + 1, s.z, B.lantern);
    w.set(s.x - 2, top + 1, s.z, B.barrel);
  }
  void seed;
}

// ---- the small places
const SMALL = {
  camp(w, s, r) {
    const { x, z, y } = s;
    groundUnder(w, x - 4, z - 4, x + 4, z + 4, y, B.turf, 5);
    // a tent: a ridge of wool over a bedroll
    const wool = WOOL0 + [0, 3, 7, 4][Math.floor(r() * 4)];
    for (let i = -1; i <= 1; i++) {
      w.set(x - 2, y + 1, z + i, wool); w.set(x + 0, y + 1, z + i, wool);
      w.set(x - 1, y + 2, z + i, wool);
    }
    w.set(x - 1, y + 1, z + 1, wool); w.set(x - 1, y + 1, z, B.bedroll);
    w.set(x + 2, y + 1, z + 2, B.campfire);
    for (const [dx, dz] of [[1, 1], [3, 1], [1, 3], [3, 3]]) w.set(x + dx, y + 1, z + dz, r() < 0.6 ? B.stoneslab : 0);
    w.set(x + 2, y + 1, z - 2, B.chest);
    w.set(x + 3, y + 1, z - 2, B.barrel);
  },
  stones(w, s, r) {
    const { x, z } = s;
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2, sx = Math.round(x + Math.cos(a) * 5), sz = Math.round(z + Math.sin(a) * 5);
      const h = s.y + 0;
      if (r() < 0.2) continue;
      const tall = 2 + Math.floor(r() * 3);
      for (let k = 1; k <= tall; k++) w.set(sx, h + k, sz, r() < 0.3 ? B.mossrubble : B.stonebrick);
      if (r() < 0.4 && i % 2 === 0) { const nx = Math.round(x + Math.cos(a + 0.31) * 5), nz = Math.round(z + Math.sin(a + 0.31) * 5); w.set(nx, h + tall, nz, B.stoneslab); }
    }
    w.set(x, s.y + 1, z, B.stoneslab); w.set(x, s.y + 2, z, B.chest);
    w.set(x + 1, s.y + 1, z, B.mossrubble); w.set(x - 1, s.y + 1, z, B.mossrubble);
  },
  tower(w, s, r) {
    const { x, z, y } = s;
    groundUnder(w, x - 2, z - 2, x + 2, z + 2, y, B.stonebrick, 3);
    const top = y + 9 + Math.floor(r() * 4);
    for (let yy = y + 1; yy <= top; yy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (!edge) { w.set(x + dx, yy, z + dz, 0); continue; }
      if (yy > top - 3 && r() < (yy - (top - 3)) * 0.3) continue;   // broken at the top
      if (dx === 0 && dz === 2 && yy <= y + 2) { w.set(x + dx, yy, z + dz, 0); continue; }   // the doorway
      w.set(x + dx, yy, z + dz, r() < 0.25 ? B.mossrubble : B.stonebrick);
    }
    for (let yy = y + 1; yy < top - 2; yy++) w.set(x, yy, z - 1, B.ladder, 0);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!(dx === 0 && dz === -1)) w.set(x + dx, top - 2, z + dz, B.plankslab);
    w.set(x + 1, top - 1, z + 1, B.chest);
    w.set(x - 1, top - 1, z + 1, B.torch);
  },
  dock(w, s, r, colAt) {
    const [dx, dz] = DIRS[s.dir];
    const y = SEA;                                   // the deck sits just above the water
    // a hut on the shore behind it
    const hx = s.x - dx * 4, hz = s.z - dz * 4;
    const hy = Math.max(SEA, colAt(hx, hz).h);
    groundUnder(w, hx - 2, hz - 2, hx + 2, hz + 2, hy, B.oldplanks, 6);
    for (let ex = -2; ex <= 2; ex++) for (let ez = -2; ez <= 2; ez++) {
      if (Math.abs(ex) < 2 && Math.abs(ez) < 2) continue;
      for (let yy = hy + 1; yy <= hy + 3; yy++) {
        if (ex === dx * 2 && ez === dz * 2 && yy <= hy + 2) continue;   // the door, toward the water
        w.set(hx + ex, yy, hz + ez, (Math.abs(ex) === 2 && Math.abs(ez) === 2) ? B.pinelog : yy === hy + 2 && r() < 0.3 ? B.glass : B.oldplanks);
      }
    }
    w.box(hx - 2, hy + 4, hz - 2, hx + 2, hy + 4, hz + 2, B.plankslab);
    w.set(hx - dx, hy + 1, hz - dz, B.barrel); w.set(hx - dx + dz, hy + 1, hz - dz + dx, B.chest);
    // the pier: planks on posts, out over the water
    for (let t = -2; t <= 12; t++) for (let o = -1; o <= 1; o++) {
      const px = s.x + dx * t + (dz ? o : 0), pz = s.z + dz * t + (dx ? o : 0);
      if (!w.inside(px, pz)) continue;
      const c = colAt(px, pz);
      w.set(px, y, pz, B.oldplanks);
      for (let yy = y + 1; yy <= y + 3; yy++) w.set(px, yy, pz, 0);
      if (o !== 0 && t % 4 === 0) { for (let yy = Math.min(c.h, y - 1); yy < y; yy++) w.set(px, yy, pz, B.pinelog); w.set(px, y + 1, pz, B.fence); }
    }
    w.set(s.x + dx * 12, y + 1, s.z + dz * 12, B.lantern);
    w.set(s.x + dx * 11 + dz, y + 1, s.z + dz * 11 + dx, B.barrel);
  },
  lighthouse(w, s, r) {
    const { x, z, y } = s;
    groundUnder(w, x - 3, z - 3, x + 3, z + 3, y, B.stonebrick, 3);
    const top = y + 16;
    for (let yy = y + 1; yy <= top; yy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (!edge) { w.set(x + dx, yy, z + dz, 0); continue; }
      if (dx === 0 && dz === 2 && yy <= y + 2) { w.set(x + dx, yy, z + dz, 0); continue; }
      w.set(x + dx, yy, z + dz, Math.floor((yy - y) / 3) % 2 ? WOOL0 + 4 : WOOL0);   // red and white bands
    }
    for (let yy = y + 1; yy <= top; yy++) w.set(x, yy, z - 1, B.ladder, 0);
    // the lamp room
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) w.set(x + dx, top + 1, z + dz, B.stonebrick);
    for (let yy = top + 2; yy <= top + 4; yy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      w.set(x + dx, yy, z + dz, (dx === 0 && dz === 0) ? (yy === top + 3 ? B.glowgel : 0) : (Math.abs(dx) + Math.abs(dz) === 2 ? B.stonebrick : B.glass));
    }
    w.set(x, top + 1, z - 1, B.ladder, 0); w.set(x, top + 1, z, 0); w.set(x, top + 2, z, 0);
    w.box(x - 1, top + 5, z - 1, x + 1, top + 5, z + 1, B.stoneslab);
    w.set(x + 1, y + 1, z + 1, B.chest);
    w.set(x + 2, y + 1, z + 3, B.memorial, MEMORIAL.lighthouse);
    void r;
  },
  wreck(w, s, r, colAt) {
    const { x, z } = s;
    const y = s.beached ? colAt(x, z).h + 1 : colAt(x, z).h + 1;
    const alongX = r() < 0.5, L = 6, tilt = r() < 0.5 ? 1 : 0;
    for (let t = -L; t <= L; t++) {
      const half = Math.max(0, 2 - Math.floor(Math.abs(t) / 3));
      for (let o = -half; o <= half; o++) {
        const px = x + (alongX ? t : o), pz = z + (alongX ? o : t);
        const broken = r() < 0.18;
        if (!broken) w.set(px, y, pz, B.oldplanks);
        if (Math.abs(o) === half && !broken) { w.set(px, y + 1, pz, B.oldplanks); if (r() < 0.7) w.set(px, y + 2 - (o < 0 ? tilt : 0), pz, B.oldplanks); }
        else if (Math.abs(o) < half) for (let yy = y + 1; yy <= y + 3; yy++) if (w.get(px, yy, pz) !== B.water || yy > SEA) w.set(px, yy, pz, yy < SEA ? B.water : 0);
      }
    }
    for (let yy = y + 1; yy <= y + 6; yy++) if (r() < 0.85) w.set(x, yy, z, B.pinelog);   // what's left of the mast
    w.set(x + (alongX ? -4 : 0), y + 1, z + (alongX ? 0 : -4), B.chest);
    if (r() < 0.6) w.set(x + (alongX ? 3 : 0), y + 1, z + (alongX ? 0 : 3), B.barrel);
  },
  geode(w, s, r) {
    const { x, z, y } = s;
    const R = 4.6;
    for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) for (let dz = -5; dz <= 5; dz++) {
      const d = Math.hypot(dx, dy * 1.1, dz);
      if (d > R + 0.6) continue;
      const id = d > R - 0.4 ? B.geode : d > R - 1.3 ? (r() < 0.45 ? B.crystal : B.geode) : 0;
      w.set(x + dx, y + dy, z + dz, id);
    }
    w.set(x, y - 3, z, B.crystal);
  },
  grove(w, s, r, colAt) {
    for (let n = 0; n < 3; n++) {
      const mx = s.x - 4 + Math.floor(r() * 9), mz = s.z - 4 + Math.floor(r() * 9);
      const g = colAt(mx, mz).h;
      if (g <= SEA) continue;
      const h = 5 + Math.floor(r() * 4), rad = 2 + (r() < 0.5 ? 1 : 0);
      for (let yy = g + 1; yy <= g + h; yy++) w.set(mx, yy, mz, B.mushstem);
      for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
        if (Math.abs(dx) === rad && Math.abs(dz) === rad) continue;
        w.set(mx + dx, g + h + 1, mz + dz, B.mushcap);
        if (Math.abs(dx) === rad || Math.abs(dz) === rad) w.set(mx + dx, g + h, mz + dz, B.mushcap);
      }
    }
  },
  treasure(w, s) {
    w.set(s.x, s.y, s.z, B.chest);
  },
  cottage(w, s) { buildCottage(w, s); },
  // a museum: a stone hall with tall windows and a portico, glowgel lights in the ceiling, and a glass case for
  // every entry of the collection book (museumCases), the door to the south
  museum(w, s) {
    const { x, z, y } = s;
    groundUnder(w, x - 7, z - 6, x + 7, z + 7, y, B.path, 8);
    w.box(x - 6, y, z - 5, x + 6, y, z + 5, B.stonebrick);
    for (let dx = -5; dx <= 5; dx++) for (let dz = -4; dz <= 4; dz++) if ((dx + dz) % 2 === 0) w.set(x + dx, y, z + dz, B.sandstone);
    for (let dx = -6; dx <= 6; dx++) for (let dz = -5; dz <= 5; dz++) {
      const edge = Math.abs(dx) === 6 || Math.abs(dz) === 5, corner = Math.abs(dx) === 6 && Math.abs(dz) === 5;
      for (let yy = y + 1; yy <= y + 5; yy++) {
        if (!edge) { w.set(x + dx, yy, z + dz, 0); continue; }
        if (dz === 5 && dx === 0 && yy <= y + 2) continue;                        // the doorway
        const win = !corner && (yy === y + 2 || yy === y + 3) && (Math.abs(dz) === 5 ? Math.abs(dx) % 3 === 2 : Math.abs(dz) % 3 === 1);
        w.set(x + dx, yy, z + dz, corner ? B.sandstone : win ? B.glass : B.stonebrick);
      }
      w.set(x + dx, y + 6, z + dz, edge ? B.stonebrick : (Math.abs(dx) === 3 && Math.abs(dz) === 2) || (dx === 0 && dz === 0) ? B.glowgel : B.stoneslab);
      if (edge && (dx + dz) % 2 === 0) w.set(x + dx, y + 7, z + dz, B.stoneslab);
    }
    w.set(x, y + 1, z + 5, B.doorlo, 2); w.set(x, y + 2, z + 5, B.doorhi, 2);
    // the portico: steps, two columns and a roof over the door
    for (let dx = -2; dx <= 2; dx++) { w.set(x + dx, y, z + 6, B.stonebrick); w.set(x + dx, y, z + 7, B.stonebrick); w.set(x + dx, y + 4, z + 6, B.stoneslab); w.set(x + dx, y + 4, z + 7, B.stoneslab); }
    for (const dx of [-2, 2]) for (let yy = y + 1; yy <= y + 3; yy++) w.set(x + dx, yy, z + 7, B.sandstone);
    // (land 6: lights set in the portico's roof; its lanterns hung in the air under the slabs)
    if (w.v6) { w.set(x - 1, y + 4, z + 6, B.glowgel); w.set(x + 1, y + 4, z + 6, B.glowgel); }
    else { w.set(x - 1, y + 3, z + 6, B.lantern); w.set(x + 1, y + 3, z + 6, B.lantern); }
    for (const c of museumCases(s)) w.set(c.x, c.y, c.z, 123, 2);
  },
};

// Where a museum's glass cases are, and what each one is for (collect.js SETS: c.set, c.entry): along the back
// wall the fish and the flowers, round the walls the fossils and the shells, and two rows in the middle for bugs.
export function museumCases(s) {
  const { x, z, y } = s, spots = [];
  for (let dx = -5; dx <= 5; dx++) spots.push([dx, -4]);                                         // back wall: 11
  for (let dz = -3; dz <= 4; dz++) spots.push([-5, dz]); spots.push([-4, 4], [-3, 4]);         // west wall and by the door: 10
  for (const dz of [-1, 0]) for (const dx of [-3, -2, -1, 1, 2, 3]) spots.push([dx, dz]);       // the middle: 12
  for (let dz = -3; dz <= 3; dz++) spots.push([5, dz]);                                          // east wall: 7
  const order = ['fish', 'flowers', 'fossils', 'bugs', 'shells'];
  const out = [];
  let k = 0;
  for (const key of order) {
    const si = SETS.findIndex((st) => st.key === key);
    SETS[si].entries.forEach((_, ei) => { const [dx, dz] = spots[k++]; out.push({ x: x + dx, y: y + 1, z: z + dz, set: si, entry: ei }); });
  }
  return out;
}
