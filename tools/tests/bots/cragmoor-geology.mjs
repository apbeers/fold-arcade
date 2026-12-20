// Cragmoor's land 3 (games/cragmoor/gen3.js, wonders.js, land2.js's land 3 kinds, geysers.js): the wonders of
// nature appear and are built, the new kinds of land and of cave are there, rivers find the sea or a lake,
// geysers spout, the wild creatures turn up in their own lands, the book's Lands and Wonders sets fill, and
// land 3 is no slower to make than land 1. (Land 1 and land 2 staying byte for byte: cragmoor-biomes.mjs.)
//
//   node tools/tests/bots/cragmoor-geology.mjs

import { check, done, timeInTurns } from '../lib/kit-stub.mjs';
import { generateChunk, column, setGen, landOf } from '../../../games/cragmoor/gen.js';
import { K, KINDS } from '../../../games/cragmoor/land2.js';
import { wonderAt, WONDER_KINDS } from '../../../games/cragmoor/wonders.js';
import { caveKindAt } from '../../../games/cragmoor/gen3.js';
import { B, CHUNK, SEA, BLOCKS, I } from '../../../games/cragmoor/defs.js';
import { SETS, WONDERS } from '../../../games/cragmoor/collect.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { catchTable } from '../../../games/cragmoor/fishing.js';
import { startGame, run } from '../lib/cragmoor.mjs';

const SEEDS = [12345, 99, 2024];
const IDX = (x, y, z) => x + z * 16 + y * 256;

// ---------------------------------------------------------------- the small wonders: planned and built
const found = {};                    // kind → [{ seed, wonder }]
{
  const perSeed = [];
  for (const seed of SEEDS) {
    setGen(seed, 3);
    const kinds = new Set();
    for (let cz = -40; cz <= 40; cz++) for (let cx = -40; cx <= 40; cx++) {
      const w = wonderAt(seed, cx, cz);
      if (!w) continue;
      kinds.add(w.kind);
      (found[w.kind] ||= []).push({ seed, w });
    }
    perSeed.push(kinds.size);
  }
  const all = [...WONDER_KINDS, 'boulder', 'log'];
  const missing = all.filter((k) => !found[k]);
  check('every kind of wonder appears within 640 blocks on one of three seeds', !missing.length, `missing ${missing.join(', ')}`);
  check('…and each seed has most of them', perSeed.every((n) => n >= 8), perSeed.join(' '));
  // each kind is really built into its chunk
  const bad = [];
  for (const kind of all) {
    const { seed, w } = (found[kind] || [])[0] || {};
    if (!w) continue;
    setGen(seed, 3);
    const ch = generateChunk(seed, w.cx, w.cz), b = ch.blocks, m = ch.meta;
    const lx = (x) => x - w.cx * CHUNK, at = (x, y, z) => b[IDX(lx(x), y, z - w.cz * CHUNK)];
    const col = (x, z, test) => { for (let y = 1; y < 127; y++) if (test(at(x, y, z), y)) return true; return false; };
    let ok = false;
    if (kind === 'geyser') ok = at(w.x, w.y + 1, w.z) === B.water && col(w.x, w.z, (id) => id === B.magma) && col(w.x + 2, w.z, (id) => id === B.sinter);
    else if (kind === 'vent') ok = col(w.x, w.z, (id) => id === B.magma);
    else if (kind === 'sinkhole') ok = at(w.x, w.y - 3, w.z) === 0 && at(w.x, w.y - 6, w.z) === 0;
    else if (kind === 'cenote') ok = at(w.x, w.y - 3, w.z) === 0 && col(w.x, w.z, (id, y) => id === B.water && y < w.y - 5);
    else if (kind === 'arch') { let top = 0; for (let y = w.y + w.tall; y > w.y; y--) if (at(w.x, y, w.z) > 0) { top = y; break; } ok = top >= w.y + w.tall - 1 && at(w.x, w.y + 2, w.z) === 0 && at(w.x, w.y + w.tall - 4, w.z) === 0; }   // a way through, tall
    else if (kind === 'bridge') ok = BLOCKS[at(w.x, w.deck, w.z)]?.key === 'stone' || at(w.x, w.deck, w.z) === B.mossrubble;
    else if (kind === 'stack') ok = w.tall > SEA && at(w.x, w.tall, w.z) > 0 && at(w.x, SEA + 2, w.z) > 0;
    else if (kind === 'seaarch') ok = w.tall > SEA + 4 && at(w.x, w.tall, w.z) > 0 && at(w.x, SEA + 1, w.z) === 0;     // the way through under it
    else if (kind === 'falls') { const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][w.dir]; const fx = w.x + dx, fz = w.z + dz; ok = lx(fx) >= 0 && lx(fx) < 16 ? at(fx, w.y - 2, fz) === B.water : at(w.x, w.y, w.z) === B.water; }
    else if (kind === 'boulder') { const c = column(seed, w.x, w.z); ok = [B.granite, B.stone, B.mossrubble].includes(at(w.x, c.h + 1, w.z)); }
    else if (kind === 'log') { const c = column(seed, w.x, w.z); ok = at(w.x, c.h + 1, w.z) === B[w.wood] && m[IDX(lx(w.x), c.h + 1, w.z - w.cz * CHUNK)] > 0; }
    if (!ok) bad.push(`${kind} (seed ${seed} at ${w.x},${w.y},${w.z})`);
  }
  check('each kind of wonder is built where it is planned', !bad.length, bad.join('; '));
}

