// Cragmoor: the places the story needs, made by world generation from the seed alone (pure, like sites.js:
// it runs in the world worker too). sites.js plans and builds them with these:
//
//   - where you begin (spawnPoint: the same spot worlds.js puts a new player), and a cottage on the land a
//     few chunks from it (homeSite), where a story's first character lives (the Moor Chronicle's Old Wren)
//   - Great Libraries: a big ruined hall under a broken dome, in regions nothing else took and well away
//     from where you begin: reading rooms, a map room, rows of shelves with the rarest books, a librarian
//   - small libraries: some villages turn one house into a library (sites.js planVillage marks it; house()
//     calls libraryInside), with a librarian
//   - which book stands on a shelf (shelfKind: what sort of library a bookshelf is in; story.js picks the
//     book by its place)
//
// Shelves are the furniture pieces 'bookshelf' (furniture.js); signs and memorial stones are blocks 256 and
// 257 (defs.js MEMORIAL: which kind of place a stone stands at).

import { hash2 } from './noise.js';
import { CHUNK, SEA, B, DIRS, GLOW, BED0, MEMORIAL } from './defs.js';
import { KINDS } from './furniture.js';
import { column } from './gen.js';
import { col, flatEnough, placeName, groundUnder, bigSite, REGION, planSmallBase, bigSitesTouching } from './sites.js';
import { frame } from './landmarks.js';
import { onGenChange, genOf } from './worldgen.js';
import { realmAt, realmsOn, CELL } from './gen/realms.js';
import { ERA_PLACE_KINDS } from './eras/index.js';

const MEADOW = 0, FOREST = 1, TUNDRA = 3, HIGH = 4, LAKE = 6;
// A piece of furniture as [block, meta] facing world direction f (furniture.js: meta = kind << 2 | facing).
const piece = (key, f) => { const k = KINDS.find((q) => q.key === key); return [k.blockId, (k.index << 2) | f]; };
const local = (w, F) => ({ set(a, y, b, id, m = 0) { const [x, z] = F.R(a, b); w.set(x, y, z, id, m); }, get(a, y, b) { const [x, z] = F.R(a, b); return w.get(x, y, z); } });

// ---------------------------------------------------------------- where you begin
// A new world's first spot: searching out from the middle for low green land (worlds.js findSpawn).
const spawns = new Map();
onGenChange((seed) => { spawns.delete(seed); homes.delete(seed); });
export function spawnPoint(seed) {
  if (spawns.has(seed)) return spawns.get(seed);
  if (spawns.size > 8) spawns.clear();
  let at = [0.5, 90, 0.5];
  search: for (let r = 0; r < 4000; r += 16) {
    for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * 0.785) * r), z = Math.round(Math.sin(a * 0.785) * r);
      const c = column(seed, x, z);
      if (c.h > SEA + 1 && c.h < SEA + 30 && (c.biome === 0 || c.biome === 1)) { at = [x + 0.5, c.h + 1, z + 0.5]; break search; }
    }
  }
  spawns.set(seed, at);
  return at;
}

// ---------------------------------------------------------------- the cottage near where you begin
// The chunk of the cottage: on gentle land 4 to 9 chunks from where you begin, in a chunk no other place
// (old or new) uses, so no place that was there before moves. Always somewhere: past 12 chunks, the
// nearest land will do.
const homes = new Map();
export function homeChunk(seed) {
  if (homes.has(seed)) return homes.get(seed);
  if (homes.size > 8) homes.clear();
  const [sx, , sz] = spawnPoint(seed);
  const scx = Math.floor(sx / CHUNK), scz = Math.floor(sz / CHUNK);
  let best = null, loose = null;
  for (let r = 4; r <= 12 && !best; r++) {
    for (let i = 0; i < r * 8 && !best; i++) {
      // round the ring, starting from a way that depends on the seed
      const k = (i + Math.floor(hash2(seed + 371, 0, 0) * r * 8)) % (r * 8), side = Math.floor(k / (2 * r)), t = k % (2 * r) - r;
      const [dx, dz] = side === 0 ? [t, -r] : side === 1 ? [r, t] : side === 2 ? [-t, r] : [-r, -t];
      const cx = scx + dx, cz = scz + dz, x = cx * CHUNK + 8, z = cz * CHUNK + 8;
      if (hash2(seed + 43, cx, cz) < 0.03 || hash2(seed + 41, cx, cz) < 0.012 || hash2(seed + 21, cx, cz) < 0.05) continue;
      if (bigSitesTouching(seed, cx, cz, true).length) continue;
      const h = col(seed, x, z);
      if (h.h <= SEA + 1 || h.biome === LAKE) continue;
      if (!loose && r >= 4) loose = { cx, cz };
      if (r > 9 || ![MEADOW, FOREST, TUNDRA, HIGH].includes(h.biome) || !flatEnough(seed, x - 5, z - 5, x + 5, z + 5, 3)) continue;
      if (planSmallBase(seed, cx, cz)) continue;          // a place there already
      best = { cx, cz };
    }
  }
  const out = best || loose || { cx: scx + 6, cz: scz };
  homes.set(seed, out);
  return out;
}
// The cottage, as a small place (sites.js smallSite asks first), or null for any other chunk.
export function homeSite(seed, cx, cz, site) {
  const h = homeChunk(seed);
  if (h.cx !== cx || h.cz !== cz) return null;
  const [sx, , sz] = spawnPoint(seed);
  const x = cx * CHUNK + 8, z = cz * CHUNK + 8;
  // its door faces where you begin
  const d = Math.abs(sx - x) > Math.abs(sz - z) ? (sx > x ? 1 : 3) : (sz > z ? 2 : 0);
  return site('cottage', { r: 7, dir: d });
}

