// Cragmoor checks, in plain Node: collecting (collect.js, bugs.js, beach.js, museum.js, daily.js, book.js).
// Catching a bug with a net, shells and a bottle washing up in the morning, digging a fossil and having it
// identified, the collection book counting entries and giving a set's reward, a curio placed as furniture,
// giving things to a museum (and a guest doing it through the host), shaking a tree once a day, birthdays and
// the travelling seller, the home rating's stars, and everything kept through a save (and an old save without
// any of it still loading).
//
//   node tools/tests/bots/cragmoor-collect.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { B, I, ITEMS, BLOCKS, SEA, dropsOf, slotName, iconCell, modelOf } from '../../../games/cragmoor/defs.js';
import { KINDS, CURIO_SLOT, decorKind, CASE_BLOCK } from '../../../games/cragmoor/furniture.js';
import { NET, SPECIMEN, CURIO, BUGS, SHELLS, FOSSILS, SHELL0, BOTTLE, UNKNOWN_FOSSIL, FOSSIL0, CURIOS, SETS, ENTRY_COUNT } from '../../../games/cragmoor/collect.js';
import { addItem } from '../../../games/cragmoor/inventory.js';
import { GUIDE } from '../../../games/cragmoor/guide.js';
import { flatSpot, SEED, LAND } from '../lib/cragmoor.mjs';

function fakeDB() {
  const m = new Map();
  return {
    m, get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), set: async (k, v) => { m.set(k, structuredClone(v)); },
    del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const g = await loadGame('cragmoor');
g.k.db = fakeDB();
const run = async (secs) => { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } };
g.debug.reset(g.k, SEED, LAND);
for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
g.tap('a'); g.tap('a'); g.tap('a');   // Singleplayer → New world: Plain (picked first) → Create
for (let i = 0; i < 200 && (g.debug.S.player.frozen || !g.debug.world.ready); i++) { g.game.update(1 / 60, g.k); await tick(); }
await run(0.5);
const d = g.debug, { museumRows, tradeRows } = d;
let S = d.S, P = S.player, w = d.world;
const got = new Set();
g.k.achieve = (id) => got.add(id);
d.setTime(0.3); S.timeLock = true; S.peaceful = true; S.mobs = [];
const [x, y, z] = flatSpot(d, { clear: 8 });
const Y = y + 1;
const count = (id, dmg) => P.inv.reduce((s, q) => s + (q?.id === id && (dmg == null || (q.dmg || 0) === dmg) ? q.n : 0), 0);
const hold = (id, n = 1, dmg = 0) => { P.inv.fill(null); P.inv[0] = { id, n, dmg }; P.hand = 0; };
const stand = (ax = x + 0.5, az = z + 0.5) => Object.assign(P, { x: ax, y: Y, z: az, vx: 0, vy: 0, vz: 0, seat: null });
const withRandom = (v, f) => { const r = Math.random; Math.random = () => v; try { return f(); } finally { Math.random = r; } };
stand(); await run(0.3);

