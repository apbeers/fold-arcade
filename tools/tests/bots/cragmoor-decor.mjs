// Cragmoor checks, in plain Node: decorating a home (furniture.js, decor.js). Furniture made at a
// Workbench and put down facing you, lamps lighting a room, sitting on a chair and standing up, a
// painting on a wall changing its picture, things put on show in an item frame and on a pedestal and
// taken back, all kept through a save, the decorator's furniture trade, and a guest putting something
// on show through the host.
//
//   node tools/tests/bots/cragmoor-decor.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { B, I, ITEMS, RECIPES, DIRS, BLOCKS, dropsOf } from '../../../games/cragmoor/defs.js';
import { KINDS, PAINTINGS, decorKind, DECOR } from '../../../games/cragmoor/furniture.js';
import { meshChunk, decorFaces } from '../../../games/cragmoor/mesh.js';
import { FURNITURE_STOCK } from '../../../games/cragmoor/villagers.js';
import { EYE } from '../../../games/cragmoor/state.js';
import { flatSpot, levelGround, SEED, LAND } from '../lib/cragmoor.mjs';

// k.db in memory (as IndexedDB keeps it), so the world really saves and loads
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
const run = async (_, secs) => { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } };
g.debug.reset(g.k, SEED, LAND);
for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
g.tap('a'); g.tap('a'); g.tap('a');   // Singleplayer → New world: Plain (picked first) → Create
for (let i = 0; i < 200 && (g.debug.S.player.frozen || !g.debug.world.ready); i++) { g.game.update(1 / 60, g.k); await tick(); }
await run(g, 0.5);
const offersOf = (m) => g.debug.offersOf(m);
const d = g.debug, S = d.S, P = S.player, w = d.world;
const got = new Set();
g.k.achieve = (id) => got.add(id);
d.setTime(0.3); S.timeLock = true; S.peaceful = true; S.mobs = [];
const [x, y, z] = flatSpot(d);
levelGround(d, [x, y, z]);          // the room the tests below use, level in any land
const Y = y + 1;
const count = (id) => P.inv.reduce((s, q) => s + (q?.id === id ? q.n : 0), 0);
const stand = () => { Object.assign(P, { x: x - 2.5, y: Y, z: z + 0.5, vx: 0, vy: 0, vz: 0, seat: null }); };
const hold = (id, n = 1) => { P.inv.fill(null); P.inv[0] = { id, n }; P.hand = 0; };
stand(); await run(g, 0.3);

// ---- what there is
check('twenty-odd pieces of furniture, each an item with a recipe', KINDS.length >= 20 && KINDS.every((k) => ITEMS[I[k.key]]?.decor === k && RECIPES.some((r) => r.out === I[k.key])));
check('furniture shares a few block ids (no id per piece)', new Set(KINDS.map((k) => k.blockId)).size <= 5 && KINDS.every((k) => k.blockId < 128));
check('twenty original paintings', PAINTINGS.length >= 20);
check('every piece has a model', KINDS.every((k) => { let n = 0; decorFaces(k.blockId, k.index << 2 | 2, () => n++); return n >= 6; }));
check('breaking a piece gives back that piece', KINDS.every((k) => dropsOf(k.blockId, Math.random, k.index << 2 | 1)[0]?.[0] === I[k.key] || k.block === 'painting'));

// ---- placing furniture: it faces you
hold(I.chair, 4);
P.yaw = 0;                                     // looking north
check('a chair goes down', d.place({ x, y, z, id: w.get(x, y, z), face: [0, 1, 0] }, g.k) && w.get(x, Y, z) === B.decor);
const cm = w.getMeta(x, Y, z);
check('as a chair', decorKind(B.decor, cm)?.key === 'chair');
check('facing you (front to the south, toward the player)', (cm & 3) === 2, `facing ${cm & 3}`);
P.yaw = Math.PI / 2;                           // looking west
d.place({ x: x + 1, y, z, id: w.get(x + 1, y, z), face: [0, 1, 0] }, g.k);
check('turn and the next one faces you again (east)', (w.getMeta(x + 1, Y, z) & 3) === 1);
check('placing furniture counts it', S.stats.decor === 2);
check('the chair stands as a small model, not a full block', (() => { const b = BLOCKS[B.decor]; return b.shape === 'decor' && !b.opaque; })());

