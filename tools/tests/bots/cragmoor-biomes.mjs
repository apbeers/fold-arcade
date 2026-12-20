// Cragmoor's lands (games/cragmoor/worldgen.js, land2.js): worlds from before lands keep exactly the ground
// they had (land 1); new worlds get land 2's biomes, rivers and mountains, with settings that can thin
// out or turn off places, villages and the rest; a world keeps its land through saves and sharing.
//
//   node tools/tests/bots/cragmoor-biomes.mjs

import { createHash } from 'node:crypto';
import { check, done, timeInTurns } from '../lib/kit-stub.mjs';
import { generateChunk, column, setGen, genOf, landOf, chunkTints } from '../../../games/cragmoor/gen.js';
import { K, KINDS } from '../../../games/cragmoor/land2.js';
import { PRESETS, presetGen, cleanGen, DEFAULT_GEN } from '../../../games/cragmoor/worldgen.js';
import { recipeGen, builtinRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { bigSite, smallSite } from '../../../games/cragmoor/sites.js';
import { emberholdPlan } from '../../../games/cragmoor/emberhold.js';
import { realmAt } from '../../../games/cragmoor/gen/realms.js';
import { spawnPoint, homeChunk } from '../../../games/cragmoor/libraries.js';
import { vaultAt } from '../../../games/cragmoor/structures.js';
import { meshChunk } from '../../../games/cragmoor/mesh.js';
import { B, I, CHUNK, HEIGHT, SEA, RECIPES, WOODS, TINT, BLOCKS } from '../../../games/cragmoor/defs.js';
import { craft, recipeList, newBag, addItem, countItem } from '../../../games/cragmoor/inventory.js';
import { SEED, run } from '../lib/cragmoor.mjs';
import { startCopy, joinCopies } from '../lib/twocopies.mjs';
import { loadGame } from '../lib/kit-stub.mjs';

const hashOf = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(typeof p === 'string' ? p : Buffer.from(p.buffer, p.byteOffset, p.byteLength)); return h.digest('hex').slice(0, 16); };

// ---------------------------------------------------------------- land 1: exactly as before lands
// The hashes were taken from the generator before lands were added (the same chunks, places and spawns).
{
  const BEFORE = { '12345:0,0': 'a8627a42fcbfd313', '12345:3,-2': '19340e18e6f9f014', '12345:-40,17': '884e854d8ddf0585', '7:100,100': '123d0be0108ff19e',
    '99:-5,60': 'c23cb72b241834f1', '2024:30,-30': 'f842f859af8eeaa4', '12345:90,95': '243ffea77ff37832', '424242:-120,8': 'ec0471bdae911bf3' };
  const now = {};
  for (const key of Object.keys(BEFORE)) {
    const [s, c] = key.split(':'), [cx, cz] = c.split(',').map(Number);
    const ch = generateChunk(+s, cx, cz, 1);
    now[key] = hashOf(ch.blocks, ch.meta);
  }
  const changed = Object.keys(BEFORE).filter((k) => now[k] !== BEFORE[k]);
  check('land 1 chunks are byte for byte what they were before lands', !changed.length, changed.join(' '));
  setGen(12345, 1);
  let cs = '';
  for (let x = -300; x < 300; x += 37) for (let z = -300; z < 300; z += 41) { const c = column(12345, x, z); cs += c.h + ',' + c.biome + ';'; }
  check('land 1 heights and biomes are as before', createHash('sha256').update(cs).digest('hex').slice(0, 16) === '452b5b95d220c277');
  const h = createHash('sha256');
  for (const seed of [12345, 99]) {
    setGen(seed, 1);
    h.update(JSON.stringify(emberholdPlan(seed)));
    h.update(JSON.stringify(spawnPoint(seed)));
    for (let rx = -3; rx <= 3; rx++) for (let rz = -3; rz <= 3; rz++) h.update(JSON.stringify(bigSite(seed, rx, rz)) || 'null');
    for (let cx = -20; cx <= 20; cx += 1) for (let cz = -20; cz <= 20; cz += 3) h.update(JSON.stringify(smallSite(seed, cx, cz)) || 'null');
  }
  check('land 1 places, Emberhold and spawns are where they were', h.digest('hex').slice(0, 16) === '6bcfbc68e1e70fb6');
  check('a world with no land setting is land 1; 2 is land 2\'s defaults', (setGen(5, null), landOf(5) === 1 && genOf(5) === null) && (setGen(5, 2), landOf(5) === 2 && genOf(5).trees === 1));
}

