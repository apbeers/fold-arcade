// The promise: a shared world is never lost (docs/saves.md). One world, made by the real Cragmoor in an old format and
// shared by two people, goes through everything that could take it: an update converting it, Clear, Erase all, deleting,
// leaving, being removed, signing out and in, another player on the phone, swapping who hosts, going back to an earlier
// day, a full phone, with and without a connection. After every step every copy that should have it has all of it, and
// at the end the real game opens it on each phone. Against the real platform server (a local one).
//
//   node games/cragmoor/tests/world-promise.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { makeWorlds, makeSave, openSaves } from '../../../kit/storage.js';
import { clearGame, eraseAll, archivedSaves, restoreArchived } from '../../../kit/archive.js';
import { startServer } from '../../../tools/tests/lib/platform-server.mjs';
import { legacyPhone, OLD_WORLD as WID } from './lib/legacy-phone.mjs';
import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const GAMES = ['cragmoor', 'snake'];

async function phone() {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false, roomEvery: 0 });
  const p = { v, c, worlds: makeWorlds('cragmoor', v, c), id: WID, get store() { return v.store('cragmoor', `world.${p.id}`); } };
  p.look = async () => { p.id = (uuid && await c.localWorld(uuid)) || p.id; return p; };      // (a phone it came down to knows it by its online id)
  p.offline = () => c.configure({ url: 'http://127.0.0.1:9' }); p.online = () => c.configure({ url: srv.url });
  p.archived = async () => (await archivedSaves(GAMES, v, c)).find((e) => e.kind === 'world' && (e.id === WID || e.uuid === uuid));
  p.play = async (fn) => {                                    // the real game opens it, does something, and leaves
    const g = await loadGame('cragmoor'), d = g.debug;
    g.k.worlds = p.worlds;
    g.k.save = makeSave('cragmoor', g.game.saveVersion, g.game.saveMigrations, await openSaves('cragmoor', v), v);
    g.game.init(g.k);
    const ok = await d.switchWorld(p.id);
    for (let i = 0; i < 2000 && ok && !(d.S.phase === 'play' && d.world?.ready && !d.S.player.frozen); i++) { g.game.update(1 / 60, g.k); await tick(); }
    const out = ok && d.S.phase === 'play' ? await fn(d) : null;
    await d.stashWorld(); d.toTitle(); p.worlds.playing(null); await tick(); await v.idle();
    return out;
  };
  return p;
}
const sync = async (...ps) => { for (const p of ps) await p.c.syncNow().catch(() => {}); };
let uuid = null, whole = null;
// The land and the shared parts of the save, as one string (not when it was saved, nor a picture of it).
async function copyOf(entries) {
  return JSON.stringify([...entries].filter(([k]) => !/^(player\.|kit\.|meta\.v)/.test(k)).map(([k, x]) => [k, k === 'meta' ? [x.seed, x.chests] : x]).sort(([a], [b]) => (a < b ? -1 : 1)), (k, x) => (ArrayBuffer.isView(x) ? [...x] : x));
}
const listed = async (p) => (await p.worlds.ids()).includes((await p.look()).id);
const has = async (p) => await listed(p) && (await copyOf(await p.store.entries(''))) === whole;
const step = async (what, ...ps) => {
  const all = [];
  for (const p of ps) all.push(await has(p));
  const fresh = await phone(); await fresh.c.syncNow(); await fresh.c.signIn(await ann.c.playerCode()); await fresh.c.syncNow();      // (what the server holds: a new phone of the owner)
  all.push(await has(fresh));
  await fresh.c.signOutDevice(fresh.c.device().id);
  check(`${what}: whole on every phone, and online`, all.every(Boolean), all.join());
};
const joined = async (p, by) => { await p.c.joinInvite((await by.c.invite(uuid)).code); await sync(p); };