// ---- sitting
const eyeStand = Y + EYE;
d.interact({ id: B.decor, x, y: Y, z }, g.k);
check('using a chair sits you on it', !!P.seat && Math.abs(P.x - (x + 0.5)) < 0.01);
check('your eyes come down when you sit', P.y + EYE < eyeStand - 0.25, `${(P.y + EYE - Y).toFixed(2)} above the floor`);
check('and you face where the chair faces', Math.abs(Math.sin(P.yaw)) < 0.01 && Math.cos(P.yaw) < 0);
await run(g, 1);
check('you stay seated', !!P.seat && Math.abs(P.x - (x + 0.5)) < 0.01);
g.tap('a');
check('jumping stands you up', !P.seat);
await run(g, 0.5);
check('standing in front of it, on the floor', Math.abs(P.y - Y) < 0.05 && Math.floor(P.z) === z + 1, `y ${P.y.toFixed(2)} z ${P.z.toFixed(2)}`);
d.interact({ id: B.decor, x, y: Y, z }, g.k);
g.ctl.y = -1; await run(g, 0.1); g.ctl.y = 0;
check('moving the stick stands you up too', !P.seat);
stand();
w.set(x + 1, Y, z, 0, 0);

// ---- a lamp lights the room
hold(I.lamp);
w.set(x + 6, Y + 3, z, B.stone);       // nothing changes in the light without a mesh: let it build
d.place({ x: x + 6, y, z, id: w.get(x + 6, y, z), face: [0, 1, 0] }, g.k);
check('a lamp goes down', w.get(x + 6, Y, z) === B.decorlit);
for (let i = 0; i < 20 && w.light(x + 7, Y, z).blk < 10; i++) await run(g, 0.2);
check('it lights the room like a torch', w.light(x + 6, Y, z).blk >= 13 && w.light(x + 7, Y, z).blk >= 12, `${w.light(x + 6, Y, z).blk}, ${w.light(x + 7, Y, z).blk}`);
const mesh = meshChunk([...Array(9)].map((_, i) => { const c = w.chunkAt(x + ((i % 3) - 1) * 16, z + (Math.floor(i / 3) - 1) * 16); return c?.blocks || new Uint8Array(16 * 16 * 128); }), w.chunkAt(x, z).meta);
check('furniture is part of the chunk mesh', mesh.solid.index.length > 0 && !mesh.solid.pos.some(Number.isNaN));

// ---- a painting on a wall
w.set(x + 4, Y, z + 3, B.stone);
hold(I.painting, 2);
check('a painting does not go on the floor', !d.place({ x: x + 4, y, z: z + 2, id: w.get(x + 4, y, z + 2), face: [0, 1, 0] }, g.k));
check('it hangs on a wall', d.place({ x: x + 4, y: Y, z: z + 3, id: B.stone, face: [0, 0, -1] }, g.k) && w.get(x + 4, Y, z + 2) === B.painting);
check('facing out from the wall', (w.getMeta(x + 4, Y, z + 2) & 3) === 0);
const pic = w.getMeta(x + 4, Y, z + 2) >> 2;
d.interact({ id: B.painting, x: x + 4, y: Y, z: z + 2 }, g.k);
check('using it changes the picture', (w.getMeta(x + 4, Y, z + 2) >> 2) === (pic + 1) % PAINTINGS.length && (w.getMeta(x + 4, Y, z + 2) & 3) === 0);
check('and names it', S.toast?.text?.includes(PAINTINGS[(pic + 1) % PAINTINGS.length]));
for (let i = 0; i < PAINTINGS.length - 1; i++) d.interact({ id: B.painting, x: x + 4, y: Y, z: z + 2 }, g.k);
check('round every picture and back', (w.getMeta(x + 4, Y, z + 2) >> 2) === pic);
const before = S.loose.length;
w.set(x + 4, Y, z + 3, 0, 0);
check('take the wall away and the painting falls', w.get(x + 4, Y, z + 2) === 0 && S.loose.slice(before).some((l) => l.item === I.painting));
S.loose = [];

