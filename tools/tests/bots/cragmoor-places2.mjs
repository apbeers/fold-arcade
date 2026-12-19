// Cragmoor checks, in plain Node: the second batch of places (landmarks.js, sites.js): village kinds (ruined,
// burned, fishing, snowy, desert), castles with a working drawbridge, a dungeon and a vault, mountain
// monasteries and watch posts with their stair, hill forts, ice caves and frozen shrines. Each turns up for
// some seed, is built the same every time, is found with its kind's name, has its own chests; a burned
// village's survivor takes planks and stone and a villager comes home; monsters gather in castles at night.
//
//   node tools/tests/bots/cragmoor-places2.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { B, I, CHUNK, BLOCKS, CHARRED, dropsOf, SEA } from '../../../games/cragmoor/defs.js';
import { generateChunk, setGen } from '../../../games/cragmoor/gen.js';
import { bigSite, smallSite, VILLAGE_KINDS } from '../../../games/cragmoor/sites.js';
import { frame } from '../../../games/cragmoor/landmarks.js';
import { chestLoot, chestKind } from '../../../games/cragmoor/structures.js';
import { trySpawn, MOBS } from '../../../games/cragmoor/mobs.js';
import { startGame, run, SEED, LAND } from '../lib/cragmoor.mjs';

// ---- where things are, for a seed
const SEEDS = [SEED, 777, 4242, 99, 31337];
for (const seed of SEEDS) setGen(seed, LAND);      // the bots' land (lib/cragmoor.mjs)
function findBig(seed, test, rad = 7) {
  let best = null;
  for (let rz = -rad; rz <= rad; rz++) for (let rx = -rad; rx <= rad; rx++) {
    const s = bigSite(seed, rx, rz);
    if (s && test(s) && (!best || Math.hypot(s.x, s.z) < Math.hypot(best.x, best.z))) best = s;
  }
  return best;
}
// (land 2's flat glacier tops can give two neighbouring chunks a shrine a few blocks apart, the later one
// built over the first: such a pair is one shrine to a player, so the first isn't the one to look at)
const overbuilt = (seed, s) => [[1, 0], [-1, 1], [0, 1], [1, 1]].some(([dx, dz]) => { const o = smallSite(seed, s.cx + dx, s.cz + dz); return o?.kind === s.kind && Math.hypot(o.x - s.x, o.z - s.z) < 2 * s.r; });
function findSmall(seed, kind, rad = 60) {
  for (let r = 0; r <= rad; r++) for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) {
    if (Math.max(Math.abs(cx), Math.abs(cz)) !== r) continue;
    const s = smallSite(seed, cx, cz);
    if (s?.kind === kind && !overbuilt(seed, s)) return s;
  }
  return null;
}
const anySeed = (fn) => SEEDS.map((seed) => [seed, fn(seed)]).find(([, s]) => s) || [null, null];

// ---- every kind turns up somewhere
const village = (v) => (seed) => findBig(seed, (s) => s.kind === 'village' && s.variant === v);
const want = {
  'ruined village': village('ruined'), 'burned village': village('burned'), 'fishing village': village('fishing'),
  'snowy village': village('snowy'), 'desert village': village('desert'), 'plain village': village('plain'),
  castle: (seed) => findBig(seed, (s) => s.kind === 'castle' && s.variant === 'intact'),
  'ruined castle': (seed) => findBig(seed, (s) => s.kind === 'castle' && s.variant === 'ruined'),
  monastery: (seed) => findBig(seed, (s) => s.kind === 'monastery'),
  'watch post': (seed) => findBig(seed, (s) => s.kind === 'watchpost'),
  'hill fort': (seed) => findSmall(seed, 'hillfort'), 'ice cave': (seed) => findSmall(seed, 'icecave'), 'frozen shrine': (seed) => findSmall(seed, 'shrine', 80),
};
const at = {};
for (const [name, fn] of Object.entries(want)) {
  const [seed, s] = anySeed(fn);
  check(`a ${name} turns up for some seed`, !!s, s ? `seed ${seed}: ${s.name} at ${s.x},${s.z}` : 'none');
  if (s) at[name] = [seed, s];
}

