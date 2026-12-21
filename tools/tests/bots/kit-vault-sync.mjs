// The vault's cloud sync (kit/vault-cloud.js) against the real platform server code (server/, run here on a
// free port with a fresh database: lib/platform-server.mjs; needs uv): a first launch makes a player; writes
// made offline upload once there's a connection; a second device signed in with the player code gets
// everything and both converge; a piece changed on both sides resolves (newest wins, high scores merge);
// a long time offline then reconnecting uploads every change; device-only records never leave the device;
// worlds sync as their own stores; a server that's down or never answers never holds up a save or a load.
//
//   node tools/tests/bots/kit-vault-sync.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud, worldUUID } from '../../../kit/vault-cloud.js';
import { makeScores } from '../../../kit/storage.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
try { srv = await startServer(); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const phone = () => createVault({ local: null, idb: null, report: false });
const sync = (v, o = {}) => createCloud(v, { url: srv.url, socket: false, ...o });

try {
  // ---------------------------------------------------------------- offline first, then online
  const A = phone();
  const ca = sync(A, { url: 'http://127.0.0.1:9' });          // nothing listens there: "offline"
  A.set('snake', 'store', 'speed', 4);
  A.set('platform', 'settings', 'sound', false);
  A.set('snake', 'device', 'graphics', 'low');
  await A.write('snake', 'save', 'slot', { v: 1, at: Date.now(), data: { len: 9 } });
  await ca.syncNow();
  check('offline: saving works, the cloud says offline, changes wait', A.status().cloud.state === 'offline' && A.get('snake', 'store', 'speed') === 4 && (await A.sync.dirtyStores()).length >= 2, A.status().cloud.state);
  ca.configure({ url: srv.url });
  await ca.syncNow();
  check('online: a player is made for this device on first sync', !!ca.player()?.id && !!ca.player()?.name && A.status().cloud.state === 'ok', JSON.stringify(A.status().cloud));
  check('…and everything waiting uploaded', !(await A.sync.dirtyStores()).length && A.status().cloud.pending === 0);
  const onServer = await ca._call('GET', '/api/me/saves/snake');
  check('the server holds the game’s pieces under <store>/<key>', onServer.pieces.some((p) => p.key === 'store/speed' && p.data.v === 4) && onServer.pieces.some((p) => p.key === 'save/slot'));
  check('device-only records never leave the device', !onServer.pieces.some((p) => p.key.startsWith('device/')), onServer.pieces.map((p) => p.key).join());

  // ---------------------------------------------------------------- a second device
  const B = phone(), cb = sync(B);
  const code = await ca.playerCode();
  check('the player code is six words', code.split('-').length === 6, code);
  await cb.signIn(code);
  await cb.syncNow();
  check('a second device signed in with the code gets everything', B.get('snake', 'store', 'speed') === 4 && B.get('platform', 'settings', 'sound') === false && (await B.read('snake', 'save', 'slot'))?.data.len === 9);
  check('the version and commit stamps ride along to the server and the second device', onServer.pieces.find((p) => p.key === 'store/speed')?.data.cm === 'dev' && onServer.pieces.find((p) => p.key === 'store/speed')?.data.sv === 1 && (await B.writtenBy('snake', 'save', 'slot')) === 'dev' && (await B.version('snake', 'save', 'slot')) === 1);
  check('…but not the first device’s own settings', B.get('snake', 'device', 'graphics', null) === null);
  check('…and is the same player', cb.player()?.id === ca.player()?.id);
  B.set('snake', 'store', 'speed', 6);
  await cb.syncNow(); await ca.syncNow();
  check('a change on one device reaches the other', A.get('snake', 'store', 'speed') === 6);

  // ---------------------------------------------------------------- both change the same piece
  A.set('snake', 'store', 'color', 'red');
  await wait(5);
  B.set('snake', 'store', 'color', 'blue');          // newer
  makeScores('snake', 10, A).submit(100);
  makeScores('snake', 10, B).submit(250);
  await ca.syncNow(); await cb.syncNow(); await ca.syncNow();
  check('a piece changed on both: the newest wins, on both devices', A.get('snake', 'store', 'color') === 'blue' && B.get('snake', 'store', 'color') === 'blue', `${A.get('snake', 'store', 'color')} / ${B.get('snake', 'store', 'color')}`);
  const sa = makeScores('snake', 10, A).list.map((e) => e.score).join(), sb = makeScores('snake', 10, B).list.map((e) => e.score).join();
  check('high scores from both devices merge', sa === '250,100' && sb === '250,100', `${sa} / ${sb}`);
  // a delete on one reaches the other
  B.del('snake', 'store', 'color');
  await cb.syncNow(); await ca.syncNow();
  check('a delete reaches the other device', A.get('snake', 'store', 'color', null) === null);

  // ---------------------------------------------------------------- long offline, then back
  ca.configure({ url: 'http://127.0.0.1:9' });
  for (let i = 0; i < 40; i++) A.set('knockabout', 'store', `k${i}`, i);
  for (let i = 0; i < 30; i++) await A.write('karts', 'db', `ghost${i}`, { t: new Float32Array([i, i + 0.5]) });
  await ca.syncNow();
  await ca.syncNow();
  check('offline for long: every change waits on the device', A.status().cloud.state === 'offline' && (await A.sync.dirtyOf('g:knockabout')).length === 40 && (await A.sync.dirtyOf('g:karts')).length === 30);
  ca.configure({ url: srv.url });
  await ca.syncNow(); await cb.syncNow();
  check('back online: all of it uploads and reaches the other device', B.get('knockabout', 'store', 'k39') === 39 && (await B.read('karts', 'db', 'ghost29'))?.t?.[1] === 29.5 && !(await A.sync.dirtyStores()).length);

  // ---------------------------------------------------------------- worlds
  const wid = '0b0e0a1c-3a4b-4c5d-8e6f-123456789abc';
  await ca.worldName('cragmoor', wid, 'Amber Mere');
  await A.write('cragmoor', `world.${wid}`, 'meta', { name: 'Amber Mere', seed: 5 });
  await A.write('cragmoor', `world.${wid}`, '3,-2', { b: new Uint8Array([1, 2, 3]), m: new Uint8Array([0]) });
  await ca.syncNow();
  const worlds = (await ca._call('GET', '/api/worlds')).worlds;
  check('a world is registered online under its id, with its name', worlds.some((w) => w.id === wid && w.name === 'Amber Mere' && w.game === 'cragmoor'), JSON.stringify(worlds.map((w) => [w.id, w.name])));
  await cb.syncNow();
  check('…and its pieces reach the other device as its own store', (await B.read('cragmoor', `world.${wid}`, '3,-2'))?.b?.[2] === 3 && (await B.read('cragmoor', `world.${wid}`, 'meta'))?.seed === 5);
  check('an older world id gets the same UUID on every device', worldUUID('cragmoor', 'w1abc') === worldUUID('cragmoor', 'w1abc') && /^[0-9a-f-]{36}$/.test(worldUUID('cragmoor', 'w1abc')));
  await A.dropStore('cragmoor', `world.${wid}`);
  await ca.dropWorld('cragmoor', wid);
  await ca.syncNow();
  check('a world deleted on the device is deleted online', !(await ca._call('GET', '/api/worlds')).worlds.some((w) => w.id === wid));

  // ---------------------------------------------------------------- a server that never answers
  const C = phone();
  const never = createCloud(C, { url: srv.url, socket: false, fetch: () => new Promise(() => {}), timeout: 60000 });
  never.syncNow();
  const t0 = Date.now();
  C.set('snake', 'store', 'x', 1);
  await C.write('snake', 'save', 'slot', { v: 1, data: 2 });
  const back = await C.read('snake', 'save', 'slot');
  check('a server that never answers never holds up a save or a load', back?.data === 2 && C.get('snake', 'store', 'x') === 1 && Date.now() - t0 < 500, `${Date.now() - t0} ms`);
  // a slow one too
  const D = phone();
  const slow = createCloud(D, { url: srv.url, socket: false, fetch: async (...a) => { await wait(1500); return fetch(...a); } });
  const s = slow.syncNow();
  const t1 = Date.now();
  D.set('snake', 'store', 'y', 2);
  await D.write('snake', 'db', 'z', 3);
  check('…nor does a slow one', D.get('snake', 'store', 'y') === 2 && (await D.read('snake', 'db', 'z')) === 3 && Date.now() - t1 < 500);
  await s;
  check('the slow one still syncs in the end', D.status().cloud.state === 'ok' && !!slow.player());

  // ---------------------------------------------------------------- names
  ca.setName('Moss Fox');
  await ca.syncNow(); await cb.syncNow();
  const me = await cb._call('GET', '/api/me');
  check('a new name reaches the server (and every device)', me.player.name === 'Moss Fox' && ca.player().name === 'Moss Fox');
  // "add me": a new device asks, a signed-in one lets it in
  const E = phone(), ce = sync(E, { pollMs: 200 });
  const ask = ce.addMe();
  await ask.ready;
  await ca.approve(ask.code);
  const who = await ask.done;
  check('"add me": a new device let in by a signed-in one becomes that player', who?.id === ca.player().id && ask.code.split('-').length === 3);
  const devs = await ca.devices();
  check('the player’s devices are listed', devs.length >= 3, devs.length);
} finally {
  await srv.stop();
}
done();