// ---- showing things off
w.set(x + 2, Y, z + 4, B.stone);
hold(I.itemframe);
d.place({ x: x + 2, y: Y, z: z + 4, id: B.stone, face: [0, 0, -1] }, g.k);
check('an item frame hangs on a wall', w.get(x + 2, Y, z + 3) === B.display && decorKind(B.display, w.getMeta(x + 2, Y, z + 3)).key === 'itemframe');
const fk = `${x + 2},${Y},${z + 3}`;
d.interact({ id: B.display, x: x + 2, y: Y, z: z + 3 }, g.k);
check('with nothing in hand it tells you what to do', !S.chests[fk] && /on show/.test(S.toast?.text || ''));
hold(I.heartblade);
d.interact({ id: B.display, x: x + 2, y: Y, z: z + 3 }, g.k);
check('use it holding something: it goes on show', S.chests[fk]?.[0]?.id === I.heartblade && count(I.heartblade) === 0);
check('putting something on show earns Curator', got.has('curator'));
const bits = d.displayBits(1, 0);
check('it is drawn there, flat against the frame', bits.some((b) => b.item === I.heartblade && Math.abs(b.x - (x + 2.5)) < 0.01 && b.z > z + 3.85 && b.z < z + 4));
d.interact({ id: B.display, x: x + 2, y: Y, z: z + 3 }, g.k);
check('use it again to take it back', !S.chests[fk] && count(I.heartblade) === 1);
hold(I.pedestal);
P.yaw = 0;
d.place({ x: x + 4, y, z: z + 1, id: w.get(x + 4, y, z + 1), face: [0, 1, 0] }, g.k);
const pk = `${x + 4},${Y},${z + 1}`;
hold(I.apple, 5);
d.interact({ id: B.display, x: x + 4, y: Y, z: z + 1 }, g.k);
check('a pedestal shows one of what you hold', S.chests[pk]?.[0]?.id === I.apple && S.chests[pk][0].n === 1 && count(I.apple) === 4);

// ---- everything survives a save
const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
for (let i = 0; i < 20; i++) await tick();
const keep = { chair: w.getMeta(x, Y, z), pic: w.getMeta(x + 4, Y, z + 2) };
g.game.load(saved, g.k);
for (let i = 0; i < 30 && !d.world.chunkAt(x, z)?.blocks; i++) await run(g, 0.2);
await run(g, 0.5);
const w2 = d.world;
check('furniture is still there after loading', w2.get(x, Y, z) === B.decor && w2.getMeta(x, Y, z) === keep.chair && w2.get(x + 6, Y, z) === B.decorlit);
check('the pedestal still shows the apple', d.S.chests[pk]?.[0]?.id === I.apple);
check('and the count of furniture placed', d.S.stats.decor >= 4);
const S2 = d.S, P2 = S2.player;
// breaking a pedestal drops what's on it
P2.x = x + 2.5; P2.z = z + 1.5;
await tick();
const before2 = S2.loose.length;
S2.creative = false;
d.breakBlock({ x: x + 4, y: Y, z: z + 1, id: B.display }, g.k);
check('breaking a pedestal drops it and what was on it', S2.loose.slice(before2).some((l) => l.item === I.apple) && S2.loose.slice(before2).some((l) => l.item === I.pedestal) && !S2.chests[pk]);

// ---- Homemaker
P2.inv.fill(null); P2.inv[0] = { id: I.rug, n: 16 }; P2.hand = 0;
for (let i = 0; i < 8; i++) d.place({ x: x - 6 + i, y, z: z - 3, id: w2.get(x - 6 + i, y, z - 3), face: [0, 1, 0] }, g.k);
check('ten pieces placed earn Homemaker', got.has('homemaker'), `${S2.stats.decor} placed`);
check('a rug is something you walk over', !BLOCKS[w2.get(x - 6, Y, z - 3)].solid);