// A block of the generated world (chunks cached).
const chunkCache = new Map();
function blockAt(seed, x, y, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = `${seed}:${cx},${cz}`;
  if (!chunkCache.has(key)) chunkCache.set(key, generateChunk(seed, cx, cz));
  const c = chunkCache.get(key), i = (x - cx * CHUNK) + (z - cz * CHUNK) * CHUNK + y * CHUNK * CHUNK;
  return [c.blocks[i], c.meta[i]];
}
const countIn = (seed, x0, z0, x1, z1, y0, y1, ids) => {
  let n = 0;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) if (ids.includes(blockAt(seed, x, y, z)[0])) n++;
  return n;
};

// ---- names and kinds
const [bs, burned] = at['burned village'] || [];
if (burned) check('a village says its kind in its name', burned.name.endsWith('(burned village)') && burned.kindName === VILLAGE_KINDS.burned);
const plain = at['plain village']?.[1];
if (plain) check('a plain village keeps its plain name', !plain.name.includes('('));

// ---- the castle and its parts
const [cs, castle] = at.castle || [];
if (castle) {
  const F = frame(castle.x, castle.z, castle.gate), y = castle.y;
  const L = (a, yy, b) => { const [x, z] = F.R(a, b); return blockAt(cs, x, yy, z)[0]; };
  const walls = [B.stonebrick, B.rubble, B.mossrubble];
  check('a castle has curtain walls', [-8, 0, 8].every((a) => walls.includes(L(a, y + 3, -13)) && walls.includes(L(a, y + 3, -14))));
  check('with crenellations along the top', [-6, -5, -4, -3].map((a) => walls.includes(L(a, y + 7, -14))).filter(Boolean).length === 2);
  check('four corner towers with ladders', [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sa, sb]) => walls.includes(L(sa * 15, y + 8, sb * 13)) && L(sa * 14, y + 4, sb * 13) === B.ladder));
  check('a moat of water all round', [[0, -17], [17, 0], [-17, 0], [10, 17]].every(([a, b]) => L(a, y - 1, b) === B.water));
  check('a gatehouse with gates', [-1, 0, 1].every((a) => L(a, y + 1, 12) === B.gate) && walls.includes(L(3, y + 8, 14)));
  check('levers by the gates and across the moat', castle.levers.every(([x, yy, z]) => blockAt(cs, x, yy, z)[0] === B.lever));
  check('the drawbridge starts raised', castle.bridgeUp.every(([x, yy, z]) => blockAt(cs, x, yy, z)[0] === B.pineplanks) && L(0, y, 17) === 0);
  check('a keep with a throne room', L(0, y + 1, -6) === B.decor && L(0, y + 1, -2) === B.carpet_red);
  check('a dungeon below with barred cells', L(2, y - 7, -7) === B.fence && L(2, y - 7, -6) === B.gate && L(-4, y - 4, 1) === B.ladder);
  const [vx, vz] = F.R(-2, -12);
  check('and a treasure vault with chests', blockAt(cs, vx, y - 7, vz)[0] === B.chest && chestKind(cs, vx, y - 7, vz, y) === 'castle_vault');
  const [qx, qz] = F.R(2, -7);
  check('the quarters and the dungeon have their own chests', chestKind(cs, qx, y + 7, qz, y) === 'castle' && chestKind(cs, ...(([x, z]) => [x, y - 7, z])(F.R(3, -6)), y) === 'castle_dungeon');
  const again = generateChunk(cs, Math.floor(castle.x / CHUNK), Math.floor(castle.z / CHUNK));
  const first = chunkCache.get(`${cs}:${Math.floor(castle.x / CHUNK)},${Math.floor(castle.z / CHUNK)}`);
  check('a castle is built the same every time', again.blocks.every((b, i) => b === first.blocks[i]));
}
const [rcs, rcastle] = at['ruined castle'] || [];
if (rcastle) {
  const n = countIn(rcs, rcastle.x - 14, rcastle.z - 14, rcastle.x + 14, rcastle.z + 14, rcastle.y + 1, rcastle.y + 8, [B.mossrubble]);
  check('a ruined castle is mossy, crumbling and has no levers', n > 100 && rcastle.levers.length === 0, `${n} mossy`);
}