// A stone cottage with a thatched roof, a garden behind a fence and a bench by the door; inside a bed,
// shelves of books, a table and a stool, a lantern and a chest; a little telescope on a stand by the gate
// for watching the moon (a Moonkeeper lives here). Local frame: the door to the south (b +).
export function buildCottage(w, s) {
  const F = frame(s.x, s.z, s.dir), L = local(w, F), y = s.y;
  groundUnder(w, s.x - 7, s.z - 7, s.x + 7, s.z + 7, y, B.turf, 10);
  // the garden: a path to the door, flowers, a fence round it with a gate
  for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) {
    const edge = Math.abs(a) === 6 || Math.abs(b) === 6;
    if (edge) { if (b === 6 && a === 0) L.set(a, y + 1, b, B.gate, F.across ? 1 : 0); else L.set(a, y + 1, b, B.fence, 0); continue; }
    if (a === 0 && b > 2) { L.set(a, y, b, B.path); continue; }
    const v = hash2(s.cx * 7 + 3, a, b);
    if (Math.abs(a) <= 3 && Math.abs(b) <= 3) continue;
    if (v < 0.12) L.set(a, y + 1, b, B.redbloom); else if (v < 0.22) L.set(a, y + 1, b, B.goldbloom); else if (v < 0.27) L.set(a, y + 1, b, B.berrybush); else if (v < 0.5) L.set(a, y + 1, b, B.tuft);
  }
  // walls of mossy stone and timber, glass windows, a door to the south
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
    const edgeA = Math.abs(a) === 3, edgeB = Math.abs(b) === 3;
    L.set(a, y, b, edgeA || edgeB ? B.stonebrick : B.ashplanks);
    for (let yy = y + 1; yy <= y + 3; yy++) {
      if (!edgeA && !edgeB) { L.set(a, yy, b, 0); continue; }
      if (a === 0 && b === 3 && yy <= y + 2) continue;
      const corner = edgeA && edgeB, win = !corner && yy === y + 2 && (Math.abs(a) === 1 || Math.abs(b) === 1);
      L.set(a, yy, b, corner ? B.ashlog : win ? B.glass : yy === y + 1 && hash2(s.cz * 5 + 1, a * 3 + b, yy) < 0.4 ? B.mossrubble : B.stonebrick);
    }
  }
  L.set(0, y + 1, 3, B.doorlo, F.dir(2)); L.set(0, y + 2, 3, B.doorhi, F.dir(2));
  // a thatched roof, ridged east-west, with a chimney
  for (let i = 0; i <= 4; i++) {
    for (let a = -4; a <= 4; a++) { L.set(a, y + 4 + i, -4 + i, B.thatch); L.set(a, y + 4 + i, 4 - i, B.thatch); }
    for (const a of [-3, 3]) for (let b = -3 + i; b <= 3 - i; b++) L.set(a, y + 4 + i, b, B.stonebrick);
  }
  for (let yy = y + 4; yy <= y + 9; yy++) L.set(2, yy, -1, B.rubble);
  L.set(2, y + 10, -1, B.campfire);
  // inside
  L.set(-2, y + 1, -2, BED0 + 10);
  L.set(2, y + 1, -2, ...piece('bookshelf', F.dir(2)));
  L.set(1, y + 1, -2, ...piece('bookshelf', F.dir(2)));
  L.set(-2, y + 1, 1, ...piece('table', F.dir(1)));
  L.set(-1, y + 1, 1, ...piece('stool', F.dir(3)));
  L.set(2, y + 1, 1, B.chest);
  L.set(0, y + 1, -2, B.lantern);
  L.set(-2, y + 1, 0, ...piece('rug', F.dir(2)));
  // the bench by the door and the moon-watcher's telescope by the gate
  L.set(-2, y + 1, 4, ...piece('gardenbench', F.dir(2)));
  L.set(2, y + 1, 5, B.fence, 0); L.set(2, y + 2, 5, B.fence, 0); L.set(2, y + 3, 5, B.lantern);
  L.set(3, y + 1, 4, B.memorial, MEMORIAL.cottage);
}

