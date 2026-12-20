// Online servers, in plain Node with no Django: the world worker's host (server/world/host.mjs, the
// headless Cragmoor of server/world/cragmoor.mjs) behind a fake relay that does what Django's does
// (rooms, player numbers, the room's storage in memory, JSON on the wire), and two headless Cragmoor
// guests joining it through k.online's session as on the phones. Checks: the world opens, guests get
// welcomed and their chunks, a block one places reaches the other, the host has no player anyone
// sees, creatures spawn near the guests, and the world is still there after the server closes it
// and opens it again.
//
//   node tools/tests/bots/online.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { Session, Smooth } from '../../../kit/session.js';
import { createWorldHost } from '../../../server/world/host.mjs';
import { B } from '../../../games/cragmoor/defs.js';

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const wire = (v) => JSON.parse(JSON.stringify(v));
const ROOM = '7d1c2a40-0b6e-4c47-9a35-6c2f0e8d1a11';

// ---------------------------------------------------------------- a fake Django relay
const store = new Map();            // room -> Map(key -> value as stored, JSON)
const players = new Map();          // player number -> the guest's side of the link
const seen = [];                    // every message the world sent to a player
let ready = 0, failed = null, nextPlayer = 1;
const relay = {
  send(op) {
    op = wire(op);
    setImmediate(() => {
      if (op.op === 'ready') ready++;
      else if (op.op === 'failed') failed = op.reason;
      else if (op.op === 'msg') { seen.push(op.m); const p = players.get(op.player); if (p && !p.closed) p.queue.push(op.m); }
      else if (op.op === 'kick') { const p = players.get(op.player); if (p) { p.closed = true; p.open = false; players.delete(op.player); } }
      else if (op.op === 'db') {
        const db = store.get(op.room) || store.set(op.room, new Map()).get(op.room);
        let value = null;
        if (op.act === 'get') value = db.has(op.key) ? JSON.parse(db.get(op.key)) : null;
        else if (op.act === 'set') db.set(op.key, JSON.stringify(op.value));
        else if (op.act === 'del') db.delete(op.key);
        else if (op.act === 'keys') value = [...db.keys()].filter((k) => k.startsWith(op.prefix || ''));
        host.handle({ op: 'dbr', rid: op.rid, value });
      }
    });
  },
};
const host = createWorldHost({ send: (op) => relay.send(op), hz: 30, saveSecs: 1e9, log: () => {} });
const open = (name = 'Moorside') => host.handle({ op: 'open', room: ROOM, game: 'cragmoor', name, settings: { seed: 4242, mode: 'survival' } });

// A guest's k.online: an account, and sessions whose links go through the relay.
function fakeOnline(name, device) {
  const net = {
    pairing: false,
    pair: (asHost) => {
      if (asHost) return Promise.reject(new Error('an online server hosts itself'));
      const player = nextPlayer++;
      const link = {
        queue: [], open: true, closed: false, isHost: false, buffered: 0,
        send(m) { if (this.closed) return false; host.handle(wire({ op: 'msg', room: ROOM, player, m })); return true; },
        receive() { const q = this.queue; this.queue = []; return q; },
        close() { if (this.closed) return; this.closed = true; this.open = false; players.delete(player); host.handle({ op: 'leave', room: ROOM, player }); },
      };
      players.set(player, link);
      host.handle({ op: 'join', room: ROOM, player, device, name });
      return Promise.resolve(link);
    },
  };
  return {
    name, account: () => ({ id: device, name }), ensureAccount: async () => ({ id: device, name }),
    session: (id, opts) => new Session(net, opts), remember() {}, myServers: async () => [], serverInfo: async () => ({ id: ROOM, name: 'Moorside', game: 'cragmoor' }),
  };
}

