// Cragmoor checks, in plain Node: places to discover (sites.js) and what goes with them: villages and
// mines built the same every time and across chunk edges, places noticed when you come near (the banner,
// the map, saved), villagers coming out and trading, the bell, rails joining up, minecarts rolling along
// them, barrels as storage, and treasure maps leading to a buried chest.
//
//   node tools/tests/bots/cragmoor-places.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, CHUNK, DIRS } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { bigSite, smallSite, nearestTreasure, unpackSpot, REGION } from '../../../games/cragmoor/sites.js';
import { chestLoot, chestKind } from '../../../games/cragmoor/structures.js';
import { OFFERS } from '../../../games/cragmoor/villagers.js';
import { railExits } from '../../../games/cragmoor/carts.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player;
const got = new Set();
g.k.achieve = (id) => got.add(id);
d.setTime(0.3); S.timeLock = true;
run(g, 1);

// ---- the places themselves
// (a plain village: the other kinds have their own test, cragmoor-places2.mjs)
const nearest = (kind, rad = 6) => {
  let best = null;
  for (let rz = -rad; rz <= rad; rz++) for (let rx = -rad; rx <= rad; rx++) {
    const s = bigSite(SEED, rx, rz);
    if (s?.kind === kind && (kind !== 'village' || s.variant === 'plain') && (!best || Math.hypot(s.x, s.z) < Math.hypot(best.x, best.z))) best = s;
  }
  return best;
};
const village = nearest('village'), mine = nearest('mine');
check('the world has villages and abandoned mines', !!village && !!mine);
const chunkOf = (x, z) => generateChunk(SEED, Math.floor(x / CHUNK), Math.floor(z / CHUNK));
const sq = chunkOf(village.x, village.z);
check('a village has a square with a well and a bell', sq.blocks.includes(B.bell) && sq.blocks.includes(B.path));
const house = village.houses[0];
const homeChunks = [[house.x0, house.z0], [house.x1, house.z0], [house.x0, house.z1], [house.x1, house.z1]].map(([x, z]) => chunkOf(x, z).blocks);
const anyHas = (id) => homeChunks.some((b) => b.includes(id));
check('its houses have a door, a bed and something to store things in', anyHas(B.doorlo) && homeChunks.some((b) => b.some((id) => id >= 86 && id < 98)) && (anyHas(B.chest) || anyHas(B.barrel)));
const again = chunkOf(village.x, village.z);
check('a place is built the same every time', again.blocks.every((b, i) => b === sq.blocks[i]));
const shaft = chunkOf(mine.x, mine.z);
check('a mine has a ladder down its shaft and a headframe', shaft.blocks.includes(B.ladder) && shaft.blocks.includes(B.oldplanks));
let railed = 0;
for (const g2 of mine.segs.slice(0, 4)) { const c = chunkOf(g2.x1, g2.z1); railed += c.blocks.filter((b) => b === B.rail).length; }
check('its tunnels have rails', railed > 5);
// a dock's pier reaches over the chunk edge
let dock = null;
for (let cz = -40; cz <= 40 && !dock; cz++) for (let cx = -40; cx <= 40 && !dock; cx++) { const s = smallSite(SEED, cx, cz); if (s?.kind === 'dock') dock = s; }
if (dock) {
  const [dx, dz] = DIRS[dock.dir];
  const far = chunkOf(dock.x + dx * 11, dock.z + dz * 11);
  check('a fishing dock\'s pier carries on into the next chunk', far.blocks.includes(B.oldplanks));
} else check('a fishing dock somewhere', false);
const kinds = new Set();
for (let cz = -40; cz <= 40; cz++) for (let cx = -40; cx <= 40; cx++) { const s = smallSite(SEED, cx, cz); if (s) kinds.add(s.kind); }
check('small places of many kinds', ['tower', 'geode', 'treasure', 'grove'].every((k) => kinds.has(k)) && kinds.size >= 6);
check('a village house chest holds what its trade uses', chestKind(SEED, house.x0 + 2, house.y + 1, house.z0 + 2, house.y).startsWith('village_'));

// ---- discovering one
const goTo = (x, y, z) => {
  Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, flying: true, fallPeak: null });
  S.creative = true;
  for (let i = 0; i < 40 && d.world.get(Math.floor(x), Math.floor(y) - 3, Math.floor(z)) < 0; i++) { run(g, 0.5); Object.assign(P, { x, y, z, vy: 0 }); }
};
goTo(village.x + 0.5, village.y + 6, village.z + 0.5);
run(g, 2);
check('coming near a village discovers it', !!S.found?.[village.key]);
check('its name shows across the screen', S.banner?.name === village.name);
check('discovering earns Explorer and Village Visitor', got.has('explorer') && got.has('villages'));
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
check('places found are saved', !!saved.found?.[village.key]);

