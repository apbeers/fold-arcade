// Cragmoor's shipped lands, pinned place by place: a land never changes once worlds are made on it
// (games/cragmoor/docs/lands.md). For land 5 and land 6 (and each land after them, as it ships), every era's towns
// (burned and ruined ones too), the giant builds of a giants world at each scale, the deep realms of The
// Underhalls, the big and small places and the wonders near spawn: each place's chunks are made and hashed,
// and the hash of each world must be what it was when the land shipped. A change to what a shipped land
// makes is a new land (the next `v`), never an edit. (Land 1 to 4: cragmoor-biomes.mjs, cragmoor-eras.mjs,
// cragmoor-giants.mjs.)
//
//   node tools/tests/bots/cragmoor-landpins.mjs        LANDPINS_PRINT=1 prints the hashes (to pin a new land)

import { createHash } from 'node:crypto';
import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { CHUNK } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, cleanGen, genOf } from '../../../games/cragmoor/worldgen.js';
import { bigSite, smallSite, REGION } from '../../../games/cragmoor/sites.js';
import { giantRegion } from '../../../games/cragmoor/gen/giants.js';
import { realmAt, CELL } from '../../../games/cragmoor/gen/realms.js';
import { spawnPoint } from '../../../games/cragmoor/libraries.js';
import { ERA_KEYS } from '../../../games/cragmoor/eras/index.js';
import { builtinRecipe, recipeGen, repairRecipe } from '../../../games/cragmoor/recipe.js';

// A world on land v: one era's towns (as the sweep makes them), or a built-in recipe's ('giants-N': the
// default world with every kind of giant build at scale N)
function worldOf(key, v) {
  const m = /^giants-(\d)$/.exec(key);
  let G;
  if (ERA_KEYS.includes(key)) G = { ...landDefaults(v), eras: { [key]: 1 }, towns: 2, cities: 1.5, story: false };
  else G = recipeGen(m ? repairRecipe({ ...builtinRecipe('default'), name: 'Pins', giants: { amount: 3, scale: Number(m[1]) } }).recipe : builtinRecipe(key));
  return cleanGen({ ...G, v });
}
// The places near spawn: settlements and big places (regions within 3), giants, realms, small places and
// wonders' chunks, as chunk boxes [cx0, cz0, cx1, cz1, step]
function boxesOf(seed, G) {
  const [sx, , sz] = spawnPoint(seed), rx0 = Math.floor(sx / (REGION * CHUNK)), rz0 = Math.floor(sz / (REGION * CHUNK));
  const out = [], seen = new Set();
  const box = (x0, z0, x1, z1) => { const a = Math.floor(x0 / CHUNK), b = Math.floor(z0 / CHUNK), c = Math.floor(x1 / CHUNK), d = Math.floor(z1 / CHUNK); out.push([a, b, c, d, Math.max(1, Math.ceil(Math.max(c - a, d - b) / 6))]); };
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const s = bigSite(seed, rx0 + dx, rz0 + dz);
    if (!s || seen.has(s.key)) continue;
    seen.add(s.key);
    if (s.x0 != null) box(s.x0, s.z0, s.x1, s.z1); else box(s.x - 24, s.z - 24, s.x + 24, s.z + 24);
  }
  if (G.giants) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const g = giantRegion(seed, rx0 + dx, rz0 + dz, G); if (g && !seen.has(g.key || `${g.x},${g.z}`)) { seen.add(g.key || `${g.x},${g.z}`); box(g.x0, g.z0, g.x1, g.z1); } }
  if (G.v >= 5) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const r = realmAt(seed, Math.floor(sx / CELL) + dx, Math.floor(sz / CELL) + dz, G); if (r) box(r.x0, r.z0, r.x1, r.z1); }
  const cx0 = Math.floor(sx / CHUNK), cz0 = Math.floor(sz / CHUNK);
  for (let dz = -24; dz <= 24; dz += 2) for (let dx = -24; dx <= 24; dx += 2) if (smallSite(seed, cx0 + dx, cz0 + dz)) out.push([cx0 + dx, cz0 + dz, cx0 + dx, cz0 + dz, 1]);
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) out.push([cx0 + dx * 5, cz0 + dz * 5, cx0 + dx * 5, cz0 + dz * 5, 1]);
  return out;
}
function worldHash(key, v, seed = 9001) {
  const G = worldOf(key, v);
  setGen(seed, G);
  const h = createHash('sha256');
  h.update(JSON.stringify(genOf(seed)));
  let n = 0;
  for (const [a, b, c, d, st] of boxesOf(seed, genOf(seed))) for (let cx = a; cx <= c; cx += st) for (let cz = b; cz <= d; cz += st) {
    const ch = generateChunk(seed, cx, cz);
    h.update(Buffer.from(ch.blocks.buffer, ch.blocks.byteOffset, ch.blocks.byteLength)); h.update(Buffer.from(ch.meta.buffer, ch.meta.byteOffset, ch.meta.byteLength));
    n++;
  }
  return { hash: h.digest('hex').slice(0, 16), n };
}

