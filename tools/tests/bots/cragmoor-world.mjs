// Cragmoor checks, in plain Node: world generation, light and meshes, items and recipes.
// Shared helpers: tools/tests/lib/cragmoor.mjs. All Cragmoor bots: tools/tests/run.sh cragmoor
//
//   node tools/tests/bots/cragmoor-world.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { GROW_UP, MOBS, damageMob, packAnimals, unpackAnimals } from '../../../games/cragmoor/mobs.js';
import { generateChunk, column } from '../../../games/cragmoor/gen.js';
import { meshChunk, buildRegion, computeLight } from '../../../games/cragmoor/mesh.js';
import { B, I, BLOCKS, ITEMS, RECIPES, CHUNK, HEIGHT, SEA, toolId, TAGS, SOLID } from '../../../games/cragmoor/defs.js';
import { craft, countItem, recipeList, newBag, addItem } from '../../../games/cragmoor/inventory.js';
import { SEED, startGame, run, flatSpot } from '../lib/cragmoor.mjs';

// ---------------------------------------------------------------- world generation
{
  const a = generateChunk(SEED, 3, -2), b = generateChunk(SEED, 3, -2), c = generateChunk(SEED + 1, 3, -2);
  check('same seed, same chunk; another seed, another chunk', a.blocks.every((v, i) => v === b.blocks[i]) && a.blocks.some((v, i) => v !== c.blocks[i]));
  const counts = new Map();
  let caveAir = 0, t = performance.now();
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) {
    const ch = generateChunk(SEED, cx, cz);
    for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
      const h = column(SEED, cx * CHUNK + x, cz * CHUNK + z).h;
      for (let y = 1; y < HEIGHT; y++) {
        const v = ch.blocks[x + z * CHUNK + y * 256];
        counts.set(v, (counts.get(v) || 0) + 1);
        if (!v && y < h - 6) caveAir++;
      }
    }
  }
  const ms = (performance.now() - t) / 64;
  const n = (id) => counts.get(id) || 0;
  check('64 chunks generate quickly', ms < 25, `${ms.toFixed(1)} ms per chunk (column checks included)`);
  check('there are caves', caveAir > 20000, `${caveAir} open blocks underground`);
  check('coal, copper and iron in the rock', n(B.coalore) > 200 && n(B.copperore) > 100 && n(B.ironore) > 80, `coal ${n(B.coalore)}, copper ${n(B.copperore)}, iron ${n(B.ironore)}, sunstone ${n(B.sunore)}`);
  check('trees, plants, water and magma', n(B.ashlog) + n(B.pinelog) > 50 && n(B.tuft) > 50 && n(B.water) > 0 && n(B.magma) > 0,
    `logs ${n(B.ashlog) + n(B.pinelog)}, tufts ${n(B.tuft)}, water ${n(B.water)}, magma ${n(B.magma)}`);
}

// ---------------------------------------------------------------- light and meshes
{
  const chunks = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) chunks.push(generateChunk(SEED, dx, dz).blocks);
  const centre = chunks[4];
  // put a sealed room with a torch in the middle of the centre chunk, deep in the rock
  for (let y = 20; y < 26; y++) for (let z = 4; z < 12; z++) for (let x = 4; x < 12; x++) {
    const edge = y === 20 || y === 25 || z === 4 || z === 11 || x === 4 || x === 11;
    centre[x + z * 16 + y * 256] = edge ? B.stone : 0;
  }
  const rb = buildRegion(chunks);
  const L0 = computeLight(rb);
  const at = (x, y, z) => (x + 16) + (z + 16) * 48 + y * 48 * 48;
  check('sealed room is pitch dark', L0.sky[at(7, 22, 7)] === 0 && L0.blk[at(7, 22, 7)] === 0);
  check('open sky is full light', L0.sky[at(7, HEIGHT - 1, 7)] === 15);
  centre[6 + 6 * 16 + 21 * 256] = B.torch;
  const L1 = computeLight(buildRegion(chunks));
  check('a torch lights the room, fading with distance', L1.blk[at(6, 21, 6)] === 14 && L1.blk[at(7, 21, 6)] === 13 && L1.blk[at(10, 21, 6)] === 10,
    `at torch ${L1.blk[at(6, 21, 6)]}, 1 away ${L1.blk[at(7, 21, 6)]}, 4 away ${L1.blk[at(10, 21, 6)]}`);
  const t = performance.now();
  const m = meshChunk(chunks, new Uint8Array(256 * HEIGHT));
  const ms = performance.now() - t;
  const nan = [...m.solid.pos].some((v) => !Number.isFinite(v));
  check('chunk mesh builds with no NaN', !nan && m.solid.index.length > 1000, `${m.solid.index.length / 6} quads, ${m.water.index.length / 6} water quads, ${ms.toFixed(0)} ms`);
}

// ---------------------------------------------------------------- items
{
  const ids = new Set(ITEMS.filter(Boolean).map((it) => it.id));
  const bad = RECIPES.filter((r) => !ids.has(r.out) || r.ins.some(([w]) => (typeof w === 'number' ? !ids.has(w) : !TAGS[w])));
  check('every recipe uses real items', !bad.length, `${RECIPES.length} recipes`);
  // a start-to-iron crafting path
  const inv = newBag();
  addItem(inv, B.ashlog, 6); addItem(inv, B.rubble, 20); addItem(inv, B.ironore, 3); addItem(inv, I.coal, 6);
  const make = (out, at = []) => {
    const e = recipeList(inv, new Set(at)).find((x) => x.r.out === out && x.here && x.have);
    return !!e && craft(inv, e.r);
  };
  const path = [make(B.ashplanks), make(B.ashplanks), make(B.ashplanks), make(I.stick), make(B.workbench), make(toolId('pick', 1)),
    make(toolId('pick', 2), ['bench']), make(B.forge, ['bench']), make(I.iron, ['forge']), make(I.iron, ['forge'])];
  check('logs → planks → workbench → picks → forge → iron', path.every(Boolean) && countItem(inv, I.iron) === 2, path.map((x) => (x ? '✓' : '✗')).join(''));
}


done();