// ---- what there is, in few ids
check('a bug net, a specimen and a curio: three item ids (249-251)', ITEMS[NET]?.key === 'net' && ITEMS[SPECIMEN]?.key === 'specimen' && ITEMS[CURIO]?.key === 'curio');
check('two new blocks: a dig spot and a museum case', BLOCKS[122]?.key === 'digspot' && BLOCKS[CASE_BLOCK]?.key === 'museumcase');
check('thirteen kinds of bug (twelve in the Bugs set, and the wild lands\' Bog Firefly), seven shells, ten fossils, all kinds of one item', BUGS.length === 13 && BUGS.filter((b) => !b.wild).length === 12 && SHELLS.length === 7 && FOSSILS.length === 10 && ITEMS[SPECIMEN].kinds.filter(Boolean).length === 13 + 7 + 1 + 1 + 10);
check('each kind has its own name and icon', ITEMS[SPECIMEN].kinds.every((k, dmg) => !k || (k.name && iconCell({ id: SPECIMEN, dmg }) === 256 + dmg)) && new Set(ITEMS[SPECIMEN].kinds.filter(Boolean).map((k) => k.name)).size === 32);
check('and its own model', modelOf(SPECIMEN, 3) !== modelOf(SPECIMEN, 4) && modelOf(I.apple) === I.apple);
const bag = new Array(4).fill(null);
addItem(bag, SPECIMEN, 1, 0); addItem(bag, SPECIMEN, 1, 1); addItem(bag, SPECIMEN, 1, 0);
check('stacks of different kinds never merge', bag[0].n === 2 && bag[1].dmg === 1 && bag[1].n === 1, JSON.stringify(bag));
check('a stack says what it is', slotName({ id: SPECIMEN, dmg: 0 }) === 'Meadow Flutterwing' && slotName({ id: SPECIMEN, dmg: SHELL0 + 6 }) === 'Pearl Moonshell');
check('the book has five sets of things, and Lands and Wonders', SETS.map((s) => s.key).join() === 'fish,bugs,shells,fossils,flowers,lands,wonders' && ENTRY_COUNT === 5 + 12 + 7 + 10 + 6);

// ---- bugs: they come out near you, and a net catches them
d.clearBugs();
for (let i = -3; i <= 3; i++) w.set(x + i, Y, z + 3, B.redbloom);
const flowerBug = () => d.bugList().some((b) => BUGS[b.kind].home === 'flowers');
for (let i = 0; i < 80 && !flowerBug(); i++) { await run(0.5); if (d.bugList().length >= 8) d.clearBugs(); }
check('bugs come out by day near flowers', flowerBug(), `${d.bugList().length} bugs`);
check('only a few at a time', d.bugList().length <= 8);
d.clearBugs();
hold(NET);
P.yaw = 0; P.pitch = 0;
const bug = d.addBug(1, { x: P.x, y: P.y + 1.6, z: P.z - 1.5 });
check('a bug just in front is in reach', d.bugInReach() === bug);
const before = count(SPECIMEN, 1);
check('swinging the net catches it', d.swingNet(g.k) && count(SPECIMEN, 1) === before + 1 && !d.bugList().includes(bug));
check('the net wears', (P.inv[0]?.dmg || 0) > 0);
check('and says what you caught', S.stats.bugs >= 1);
d.addBug(0, { x: P.x, y: P.y + 1.6, z: P.z - 1.5 });
g.ctl.held = new Set(); g.tap('x');
check('pressing X with the net in hand catches too', count(SPECIMEN, 0) === 1);
d.addBug(0, { x: P.x, y: P.y + 1.6, z: P.z + 2 });
check('a bug behind you gets away', !d.bugInReach());
d.clearBugs();
d.setTime(0.75);
for (let i = 0; i < 40 && !d.bugList().some((b) => BUGS[b.kind].glow); i++) await run(0.5);
check('at night, glowing bugs', d.bugList().some((b) => BUGS[b.kind].glow) && d.bugList().every((b) => BUGS[b.kind].when !== 'day'));
d.clearBugs(); d.setTime(0.3);

// ---- the book counts what you have
await run(0.6);
check('caught bugs are in the book', d.setCount(SETS[1]) === 2 && S.book.got[`${SPECIMEN}:1`]);
P.inv.fill(null);
for (const id of [189, 190, 191, 192]) addItem(P.inv, id, 1);
await run(0.6);
check('fish in your bag count', d.setCount(SETS[0]) === 4 && !S.book.rewards.fish);
addItem(P.inv, 193, 1);
await run(0.6);
check('a complete set gives its reward', S.book.rewards.fish === 1 && count(CURIO, 0) === 1 && got.has('collector'), JSON.stringify(S.book.rewards));
await run(0.6);
check('only once', count(CURIO, 0) === 1);
check('the book counts every entry found', d.foundCount() === 7, `${d.foundCount()}`);
check('things you no longer carry stay in the book', (P.inv.fill(null), await run(0.6), d.foundCount() === 7));