// ---------------------------------------------------------------- the new kinds of land, and what they're made of
{
  const want = [K.SALT, K.BASALT, K.VOLCANO, K.CRATER];
  const where = {}, miss = [];
  for (const seed of SEEDS) {
    setGen(seed, 3);
    const seen = new Set();
    for (let x = -2000; x <= 2000; x += 24) for (let z = -2000; z <= 2000; z += 24) {
      const c = column(seed, x, z);
      if (!want.includes(c.kind)) continue;
      seen.add(c.kind);
      const best = where[c.kind];
      // the volcano's peak, the crater's bowl: the highest and the lowest
      if (!best || (c.kind === K.VOLCANO ? c.h > best.h : c.kind === K.CRATER ? c.h < best.h : false)) where[c.kind] = { seed, x, z, h: c.h };
    }
    const m = want.filter((k) => !seen.has(k));
    if (m.length) miss.push(`${seed}: ${m.map((k) => KINDS[k].name).join(', ')}`);
  }
  check('Salt Flats, Basalt Coast, Volcano and Star Crater all appear within 2,000 blocks on each seed', !miss.length, miss.join('; '));
  // what each is made of, in the chunks round its spot
  const blocksNear = (s, r = 1) => {
    setGen(s.seed, 3);
    const n = new Map();
    const cx = Math.floor(s.x / CHUNK), cz = Math.floor(s.z / CHUNK);
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (const id of generateChunk(s.seed, cx + dx, cz + dz).blocks) n.set(id, (n.get(id) || 0) + 1);
    return n;
  };
  const v = blocksNear(where[K.VOLCANO], 2), c = blocksNear(where[K.CRATER], 2), sf = blocksNear(where[K.SALT], 0), bc = blocksNear(where[K.BASALT], 0);
  check('a volcano is basalt and ash, with lava and obsidian at its top', v.get(B.basalt) > 100 && v.get(B.ash) > 20 && v.get(B.lava) > 0 && v.get(B.obsidian) > 0,
    `basalt ${v.get(B.basalt)} ash ${v.get(B.ash)} lava ${v.get(B.lava)} obsidian ${v.get(B.obsidian)}`);
  check('a star crater has star rock, and skyiron ore at its heart', c.get(B.starrock) > 10 && c.get(B.skyironore) > 0, `starrock ${c.get(B.starrock)} skyiron ${c.get(B.skyironore)}`);
  check('salt flats have a salt crust; a basalt coast is basalt', sf.get(B.saltcrust) > 30 && bc.get(B.basalt) > 30, `salt ${sf.get(B.saltcrust)} basalt ${bc.get(B.basalt)}`);
  // rivers in land 3 end in the sea or in a lake
  let rivers = 0, reach = 0;
  const OPEN = new Set([K.SEA, K.DEEP, K.REEF, K.LAKE]);
  for (const seed of [12345, 99]) {
    setGen(seed, 3);
    const starts = [];
    for (let x = -2000; x <= 2000 && starts.length < 16; x += 101) for (let z = -2000; z <= 2000 && starts.length < 16; z += 97) if (column(seed, x, z).kind === K.RIVER) starts.push([x, z]);
    for (const [sx, sz] of starts) {
      rivers++;
      const seen = new Set([sx + ',' + sz]), stack = [[sx, sz]];
      let n = 0;
      while (stack.length && n < 300000) {
        const [x, z] = stack.pop(); n++;
        if (OPEN.has(column(seed, x, z).kind)) { reach++; break; }
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const X = x + dx, Z = z + dz, k = X + ',' + Z;
          if (seen.has(k)) continue;
          seen.add(k);
          const c = column(seed, X, Z);
          if (c.kind === K.RIVER || c.h < c.wl) stack.push([X, Z]);
        }
      }
    }
  }
  check('land 3 rivers all find the sea or a lake (nine in ten at least)', rivers >= 24 && reach >= rivers * 0.9, `${reach} of ${rivers}`);
}