const WORLDS = [...ERA_KEYS, 'default', 'deep', 'ages', 'giants-1', 'giants-3'];
// Taken as each land shipped. Land 5: before land 6 was added; land 6: as it shipped (the sweep's fixes), and
// on a second seed before land 7 was added ('6@5150': land 6 at seed 5150).
const PINS = {
  '6@5150': {"frontier":"cd2ba171a45c2b3a","medieval":"abcb0b506da15d52","norse":"4e4bad57bb8f5809","roman":"589d5f764d576666","egyptian":"266206963f5c3b25","samurai":"1d0ca50dd2d4d77d","aztec":"525bd1726a96eeb6","dynasty":"78a14b978d01856b","pirates":"264e57a8080901f7","default":"6e342f2dcba9b3e0","deep":"b35400df6fc2766a","ages":"c780b4af0720244c","giants-1":"e663310c08daf4c7","giants-3":"0fb34ccb2c352f2f"},
  6: {"frontier":"423e07e31cb947ca","medieval":"acdba5e3eefe9e87","norse":"398e6ef8697bd663","roman":"ddb9ced9a3f55794","egyptian":"796342f306f0b91c","samurai":"7cb32c97a8bd17c6","aztec":"608e5f3529dc98f4","dynasty":"a3eef873f1f5ae20","pirates":"9a8435c3c50912d6","default":"4f4bafee2907d59d","deep":"f06607919333e775","ages":"4f6a9bf0c5623caa","giants-1":"1468246f27c9a4b5","giants-3":"7ea0e287eb0effbe"},
  5: {"frontier":"4bda6d78507c06df","medieval":"fae7bf6d22cb113a","norse":"5662f9d2cc017d67","roman":"ee96b053566ce2c7","egyptian":"9b0c32a1892aceef","samurai":"af4ddfc244cc3494","aztec":"455e97c11c556c68","dynasty":"ea3756414e08eff0","pirates":"268d679f9a8bdffc","default":"7320af2a148f3591","deep":"68ec45b5e4d96e24","ages":"baa0567ee7457e6e","giants-1":"e27ef2f66a1d16b0","giants-3":"223694cd376bb649"},
};
for (const [land, pins] of Object.entries(PINS)) {
  const t0 = cpuMs(), now = {}, moved = [];
  const [v, seed = 9001] = land.split('@').map(Number);
  let chunks = 0;
  for (const k of WORLDS) { const r = worldHash(k, v, seed); now[k] = r.hash; chunks += r.n; if (pins[k] !== r.hash) moved.push(k); }
  if (process.env.LANDPINS_PRINT) console.log(`PINS ${land}`, JSON.stringify(now));
  check(`land ${land} makes every place exactly as it shipped: ${WORLDS.length} worlds, ${chunks} chunks (${((cpuMs() - t0) / 1000).toFixed(0)} s)`,
    Object.keys(pins).length === WORLDS.length && !moved.length, moved.length ? `moved: ${moved.join(' ')}` : Object.keys(pins).length ? 'as pinned' : 'not pinned');
}
done();
