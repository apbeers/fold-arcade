// Each player's own things in a shared Cragmoor world (k.worlds.mine, games/cragmoor/worlds.js myPart), with
// the real platform server: a world from before (one record held whoever saved last) opens on both phones with
// each player's own bag and place, none lost and none twice; after that neither overwrites the other's; they
// follow the player to another device; someone new starts with an empty bag; old saves of worlds nobody shares
// open as they were.
//
//   node games/cragmoor/tests/own.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { makeWorlds, makeSave, openSaves } from '../../../kit/storage.js';
import { startServer } from '../../../tools/tests/lib/platform-server.mjs';
import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const tick = () => new Promise((r) => setTimeout(r, 0));

async function phone() {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false });
  const g = await loadGame('cragmoor');
  g.k.worlds = makeWorlds('cragmoor', v, c);
  g.k.save = makeSave('cragmoor', g.game.saveVersion, g.game.saveMigrations, await openSaves('cragmoor', v), v);
  g.game.init(g.k);
  const p = { v, c, g, d: g.debug, meta: (id) => v.store('cragmoor', `world.${id}`) };
  p.open = async (id) => {
    await p.c.syncNow();
    const ok = await p.d.switchWorld(id);
    for (let i = 0; i < 1200 && ok && !(p.d.S.phase === 'play' && p.d.world?.ready && !p.d.S.player.frozen); i++) { g.game.update(1 / 60, g.k); await tick(); }
    return ok;
  };
  p.leave = async () => { await p.d.stashWorld(); p.d.toTitle(); await tick(); await v.idle(); await p.c.syncNow(); };
  p.bag = () => p.d.S.player.inv.filter(Boolean).map((s) => `${s.id}x${s.n}`).join();
  p.carry = (id, n) => { const inv = p.d.S.player.inv; inv.fill(null); inv[0] = { id, n, dmg: 0 }; };
  return p;
}

try {
  const ann = await phone(), bob = await phone();
  const inv = (id, n) => { const b = ann.d.S.player.inv.slice().fill(null); b[0] = { id, n, dmg: 0 }; return b; };
  const { x, y, z } = { x: 0.5, y: 90, z: 0.5 };
  // a world as version 1 saved it: the player inside the shared 'meta'
  const v1 = (id, item, n, at, more = {}) => ({ name: 'Ours', shared: true, online: id, seed: 7, worldId: id, time: 0.2, day: 3, spawn: [x, y, z], chests: {}, growers: {}, guests: {}, animals: [], loose: [], stats: { mined: n, placed: 0, kills: 0, crafted: 0 }, goals: { wood: 1 }, seen: {}, player: { x: x + n, y, z, yaw: 0, pitch: 0, hp: 20, food: 20, exhaust: 0, air: 10, inv: inv(item, n), armor: [null, null, null, null], hand: 0 }, savedAt: at, sv: 1, ...more });
  const wid = ann.g.k.worlds.newId(), t = Date.now() - 1e6;
  await ann.meta(wid).set('meta', v1(wid, 1, 11, t)); await ann.c.syncNow();
  await bob.c.syncNow();
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cragmoor', wid)).uuid)).code); await bob.c.syncNow();
  await bob.meta(wid).set('meta', v1(wid, 2, 22, t + 1000)); await bob.c.syncNow();      // Bob saved last
  await ann.c.syncNow();
  check('(before: the shared world holds one player, whoever saved last)', (await ann.meta(wid).get('meta')).player.inv[0].n === 22);

  await ann.open(wid);
  check('an old shared world opens with your own bag, not the last player’s', ann.bag() === '1x11' && ann.d.S.stats.mined === 11, ann.bag());
  await ann.leave();
  const now = await ann.meta(wid).get('meta');
  check('…and the world’s record holds no player any more', now.sv === ann.d.F.save && !now.player && !now.goals && now.day >= 3);
  await bob.open(wid);
  check('…and the other player gets theirs, though the world was converted first', bob.bag() === '2x22' && bob.d.S.stats.mined === 22, bob.bag());

  // both play on, in turn
  bob.carry(2, 5); bob.d.S.player.hp = 7;
  await bob.leave();
  await ann.open(wid);
  check('the other player’s bag, health and progress never become yours', ann.bag() === '1x11' && ann.d.S.player.hp === 20, ann.bag());
  ann.carry(1, 40);
  await ann.leave();
  await bob.open(wid);
  check('…nor yours theirs', bob.bag() === '2x5' && Math.abs(bob.d.S.player.hp - 7) < 1.5, `${bob.bag()} ${bob.d.S.player.hp}`);
  await bob.leave();

  // Ann's other device, which made a player of its own before she signed in
  const tab = await phone();
  await tab.c.syncNow();
  await tab.c.signIn(await ann.c.playerCode());
  await tab.open(wid);
  check('your things follow you to another device', tab.bag() === '1x40', tab.bag());
  await tab.leave();

  // someone new
  const cat = await phone();
  await cat.c.syncNow();
  await cat.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cragmoor', wid)).uuid)).code);
  await cat.open(wid);
  check('someone new to the world starts with an empty bag, where it begins', cat.bag() === '' && Math.abs(cat.d.S.player.x - x) < 2, cat.bag());

  // an old world nobody shares, on a phone that was never online
  const solo = await phone(), id2 = solo.g.k.worlds.newId();
  await solo.meta(id2).set('meta', v1(id2, 3, 33, t, { shared: false, online: null }));
  solo.c.syncNow = async () => {};
  await solo.open(id2);
  check('an old world of your own opens as it was', solo.bag() === '3x33' && solo.d.S.goals.wood === 1, solo.bag());
  solo.carry(3, 34); await solo.leave();
  check('…its player kept under this phone until there is one online', (await solo.meta(id2).get('player.me'))?.player.inv[0].n === 34);
  delete solo.c.syncNow;
  const real = createCloud(solo.v, { url: srv.url, socket: false });
  await real.syncNow();
  const me = real.player().id;
  check('…then theirs', !(await solo.meta(id2).get('player.me')) && (await solo.meta(id2).get(`player.${me}`))?.player.inv[0].n === 34 && solo.v.status().cloud.pending === 0);
  // signed in as someone else (the same person, whose account is on their other phone)
  await real.signIn(await cat.c.playerCode()); await real.syncNow();
  check('…and still theirs after signing in to their account', (await solo.g.k.worlds.mine(id2).get())?.player.inv[0].n === 34);
} finally {
  await srv.stop();
}
done();
