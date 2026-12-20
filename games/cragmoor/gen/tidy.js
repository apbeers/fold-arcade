// Stage 'tidy' (land 6, the last stage): what the stages before left with nothing to stand or hang on, inside
// the chunk being made, put right the way the game would (world.js hasSupport): a plant, torch, lantern, rail
// or piece of furniture over air (a cave or a builder cut away its ground) is taken away, a ladder with no wall
// behind it turns to face one that has, a lantern hung from a beam keeps hanging (the game leaves those be).
// And small bits left in the air (a cobweb in an empty room, a block a cave or a builder cut round, a stub of
// a trunk): a piece of at most SMALL blocks joined to nothing, edge to edge, is taken away.
// Only what the chunk itself holds is looked at (a torch on a wall in the next chunk is left as it is, a piece
// reaching the chunk's side may join something there), so every chunk is still made on its own. Older lands
// never run it: their chunks are exactly as they shipped.
import { B, BLOCKS, CHUNK, HEIGHT, SOLID, OPAQUE, DIRS, LEAVES } from '../defs.js';
import { decorKind } from '../furniture.js';
const LAYER = CHUNK * CHUNK;      // (gen/chunk.js LAYER: not imported, as this module may load before it)

export const TIDY_LAND = 6;
const SMALL = 48;
// what hangs on purpose (vines, roots, stalactites, cobwebs in a corner are joined to their rock like any block)
const HANGS = new Uint8Array(4096);
for (const k of ['vine', 'glowvine', 'roots', 'hangroots', 'stalactite', 'lilypad']) if (B[k]) HANGS[B[k]] = 1;
const N18 = [];
for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy || dz) && Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 2) N18.push([dx, dy, dz]);
const OFF = Int32Array.from(N18, ([dx, dy, dz]) => dx + dz * CHUNK + dy * LAYER);
const q = new Int32Array(SMALL + 1), mark = new Uint8Array(CHUNK * CHUNK * HEIGHT);
const NEEDS = new Uint8Array(4096);
for (const b of BLOCKS) if (b?.needsSupport && b.id !== B.doorlo && b.id !== B.doorhi) NEEDS[b.id] = 1;

export default {
  name: 'tidy',
  reads: [],
  chunk(ctx) {
    if (!((ctx.G?.v ?? 4) >= TIDY_LAND)) return;
    const { blocks, meta } = ctx;
    const at = (x, y, z) => (x < 0 || x > 15 || z < 0 || z > 15 || y < 0 || y >= HEIGHT ? -1 : blocks[x + z * CHUNK + y * LAYER]);
    const wallOk = (x, y, z, d) => { const n = at(x + DIRS[d][0], y, z + DIRS[d][1]); return n < 0 || !!OPAQUE[n]; };    // (beyond the chunk: left as it is)
    for (let i = LAYER; i < blocks.length - LAYER; i++) {
      const id = blocks[i];
      if (!NEEDS[id]) continue;
      const x = i & 15, z = (i >> 4) & 15, y = Math.floor(i / LAYER), m = meta[i], below = blocks[i - LAYER], above = blocks[i + LAYER];
      if (id === B.ladder) {
        if (wallOk(x, y, z, m & 3)) continue;
        // a ladder with no wall behind it: turned to one that has (it stays a way up)
        for (let d = 0; d < 4; d++) if (wallOk(x, y, z, d) && at(x + DIRS[d][0], y, z + DIRS[d][1]) >= 0) { meta[i] = (m & ~3) | d; break; }
        continue;
      }
      if ((id === B.torch && m) || ((id === B.lever || id === B.button) && (m & 7))) {
        if (!wallOk(x, y, z, id === B.torch ? m - 1 : (m & 7) - 1)) { blocks[i] = 0; meta[i] = 0; }
        continue;
      }
      if (id === B.decor || id === B.decorlit || id === B.decorsoft || id === B.painting || id === B.display) {
        const k = decorKind(id, m);
        const d = DIRS[((m & 3) + 2) % 4], behind = at(x + d[0], y, z + d[1]);
        const ok = k?.wall ? behind < 0 || !!SOLID[behind] : below > 0 && !!SOLID[below];
        if (!ok) { blocks[i] = 0; meta[i] = 0; }
        continue;
      }
      if (SOLID[below] && below !== B.cactus) continue;
      if ((id === B.cane || id === B.lilypad) && (below === B.water || below === B.cane)) continue;
      if ((id === B.lantern || id === B.bell) && SOLID[above]) continue;     // hung from a beam or a ceiling
      blocks[i] = 0; meta[i] = 0;
    }
    loose(blocks, meta);
  },
};