const dbs = [];
function fakeDb() {
  const m = new Map();
  const db = { m, get: async (k) => structuredClone(m.get(k)) ?? null, set: async (k, v) => { m.set(k, structuredClone(v)); }, del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)) };
  dbs.push(db);
  return db;
}
async function guest(name, device, seed) {
  const g = await loadGame('cragmoor');
  g.k.db = fakeDb();
  g.k.net = { pairing: false, Smooth, session: (o) => new Session(g.k.net, o) };
  g.k.online = fakeOnline(name, device);
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
  g.tap('a'); g.tap('a'); g.tap('a');   // Singleplayer → New world: Plain (picked first) → Create
  for (let i = 0; i < 30; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
  return g;
}
// Step the guests in real time (the server steps on its own timer).
async function run(gs, secs) {
  const t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) { for (const g of gs) g.game.update(1 / 60, g.k); await sleep(16); }
}
async function until(gs, cond, secs = 15) {
  const t0 = Date.now();
  while (!cond() && Date.now() - t0 < secs * 1000) await run(gs, 0.1);
  return cond();
}

// ---------------------------------------------------------------- the world opens
open();
for (let i = 0; i < 400 && !ready && !failed; i++) await sleep(25);
check('the server’s world opens and says it’s ready', ready === 1 && !failed, failed || '');
const room = () => host.rooms.get(ROOM)?.world;
const W = room();
const meta = JSON.parse(store.get(ROOM)?.get('server:meta') || 'null');
check('a new world is made from the server’s settings', meta?.seed === 4242 && W?.S.seed === 4242 && W.S.worldId === meta.worldId && W.S.name === 'Moorside');
check('the server’s host has no player of its own', W.T.dedicated && W.S.player.dead === true && W.T.s.count === 0);

// ---------------------------------------------------------------- two guests join
const a = await guest('Mossy Wren', 'aaaaaaaa-0000-4000-8000-000000000001', 1);
const b = await guest('Amber Fox', 'bbbbbbbb-0000-4000-8000-000000000002', 2);
const joinA = a.debug.T.joinOnline({ id: ROOM, name: 'Moorside' });
await run([a], 0.2);
check('a guest joins the online server', await joinA && a.debug.T.guest && a.debug.T.online?.id === ROOM);
const welcomedA = await until([a], () => a.debug.T.welcomed && !a.debug.S.player.frozen, 20);
check('the guest is welcomed into the server’s world', welcomedA && a.debug.S.worldId === meta.worldId && a.debug.S.seed === 4242, `world ${a.debug.S.worldId}`);
const ca = a.debug.world.chunkAt(a.debug.S.player.x, a.debug.S.player.z);
check('the guest gets the ground under them', !!ca?.blocks);
const joinB = b.debug.T.joinOnline({ id: ROOM, name: 'Moorside' });
await run([a, b], 0.2);
await joinB;
const welcomedB = await until([a, b], () => b.debug.T.welcomed && !b.debug.S.player.frozen, 20);
check('a second guest joins too', welcomedB && b.debug.S.worldId === meta.worldId);
await run([a, b], 0.6);
check('each guest sees the other, by name', a.debug.S.others?.length === 1 && b.debug.S.others?.length === 1 && a.debug.T.nameOf(b.debug.T.s.me) === 'Amber Fox' && W.T.nameOf(a.debug.T.s.me) === 'Mossy Wren',
  `${a.debug.S.others?.length}, ${b.debug.S.others?.length}, ${a.debug.T.nameOf(b.debug.T.s.me)}`);
check('the host’s player is never sent', !seen.some((m) => m?.t === 'p' && m.f === 0) && !a.debug.T.players.has(0) && !b.debug.T.players.has(0));
check('the server keeps the guests' + '’ areas loaded', W.world.extra.length === 2);

// ---------------------------------------------------------------- a block one guest places reaches the other
const P = a.debug.S.player;
const x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 1;
const y = a.debug.world.surface(x, z) + 1;
a.debug.world.set(x, y, z, B.ashplanks, 0);
const sawB = await until([a, b], () => b.debug.world.get(x, y, z) === B.ashplanks, 10);
check('a block one guest places reaches the other', sawB && W.world.get(x, y, z) === B.ashplanks, `b sees ${b.debug.world.get(x, y, z)}, server ${W.world.get(x, y, z)}`);