// ---------------------------------------------------------------- Great Libraries
// In a region nothing else took (bigSite's last try), on land wide and gentle enough, and well away from where
// you begin: about one in three of those regions.
const GL = 12;                 // half its width
export function planGreatLibrary(seed, rx, rz) {
  if (hash2(seed + 361, rx, rz) >= 0.35) return null;
  const [sx, , sz] = spawnPoint(seed);
  for (let t = 0; t < 3; t++) {
    const span = REGION * CHUNK;
    const x = rx * span + 24 + Math.floor(hash2(seed + 362 + t * 3, rx, rz) * (span - 48));
    const z = rz * span + 24 + Math.floor(hash2(seed + 363 + t * 3, rx, rz) * (span - 48));
    if (Math.hypot(x - sx, z - sz) < 250) return null;
    const here = col(seed, x, z);
    if (here.h <= SEA + 1 || here.h > 96 || here.biome === LAKE) continue;
    if (!flatEnough(seed, x - GL, z - GL, x + GL, z + GL + 3, 6)) continue;
    const hs = [[x - GL, z - GL], [x + GL, z - GL], [x - GL, z + GL], [x + GL, z + GL], [x, z]].map(([a, b]) => col(seed, a, b).h).sort((a, b) => a - b);
    const y = hs[2];
    return {
      kind: 'greatlib', key: `greatlib:${rx},${rz}`, name: placeName(seed, 'greatlib', x, z), x, z, y, r: 14,
      x0: x - GL - 1, z0: z - GL - 1, x1: x + GL + 1, z1: z + GL + 5, seed2: Math.floor(hash2(seed + 364, rx, rz) * 1e9),
    };
  }
  return null;
}