// Small pieces joined to nothing: from each thin block (air over or under it, held on two sides at most: the
// rest are inside the ground or a wall),
// a walk through what joins it, edge to edge, that stops as soon as it reaches the chunk's side, the bottom,
// water or lava, or more than SMALL blocks: those are joined to something (or may be). A piece that stops
// short of all of them is in the air, and goes.
const HARD = new Uint8Array(4096);
for (const b of BLOCKS) if (b && b.id > 0 && b.id !== B.water && b.id !== B.lava && b.id !== B.fire) HARD[b.id] = 1;
const WATER = B.water, LAVA = B.lava;
// Debris (a cobweb, a ruin's fallen thatch or slab, a leaf) at the chunk's side with nothing beside it this
// side: what it might be joined to is in the next chunk, made on its own, and a ruin's or a crown's holes are
// often just there; it goes, so no such bit is left hanging across a chunk's side.
const DEBRIS = new Uint8Array(4096);
for (const b of BLOCKS) if (b && (b.id === B.cobweb || b.id === B.thatch || b.id === B.stoneslab || b.id === B.plankslab || b.id === B.mossrubble || LEAVES.has(b.id))) DEBRIS[b.id] = 1;
function alone(blocks, i, x, z) {
  for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if ((!dx && !dy && !dz) || (dx && dy && dz)) continue;
    if (x + dx < 0 || x + dx > 15 || z + dz < 0 || z + dz > 15) continue;
    const b = blocks[i + dx + dz * CHUNK + dy * LAYER];
    if (HARD[b] || b === WATER || b === LAVA) return false;
  }
  return true;
}
function loose(blocks, meta) {
  mark.fill(0);                            // 1 seen, joined (or may be)
  for (let i = LAYER * 3; i < blocks.length - LAYER; i++) {
    const id = blocks[i];
    if (mark[i] || !HARD[id]) continue;
    // (a block held on three sides or more is in the ground or a wall: only thin bits are looked at)
    const up = HARD[blocks[i + LAYER]], dn = HARD[blocks[i - LAYER]];
    if (up && dn) continue;
    if (up + dn + HARD[blocks[i + 1]] + HARD[blocks[i - 1]] + HARD[blocks[i + CHUNK]] + HARD[blocks[i - CHUNK]] >= 3) continue;
    const x0 = i & 15, z0 = (i >> 4) & 15;
    if ((x0 === 0 || x0 === 15 || z0 === 0 || z0 === 15) && DEBRIS[id] && alone(blocks, i, x0, z0)) { blocks[i] = 0; meta[i] = 0; continue; }
    let n = 0, t = 0, joined = false, ok = true;
    q[n++] = i; mark[i] = 2;
    while (t < n) {
      const j = q[t++], x = j & 15, z = (j >> 4) & 15, y = Math.floor(j / LAYER);
      if (x === 0 || x === 15 || z === 0 || z === 15 || y <= 3 || y >= HEIGHT - 1) { joined = true; break; }
      if (!HANGS[blocks[j]]) ok = false;
      for (let o = 0; o < 18; o++) {
        const k = j + OFF[o], b = blocks[k];
        if (b === WATER || b === LAVA) { joined = true; break; }
        if (!HARD[b] || mark[k] === 2) continue;
        if (mark[k] === 1 || n >= SMALL) { joined = true; break; }
        mark[k] = 2; q[n++] = k;
      }
      if (joined) break;
    }
    for (let k = 0; k < n; k++) mark[q[k]] = 1;
    if (joined || ok) continue;
    for (let k = 0; k < n; k++) { blocks[q[k]] = 0; meta[q[k]] = 0; }
  }
}