// ---- the decorator's trade
const v = d.spawnMob('villager', P2.x, P2.y, P2.z);
Object.assign(v, { village: 'test-village', house: 6, prof: 'decorator', name: 'Rue' });
S2.mobs.push(v);
const offers = offersOf(v);
const sale = offers.findIndex(([gid, , wid]) => gid === I.coin && ITEMS[wid]?.decor);
check('the decorator sells furniture', sale >= 0 && offers.filter(([, , wid]) => ITEMS[wid]?.decor).length >= 4);
S2.day += 1;
const other = offersOf(v).map((o) => o[2]).join();
S2.day += 1;
const third = offersOf(v).map((o) => o[2]).join();
check('different pieces on different days', other !== offers.map((o) => o[2]).join() || third !== other);
S2.day -= 2;
P2.inv.fill(null); P2.inv[0] = { id: I.coin, n: 20 }; P2.hand = 1;
d.tradeWith(v, g.k);
const [, cost, want] = offers[sale];
S2.ui.cursor = sale; g.tap('a');
check('buying a piece takes the coins and gives the piece', count2(I.coin) === 20 - cost && count2(want) === 1);
g.tap('b');
function count2(id) { return P2.inv.reduce((s, q) => s + (q?.id === id ? q.n : 0), 0); }
check('the cook has a piece for sale too', offersOf({ ...v, prof: 'cook' }).some(([, , wid]) => ITEMS[wid]?.decor));
check('every piece for sale is real', FURNITURE_STOCK.every(([key]) => ITEMS[I[key]]?.decor));

// ---- a guest puts something on show through the host
const T = d.T, sent = [];
const fakeS = { send: (type, data, to) => sent.push([type, data, to]), open: true };
T.s = fakeS; T.role = 'guest';
w2.set(x + 1, Y, z + 6, B.stone);
w2.set(x + 1, Y, z + 5, B.display, (0 << 2) | 0);   // an item frame facing north
const gk = `${x + 1},${Y},${z + 5}`;
P2.inv.fill(null); P2.inv[0] = { id: I.compass, n: 1 }; P2.hand = 0;
d.interact({ id: B.display, x: x + 1, y: Y, z: z + 5 }, g.k);
const msg = sent.find(([t]) => t === 'display');
check('a guest asks the host to put it on show', msg?.[1]?.k === gk && msg[1].put?.id === I.compass && msg[2] === 0 && count2(I.compass) === 0);
// now as the host, hearing it
delete S2.chests[gk];
T.role = 'host'; sent.length = 0;
T.got({ type: 'display', data: msg[1], from: 1 });
check('the host puts it on show and tells everyone', S2.chests[gk]?.[0]?.id === I.compass && sent.some(([t, dd, to]) => t === 'chest' && dd.k === gk && to === undefined));
sent.length = 0;
T.got({ type: 'display', data: { k: gk, put: { id: I.apple, n: 1 } }, from: 2 });
check('a second guest putting something there gets theirs back', S2.chests[gk][0].id === I.compass && sent.some(([t, dd, to]) => t === 'displayback' && dd[0][0] === I.apple && to === 2));
sent.length = 0;
T.got({ type: 'display', data: { k: gk, take: 1 }, from: 1 });
check('a guest taking it gets it from the host', !S2.chests[gk] && sent.some(([t, dd, to]) => t === 'displayback' && dd[0][0] === I.compass && to === 1));
T.got({ type: 'display', data: { k: 'nonsense', take: 1 }, from: 1 });
T.role = 'guest'; sent.length = 0;
T.got({ type: 'displayback', data: [[I.compass, 1, 0]], from: 0 });
T.welcomed = true;
T.got({ type: 'displayback', data: [[I.compass, 1, 0]], from: 0 });
check('and the guest gets it back in their bag', count2(I.compass) >= 1);
T.s = null; T.role = null;

check('every decor block is in the list of pieces', Object.keys(DECOR).every((id) => BLOCKS[id]?.shape === 'decor'));
check('pieces facing every way keep inside their cell', KINDS.every((k) => [0, 1, 2, 3].every((f) => { let ok = true; decorFaces(k.blockId, k.index << 2 | f, (pts) => { for (const p of pts) if (p[0] < -0.001 || p[0] > 1.001 || p[2] < -0.001 || p[2] > 1.001) ok = false; }); return ok; })));
done();