// ---- villages of other kinds
if (burned) {
  const h = burned.houses[0];
  const charred = countIn(bs, h.x0, h.z0, h.x1, h.z1, h.y, h.y + 5, [B.charred]);
  check('a burned village is charred and sooty', charred > 15, `${charred}`);
  check('its houses keep a chest', chestKind(bs, ...(() => { for (let x = h.x0; x <= h.x1; x++) for (let z = h.z0; z <= h.z1; z++) if (blockAt(bs, x, h.y + 1, z)[0] === B.chest) return [x, h.y + 1, z]; return [h.x0, h.y + 1, h.z0]; })(), h.y) === 'village_burned');
}
const [rs, ruined] = at['ruined village'] || [];
if (ruined) {
  const h = ruined.houses[0];
  check('a ruined village is overgrown with cobwebs inside', countIn(rs, h.x0, h.z0, h.x1, h.z1, h.y + 1, h.y + 4, [B.cobweb]) >= 1 && chestKind(rs, h.x0 + 1, h.y + 1, h.z0 + 1, h.y) === 'village_ruined');
}
const [fs, fishing] = at['fishing village'] || [];
if (fishing) {
  const wet = fishing.houses.filter((p) => p.stilts);
  // (over a frozen river or sea, the posts stand on the ice)
  check('a fishing village has houses on stilts over the water', wet.length >= 3 && wet.every((p) => blockAt(fs, p.x0, p.y - 1, p.z0)[0] === B.pinelog && [B.pinelog, B.ice].includes(blockAt(fs, p.x0, SEA - 1, p.z0)[0])));
  check('mostly fishers, and boats to tie up', fishing.houses.filter((p) => p.prof === 'fisher').length >= fishing.houses.length / 2 && fishing.boats.length >= 1);
}
const [ss, snowy] = at['snowy village'] || [];
if (snowy) {
  const h = snowy.houses[0];
  check('a snowy village has snow on its roofs', countIn(ss, h.x0 - 1, h.z0 - 1, h.x1 + 1, h.z1 + 1, h.y + 5, h.y + 10, [B.snow]) > 6);
}
const [ds, desert] = at['desert village'] || [];
if (desert) check('a desert village is sandstone with awnings', countIn(ds, desert.houses[0].x0 - 3, desert.houses[0].z0 - 3, desert.houses[0].x1 + 3, desert.houses[0].z1 + 3, desert.houses[0].y + 1, desert.houses[0].y + 3, [B.sandstone, B.wool_red]) > 20);

// ---- mountains and small places
const [ms, mon] = at.monastery || [];
if (mon) {
  const top = mon.stair[0], bottom = mon.stair[mon.stair.length - 1];
  check('a monastery sits on a peak with a long stair down', mon.stair.length > 60 && top[2] - bottom[2] > 20, `${mon.stair.length} steps, ${(top[2] - bottom[2]) / 2} blocks down`);
  let steep = 0;
  for (let i = 1; i < mon.stair.length; i++) if (mon.stair[i - 1][2] - mon.stair[i][2] > 1) steep++;
  check('every step of the stair is at most half a block', steep === 0);
  const [bx, bz] = frame(mon.x, mon.z, mon.d).R(5, 3);
  check('with a bell tower and a chest', blockAt(ms, bx, mon.y + 7, bz)[0] === B.bell && chestKind(ms, ...(([x, z]) => [x, mon.y + 1, z])(frame(mon.x, mon.z, mon.d).R(4, 0)), mon.y) === 'monastery');
}
const [shs, shrine] = at['frozen shrine'] || [];
if (shrine) check('a frozen shrine has a chest of rare things on its altar', blockAt(shs, shrine.x, shrine.y + 2, shrine.z)[0] === B.chest && chestKind(shs, shrine.x, shrine.y + 2, shrine.z, shrine.y) === 'shrine');
const [ics, ice] = at['ice cave'] || [];
if (ice) check('an ice cave is lined with ice and crystal', countIn(ics, ice.x - 7, ice.z - 7, ice.x + 7, ice.z + 7, ice.y - 6, ice.y + 6, [B.ice]) > 60 && countIn(ics, ice.x - 7, ice.z - 7, ice.x + 7, ice.z + 7, ice.y - 6, ice.y + 6, [B.crystal]) > 5);
const [hfs, fort] = at['hill fort'] || [];
if (fort) check('a hill fort has a palisade, a campfire and a supply chest', countIn(hfs, fort.x - 6, fort.z - 6, fort.x + 6, fort.z + 6, fort.y + 1, fort.y + 4, [B.pinelog]) > 60 && countIn(hfs, fort.x - 6, fort.z - 6, fort.x + 6, fort.z + 6, fort.y + 1, fort.y + 1, [B.campfire, B.chest]) === 2);