// ---- a curio goes down as furniture, and comes back up as itself
hold(CURIO, 1, 0);
P.yaw = 0;
check('the Fish Tank goes down', d.place({ x: x + 2, y, z, id: w.get(x + 2, y, z), face: [0, 1, 0] }, g.k));
const ck = decorKind(w.get(x + 2, Y, z), w.getMeta(x + 2, Y, z));
check('as a Fish Tank', ck?.key === 'fishtank' && ck.index === CURIO_SLOT && !P.inv[0]);
check('breaking it gives the Fish Tank back', dropsOf(w.get(x + 2, Y, z), Math.random, w.getMeta(x + 2, Y, z))[0]?.join() === `${CURIO},1,0`);
check('every curio has a model and a name', CURIOS.every((c, i) => c.blockId && ITEMS[CURIO].kinds[i].name === c.name));

// ---- the shore each morning
S.day += 1;
const loose0 = S.loose.length;
S.digSpots = []; S.shoreWait = 0;
for (let i = 0; i < 12; i++) d.tickShore(5);
const washed = S.loose.slice(loose0).filter((l) => l.item === SPECIMEN);
check('shells wash up on the beach in the morning', washed.some((l) => l.dmg >= SHELL0 && l.dmg < SHELL0 + 7), `${washed.length}`);
check('on sand by the water', washed.every((l) => w.get(Math.floor(l.x), Math.floor(l.y - 0.3), Math.floor(l.z)) === B.sand));
check('a handful a day', washed.length <= 6);
for (let i = 0; i < 6; i++) d.tickShore(5);
check('and no more until tomorrow', S.loose.filter((l) => l.item === SPECIMEN).length === washed.length + S.loose.slice(0, loose0).filter((l) => l.item === SPECIMEN).length);
check('rare shells are rare', (() => { let pearls = 0, n = 4000; for (let i = 0; i < n; i++) if (d.rollShell() === SHELL0 + 6) pearls++; return pearls > 0 && pearls < n * 0.05; })());
check('dig spots appear in the ground', S.digSpots.length >= 1 && S.digSpots.every(([a, b, c]) => w.get(a, b, c) === B.digspot), JSON.stringify(S.digSpots));
const shell = washed[0];
if (shell) { stand(shell.x, shell.z); P.y = shell.y; await run(1); }
check('walking over a shell picks it up', shell && count(SPECIMEN, shell.dmg) >= 1);

// ---- a message in a bottle
hold(SPECIMEN, 1, BOTTLE);
const coins0 = count(I.coin);
check('a bottle opens', withRandom(0.5, () => d.openBottle(g.k)) && count(SPECIMEN, BOTTLE) === 0 && count(I.coin) > coins0);
hold(SPECIMEN, 1, BOTTLE);
withRandom(0.1, () => d.openBottle(g.k));
check('and sometimes holds a treasure map', count(I.tmap) === 1);

// ---- fossils
stand();
const fx = x - 2, fz = z - 2;
w.set(fx, y, fz, B.digspot, 0);
hold(I[Object.keys(I).find((k) => /shovel/.test(k) && ITEMS[I[k]]?.tool)] ?? I.stick);
S.creative = false;
const l0 = S.loose.length;
d.breakBlock({ x: fx, y, z: fz, id: B.digspot }, g.k);
check('digging cracked earth turns up an unknown fossil', S.loose.slice(l0).some((l) => l.item === SPECIMEN && l.dmg === UNKNOWN_FOSSIL));
check('and leaves plain ground, not a hole', w.get(fx, y, fz) === B.dirt);
w.set(fx, y, fz, B.digspot, 1);
d.breakBlock({ x: fx, y, z: fz, id: B.digspot }, g.k);
check('a beach dig spot leaves sand', w.get(fx, y, fz) === B.sand);
w.set(fx, y, fz, B.turf);
P.inv.fill(null); P.inv[0] = { id: SPECIMEN, n: 2, dmg: UNKNOWN_FOSSIL }; P.inv[1] = { id: I.coin, n: 5 };
const curator = { type: 'villager', prof: 'curator', village: 'museum:test', house: 0, x: P.x, y: P.y, z: P.z, name: 'Dr. Test' };
const row = museumRows(curator).find((r) => /Identify/.test(r.text));
check('the curator offers to identify a fossil', row && !row.dim);
row.change();
const fossil = P.inv.find((s) => s?.id === SPECIMEN && s.dmg >= FOSSIL0);
check('and it becomes one of the ten fossils', fossil && fossil.dmg < FOSSIL0 + 10 && count(SPECIMEN, UNKNOWN_FOSSIL) === 1 && count(I.coin) === 4);
const cart = { ...curator, prof: 'cartographer' };
check('a cartographer can identify them too', museumRows(cart).some((r) => /Identify/.test(r.text)));
check('and knows the way to a museum', /Museum/.test(d.museumWay(0, 0, 'Cartographer').title));
check('identifying favours fossils you don’t have', (() => { const n = new Set(); for (let i = 0; i < 300; i++) n.add(d.identify()); return n.size >= 8; })());
await run(0.6);