// A domed hall of pale stone, ruined: walls with tall windows, the dome broken open in places and ivy in
// through the gaps. Inside: a lamp-stone pillar under the dome, rows of shelves, a reading room each side
// (tables, chairs, lamps), the map room in the north apse (where the librarian works), chests of rare
// things. The door is to the south, up a few steps; a memorial stone stands by it.
export function buildGreatLibrary(w, s) {
  const { x: X, z: Z, y } = s, hv = (x, z, k) => hash2(s.seed2 + k, x, z);
  if (!w.touches(s.x0, s.z0, s.x1, s.z1)) return;
  groundUnder(w, X - GL, Z - GL, X + GL, Z + GL + 3, y, B.stonebrick, 20);
  const D = 11, top = y + 6;                // the dome's radius, the walls' height
  for (let x = Math.max(X - GL, w.X0); x <= Math.min(X + GL, w.X0 + 15); x++) for (let z = Math.max(Z - GL, w.Z0); z <= Math.min(Z + GL, w.Z0 + 15); z++) {
    const dx = x - X, dz = z - Z, m = Math.max(Math.abs(dx), Math.abs(dz));
    w.set(x, y, z, (dx + dz) % 2 ? B.sandstone : B.stonebrick);
    if (m === GL) {
      // the outer wall: windows, the doorway, broken here and there
      for (let yy = y + 1; yy <= top; yy++) {
        if (dz === GL && Math.abs(dx) <= 1 && yy <= y + 3) { w.set(x, yy, z, 0); continue; }
        const win = (yy === y + 2 || yy === y + 3) && m === GL && (Math.abs(dx) === GL ? Math.abs(dz) % 4 === 2 : Math.abs(dx) % 4 === 2);
        const gone = yy > y + 3 && hv(x, z, yy) < 0.18;
        w.set(x, yy, z, gone ? 0 : win ? B.glass : hv(x, z, yy + 40) < 0.2 ? B.mossrubble : Math.abs(dx) === GL && Math.abs(dz) === GL ? B.sandstone : B.stonebrick);
      }
      if (hv(x, z, 3) < 0.5) w.set(x, top + 1, z, B.stoneslab);
      continue;
    }
    // inside: clear, then the dome over it (a shell, holed)
    for (let yy = y + 1; yy <= y + 18; yy++) w.set(x, yy, z, 0);
    const d = Math.hypot(dx, dz);
    if (m < GL && d >= D) { w.set(x, top, z, B.stoneslab, 1); continue; }      // a flat roof outside the dome
    const shell = top + Math.round(Math.sqrt(Math.max(0, D * D - d * d)) * 0.75);
    const hole = hv(x >> 1, z >> 1, 5) < 0.14 || d < 1.5;                            // the oculus, and the broken bits
    if (!hole) { w.set(x, shell, z, hv(x, z, 6) < 0.15 ? B.mossrubble : B.stonebrick); if (hv(x, z, 7) < 0.1) w.set(x, shell - 1, z, B.ashleaves); }
    else if (hv(x, z, 8) < 0.3 && d >= 1.5) w.set(x, y + 1, z, B.rubble);     // fallen stone under a hole
  }
  // the lamp-stone pillar in the middle, under the open sky
  for (let yy = y + 1; yy <= y + 3; yy++) w.set(X, yy, Z, yy === y + 3 ? B.glowcap : B.sandstone, yy === y + 3 ? GLOW.lamp : 0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) w.set(X + dx, y + 1, Z + dz, B.stoneslab);
  // rows of shelves north of the pillar, and along the walls
  const shelf = (x, yy, z, f) => { if (w.get(x, yy - 1, z) > 0) w.set(x, yy, z, ...piece('bookshelf', f)); };
  for (const dx of [-7, -4, 4, 7]) for (let dz = -9; dz <= -3; dz++) if (dz !== -6) shelf(X + dx, y + 1, Z + dz, dx < 0 ? 1 : 3);
  for (let dz = -10; dz <= 10; dz++) if (Math.abs(dz) > 1 && Math.abs(dz) % 4 !== 2) { shelf(X - GL + 1, y + 1, Z + dz, 1); shelf(X + GL - 1, y + 1, Z + dz, 3); }
  // the reading rooms: tables, chairs and lamps each side of the door
  for (const sd of [-1, 1]) {
    const cx = X + sd * 7;
    for (const dz of [5, 8]) {
      w.set(cx, y + 1, Z + dz, ...piece('table', 2));
      w.set(cx - 1, y + 1, Z + dz, ...piece('chair', 1)); w.set(cx + 1, y + 1, Z + dz, ...piece('chair', 3));
    }
    w.set(cx, y + 1, Z + 10, ...piece('lamp', 0));
    w.set(cx, y + 1, Z + 3, ...piece('lamp', 2));
  }
  // the map room in the north: a long table, the archivist's desk, chests
  for (let dx = -2; dx <= 2; dx++) w.set(X + dx, y + 1, Z - 10, ...piece('table', 2));
  w.set(X - 4, y + 1, Z - 11, B.chest); w.set(X + 4, y + 1, Z - 11, B.chest);
  w.set(X, y + 1, Z - 8, ...piece('lamp', 2));
  w.set(X - 2, y + 1, Z - 8, ...piece('stool', 0)); w.set(X + 2, y + 1, Z - 8, ...piece('stool', 0));
  // the steps up to the door, and the memorial stone beside it
  for (let dx = -2; dx <= 2; dx++) for (let k = 1; k <= 3; k++) { w.set(X + dx, y, Z + GL + k, B.stonebrick); for (let yy = y + 1; yy <= y + 4; yy++) w.set(X + dx, yy, Z + GL + k, 0); }
  w.set(X + 3, y + 1, Z + GL + 1, B.memorial, MEMORIAL.greatlib);
  for (const dx of [-2, 2]) { w.set(X + dx, y + 1, Z + GL + 1, B.fence); w.set(X + dx, y + 2, Z + GL + 1, B.lantern); }
}
export const greatLibraryClear = (s, x, z) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1;
// Where its librarian works: the map room.
export const greatLibrarianSpot = (s) => [s.x, s.y + 1, s.z - 9];

// ---------------------------------------------------------------- a village's library
// Inside a village house that is a library (p.library): shelves along the back wall, a lamp. house() has
// already put the bed and chest at the ends of the back wall.
export function libraryInside(w, p, side, facingIn) {
  for (const s2 of [-1, 0, 1]) { const [x, z] = side(2, s2); w.set(x, p.y + 1, z, ...piece('bookshelf', facingIn)); }
  const [tx, tz] = side(-1, -2); w.set(tx, p.y + 1, tz, ...piece('table', facingIn));
}