// ---- loot
const lootOf = (kind) => { const all = []; for (let i = 0; i < 20; i++) all.push(...chestLoot(SEED, i * 13, 60, i * 7, kind).filter(Boolean)); return all; };
for (const kind of ['castle', 'castle_dungeon', 'castle_vault', 'village_ruined', 'village_burned', 'monastery', 'watchpost', 'shrine', 'icecave', 'hillfort']) {
  const l = lootOf(kind);
  check(`${kind} chests hold things`, l.length >= 40 && l.every((s) => s.id > 0 && s.n > 0));
}
const coins = (kind) => lootOf(kind).filter((s) => s.id === I.coin).reduce((t, s) => t + s.n, 0);
check('the castle vault is the richest', coins('castle_vault') > coins('castle') && lootOf('castle_vault').some((s) => s.id === I.sunstone));
check('a ruined village has better chests than a farmer\'s', coins('village_ruined') > coins('village_farmer'));

// ---- the charred block: four looks, its drops
check('charred wood has planks, log, ash and scorched stone looks', BLOCKS[B.charred].variants.length === 4 && CHARRED.ash === 2);
check('a charred log gives coal, scorched stone gives rubble', dropsOf(B.charred, () => 0.5, CHARRED.log)[0][0] === I.coal && dropsOf(B.charred, () => 0.5, CHARRED.stone)[0][0] === B.rubble);

// ---- in the game: the burned village's survivor, the drawbridge, monsters in the castle
const g = await startGame();
const d = g.debug;
let S = d.S, P = S.player;          // loading a save makes a new S
const got = new Set();
g.k.achieve = (id) => got.add(id);
d.setTime(0.3); S.timeLock = true;
run(g, 1);
const goTo = (x, y, z) => {
  Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, flying: true, fallPeak: null });
  S.creative = true;
  for (let i = 0; i < 40 && d.world.get(Math.floor(x), Math.floor(y) - 3, Math.floor(z)) < 0; i++) { run(g, 0.5); Object.assign(P, { x, y, z, vy: 0 }); }
};
const count = (ids) => P.inv.reduce((s, x) => s + (ids.includes(x?.id) ? x.n : 0), 0);

const gBurned = findBig(SEED, (s) => s.kind === 'village' && s.variant === 'burned', 9);
check('the test world has a burned village', !!gBurned);
if (gBurned) {
  goTo(gBurned.x + 0.5, gBurned.y + 6, gBurned.z + 0.5);
  run(g, 2);
  check('finding it says it is a burned village', S.found?.[gBurned.key]?.n === gBurned.name && S.banner?.name === gBurned.name);
  for (let i = 0; i < 12 && !S.mobs.some((m) => m.prof === 'survivor'); i++) run(g, 1);
  const here = () => S.mobs.filter((m) => m.village === gBurned.key);
  const sv = here().find((m) => m.prof === 'survivor');
  check('one survivor waits by the well, and nobody else', !!sv && here().length === 1);
  if (sv) {
    P.inv.fill(null);
    S.creative = false;
    d.tradeWith(sv, g.k);
    check('the survivor asks for planks and stone', /rebuild/i.test(S.banner?.name || '') && /20 planks and 10 stone/.test(S.banner?.kind || ''));
    P.inv[0] = { id: B.ashplanks, n: 12 }; P.inv[1] = { id: B.pineplanks, n: 12 }; P.inv[2] = { id: B.rubble, n: 10 };
    d.tradeWith(sv, g.k);
    check('handing them over rebuilds a house', S.rebuilt?.[gBurned.key] === 1 && count([B.ashplanks, B.pineplanks]) === 4 && count([B.rubble]) === 0);
    check('helping earns Rebuilder', got.has('rebuilder'));
    const h0 = gBurned.houses[0];
    let charred = 0;
    for (let x = h0.x0; x <= h0.x1; x++) for (let z = h0.z0; z <= h0.z1; z++) for (let yy = h0.y; yy <= h0.y + 4; yy++) if (d.world.get(x, yy, z) === B.charred) charred++;
    check('the house is rebuilt: no charred wood left in it', charred === 0);
    for (let i = 0; i < 8 && !here().some((m) => m.house === 0); i++) run(g, 1);
    check('and its villager comes home', here().some((m) => m.house === 0 && m.prof === h0.prof));
    check('the other houses stay empty until they are rebuilt', !here().some((m) => m.house > 0));
    const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
    check('rebuilt houses are saved', saved.rebuilt?.[gBurned.key] === 1);
    S.rebuilt = {};
    g.game.load(saved, g.k);
    S = d.S; P = S.player;
    check('and loaded again', S.rebuilt?.[gBurned.key] === 1);
    S.timeLock = true;
    S.creative = true;
  }
}
const gRuined = findBig(SEED, (s) => s.kind === 'village' && s.variant === 'ruined', 9);
if (gRuined) {
  goTo(gRuined.x + 0.5, gRuined.y + 6, gRuined.z + 0.5);
  run(g, 6);
  check('nobody lives in a ruined village', !S.mobs.some((m) => m.village === gRuined.key));
}