// ---------------------------------------------------------------- land 2: exactly as it first shipped
// Land 2 worlds are built fresh from the seed wherever they haven't been edited, so their ground, places
// and colours must never change (a change is a new land version: AGENTS.md, Lands). Hashes taken from
// land 2 as it first shipped, for the default settings, presets and settings changed by hand.
{
  // (land 2 worlds keep v: 2 in their settings; the presets' numbers are the same for both lands)
  const two = (g) => ({ ...g, v: 2 });
  const GENS = { d: 2, i: two(presetGen('islands')), m: two(presetGen('mountains')), c: two(presetGen('compact')), w: two(cleanGen({ ...DEFAULT_GEN, rivers: 1.7, lakes: 2.5, trees: 1.6, caves: 0.4, biomes: { jungle: 0, taiga: 2.5, reef: 3 } })) };
  const BEFORE = { 'd:12345:0,0': '0e23a02e5009f078', 'd:12345:3,-2': '00d0f6cd4bbd6048', 'd:12345:-40,17': 'ca7a015fb609a983', 'd:12345:5,5': '7064b3d4120ca715',
    'd:777:62,-21': '165adee80dc41798', 'd:99:-5,60': '248a3204565b43bf', 'd:31337:300,-200': '0a6a00c9d693f75c', 'd:4242:-11,-27': '2e345bd7238009c0',
    'i:5150:2,3': '046b5be8a1648764', 'i:5150:-30,44': '8993a498bcc311e7', 'm:2024:30,-30': '44444c852edd0201', 'm:2024:-7,9': '6ccb9d0a2fb5448a',
    'c:424242:-120,8': 'cc0e66ae5effd726', 'c:424242:4,4': '9f6bad260aca5584', 'w:808:10,-10': '301d1aa326b87fb5', 'w:808:-60,25': '2f4c7848b55147ef' };
  const changed = Object.keys(BEFORE).filter((key) => {
    const [g, s, c] = key.split(':'), [cx, cz] = c.split(',').map(Number), ch = generateChunk(+s, cx, cz, GENS[g]);
    return hashOf(ch.blocks, ch.meta) !== BEFORE[key];
  });
  check('land 2 chunks are byte for byte what they were when it shipped', !changed.length, changed.join(' '));
  const h = createHash('sha256');
  for (const [g, seed] of [['d', 12345], ['d', 99], ['i', 5150], ['w', 808]]) {
    setGen(seed, GENS[g]);
    for (let x = -2000; x < 2000; x += 53) for (let z = -2000; z < 2000; z += 59) { const c = column(seed, x, z); h.update(`${c.h},${c.kind},${c.wl};`); }
    h.update(JSON.stringify(emberholdPlan(seed))); h.update(JSON.stringify(spawnPoint(seed))); h.update(JSON.stringify(homeChunk(seed)));
    for (let rx = -3; rx <= 3; rx++) for (let rz = -3; rz <= 3; rz++) h.update(JSON.stringify(bigSite(seed, rx, rz)) || 'null');
    for (let cx = -20; cx <= 20; cx += 1) for (let cz = -20; cz <= 20; cz += 3) h.update(JSON.stringify(smallSite(seed, cx, cz)) || 'null');
    for (const [cx, cz] of [[0, 0], [7, -3], [-12, 20]]) h.update(chunkTints(seed, cx, cz));
  }
  check('land 2 heights, biomes, places, spawns and colours are as it shipped', h.digest('hex').slice(0, 16) === '0f84b11ecb8bc7c2');
}

// ---------------------------------------------------------------- land 2: every biome, rivers to the sea
const SEAS = new Set([K.SEA, K.DEEP, K.REEF]);
{
  const want = KINDS.map((k, i) => i).filter((i) => (i >= 7 && i < K.SALT) || i === 0 || i === 1 || i === 5);   // the families land 2 still uses, and every kind it added (land 3's: cragmoor-geology.mjs)
  const missing = [];
  for (const seed of [12345, 99, 2024]) {
    setGen(seed, 2);
    const seen = new Set();
    for (let x = -4000; x <= 4000; x += 32) for (let z = -4000; z <= 4000; z += 32) seen.add(column(seed, x, z).kind);
    const miss = want.filter((k) => !seen.has(k));
    if (miss.length) missing.push(`${seed}: ${miss.map((k) => KINDS[k].name).join(', ')}`);
  }
  check('every biome appears within 4,000 blocks, on each of three seeds', !missing.length, missing.join('; '));
  // rivers: from river water anywhere, follow the water: most of it reaches the sea, some from far inland
  let rivers = 0, reach = 0, long = 0;
  for (const seed of [12345, 99]) {
    setGen(seed, 2);
    const starts = [];
    for (let x = -2000; x <= 2000 && starts.length < 16; x += 101) for (let z = -2000; z <= 2000 && starts.length < 16; z += 97) if (column(seed, x, z).kind === K.RIVER) starts.push([x, z]);
    for (const [sx, sz] of starts) {
      rivers++;
      const seen = new Set([sx + ',' + sz]), stack = [[sx, sz]];
      let n = 0, found = false;
      while (stack.length && n < 300000) {
        const [x, z] = stack.pop(); n++;
        if (SEAS.has(column(seed, x, z).kind)) { found = true; break; }
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const X = x + dx, Z = z + dz, k = X + ',' + Z;
          if (seen.has(k)) continue;
          seen.add(k);
          const c = column(seed, X, Z);
          if (c.kind === K.RIVER || c.h < c.wl) stack.push([X, Z]);
        }
      }
      if (found) reach++;
      if (found && n > 1000) long++;
    }
  }
  check('rivers wind through the land to the sea', rivers >= 24 && reach >= rivers * 0.6 && long >= 3, `${reach} of ${rivers} reach the sea, ${long} of them from far along the river`);
  // mountains: high peaks, kept inside the world
  setGen(SEED, 2);
  let top = 0, low = 999;
  for (let x = -3000; x <= 3000; x += 24) for (let z = -3000; z <= 3000; z += 24) { const c = column(SEED, x, z); top = Math.max(top, c.h); low = Math.min(low, c.h); }
  check('mountain ranges rise high, and stay inside the world', top > SEA + 50 && top <= HEIGHT - 10 && low >= 1, `${low}..${top}`);
  // the ground: the new blocks show up where their biomes are
  const counts = new Map();
  const spot = (kind) => { for (let r = 0; r < 4000; r += 16) for (let a = 0; a < 24; a++) { const x = Math.round(Math.cos(a / 3.8) * r), z = Math.round(Math.sin(a / 3.8) * r); if (column(SEED, x, z).kind === kind && column(SEED, x + 24, z).kind === kind && column(SEED, x, z + 24).kind === kind) return [x, z]; } return null; };
  for (const kind of [K.BIRCH, K.GLOAM, K.CHERRY, K.JUNGLE, K.SAVANNA, K.BADLANDS, K.SWAMP, K.MOOR, K.REEF, K.GLACIER, K.MANGROVE]) {
    const at = spot(kind);
    if (!at) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = generateChunk(SEED, Math.floor(at[0] / CHUNK) + dx, Math.floor(at[1] / CHUNK) + dz);
      for (const v of ch.blocks) if (v >= 258) counts.set(v, (counts.get(v) || 0) + 1);
    }
  }
  const n = (id) => counts.get(id) || 0;
  const woods = WOODS.filter((w) => n(w.log) > 0 && n(w.leaves) > 0).map((w) => w.key);
  check('the new woods grow in their biomes', woods.length === WOODS.length, woods.join(' '));
  const ground = ['redsand', 'bandclay', 'granite', 'mud', 'moss', 'heather', 'lilypad', 'vine', 'coral', 'tallgrass', 'packedice'].filter((k) => !n(B[k]));
  check('red sand, banded clay, granite, mud, moss, heather, lily pads, vines, coral, tall grass and ice are in the land', !ground.length, `missing: ${ground.join(' ')}`);
  // biome colours: a chunk's grass and water take its land's tint
  const j = spot(K.JUNGLE), s = spot(K.SWAMP);
  const tj = chunkTints(SEED, Math.floor(j[0] / CHUNK), Math.floor(j[1] / CHUNK)), ts = chunkTints(SEED, Math.floor(s[0] / CHUNK), Math.floor(s[1] / CHUNK));
  check('jungle grass is greener than swamp grass, swamp water murkier', tj[1] > ts[1] && ts[8] < 128, `jungle g ${tj[1]}, swamp g ${ts[1]}, swamp water b ${ts[8]}`);
  check('land 1 chunks take no tints', (setGen(77, 1), chunkTints(77, 0, 0) === null));
  // the mesher carries them: grass in a land 2 chunk is tinted, everything else as painted
  setGen(SEED, 2);
  const cx = Math.floor(j[0] / CHUNK), cz = Math.floor(j[1] / CHUNK);
  const nine = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) nine.push(generateChunk(SEED, cx + dx, cz + dz).blocks);
  const mid = generateChunk(SEED, cx, cz);
  const m = meshChunk(nine, mid.meta, tj), m1 = meshChunk(nine, mid.meta, null);
  check('meshes carry biome colours (and none without them)', m.solid.tint.length === m.solid.pos.length && m.solid.tint.some((v) => v !== 128) && m1.solid.tint.every((v) => v === 128));
}