// ---------------------------------------------------------------- caves: each kind, made in the ground
{
  const seed = 12345;
  setGen(seed, 3);
  const n = new Map(), add = (k) => n.set(k, (n.get(k) || 0) + 1);
  let lakeWater = 0, deepLava = 0, tubeAir = 0;
  for (let gz = -7; gz <= 7; gz++) for (let gx = -7; gx <= 7; gx++) {
    const cx = gx * 4, cz = gz * 4, b = generateChunk(seed, cx, cz).blocks;
    for (let y = 1; y < 64; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const id = b[IDX(x, y, z)];
      if (id === B.glowvine || id === B.roots || id === B.stalactite || id === B.stalagmite || id === B.crystalbud || id === B.dripstone) add(id);
      else if (id === B.lava && y < 12) deepLava++;
      else if (id === B.water && y < 30) lakeWater++;
      else if (id === 0 && y > 12 && y < 36 && b[IDX(x, y - 1, z)] === B.basalt) tubeAir++;
    }
  }
  const has = (id, min) => (n.get(id) || 0) >= min;
  check('lush caves: glowberry vines and hanging roots', has(B.glowvine, 20) && has(B.roots, 20), `vines ${n.get(B.glowvine)} roots ${n.get(B.roots)}`);
  check('dripstone caves: stalactites, stalagmites and dripstone', has(B.stalactite, 20) && has(B.stalagmite, 20) && has(B.dripstone, 50), `${n.get(B.stalactite)} ${n.get(B.stalagmite)} ${n.get(B.dripstone)}`);
  check('crystal caverns: glowing crystal buds', has(B.crystalbud, 5), `${n.get(B.crystalbud)}`);
  check('lava tubes (basalt floors), underground lakes and deep lava pools', tubeAir > 50 && lakeWater > 200 && deepLava > 50, `tube ${tubeAir} lake ${lakeWater} lava ${deepLava}`);
  check('the cave kinds come from the land (caveKindAt)', ['lush', 'drip', 'crystal'].every((k) => {
    for (let x = -2000; x < 2000; x += 40) for (let z = -2000; z < 2000; z += 40) if (caveKindAt(seed, x, 20, z) === k) return true;
    return false;
  }));
}