const gCastle = findBig(SEED, (s) => s.kind === 'castle' && s.variant === 'intact', 9);
check('the test world has a castle', !!gCastle);
if (gCastle) {
  const F = frame(gCastle.x, gCastle.z, gCastle.gate);
  const [ox, oz] = F.R(0, 21);
  goTo(ox + 0.5, gCastle.y + 3, oz + 0.5);
  run(g, 2);
  check('coming near a castle discovers it and earns Castle Crasher', !!S.found?.[gCastle.key] && got.has('castle') && S.found[gCastle.key].k === 'castle');
  const [lx, ly, lz] = gCastle.levers[1];
  d.interact({ id: B.lever, x: lx, y: ly, z: lz }, g.k);
  const planks = (cells) => cells.filter(([x, yy, z]) => d.world.get(x, yy, z) === B.pineplanks).length;
  check('the lever on the bank lowers the drawbridge across the moat', planks(gCastle.bridgeDown) === 9 && planks(gCastle.bridgeUp) === 3);
  const [ix, iy, iz] = gCastle.levers[0];
  d.interact({ id: B.lever, x: ix, y: iy, z: iz }, g.k);
  const [gx, gy, gz] = (([x, z]) => [x, gCastle.y + 1, z])(F.R(0, 12));
  check('the lever inside opens the gates, and the bridge stays down', (d.world.getMeta(gx, gy, gz) & 4) && planks(gCastle.bridgeDown) === 9);
  d.interact({ id: B.lever, x: ix, y: iy, z: iz }, g.k);
  d.interact({ id: B.lever, x: lx, y: ly, z: lz }, g.k);
  check('with both levers off the bridge goes back up', planks(gCastle.bridgeUp) === 9 && planks(gCastle.bridgeDown) === 3 && !(d.world.getMeta(gx, gy, gz) & 4));

  // monsters gather in the castle at night (not in Peaceful)
  S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile);
  S.daylight = 0; S.peaceful = false;
  let inside = 0, tries = 0;
  for (; tries < 60 && inside < 3; tries++) {
    const before = S.mobs.length;
    trySpawn(S, d.world, P);
    for (const m of S.mobs.slice(before)) if (MOBS[m.type].hostile && Math.abs(m.x - gCastle.x) <= 14 && Math.abs(m.z - gCastle.z) <= 14) inside++;
  }
  check('at night monsters come inside the castle', inside >= 3, `${inside} in ${tries} tries`);
  S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile);
  S.peaceful = true;
  for (let i = 0; i < 30; i++) trySpawn(S, d.world, P);
  check('but not in Peaceful', !S.mobs.some((m) => MOBS[m.type].hostile));
  S.peaceful = false; S.daylight = 1;
}

// ---- a shrine earns Summit (found straight from its plan)
const gShrine = findSmall(SEED, 'shrine', 80);
if (gShrine) {
  goTo(gShrine.x + 0.5, gShrine.y + 4, gShrine.z + 0.5);
  run(g, 2);
  check('reaching a frozen shrine earns Summit', !!S.found?.[gShrine.key] && got.has('summit'));
}

// ---- generation stays quick round the new places
const t0 = cpuMs();
let n = 0;
for (const [seed, s] of Object.values(at)) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { generateChunk(seed, Math.floor(s.x / CHUNK) + dx, Math.floor(s.z / CHUNK) + dz); n++; }
const per = (cpuMs() - t0) / n;
check('chunks round the new places still generate quickly', per < 25, `${per.toFixed(1)} ms a chunk`);
done();
