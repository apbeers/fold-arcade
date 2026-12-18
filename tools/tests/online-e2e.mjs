// Two headless Cragmoor guests on a real online server: Django (server/) and the world worker
// (server/world/main.mjs) already running at the URL given. Started by tools/tests/online-e2e.sh.
// The guests use the kit's own websocket link (kit/online.js connectPlay) and Session.
//
//   node tools/tests/online-e2e.mjs http://127.0.0.1:8790

import { loadGame, check, done } from './lib/kit-stub.mjs';
import { Session, Smooth } from '../../kit/session.js';
import { B } from '../../games/cragmoor/defs.js';

const URL_ = (process.argv[2] || 'http://127.0.0.1:8790').replace(/\/+$/, '');
globalThis.localStorage ||= { getItem: (k) => (k === 'fold-arcade.online-url' ? URL_ : null), setItem() {}, removeItem() {} };
const { connectPlay } = await import('../../kit/online.js');

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const api = async (path, method = 'GET', body) => {
  const r = await fetch(URL_ + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.json();
};

const health = await api('/api/health');
check('the server is up, with its world worker', health.ok && health.worker === true, JSON.stringify(health));
const da = await api('/api/devices', 'POST', {});
const db = await api('/api/devices', 'POST', {});
check('two accounts, each with a random name', !!da.id && !!db.id && da.id !== db.id && !!da.name, `${da.name}, ${db.name}`);
const server = await api('/api/servers', 'POST', { device: da.id, game: 'cragmoor', name: 'E2E Moor' });
check('a Cragmoor server is made', !!server.id && server.game === 'cragmoor');

function memDb() {
  const m = new Map();
  return { get: async (k) => structuredClone(m.get(k)) ?? null, set: async (k, v) => { m.set(k, structuredClone(v)); }, del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)) };
}
async function guest(dev, seed) {
  const g = await loadGame('cragmoor');
  g.k.db = memDb();
  g.k.net = { pairing: false, Smooth, session: (o) => new Session(g.k.net, o) };
  g.k.online = {
    name: dev.name, account: () => dev, ensureAccount: async () => dev, remember() {}, myServers: async () => [],
    session: (id, opts) => new Session({ pair: () => connectPlay(id, dev.id) }, opts),
  };
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
  g.tap('a');
  for (let i = 0; i < 30; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
  return g;
}
async function run(gs, secs) { const t0 = Date.now(); while (Date.now() - t0 < secs * 1000) { for (const g of gs) g.game.update(1 / 60, g.k); await sleep(16); } }
async function until(gs, cond, secs = 20) { const t0 = Date.now(); while (!cond() && Date.now() - t0 < secs * 1000) await run(gs, 0.1); return cond(); }

const a = await guest(da, 1), b = await guest(db, 2);
const okA = await a.debug.T.joinOnline(server);
check('guest A connects (the world opens on the worker)', okA === true);
const wA = await until([a], () => a.debug.T.welcomed && !a.debug.S.player.frozen, 40);
check('guest A is welcomed into the server’s world', wA, `phase ${a.debug.S.phase}`);
const okB = await b.debug.T.joinOnline(server);
const wB = okB && await until([a, b], () => b.debug.T.welcomed && !b.debug.S.player.frozen, 40);
check('guest B joins the same world', wB && b.debug.S.worldId === a.debug.S.worldId);
await run([a, b], 1);
check('they see each other, by name', a.debug.S.others?.length === 1 && a.debug.T.nameOf(b.debug.T.s.me) === db.name, `${a.debug.T.nameOf(b.debug.T.s.me)}`);
const P = a.debug.S.player, x = Math.floor(P.x) + 2, z = Math.floor(P.z) + 1, y = a.debug.world.surface(x, z) + 1;
a.debug.world.set(x, y, z, B.ashplanks, 0);
check('a block A places reaches B', await until([a, b], () => b.debug.world.get(x, y, z) === B.ashplanks, 10));
const info = await api(`/api/servers/${server.id}`);
check('the server lists who’s online', Array.isArray(info.online) && info.online.length === 2, JSON.stringify(info.online));
const mine = await api(`/api/devices/${db.id}/servers`);
check('B’s account remembers the server', mine.some((s) => s.id === server.id));
// cloud saves: a save slot and a world snapshot (typed arrays as base64), back as they went
const slot = { v: 3, at: Date.now(), data: { worldId: 'wabc', seed: 7 } };
await api(`/api/devices/${da.id}/saves/cragmoor/save`, 'PUT', { data: slot, version: 3 });
await api(`/api/devices/${da.id}/saves/cragmoor/${encodeURIComponent('world:wabc')}`, 'PUT', { data: { entries: [['wabc:0,0', { b: { $ta: 'Uint8Array', d: 'AQID' } }]], at: 1 }, version: 1 });
const list = await api(`/api/devices/${da.id}/saves`);
const back = await api(`/api/devices/${da.id}/saves/cragmoor/${encodeURIComponent('world:wabc')}`);
check('cloud saves go up and come back', list.length === 2 && back.data.entries[0][1].b.d === 'AQID', JSON.stringify(list.map((x) => x.slot)));
a.debug.T.end('bye'); b.debug.T.end('bye');
await run([a, b], 0.5);
done();
process.exit(process.exitCode || 0);