const ann = await phone(), bob = await phone(), tab = await phone();
try {
  // ---------------------------------------------------------------- the old world, on Ann's phone, and Bob in it
  const old = await legacyPhone();
  for (const [k, x] of old.kv) {
    if (k === `cragmoor:save:${WID}`) await ann.store.set('meta', { ...x, shared: true });
    else if (k.startsWith(`cragmoor:${WID}:`)) await ann.store.set(k.slice(`cragmoor:${WID}:`.length), x);
  }
  const was = (await ann.store.get('meta')).sv;
  await ann.worlds.name(WID, 'Ours'); await sync(ann, bob); await bob.c.setName('Bob');
  uuid = (await ann.c.worldInfo('cragmoor', WID)).uuid;
  await joined(bob, ann); await sync(tab); await tab.c.signIn(await ann.c.playerCode()); await sync(tab);
  await bob.look(); await tab.look();
  const [x, y, z] = old.world.block;

  // ---------------------------------------------------------------- an update converts it
  const seen = await ann.play((d) => d.world.get(x, y, z)); await sync(ann, bob, tab);
  check('the real game opens the old world, converts it, and what was built is there', seen === old.world.blockId && was === 2 && (await ann.store.get('meta')).sv > was, `${seen} sv ${was} -> ${(await ann.store.get('meta')).sv}`);
  const days = await ann.c.worldDays('cragmoor', WID);
  check('…how it was before is kept online', days.some((q) => q.why === 'update'), JSON.stringify(days));
  whole = await copyOf(await ann.store.entries(''));
  check('(there is something to lose)', whole.length > 1000, String(whole.length));
  await step('converted', ann, bob, tab);

  // ---------------------------------------------------------------- Clear and Erase all, by either, online and not
  for (const p of [bob, ann, tab]) { await clearGame('cragmoor', p.v, p.c); p.offline(); await clearGame('cragmoor', p.v, p.c); await eraseAll(GAMES, p.v, p.c); p.online(); await eraseAll(GAMES, p.v, p.c); }
  await sync(ann, bob, tab, ann, bob);
  await step('Clear and Erase all on every phone', ann, bob, tab);

  // ---------------------------------------------------------------- Bob leaves, is removed, comes back
  await bob.worlds.remove(bob.id); await sync(bob, ann, tab);
  await step('Bob left', ann, tab);
  await joined(bob, ann);
  await step('…and came back', ann, bob);
  await ann.c.removeMember(uuid, bob.c.player().id); await sync(bob, ann);
  await step('Bob was removed', ann, tab);
  await joined(bob, ann);
  await step('…and let back in', ann, bob);

  // ---------------------------------------------------------------- deleted by its owner, each way round
  await ann.worlds.remove(WID); await sync(ann, bob);
  await step('Delete without having been asked does nothing', ann, bob);
  await ann.worlds.remove(WID, { everyone: true }); await sync(ann, bob, tab);
  check('deleted, it’s gone from every list', !(await listed(ann)) && !(await listed(bob)) && !(await listed(tab)));
  await restoreArchived(await ann.archived(), ann.v, ann.c); await sync(ann, bob, tab);
  await step('…and restored', ann, bob, tab);
  tab.offline(); await tab.worlds.remove(tab.id, { everyone: true });            // deleted on the other device, offline
  await ann.worlds.remove(WID, { everyone: true }); await sync(ann);
  await restoreArchived(await ann.archived(), ann.v, ann.c); await sync(ann); tab.online(); await sync(tab, ann, bob, tab);
  await step('an old delete, sent after it was restored', ann, bob, tab);
  await ann.worlds.remove(WID, { everyone: true }); await sync(ann); for (let i = 0; i < 3; i++) await ann.c.makeRoom();
  await restoreArchived(await ann.archived(), ann.v, ann.c); await sync(ann, bob, tab);
  await step('deleted, taken off a full phone, restored', ann, bob, tab);

  // ---------------------------------------------------------------- signed out, another player, back in
  const code = await ann.c.playerCode(), hers = ann.c.device().id;
  await tab.c.signOutDevice(hers); await sync(ann); await sync(ann);
  check('signed out by another device, the phone still has the world', await has(ann));
  await ann.c.signIn(code); await sync(ann);
  await step('…and signed in again', ann, bob, tab);
  const cat = await phone(); await sync(cat);
  await tab.c.signIn(await cat.c.playerCode()); await sync(tab, cat); await clearGame('cragmoor', tab.v, tab.c); await eraseAll(GAMES, tab.v, tab.c); await sync(tab, cat);
  await step('another player on one of the phones, who clears it', ann, bob);
  await tab.c.signIn(code); await sync(tab);
  await step('…and Ann again', ann, bob, tab);

  // ---------------------------------------------------------------- who hosts changes hands
  const enter = async (p) => {
    const ws = new WebSocket(`${srv.url.replace('http', 'ws')}/ws`), token = p.v.get('platform', 'device', 'cloud').token;
    const next = (t) => new Promise((r) => { ws.addEventListener('message', function on(e) { if (JSON.parse(e.data).t === t) { ws.removeEventListener('message', on); r(); } }); });
    await new Promise((r) => { ws.onopen = r; });
    const hi = next('welcome'); ws.send(JSON.stringify({ t: 'hello', token })); await Promise.race([hi, tick(300)]);
    const inside = next('entered'); ws.send(JSON.stringify({ t: 'enter', world: uuid })); await inside;
    return ws;
  };
  const sa = await enter(ann), sb = await enter(bob);
  for (const [host, guest] of [[ann, bob], [bob, ann], [ann, bob]]) {
    const { epoch } = await host.c.request('POST', `/api/worlds/${uuid}/host/claim`);
    host.c.worldRole(uuid, 'host', epoch); guest.c.worldRole(uuid, 'guest');
    await guest.store.set('0,0', { junk: 'a guest’s own idea of the land' });            // (a guest's copy never goes over the host's)
    const mine = await host.store.get('meta'); await host.store.set('meta', { ...mine, day: (mine.day || 0) + 1 });
    await sync(host, guest);
    await host.c.request('POST', `/api/worlds/${uuid}/host/release`, { epoch });
    host.c.worldRole(uuid, null); 
    // (what the game does when a guest comes out: its copy becomes the host's)
    const land = await host.store.get('0,0'); if (land == null) await guest.store.del('0,0'); else await guest.store.set('0,0', land);
    guest.c.worldRole(uuid, null); await sync(host, guest, host);
  }
  sa.close(); sb.close(); await tick(100);
  await step('hosted by one, then the other, and back', ann, bob);

  // ---------------------------------------------------------------- wrecked, and taken back to an earlier day
  for (const k of await ann.store.keys('')) if (/^-?\d+,-?\d+$/.test(k)) await ann.store.set(k, { wrecked: 1 });
  bob.offline(); await bob.store.set('5,5', { b: 'only on Bob’s phone' });
  await sync(ann, tab);
  const back = await ann.c.worldDays('cragmoor', WID);
  check('(a day to go back to)', back.length > 0);
  await ann.c.goBack('cragmoor', WID, back.find((q) => q.why === 'update').id); bob.online(); await sync(bob, ann, tab, bob);
  check('taken back to before the update: the save of then, the same on every phone', (await ann.store.get('meta')).sv === was && (await copyOf(await ann.store.entries(''))) === (await copyOf(await bob.store.entries(''))) && !(await ann.store.get('5,5')));

  // ---------------------------------------------------------------- the real game, on each
  for (const [name, p] of [['Ann’s phone', ann], ['Ann’s tablet', tab]]) {
    const r = await p.play((d) => [d.world.get(x, y, z), d.S.name].join()); await sync(p, ann, bob);
    check(`${name}: the real game opens it, and what was built is there`, r?.startsWith(`${old.world.blockId},`), String(r));
  }
} finally {
  await srv.stop();
}
done();