// ---- shaking a tree
P.inv.fill(null);
const tx = x + 3, tz = z - 3;
w.set(tx, Y, tz, 0); w.set(tx, Y + 1, tz, 0);
d.growTree(tx, Y, tz, false);
const isTree = w.get(tx, Y, tz) === B.ashlog;
const l1 = S.loose.length;
check('using a trunk with an empty hand shakes the tree', isTree && withRandom(0.1, () => d.interact({ id: B.ashlog, x: tx, y: Y + 1, z: tz }, g.k)));
check('and crabapples fall', S.loose.slice(l1).some((l) => l.item === I.apple));
const l2 = S.loose.length;
withRandom(0.1, () => d.interact({ id: B.ashlog, x: tx, y: Y + 1, z: tz }, g.k));
check('only once a day per tree', S.loose.length === l2);
S.day += 1;
withRandom(0.1, () => d.interact({ id: B.ashlog, x: tx, y: Y, z: tz }, g.k));
check('again the next day', S.loose.length > l2);
hold(I.stick);
check('not with something in your hand', !d.shakeTree(tx, Y, tz, B.ashlog, g.k));
P.inv.fill(null);
w.set(x - 3, Y, z + 1, B.ashlog);
check('a lone log is no tree', !d.shakeTree(x - 3, Y, z + 1, B.ashlog, g.k));
w.set(x - 3, Y, z + 1, 0);

// ---- villagers: birthdays and gifts, and the travelling seller
const vil = { type: 'villager', prof: 'farmer', village: 'v:test', house: 2, name: 'Bram', x: P.x, y: P.y, z: P.z };
S.day = 28 * 3 + d.birthday(vil);
P.inv.fill(null);
check('on a villager’s birthday they have something for you', d.greet(vil, g.k) && count(I.honeycake) === 1 && /birthday/.test(S.banner?.title));
check('once a year', !d.greet(vil, g.k) || count(I.honeycake) === 1);
let sday = 0;
while (!d.sellerDay(sday) && sday < 50) sday++;
check('a travelling seller comes some days, not every day', sday < 50 && [...Array(30).keys()].some((n) => !d.sellerDay(n)));
check('with rare curios and furniture', d.sellerOffers(sday).some((o) => o[2] === CURIO && o[4] >= 6) && d.sellerOffers(sday).some((o) => ITEMS[o[2]]?.decor));
S.day = sday; S.daily = null; S.mobs = [];
d.tickTraveller(5);
const seller = S.mobs.find((m) => m.prof === 'traveller');
check('the seller turns up near you', seller && Math.hypot(seller.x - P.x, seller.z - P.z) < 14);
check('and sells what they carry', seller && d.offersOf(seller).length >= 4);
S.ui = { trader: seller };
check('the trade screen lists a curio by name', tradeRows().some((r) => r.get?.[0] === CURIO && r.get[2] >= 6));
S.ui = null;
S.mobs = [];