// ---------------------------------------------------------------- the wild creatures, the book, geysers, saving
{
  const g = await startGame(), d = g.debug;
  check('the bots play land 3 (a new world)', landOf(d.S.seed) === 3 && d.S.gen?.v === 3 || landOf(d.S.seed) === Number(process.env.CRAG_LAND || 3), `land ${landOf(d.S.seed)}`);
  // each creature is a creature, with a model and sounds
  const NEW = ['frog', 'fox', 'goat', 'turtle', 'parrot', 'reeffish'];
  check('the wild creatures each have a model', NEW.every((t) => MOBS[t]?.model?.length >= 5));
  // spawning in their own lands: stand in each and ask for spawns
  const where = { Swamp: 'frog', 'Pine Taiga': 'fox', Highlands: 'goat', Shore: 'turtle', Jungle: 'parrot', 'Warm Reef': 'reeffish' };
  const got = {};
  for (const [land, type] of Object.entries(where)) {
    if (!d.goToLand(land)) { got[type] = 'no land'; continue; }
    const P = d.S.player;
    P.flying = false;
    d.S.time = 0.25; d.S.mobs = [];
    run(g, 2);
    for (let i = 0; i < 400 && !d.S.mobs.some((m) => m.type === type); i++) { d.S.mobs = d.S.mobs.filter((m) => m.type === type); d.trySpawn(P); }
    got[type] = d.S.mobs.some((m) => m.type === type);
  }
  check('frogs, foxes, crag goats, sea turtles, parrots and reef darters spawn in their own lands', Object.values(got).every((v) => v === true), JSON.stringify(got));
  // reef darters swim, and fishing over a reef catches them
  const fish = d.S.mobs.filter((m) => m.type === 'reeffish');
  if (fish.length) { run(g, 3); check('reef darters stay in the water', fish.every((m) => m.hp <= 0 || d.world.get(Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z)) === B.water), fish.map((m) => d.world.get(Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z))).join(',')); }
  check('a rod over a reef can catch a reef darter', catchTable({ biome: 5, deep: false, boat: false, night: false, kind: K.REEF }).some(([id]) => id === I.reefdarter)
    && !catchTable({ biome: 5, deep: false, boat: false, night: false, kind: K.LAKE }).some(([id]) => id === I.reefdarter));

  // the book: Lands and Wonders fill from what you've seen, and pay out a curio each
  const lands = SETS.find((s) => s.key === 'lands'), wonders = SETS.find((s) => s.key === 'wonders');
  check('the book has Lands (every kind of land) and Wonders sets', lands?.entries.length === KINDS.length && wonders?.entries.length === Object.keys(WONDERS).length);
  d.S.book = { got: {}, donated: {}, rewards: {} };
  d.S.biomesSeen = KINDS.map((_, i) => i);
  d.S.wondersSeen = [];
  run(g, 1.2);
  const bag = () => d.S.player.inv.filter((s) => s && s.id === I.curio).map((s) => s.dmg);
  check('seeing every kind of land completes Lands, for a Wayfarer’s Cairn', d.S.book.rewards.lands === 1 && bag().includes(15), JSON.stringify(d.S.book.rewards));
  d.S.wondersSeen = Object.keys(WONDERS);
  run(g, 1.2);
  check('…and every wonder completes Wonders, for a Geode Lamp', d.S.book.rewards.wonders === 1 && bag().includes(16));

  // geysers: one spouts on its clock, steams, and throws you up if you stand on it
  const gz = (() => { const P = d.S.player; d.goToWonder('geyser'); return d.S.player; })();
  run(g, 2);
  const s = d.wondersNear().find((w) => w.kind === 'geyser');
  check('a geyser near you is found (and noted in your book)', !!s && d.S.wondersSeen.includes('geyser'));
  if (s) {
    // wait for it to go: the next eruption from the world's clock
    let t = 0;
    while (d.geyserPhase(s) < 0 && t < 200) { d.S.time += 1 / 720; t++; }
    Object.assign(gz, { x: s.x + 0.5, z: s.z + 0.5, y: s.y + 1.2, vy: 0, flying: false });
    d.S.time += 1.5 / 720;
    const parts = d.R ? d.R.parts.list.length : 0;
    const y0 = gz.y;
    run(g, 0.5);
    check('a geyser spouts on its clock and throws you up', d.geyserPhase(s) >= 0 && gz.y > y0 + 2, `phase ${d.geyserPhase(s).toFixed(2)} y ${y0.toFixed(1)} → ${gz.y.toFixed(1)} parts ${parts}`);
  }
  // lava burns, falling on a stalagmite hurts
  {
    const P = d.S.player, x = Math.floor(P.x) + 30, z = Math.floor(P.z);
    run(g, 0.2);
    const y = 100;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { d.world.set(x + dx, y - 1, z + dz, B.stone); for (let yy = y; yy < y + 6; yy++) d.world.set(x + dx, yy, z + dz, 0); }
    d.world.set(x, y, z, B.lava);
    Object.assign(P, { x: x + 0.5, y: y + 0.1, z: z + 0.5, vy: 0, flying: false, hp: 20 });
    d.S.peaceful = false; d.S.creative = false;
    run(g, 1.2);
    check('lava burns', P.hp < 20, `hp ${P.hp}`);
    d.world.set(x, y, z, B.stalagmite);
    Object.assign(P, { x: x + 0.5, y: y + 4, z: z + 0.5, vy: 0, flying: false, hp: 20, fallPeak: null });
    run(g, 1.2);
    check('falling onto a stalagmite hurts more than the fall', P.hp <= 20 - 5, `hp ${P.hp}`);
    P.hp = 20;
  }
  // glow berries are food; skyiron makes the best tools
  const defs = await import('../../../games/cragmoor/defs.js');
  check('glow berries are food, and skyiron tools outdo sunstone', BLOCKS[B.glowvine].light > 0 && defs.ITEMS[I.glowberries]?.food > 0 && defs.ITEMS[4104]?.tool?.tier > defs.ITEMS[defs.toolId('pick', 5)]?.tool?.tier);
  // land 3 is saved with the world
  const saved = g.game.save(g.k);
  check('a land 3 world saves its land and what you have seen', (saved.gen === 3 || saved.gen?.v === 3) && saved.wondersSeen?.includes('geyser'), `${JSON.stringify(saved.gen)} ${saved.wondersSeen}`);
}

// ---------------------------------------------------------------- speed: land 3 is no slower than land 1
{
  // the same spots on both lands, in turns, each chunk's fastest of 3 (timeInTurns in kit-stub.mjs)
  const at = (i) => [(i % 8) - 4 + 300, Math.floor(i / 8) - 3 - 200];
  const t = timeInTurns([1, 3].map((L, j) => (i) => generateChunk(31337 + j, ...at(i), L)), 56);
  const avg = (a) => a.slice(8).reduce((s, v) => s + v, 0) / (a.length - 8);
  const [one, three] = t.map(avg);
  check('a land 3 chunk takes no more than 1.2 times as long as a land 1 chunk', three <= one * 1.2, `land 1 ${one.toFixed(2)} ms, land 3 ${three.toFixed(2)} ms`);
}
done();