// ---- villagers and trading
for (let i = 0; i < 10 && !S.mobs.some((m) => m.type === 'villager'); i++) run(g, 1);
const v = S.mobs.find((m) => m.type === 'villager');
check('villagers come out in the village', !!v && !!v.prof && !!v.home);
if (v) {
  P.inv.fill(null); P.inv[0] = { id: I.coin, n: 30 };
  const offers = OFFERS[v.prof], buy = offers.findIndex(([gid]) => gid === I.coin);
  P.hand = 1;
  d.S.ui = null;
  d.tradeWith(v, g.k);
  check('using a villager opens their trades', S.ui?.screen === 'trade');
  const [, cost, want, n] = offers[buy];
  S.ui.cursor = buy; g.tap('a');
  const count = (id) => P.inv.reduce((s, x) => s + (x?.id === id ? x.n : 0), 0);
  check('a trade takes the coins and gives the goods', count(I.coin) === 30 - cost && count(want) >= Math.min(n, 1));
  for (let i = 0; i < 5; i++) g.tap('a');
  check('each trade can only be made a few times a day', count(I.coin) === 30 - cost * 4);
  check('trading earns Trader', got.has('trader'));
  g.tap('b');
  check('B closes the trades', !S.ui);
}
// the bell sends everyone home
const bellAt = [village.x + 3, village.y + 2, village.z + 3];
d.interact({ id: B.bell, x: bellAt[0], y: bellAt[1], z: bellAt[2] }, g.k);
check('ringing the bell sends the village home', S.bellT?.[village.key] > 0);

// ---- rails and a minecart
const Y = 110, X0 = Math.floor(P.x) + 4, Z0 = Math.floor(P.z);
goTo(X0 + 0.5, Y + 3, Z0 + 0.5);
for (let x = X0 - 1; x <= X0 + 8; x++) for (let z = Z0 - 1; z <= Z0 + 6; z++) d.world.set(x, Y - 1, z, B.stone);
for (let x = X0; x <= X0 + 6; x++) d.world.set(x, Y, Z0, B.rail);           // along x...
for (let z = Z0 + 1; z <= Z0 + 4; z++) d.world.set(X0 + 6, Y, z, B.rail);   // ...then a corner and along z
check('rails in a line join end to end', railExits(d.world.getMeta(X0 + 2, Y, Z0)).sort().join() === '1,3');
check('a rail at a turn becomes a corner', railExits(d.world.getMeta(X0 + 6, Y, Z0)).sort().join() === '2,3');
const cart = d.spawnMob('cart', X0 + 0.5, Y, Z0 + 0.5, { kept: true });
S.mobs.push(cart);
d.mount(cart);
P.yaw = -Math.PI / 2;            // facing +x
g.ctl.y = -1; run(g, 0.8);
check('stick forward rolls the cart along the rails', cart.x > X0 + 1.5 && cart.x < X0 + 6.5 && Math.abs(cart.z - (Z0 + 0.5)) < 0.01);
run(g, 1); g.ctl.y = 0; run(g, 4);
check('it turns the corner and stops at the end of the line', Math.abs(cart.x - (X0 + 6.5)) < 0.01 && cart.z > Z0 + 4 && cart.z < Z0 + 5 && cart.v === 0);
check('it keeps to the rails', cart.y === Y);
P.hand = P.inv.findIndex((x, i) => i < 9 && !x);     // empty-handed (a fishing rod bought above would cast instead)
g.tap('x'); run(g, 0.2);
check('X gets out', !P.riding);

// ---- a barrel is storage
d.world.set(X0, Y, Z0 + 3, B.barrel);
d.interact({ id: B.barrel, x: X0, y: Y, z: Z0 + 3 }, g.k);
check('a barrel opens like a chest', S.ui?.screen === 'chest' && S.ui.chest.title === 'Barrel');
g.tap('b');

// ---- treasure maps
let map = null;
for (let i = 0; i < 400 && !map; i++) {
  const loot = chestLoot(SEED, i * 37, 60, i * 53, 'wreck');
  map = loot.find((s) => s?.id === I.tmap);
}
check('wrecks can hold a treasure map', !!map && map.dmg > 0);
const [tcx, tcz] = unpackSpot(map.dmg), t = smallSite(SEED, tcx, tcz);
check('a treasure map leads to a buried chest', t?.kind === 'treasure' && chestKind(SEED, t.x, t.y, t.z, t.y + 3) === 'treasure');
check('the nearest treasure is found from anywhere', !!nearestTreasure(SEED, 0, 0, 24));
const tChunk = generateChunk(SEED, t.cx, t.cz);
check('the chest is really buried there', tChunk.blocks[(t.x - t.cx * CHUNK) + (t.z - t.cz * CHUNK) * CHUNK + t.y * CHUNK * CHUNK] === B.chest);
goTo(t.x + 0.5, t.y + 12, t.z + 0.5);
d.interact({ id: B.chest, x: t.x, y: t.y, z: t.z }, g.k);
check('digging it up finds it and earns X Marks the Spot', !!S.found?.[t.key] && got.has('treasure'));
check('and it is full of riches', S.chests[`${t.x},${t.y},${t.z}`].filter(Boolean).length >= 3);
void REGION;
done();