// ---------------------------------------------------------------- places in the lands
{
  setGen(SEED, 2);
  const WET = new Set([K.SEA, K.DEEP, K.REEF, K.SWAMP, K.RIVER, K.LAKE, K.MANGROVE]);
  let villages = 0, wet = 0, dry = 0;
  const kinds = new Map();
  for (let rx = -8; rx <= 8; rx++) for (let rz = -8; rz <= 8; rz++) {
    const s = bigSite(SEED, rx, rz);
    if (s?.kind !== 'village') continue;
    villages++;
    const c = column(SEED, Math.floor(s.x), Math.floor(s.z));
    if (WET.has(c.kind) && s.variant !== 'fishing') wet++;
    if (c.kind === K.DUNES || c.kind === K.BADLANDS) dry++;
    kinds.set(s.variant, (kinds.get(s.variant) || 0) + 1);
  }
  check('land 2 has villages, none of them in the sea or a swamp', villages >= 10 && !wet, `${villages} villages (${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}), ${wet} in water`);
  check('Emberhold and the spawn are found in land 2', !!emberholdPlan(SEED) && Array.isArray(spawnPoint(SEED)));
}

// ---------------------------------------------------------------- land 3: exactly as it shipped
// New worlds are land 4 and up now (gen/, eras/); land 3 worlds are still built fresh from the seed, so their ground
// and places must never change. Hashes taken from land 3 as it shipped (before land 4), for the default
// settings, presets and recipes on land 3.
{
  const three = (g) => ({ ...g, v: 3 });
  const GENS = { d: 3, b: three(presetGen('bustling')), w: three(presetGen('wild')), l: three(recipeGen(builtinRecipe('lantern'))), f: three(recipeGen(builtinRecipe('frozen'))) };
  const BEFORE = { 'd:12345:-21,26': 'f2224b47af416391', 'd:12345:-22,27': 'aa5ee079f528d832', 'd:12345:-12,20': '2430ee06e7f2b10a', 'd:12345:3,4': '3b57790df8bce21d',
    'd:99:-27,-27': 'a4d01a0ad7bad785', 'd:99:-26,2': 'f1c9a70a082f7095', 'd:99:-5,35': '59af70e7945a1e14', 'd:12345:-27,5': '4b115e2a4efb1688', 'd:12345:0,0': '2ef9e4c781197b4c',
    'd:12345:3,-2': '9fea0ce5bb7a1eb7', 'd:12345:-40,17': '50e95388857687e6', 'd:99:-5,60': 'f4a92bee558d47f9', 'd:2024:30,-30': 'ab46812a692f4832', 'd:4242:-11,-27': '9f0c2495f68d6922',
    'd:777:62,-21': '178524aacaea8c7d', 'b:31337:12,-9': 'b7a7161197bc861a', 'b:31337:-3,4': '153a5fd8d2bc7933', 'w:808:10,-10': '1304ae1ce96d3d38', 'l:4242:2,2': 'f86e133a706bd936',
    'l:4242:-20,8': '4c0a1a46b178b45f', 'f:5150:7,-7': '7524d58842b1f16b' };
  const changed = Object.keys(BEFORE).filter((key) => {
    const [g, s, c] = key.split(':'), [cx, cz] = c.split(',').map(Number), ch = generateChunk(+s, cx, cz, GENS[g]);
    return hashOf(ch.blocks, ch.meta) !== BEFORE[key];
  });
  check('land 3 chunks are byte for byte what they were when it shipped', !changed.length, changed.join(' '));
  const h = createHash('sha256');
  for (const [seed, g] of [[12345, 3], [99, 3], [31337, GENS.b], [4242, GENS.l]]) {
    setGen(seed, g);
    h.update(JSON.stringify(emberholdPlan(seed)));
    h.update(JSON.stringify(spawnPoint(seed)));
    for (let rx = -4; rx <= 4; rx++) for (let rz = -4; rz <= 4; rz++) h.update(JSON.stringify(bigSite(seed, rx, rz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
    for (let cx = -24; cx <= 24; cx += 1) for (let cz = -24; cz <= 24; cz += 3) h.update(JSON.stringify(smallSite(seed, cx, cz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
  }
  check('land 3 places, Emberhold and spawns are where they were', h.digest('hex').slice(0, 16) === '575b6a4bed922ee7');
}

// ---------------------------------------------------------------- land 4: exactly as it shipped
// New worlds are land 5 now (the deep realms, gen/realms.js); land 4 worlds are built fresh from the seed too, so
// theirs must never change either. Hashes taken from land 4 as it shipped (before land 5): the default recipe,
// Bustling, Crossroads of Ages, Norse Fjords and Wild on land 4, round their towns and cities too.
{
  const four = (g) => ({ ...g, v: 4 });
  const GENS = { d: four(recipeGen(DEFAULT_RECIPE)), b: four(presetGen('bustling')), a: four(recipeGen(builtinRecipe('ages'))), n: four(recipeGen(builtinRecipe('norse'))), w: four(presetGen('wild')) };
  check('a land 4 world\'s settings carry nothing of land 5\'s', !Object.keys(cleanGen(GENS.d)).some((k) => k.startsWith('realm')), JSON.stringify(cleanGen(GENS.d)));
  const BEFORE = { 'd:12345:-21,26': 'acf0a14537ca8d40', 'd:12345:0,0': '2ef9e4c781197b4c', 'd:12345:3,4': '3b57790df8bce21d', 'd:99:-5,35': '59af70e7945a1e14',
    'd:99:-26,2': 'f1c9a70a082f7095', 'd:2024:30,-30': 'ab46812a692f4832', 'd:777:62,-21': '178524aacaea8c7d', 'b:31337:12,-9': 'b7a7161197bc861a',
    'b:31337:-3,4': '153a5fd8d2bc7933', 'b:31337:40,40': '5c15da689f8b0c90', 'a:4242:2,2': 'f86e133a706bd936', 'a:4242:-20,8': 'f7467708f9685753',
    'a:4242:9,9': 'f1f18ffacb5156d9', 'n:5150:7,-7': 'db7bafd1f3626d8d', 'n:5150:-30,12': '141412e0bdcc4ebf', 'w:808:10,-10': '1304ae1ce96d3d38',
    'd:12345:-1,-1': 'b7e79c7b0a08bdad', 'd:12345:20,1': 'c5de72e2e6f1ab26', 'd:4040:-8,3': 'c6718cb6b9e5dc96', 'a:8:16,-16': 'd3be13c26a09b38e',
    'b:31337:-44,-20': 'f144f4dc476579bd', 'b:31337:-42,-21': '9f5edbed5441b623', 'b:31337:-43,2': 'fe5e3e442bcb5509', 'b:31337:-41,1': '6627f3d2fa61bcc9',
    'b:31337:-27,35': '67ae798c0d7adf3b', 'b:31337:-25,34': '9b9b643b5db64a16', 'a:4242:-45,-12': '71bae31175aab8f1', 'a:4242:-43,-13': '0bbd3b347f4ffd01',
    'a:4242:-46,3': 'dd3d3c4299419bad', 'a:4242:-44,2': '9ad42efb8d41628f', 'a:4242:-45,18': 'c4e0c23f1654036f', 'a:4242:-43,17': '9deced26759c5338' };
  const changed = Object.keys(BEFORE).filter((key) => {
    const [g, s, c] = key.split(':'), [cx, cz] = c.split(',').map(Number);
    setGen(+s, GENS[g]);
    const ch = generateChunk(+s, cx, cz, GENS[g]);
    return hashOf(ch.blocks, ch.meta) !== BEFORE[key];
  });
  check('land 4 chunks are byte for byte what they were when it shipped (towns and cities too)', !changed.length, changed.join(' '));
  const h = createHash('sha256');
  for (const [seed, g] of [[12345, GENS.d], [99, GENS.d], [31337, GENS.b], [4242, GENS.a]]) {
    setGen(seed, g);
    h.update(JSON.stringify(emberholdPlan(seed)));
    h.update(JSON.stringify(spawnPoint(seed)));
    for (let rx = -4; rx <= 4; rx++) for (let rz = -4; rz <= 4; rz++) h.update(JSON.stringify(bigSite(seed, rx, rz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
    for (let cx = -24; cx <= 24; cx += 1) for (let cz = -24; cz <= 24; cz += 3) h.update(JSON.stringify(smallSite(seed, cx, cz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
  }
  check('land 4 places, Emberhold and spawns are where they were', h.digest('hex').slice(0, 16) === 'd2b3bbacc1a67ae4');
}

// ---------------------------------------------------------------- land 5: exactly as it ships
// Land 5 (land 4 with the deep realms, gen/realms.js, and the bug sweep's fixed builders, eras/common.js
// FIXED_LAND) is what new worlds are made of; once worlds are made on it, its chunks and places must never change.
// Hashes taken as it first shipped: the default recipe, the deep recipe and Crossroads of Ages, round towns, realm
// hearts, side caverns and ways down. A change to land 5's output is a new land (land 6), never an edit.
{
  // (the recipes' land settings as land 5 made them: new worlds are land 6 now)
  const GENS = { d: cleanGen({ ...recipeGen(DEFAULT_RECIPE), v: 5 }), p: cleanGen({ ...recipeGen(builtinRecipe('deep')), v: 5 }), a: cleanGen({ ...recipeGen(builtinRecipe('ages')), v: 5 }) };
  check('the default, deep and Ages recipes make land 5 worlds (as land 5)', Object.values(GENS).every((g) => g.v === 5), JSON.stringify(Object.values(GENS).map((g) => g.v)));
  const SHIPPED = {
    'd:12345:0,0': '2ef9e4c781197b4c', 'd:12345:3,4': '3b57790df8bce21d', 'd:99:-5,35': '76936ea379ab8ab7', 'a:4242:2,2': 'f86e133a706bd936',
    'a:4242:-20,8': 'f7467708f9685753', 'd:12345:-12,13': '9a950e0af9ab91b3', 'd:12345:-10,12': '398634f10a9a6e2e', 'd:12345:-18,13': '5d8d441a92bdc2f1',
    'd:12345:13,33': '2a102a68304f829f', 'd:12345:15,32': 'a623cfe46d55b2f0', 'd:12345:18,33': 'b912a8cedb5c6e33', 'p:9001:-11,-10': '5f6bc64e51ad8789',
    'p:9001:-9,-11': '06ef795e6d71b926', 'p:9001:-11,-3': '23141b86be93b049', 'p:9001:-10,13': '6de59266eab68c69', 'p:9001:-8,12': '6caf8ff7aa14b2dc',
    'p:777:11,14': 'edd28d81fefc2291', 'p:777:13,13': '05204b142baf8710', 'p:777:20,14': '25eaba02406bea86', 'p:777:-10,-11': '5ea5f154641efdfa',
    'p:777:-8,-12': '0d6597716f3f606d' };
  const changed = Object.keys(SHIPPED).filter((key) => {
    const [g, s, c] = key.split(':'), [cx, cz] = c.split(',').map(Number);
    setGen(+s, GENS[g]);
    const ch = generateChunk(+s, cx, cz, GENS[g]);
    return hashOf(ch.blocks, ch.meta) !== SHIPPED[key];
  });
  check('land 5 chunks are byte for byte what they were when it shipped (deep realms too)', !changed.length, changed.join(' '));
  const h = createHash('sha256');
  for (const [seed, g] of [[12345, GENS.d], [9001, GENS.p], [4242, GENS.a]]) {
    setGen(seed, g);
    h.update(JSON.stringify(emberholdPlan(seed))); h.update(JSON.stringify(spawnPoint(seed)));
    for (let rx = -4; rx <= 4; rx++) for (let rz = -4; rz <= 4; rz++) h.update(JSON.stringify(bigSite(seed, rx, rz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
    for (let cx = -24; cx <= 24; cx += 1) for (let cz = -24; cz <= 24; cz += 3) h.update(JSON.stringify(smallSite(seed, cx, cz), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
    for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) h.update(JSON.stringify(realmAt(seed, gx, gz, g), (k, v) => (v instanceof Map ? [...v] : v)) || 'null');
  }
  check('land 5 places, deep realms, Emberhold and spawns are where they were', h.digest('hex').slice(0, 16) === '5a251788b7dfb198');
}

// ---------------------------------------------------------------- settings and presets
{
  const seed = 4040;
  for (const p of PRESETS) {
    const g = presetGen(p.key);
    let ok = true;
    try { for (const [cx, cz] of [[0, 0], [5, -3], [-20, 12]]) { const ch = generateChunk(seed, cx, cz, g); ok &&= ch.blocks.length === CHUNK * CHUNK * HEIGHT && ch.blocks.some((v) => v === B.stone); } } catch (e) { ok = false; console.log(e); }
    check(`the ${p.name} land generates`, ok);
  }
  check('the default settings are land 2 as designed', JSON.stringify(presetGen('default')) === JSON.stringify(cleanGen(DEFAULT_GEN)));
  // Empty: no places, villages, ruins or Emberhold at all
  setGen(seed, presetGen('empty'));
  let places = 0, structs = 0;
  for (let rx = -8; rx <= 8; rx++) for (let rz = -8; rz <= 8; rz++) if (bigSite(seed, rx, rz)) places++;
  for (let cx = -60; cx <= 60; cx += 1) for (let cz = -60; cz <= 60; cz += 2) { if (smallSite(seed, cx, cz)) places++; if (vaultAt(seed, cx, cz)) structs++; }
  check('an Empty world has no places, villages or sunken vaults', places === 0 && structs === 0, `${places} places, ${structs} vaults`);
  check('…and no Emberhold', emberholdPlan(seed) === null);
  // Wild: no villages, but the other places stay
  setGen(seed, presetGen('wild'));
  let vil = 0, other = 0;
  for (let rx = -8; rx <= 8; rx++) for (let rz = -8; rz <= 8; rz++) { const s = bigSite(seed, rx, rz); if (s?.kind === 'village') vil++; else if (s) other++; }
  check('a Wild world has no villages, other places still', vil === 0 && other > 0, `${vil} villages, ${other} other`);
  // Bustling has more villages than the default
  const countVillages = (g) => { setGen(seed, g); let n = 0; for (let rx = -8; rx <= 8; rx++) for (let rz = -8; rz <= 8; rz++) if (bigSite(seed, rx, rz)?.kind === 'village') n++; return n; };
  const def = countVillages(presetGen('default')), bus = countVillages(presetGen('bustling'));
  check('a Bustling world has more villages than the default', bus > def, `${def} → ${bus}`);
  // Islands have more sea, Mountains more height
  const share = (g, f) => { setGen(seed, g); let n = 0, t = 0; for (let x = -3000; x <= 3000; x += 40) for (let z = -3000; z <= 3000; z += 40) { t++; if (f(column(seed, x, z))) n++; } return n / t; };
  const sea = (c) => c.h < SEA - 1, high = (c) => c.h > SEA + 40;
  check('Islands have more sea than the default', share(presetGen('islands'), sea) > share(presetGen('default'), sea) + 0.1);
  check('Mountains have more high ground than the default', share(presetGen('mountains'), high) > share(presetGen('default'), high) * 1.5);
  // a biome turned off isn't there
  const noJungle = cleanGen({ ...DEFAULT_GEN, biomes: { jungle: 0, badlands: 0 } });
  setGen(seed, noJungle);
  let found = 0;
  for (let x = -4000; x <= 4000; x += 40) for (let z = -4000; z <= 4000; z += 40) { const k = column(seed, x, z).kind; if (k === K.JUNGLE || k === K.BADLANDS) found++; }
  check('a biome turned off doesn\'t appear', found === 0);
  // with the story on, its places are kept even with places turned down
  setGen(seed, cleanGen({ ...DEFAULT_GEN, places: 0, villages: 0, story: true }));
  check('with the story on, Emberhold stays even with no other places', !!emberholdPlan(seed));
}

// ---------------------------------------------------------------- speed
{
  // the same spots on both lands, in turns, each chunk's fastest of 3 (timeInTurns in kit-stub.mjs)
  const at = (i) => [(i % 8) - 4 + 300, Math.floor(i / 8) - 3 - 200];
  const [t1, t2] = timeInTurns([(i) => generateChunk(31337, ...at(i), 1), (i) => generateChunk(31338, ...at(i), 2)], 48);
  const avg = (a) => a.slice(8).reduce((s, v) => s + v, 0) / (a.length - 8);   // after warming up
  const a1 = avg(t1), a2 = avg(t2);
  check('land 2 chunks generate about as fast as land 1', a2 < a1 * 1.7 && a2 < 8, `land 1 ${a1.toFixed(2)} ms, land 2 ${a2.toFixed(2)} ms per chunk`);
}

// ---------------------------------------------------------------- playing land 2: new worlds, the banner, woods
{
  const g = await loadGame('cragmoor');
  const d = g.debug;
  d.reset(g.k, SEED);                                      // a new world, as the title makes it: land 2
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a'); g.tap('a');
  run(g, 0.5);
  check('a new world is land 7 (the newest), and saves its settings', d.S.phase === 'play' && d.landOf(SEED) === 7 && g.game.save(g.k).gen?.v === 7 && g.game.save(g.k).gen?.realms === 1 && g.game.save(g.k).gen?.dungeons === 1);
  // walk into a jungle: its name shows once
  setGen(SEED, 2);
  const P = d.S.player;
  let at = null;
  for (let r = 100; r < 4000 && !at; r += 32) for (let a = 0; a < 24 && !at; a++) { const x = Math.round(Math.cos(a / 3.8) * r), z = Math.round(Math.sin(a / 3.8) * r); if (column(SEED, x, z).kind === K.JUNGLE && column(SEED, x + 8, z).kind === K.JUNGLE) at = [x, z]; }
  d.S.phase = 'play'; d.S.ui = null; d.S.banner = null;
  Object.assign(P, { x: at[0] + 0.5, z: at[1] + 0.5, y: column(SEED, at[0], at[1]).h + 2, frozen: false, flying: true, vx: 0, vy: 0, vz: 0 });
  d.S.biomesSeen = (d.S.biomesSeen || []).filter((k) => k !== K.JUNGLE);
  run(g, 3);
  check('walking into a new kind of land shows its name', d.S.biomeName === 'Jungle' && d.S.biomesSeen.includes(K.JUNGLE) && (d.S.banner?.name === 'Jungle' || d.S.banner === null), `${d.S.biomeName} ${JSON.stringify(d.S.banner)}`);
  const seenBanner = d.S.banner?.name;
  d.S.banner = null;
  run(g, 3);
  check('…only the first time', seenBanner === 'Jungle' && !d.S.banner, `${seenBanner} then ${JSON.stringify(d.S.banner)}`);
  check('the stats line knows the biome', d.S.biome === 'Forest' && d.S.biomeName === 'Jungle');
  // "You enter" banners, not too often: walk (10 blocks a second) through lands A and B, counting banners
  {
    const { noteBiome, resetLands, found, LAND_GAP } = d.lands, A = K.JUNGLE, Bk = K.DESERT, shown = [], was = [P.x, P.z, [...d.S.biomesSeen]];
    resetLands(); d.S.biomesSeen = []; d.S.banner = null;
    const walk = (kind, secs, speed = 10) => {
      for (let i = 0; i < secs * 10; i++) {
        P.x += speed / 10;
        noteBiome(kind, kind === A ? 'Jungle' : 'Desert', 0.1);
        if (d.S.banner) { shown.push(d.S.banner.name); d.S.banner = null; }
      }
    };
    for (let i = 0; i < 30; i++) walk(i % 2 ? A : Bk, 1);        // along a border, a second each side
    check('“You enter”: going back and forth over a border shows nothing', shown.length === 0 && !d.S.biomesSeen.length, shown.join());
    walk(A, 3);
    check('…a new kind of land shows the first time', shown.join() === 'Jungle' && d.S.biomesSeen.includes(A), shown.join());
    walk(Bk, 10);
    check('…another new one soon after waits (one banner per half minute), but is counted as seen', shown.length === 1 && d.S.biomesSeen.includes(Bk), shown.join());
    walk(Bk, LAND_GAP);
    check('…and shows once the gap is over, if you’re still there', shown.join() === 'Jungle,Desert', shown.join());
    walk(A, 20); walk(Bk, 20); walk(A, 20);
    check('…coming back into a land you’ve seen after a short while shows nothing', shown.length === 2, shown.join());
    walk(Bk, 100);
    walk(A, 5);
    check('…but after a long while far off in another land it shows again', shown.join() === 'Jungle,Desert,Jungle', shown.join());
    walk(Bk, 100, 0.5);
    walk(A, 5);
    check('…not when you stayed near (time alone isn’t enough)', shown.length === 3, shown.join());
    resetLands(); d.S.biomesSeen = [];
    found({ key: 'test:place', name: 'Testford', kind: 'village', x: P.x, z: P.z });
    const placeBanner = d.S.banner?.name; d.S.banner = null;
    walk(A, 5);
    check('…a place just found shows at once, and a land waits its turn after it', placeBanner === 'Testford' && shown.length === 3, `${placeBanner} ${shown.join()}`);
    delete d.S.found['test:place']; d.S.banner = null;
    [P.x, P.z, d.S.biomesSeen] = was; resetLands();
  }
  // the woods: planks from every log, and every planks works where planks are asked for
  const inv = newBag();
  for (const w of WOODS) addItem(inv, w.log, 1);
  const make = (out) => { const e = recipeList(inv, new Set(['bench'])).find((x) => x.r.out === out && x.here && x.have); return !!e && craft(inv, e.r); };
  check('every new log makes its planks', WOODS.every((w) => make(w.planks) && countItem(inv, w.planks) === 4));
  const only = newBag(); addItem(only, WOODS[2].planks, 4);
  const e = recipeList(only, new Set()).find((x) => x.r.out === B.workbench && x.have);
  check('a workbench from Thornwood planks alone', !!e && craft(only, e.r) && countItem(only, B.workbench) === 1);
  // a sapling grows into its tree
  const x = Math.floor(P.x), z = Math.floor(P.z);
  const y = d.world.surface(x, z);
  for (let yy = y + 1; yy < y + 16; yy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) d.world.set(x + dx, yy, z + dz, 0);
  d.world.set(x, y, z, B.turf);
  d.world.set(x, y + 1, z, WOODS[0].sapling);
  d.growTree(x, y + 1, z, WOODS[0].sapling);
  check('a Silverbirch sapling grows into a birch', d.world.get(x, y + 1, z) === WOODS[0].log && d.world.get(x, y + 4, z) === WOODS[0].log);
  check('melons give slices; woodcap stew feeds well', BLOCKS[B.melon].drop(() => 0.5)[0] === 4100 && RECIPES.some((r) => r.out === 4101));
}

// ---------------------------------------------------------------- Create New World → Customise land: sliders
{
  const g = await loadGame('cragmoor');
  const d = g.debug, step = (n = 1) => { for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k); };
  const ptr = (x, y, down, pressed = false, released = false) => { g.ctl.ptr = { x, y, down, pressed, released }; step(); };
  g.game.init(g.k); d.reset(g.k, SEED); step(10);         // as the app opens (init: the title remakes its world), on this seed
  g.tap('a');                                              // Singleplayer: no worlds yet, so Create New World
  g.tap('y');                                              // Y: Customise land
  check('Create New World → Y opens Customise land, starting from the Default land', d.home.page === 'land' && !d.home.custom);
  // drag the Villages slider (right column, fifth row) by touch from its left end to its right
  const S0 = d.S, row = 57 + 4 * 16.5 + 8;
  ptr(172, row, true, true);
  const atStart = d.home.custom?.villages;
  for (let x = 172; x <= 300; x += 8) ptr(x, row, true);
  ptr(300, row, false, false, true); g.ctl.ptr = null;
  check('dragging a slider by touch sets it (none at its left end, the most at its right)', atStart === 0 && d.home.custom?.villages === 3, `${atStart} → ${d.home.custom?.villages}`);
  check('…and the world behind isn\'t remade on every step of the drag', d.S === S0);
  step(70);
  check('…but after a moment\'s pause it is, with the new settings', d.S !== S0 && d.genOf(d.S.seed)?.villages === 3);
  // the controller: ▲ four rows up from Villages is Trees; ◀ three times takes it down
  for (let i = 0; i < 4; i++) g.tap('up');
  for (let i = 0; i < 3; i++) g.tap('left');
  check('the controller picks a row with ▲▼ and changes it with ◀▶', d.home.custom?.trees === 0.7, `trees ${d.home.custom?.trees}`);
  // kinds of land: the first (Meadow) off, Jungle (the eleventh: second column, second row) to More by a tap
  g.tap('y'); g.tap('left');
  ptr(112 + 50, 58 + 14.5 + 6, true, true); ptr(112 + 50, 58 + 14.5 + 6, false, false, true); g.ctl.ptr = null;
  check('Kinds of land: ◀ turns one off, a tap gives one more', d.home.page === 'biomes' && d.home.custom?.biomes?.meadow === 0 && d.home.custom?.biomes?.jungle === 2, JSON.stringify(d.home.custom?.biomes));
  g.tap('b'); g.tap('b');                                  // back to Customise, back to Create
  step(2);
  const want = { ...d.home.custom };
  check('back on Create New World, the Land says Custom', d.home.page === 'create' && d.landLabel(want) === 'Custom');
  g.tap('a'); step(40);
  const saved = g.game.save(g.k)?.gen;
  check('the world made has those settings, saved with it', d.S.phase === 'play' && saved?.villages === 3 && saved.trees === 0.7 && saved.biomes?.meadow === 0 && saved.biomes?.jungle === 2 && d.genOf(d.S.seed)?.villages === 3,
    JSON.stringify(saved));
  // Edit World shows the land, read-only
  d.toTitle(); step(10);
  d.homePage('single'); step(2);
  g.tap('x'); for (let i = 0; i < 20 && !d.home.edit?.loaded; i++) await new Promise((r) => setTimeout(r, 0)), step();
  check('Edit World shows the world\'s land', d.home.page === 'edit' && d.home.edit?.gen?.villages === 3);
  ptr(160, 157, true, true); ptr(160, 157, false, false, true); g.ctl.ptr = null;
  const viewing = d.home.page === 'land' && !!d.home.view;
  ptr(300, row, true, true); ptr(172, row, true); ptr(172, row, false, false, true); g.ctl.ptr = null;
  g.tap('left');
  check('…read-only: its sliders don\'t move, by touch or controller', viewing && d.home.view.gen.villages === 3 && !d.home.custom && /can’t change/.test(d.S.toast?.text || ''), d.S.toast?.text);
  g.tap('b');
  check('…and B goes back to Edit World', d.home.page === 'edit');
}

// ---------------------------------------------------------------- playing together: the guest builds the host's land
{
  const islands = presetGen('islands');
  const host = await startCopy(5150, islands), guest = await startCopy(6160, 1);
  const ok = await joinCopies(host, guest);
  check('a guest joins a land 2 world', ok);
  check('…and builds the host\'s land, not its own', JSON.stringify(guest.debug.S.gen) === JSON.stringify(islands) && guest.debug.landOf(5150) === 7 && guest.debug.genOf(5150).ocean === islands.ocean);
  const hx = Math.floor(host.debug.S.player.x), hz = Math.floor(host.debug.S.player.z);
  let same = true;
  for (let dx = -20; dx <= 20; dx += 5) for (let dz = -20; dz <= 20; dz += 5) { const a = host.debug.world.surface(hx + dx, hz + dz), b = guest.debug.world.surface(hx + dx, hz + dz); if (a >= 0 && b >= 0 && a !== b) same = false; }
  check('…the same ground on both phones', same);
  const saved = guest.game.save(guest.k);
  check('the guest\'s copy keeps the host\'s land', JSON.stringify(saved.gen) === JSON.stringify(islands));
  const { welcomeWf, realWf, LAND_WF } = await import('../../../games/cragmoor/together.js');
  check('a phone from before lands is told to update for a land 2 world (land 1 worlds still welcome it)', welcomeWf({ ...islands, v: 2 }) === 102 && welcomeWf(1) === 2 && realWf(welcomeWf(islands)) === 2 && realWf(undefined) === 1 && LAND_WF === 100);
  // a phone with land 2 but not land 3 reads 2 + 100 from a land 3 host's 2 + 200: "the host has a newer Cragmoor"
  const land2Phone = (wf) => ((wf ?? 1) >= 100 ? wf - 100 : wf ?? 1);
  check('…and a phone with land 2 but not land 3 is told to update for a land 3 world', welcomeWf({ ...islands, v: 3 }) === 202 && land2Phone(welcomeWf({ ...islands, v: 3 })) > 2 && land2Phone(welcomeWf({ ...islands, v: 2 })) === 2);
  // and one with land 3 but not land 4 reads 2 + 200 from a land 4 host's 2 + 300
  const land3Phone = (wf) => ((wf ?? 1) >= 100 ? wf - (Math.min(3, Math.floor(wf / 100) + 1) - 1) * 100 : wf ?? 1);
  check('…and a phone with land 3 but not land 4 is told to update for a land 4 world', welcomeWf({ ...islands, v: 4 }) === 302 && land3Phone(welcomeWf({ ...islands, v: 4 })) > 2);
  // and one with land 4 but not land 5 (the deep realms) reads 2 + 300 from a land 5 host's 2 + 400
  const land4Max = 2 + LAND_WF * 3 + 50;     // the biggest format a land 4 phone knows (land 4 with a recipe's extras)
  check('…and a phone with land 4 but not land 5 is told to update for a land 5 world', welcomeWf({ ...islands, v: 5 }) === 402 && welcomeWf({ ...islands, v: 5 }) > land4Max && realWf(welcomeWf({ ...islands, v: 5 })) === 2);
  // and one with land 5 but not land 6 (the sweep's fixes): a land 6 host's 2 + 500 is past its land 5's
  const land5Max = 2 + LAND_WF * 4 + 50 + 25 + 12;     // (land 5 with a recipe's extras, giants and changes)
  check('…and a phone with land 5 but not land 6 is told to update for a land 6 world', welcomeWf({ ...islands, v: 6 }) === 502 && welcomeWf({ ...islands, v: 6 }) > land5Max && realWf(welcomeWf({ ...islands, v: 6 })) === 2);
  // and one with land 6 but not land 7 (the dungeons): a land 7 host's 2 + 600 is past its land 6's
  const land6Max = 2 + LAND_WF * 5 + 50 + 25 + 12;
  check('…and a phone with land 6 but not land 7 is told to update for a land 7 world', welcomeWf(islands) === 602 && welcomeWf(islands) > land6Max && realWf(welcomeWf(islands)) === 2);
  check('…and from now on a land newer than the phone knows reads as a newer Cragmoor', realWf(welcomeWf({ ...islands, v: 7 }) + LAND_WF) > 2 && realWf(welcomeWf({ ...islands, v: 7 })) === 2);
}

done();