// ---------------------------------------------------------------- creatures, around the guests only
const picks = Array.from({ length: 30 }, () => W.T.spawnAround());
check('creatures spawn around guests, never the server’s host', picks.every((p) => p && p !== W.S.player));
W.S.time = 0.75;                             // night: monsters come out
const near = () => W.S.mobs.some((m) => [a, b].some((g) => Math.hypot(m.x - g.debug.S.player.x, m.z - g.debug.S.player.z) < 64));
const spawned = await until([a, b], near, 25);
check('creatures spawn near the guests', spawned, `${W.S.mobs.length} creatures`);
check('the server’s host never dies or hungers', W.S.phase === 'play' && W.S.player.hp === 20 && W.S.player.food === 20);
const sawMobs = await until([a, b], () => a.debug.S.mobs.length > 0, 5);
check('guests see the server’s creatures', sawMobs);

// ---------------------------------------------------------------- each guest's own mode, on the server
// Guest a plays Peaceful, b Survival: the server's monsters leave a be and go for b; none spawn round a.
check('a guest may not play Creative on a Survival server', a.debug.S.setMode('creative') === false && !a.debug.S.creative);
a.debug.S.setMode('peaceful');
const figOf = (g) => W.S.others.find((f) => f.id === g.debug.T.s.me);
check('the server knows each guest’s own mode', await until([a, b], () => W.debug.playerMode(figOf(a)) === 'peaceful', 5) && W.debug.playerMode(figOf(b)) === 'survival');
{
  const hurts = [], orig = W.T.hurtGuest;
  W.T.hurtGuest = (who, ...r) => { hurts.push(who.id); return orig(who, ...r); };
  const ap = a.debug.S.player, bp = b.debug.S.player;
  const sham = W.debug.spawnMob('shambler', ap.x + 1, ap.y, ap.z);
  W.S.mobs.push(sham);
  const wentForB = await until([a, b], () => hurts.includes(b.debug.T.s.me), 15);
  check('a server’s monster beside a Peaceful guest goes for the Survival one instead', wentForB && !hurts.includes(a.debug.T.s.me), `hits ${hurts.join(',')}; a ${a.debug.T.s.me}, b ${b.debug.T.s.me}; b ${Math.hypot(bp.x - ap.x, bp.z - ap.z).toFixed(1)} m away`);
  W.T.hurtGuest = orig;
  W.S.mobs = W.S.mobs.filter((m) => m !== sham);
  let byA = 0;
  for (let i = 0; i < 40; i++) { const n0 = W.S.mobs.length; if (['shambler', 'skitter', 'spitter'].includes(W.debug.trySpawn(figOf(a)))) byA++; W.S.mobs.length = n0; }
  check('no monsters spawn round a Peaceful guest on the server', byA === 0, `${byA}`);
  b.debug.S.setMode('peaceful');
  await until([a, b], () => W.debug.everyonePeaceful(), 5);
  await run([a, b], 0.2);
  check('with every guest Peaceful the server has no monsters', W.debug.everyonePeaceful() && !W.S.mobs.some((m) => ['shambler', 'skitter', 'spitter'].includes(m.type)));
  b.debug.S.setMode('survival');
}

// ---------------------------------------------------------------- closed and opened again: the world is kept
a.debug.T.end('bye'); b.debug.T.end('bye');
await run([a, b], 0.3);
check('guests who leave play on in their own copy', !a.debug.T.s && a.debug.S.worldId === meta.worldId && a.debug.S.phase === 'play');
host.handle({ op: 'close', room: ROOM });
for (let i = 0; i < 200 && host.rooms.has(ROOM); i++) await sleep(25);
const kept = store.get(ROOM);
check('closing saves the world to the server’s storage', !host.rooms.has(ROOM) && !!kept.get('server:save') && [...kept.keys()].some((k) => k.startsWith(`${meta.worldId}:`) && /:-?\d+,-?\d+$/.test(k)),
  [...kept.keys()].slice(0, 6).join(' '));