// ---- rating your home
S.bed = [x + 0.5, Y, z + 0.5];
for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) for (let h = 0; h < 4; h++) { const b = w.get(x + i, Y + h, z + j); if (b > 0 && b !== B.ashlog && b !== B.ashleaves && (BLOCKS[b].shape === 'decor' || BLOCKS[b].shape === 'cross')) w.set(x + i, Y + h, z + j, 0); }
const bare = d.rateHome();
check('a bare home gets one or two stars', bare && bare.stars <= 2, JSON.stringify(bare));
let n = 0;
for (const k of KINDS.filter((kk) => !kk.wall).slice(0, 18)) { w.set(x - 6 + (n % 6) * 2, Y, z + 5 + Math.floor(n / 6), k.blockId, k.index << 2); n++; }
const some = d.rateHome();
check('furniture raises the rating', some.stars > bare.stars && some.stars < 5, JSON.stringify(some));
for (let i = 0; i < 6; i++) { w.set(x - 7 + i, Y, z - 6, B.stone); w.set(x - 7 + i, Y, z - 5, B.painting, (0 << 2) | 2); }
for (let i = 0; i < 4; i++) w.set(x + 6, Y, z - 6 + i * 2, B.torch);
for (let i = 0; i < 3; i++) { const c = CURIOS[6 + i]; w.set(x + 6, Y, z + 2 + i * 2, c.blockId, c.index << 2); }
const full = d.rateHome();
check('a cozy home gets five stars', full.stars === 5, JSON.stringify(full));
S.rating = null;
P.inv.fill(null);
const r5 = d.announceRating('Test', true);
check('five stars earn coins, a rare curio and Dream Home', r5.stars === 5 && count(I.coin) >= 10 && count(CURIO) === 1 && got.has('five_star') && /★★★★★/.test(S.banner.name));
d.announceRating('Test', true);
check('the reward comes once a week', count(I.coin) === 10 && count(CURIO) === 1 && S.rating.stars === 5);
const deco = { type: 'villager', prof: 'decorator', village: 'v:test', house: 4, name: 'Ivy', x: P.x, y: P.y, z: P.z };
S.ui = { trader: deco };
check('a decorator will rate your home', tradeRows().some((r) => /Rate my home/.test(r.text)));
S.ui = null;

// ---- everything is kept through a save
const book0 = JSON.stringify(S.book), found0 = d.foundCount();
S.friends['v:test#2'] = 4;
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
for (let i = 0; i < 20; i++) await tick();
g.game.load(saved, g.k);
for (let i = 0; i < 30 && !d.world.chunkAt(x, z)?.blocks; i++) await run(0.2);
await run(0.5);
S = d.S; P = S.player; w = d.world;
check('the collection book is kept', JSON.stringify(S.book) === book0 && d.foundCount() === found0);
check('and the home rating, friends and dig spots', S.rating?.stars === 5 && S.friends['v:test#2'] === 4 && Array.isArray(S.digSpots));
const old = JSON.parse(JSON.stringify(saved));
for (const k of ['book', 'daily', 'friends', 'bdays', 'rating', 'digSpots']) delete old[k];
g.game.load(old, g.k);
for (let i = 0; i < 30 && !d.world.chunkAt(x, z)?.blocks; i++) await run(0.2);
S = d.S; P = S.player; w = d.world;
check('an older save without any of it loads, with an empty book', S.book && Object.keys(S.book.got).length === 0 && S.rating === null && S.digSpots.length === 0);
addItem(P.inv, 189, 1);
await run(0.6);
check('and fills it from what you carry', d.foundCount() >= 1);