// ---------------------------------------------------------------- shelves
// What sort of library the bookshelf at (x, y, z) stands in, for which book it holds (story.js):
// 'library' (a village's), 'great', 'wizard', 'deep' (a buried city's hall of records), 'cottage', or null.
export function shelfKind(seed, x, y, z, smallSite) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const s = smallSite(seed, cx, cz);
  if (s?.kind === 'wizard' && Math.abs(x - s.x) <= 5 && Math.abs(z - s.z) <= 5 && y > s.y) return 'wizard';
  if (s?.kind === 'cottage' && Math.abs(x - s.x) <= 4 && Math.abs(z - s.z) <= 4) return 'cottage';
  for (const b of bigSitesTouching(seed, cx, cz, true)) {
    if (b.kind === 'greatlib' && greatLibraryClear(b, x, z)) return 'great';
    if (b.kind === 'city' && b.hall && x >= b.hall.x0 && x <= b.hall.x1 && z >= b.hall.z0 && z <= b.hall.z1) return 'deep';
    if (b.kind === 'village') {
      const h = b.houses.find((p) => p.library && x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
      if (h && Math.abs(y - h.y) < 5) return 'library';
    }
  }
  return null;
}


// ---------------------------------------------------------------- finding places for a story
// The nearest place of any of `kinds` to (x, z), up to `max` blocks away, or null. A kind is a place kind
// ('lighthouse'), a kind of village ('village:fishing'), or 'library' (a village with a library house).
// Big places are one a region; small ones one a chunk, searched ring by ring outward, so a near find
// stops early. Pure, from the seed: the host calls it once a story place is first needed (story.js).
export const BIG_KINDS = new Set(['village', 'mine', 'castle', 'city', 'caverns', 'greatlib', 'monastery', 'watchpost']);
const ERA_KINDS = new Set(ERA_PLACE_KINDS);
export function nearestPlace(seed, x, z, kinds, max = 1200, smallSite) {
  const want = (s) => kinds.some((k) => {
    if (k === 'library') return s.kind === 'village' && s.variant !== 'ruined' && s.variant !== 'burned' && s.houses.some((h) => h.library);
    if (k.startsWith('village:')) return s.kind === 'village' && s.variant === k.slice(8);
    if (k.startsWith('realm:')) return s.kind === 'realm' && s.variant === k.slice(6);
    return s.kind === k;
  });
  let best = null, bestD = max;
  const consider = (s) => {
    if (!s) return;
    // a land 4 settlement's own places (its era's: forum, longhouse, fort, ship, ...; eras/ story.places)
    // (and a deep realm's: its heart and the way down, land 5)
    if ((s.era || s.kind === 'realm') && s.spots) s.spots.forEach((sp, i) => {
      if (!kinds.includes(sp.kind)) return;
      const d = Math.hypot(sp.x - x, sp.z - z);
      if (d < bestD) { best = { kind: sp.kind, key: `${s.key}#${sp.kind}${i}`, name: sp.name, x: sp.x, y: sp.y, z: sp.z, r: sp.r, era: s.era, site: s.key, deep: sp.deep }; bestD = d; }
    });
    if (!want(s)) return;
    const d = Math.hypot(s.x - x, s.z - z); if (d < bestD) { best = s; bestD = d; }
  };
  const bigWanted = kinds.some((k) => k === 'library' || k.startsWith('village') || BIG_KINDS.has(k) || ERA_KINDS.has(k));
  const smallWanted = kinds.some((k) => k !== 'library' && !k.startsWith('village') && !k.startsWith('realm') && !BIG_KINDS.has(k));
  // land 5: the deep realms (gen/realms.js), a cell of 3 x 3 regions each
  const G = genOf(seed);
  if (realmsOn(G) && kinds.some((k) => k.startsWith('realm'))) {
    const R = Math.ceil(max / CELL) + 1, gx0 = Math.floor(x / CELL), gz0 = Math.floor(z / CELL);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) consider(realmAt(seed, gx0 + dx, gz0 + dz, G));
  }
  if (bigWanted) {
    const span = REGION * CHUNK, R = Math.ceil(max / span) + 1, rx0 = Math.floor(x / span), rz0 = Math.floor(z / span);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) consider(bigSite(seed, rx0 + dx, rz0 + dz));
  }
  if (smallWanted) {
    const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK), R = Math.ceil(max / CHUNK);
    for (let r = 0; r <= R; r++) {
      if ((r - 1) * CHUNK > bestD) break;                  // nothing nearer can be further out
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        consider(smallSite(seed, cx0 + dx, cz0 + dz));
      }
    }
  }
  return best;
}

void DIRS;