check('…with its world format', JSON.parse(kept.get(`${meta.worldId}:format`) || 'null')?.v === 2);
kept.set(`${meta.worldId}:format`, JSON.stringify({ v: 1 }));     // as a server before world format 2 stored it
ready = 0;
open('Moorside');
for (let i = 0; i < 400 && !ready && !failed; i++) await sleep(25);
const W2 = room();
check('opened again, it’s the same world', ready === 1 && W2 && W2 !== W && W2.S.worldId === meta.worldId && W2.S.seed === 4242);
const c = await guest('Quiet Heron', 'cccccccc-0000-4000-8000-000000000003', 3);
await c.debug.T.joinOnline({ id: ROOM, name: 'Moorside' });
await until([c], () => c.debug.T.welcomed && !c.debug.S.player.frozen, 20);
const sawKept = await until([c], () => c.debug.world.get(x, y, z) >= 0, 10) && c.debug.world.get(x, y, z) === B.ashplanks;
check('what was built before is still there', sawKept && W2.world.get(x, y, z) === B.ashplanks, `${c.debug.world.get(x, y, z)}`);
check('a world stored before world format 2 opens and records it', JSON.parse(kept.get(`${meta.worldId}:format`) || 'null')?.v === 2);

// ---------------------------------------------------------------- a dropped connection, then the main menu
// The link goes quiet without closing (a phone asleep, the network gone): the guest is told, plays on
// alone, and the main menu works: it used to think it was still on the server and open nothing.
const cs = () => c.debug.S;
const linkOf = (g) => g.debug.T.s.links.get(0);
for (const [n, l] of players) if (l === linkOf(c)) players.delete(n);   // the server's messages no longer arrive
c.debug.T.quietLimit = 1;
await until([c], () => !c.debug.T.s, 5);
check('a connection that goes quiet ends, and says so', !c.debug.T.s && !c.debug.T.online && /Lost the connection/.test(cs().toast?.text || '') && cs().phase === 'play', cs().toast?.text);
cs().toTitle();
await run([c], 0.1);
const onlineRow = c.debug.multiRows().find((r) => r.copy?.id === meta.worldId);
check('the server’s world is listed in Multiplayer (an online server), not Singleplayer', onlineRow?.kind === 'online' && onlineRow.id === ROOM && !c.debug.savedWorlds().some((w) => w.id === meta.worldId), JSON.stringify(onlineRow && { kind: onlineRow.kind, id: onlineRow.id }));
const ownC = c.debug.savedWorlds()[0]?.id;
c.tap('a');
await until([c], () => cs().phase === 'play' && cs().worldId === ownC, 5);
check('from the main menu, Select World → A opens the phone’s own world', !!ownC && cs().worldId === ownC && cs().phase === 'play', `${cs().worldId} ${cs().phase}`);
// Multiplayer → Join goes back to the server
cs().toTitle(); await run([c], 0.1);
c.debug.homePage('multi');
c.debug.home.sel = c.debug.multiRows().findIndex((r) => r.id === ROOM);
c.tap('a');
const back = await until([c], () => c.debug.T.welcomed && !cs().player.frozen && cs().worldId === meta.worldId, 20);
check('Multiplayer → Join rejoins the server', back);
// the socket closes: the guest is told, and the menu opens worlds again
linkOf(c).closed = true; linkOf(c).open = false;
await run([c], 0.2);
check('a closed connection ends at once', !c.debug.T.s && /Lost the connection/.test(cs().toast?.text || ''), cs().toast?.text);
// reopening the app after it: the main menu, not "still on the server", and a world opens
const data = c.game.save(c.k);
const re = await loadGame('cragmoor');
Object.assign(re.store, c.store);
re.k.db = c.k.db; re.k.net = c.k.net; re.k.online = c.k.online;
re.game.init(re.k);
re.game.load(JSON.parse(JSON.stringify(data)), re.k, { opening: true });
await run([re], 0.1);
check('reopened: the main menu, not on a server', re.debug.S.phase === 'title' && re.debug.home.page === 'main' && !re.debug.T.s && !re.debug.T.online);
re.tap('a'); re.tap('a');
await until([re], () => re.debug.S.phase === 'play', 5);
check('…and Singleplayer → A opens a world', re.debug.S.phase === 'play' && re.debug.S.worldId === ownC);
await host.stopAll();
done();
process.exit(process.exitCode || 0);