// ---- a museum: give things, and they go on show in their cases
const site = d.museumWay(0, 0);
let museum = null;
for (let r = 0; r < 30 && !museum; r++) for (let dz = -r; dz <= r && !museum; dz++) for (let dx = -r; dx <= r && !museum; dx++) museum = d.museumAt(dx * 16, dz * 16);
check('there are museums in the world', !!museum && /Museum/.test(site.title));
Object.assign(P, { x: museum.x + 0.5, y: museum.y + 2, z: museum.z + 0.5, vx: 0, vy: 0, vz: 0 });
for (let i = 0; i < 80 && !(d.world.get(museum.x, museum.y, museum.z) > 0 && d.world.chunkAt(museum.x + 6, museum.z + 5)?.blocks); i++) await run(0.25);
const cases = d.casesOf(museum);
check('a museum has a glass case for every entry', cases.length === ENTRY_COUNT && cases.every((c) => w.get(c.x, c.y, c.z) === CASE_BLOCK), `${cases.filter((c) => w.get(c.x, c.y, c.z) === CASE_BLOCK).length}`);
S.mobs = [];
d.tickMuseums(5);
const cur = S.mobs.find((m) => m.prof === 'curator');
check('with a curator', cur && cur.village === museum.key);
const bugCase = cases.find((c) => c.set === 1 && c.entry === 0), shellCase = cases.find((c) => c.set === 2 && c.entry === 0);
hold(SPECIMEN, 2, 0);
d.useCase(bugCase.x, bugCase.y, bugCase.z, g.k);
check('using a case gives what you hold', S.chests[bugCase.key]?.[0]?.dmg === 0 && count(SPECIMEN, 0) === 1 && S.book.donated[`${SPECIMEN}:0`]);
check('and it’s on show', d.displayBits(1, 0).some((b) => b.item === modelOf(SPECIMEN, 0)));
d.useCase(bugCase.x, bugCase.y, bugCase.z, g.k);
check('the same thing again stays with you', count(SPECIMEN, 0) === 1);
hold(SPECIMEN, 1, SHELL0);
d.useCase(bugCase.x, bugCase.y, bugCase.z, g.k);
check('a shell given at a bug case goes into its own case', S.chests[shellCase.key]?.[0]?.dmg === SHELL0 && !P.inv[0]);
P.inv.fill(null);
P.inv[0] = { id: SPECIMEN, n: 1, dmg: 2 }; P.inv[1] = { id: SPECIMEN, n: 1, dmg: FOSSIL0 + 1 }; P.inv[2] = { id: I.apple, n: 3 };
S.ui = { trader: cur };
const give = tradeRows().find((r) => /Give everything/.test(r.text || ''));
give?.change();
S.ui = null;
check('the curator takes everything new in one go', d.shownCount(museum) === 4 && !P.inv[0] && !P.inv[1] && P.inv[2]?.n === 3, `${d.shownCount(museum)}`);
check('the book marks what you gave', Object.keys(S.book.donated).length === 4);
// a guest gives through the host
const T = d.T, sent = [];
T.s = { send: (type, data, to) => sent.push([type, data, to]), open: true }; T.role = 'guest';
const c3 = cases.find((c) => c.set === 1 && c.entry === 3);
hold(SPECIMEN, 1, 3);
d.useCase(c3.x, c3.y, c3.z, g.k);
const msg = sent.find(([t]) => t === 'display');
check('a guest asks the host to put it in the case', msg?.[1]?.k === c3.key && msg[1].put?.dmg === 3 && !P.inv[0]);
delete S.chests[c3.key];
T.role = 'host'; sent.length = 0;
T.got({ type: 'display', data: msg[1], from: 1 });
check('the host puts it on show for everyone', S.chests[c3.key]?.[0]?.dmg === 3 && sent.some(([t, dd]) => t === 'chest' && dd.k === c3.key));
T.got({ type: 'display', data: { k: c3.key, take: 1 }, from: 1 });
check('and a museum keeps what it’s given', S.chests[c3.key]?.[0]?.dmg === 3);
T.s = null; T.role = null;
for (let i = 0; i < 10; i++) { hold(SPECIMEN, 1, 4 + i); d.useCase(c3.x, c3.y, c3.z, g.k); }
check('giving ten things earns Patron', got.has('patron'));
check('the guide explains it all', ['Bugs and the bug net', 'Beachcombing', 'Fossils', 'Collection book', 'Museums', 'Daily life', 'Home rating'].every((t) => GUIDE.some(([n]) => n === t)));

done();
