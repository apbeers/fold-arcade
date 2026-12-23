// Taking a world back to an earlier day (server/saves/points.py, kit/vault-cloud.js), against the real platform server:
// the whole world is that day's on the owner's phones and the friend's; what a phone still had unsent from before
// doesn't get over it, but is put aside; each player's own record stays; a world open in a game isn't changed under it;
// and Cragmoor doesn't put back the copy it keeps of the world it played last.
//
//   node tools/tests/bots/kit-points.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { makeWorlds } from '../../../kit/storage.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const phone = () => {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false });
  return { v, c, worlds: makeWorlds('cragmoor', v, c), store: (id) => v.store('cragmoor', `world.${id}`), offline() { c.configure({ url: 'http://127.0.0.1:9' }); }, online() { c.configure({ url: srv.url }); } };
};
const sync = async (...ps) => { for (const p of ps) await p.c.syncNow(); };
try {
  const ann = phone(), bob = phone(), wid = ann.worlds.newId(), at = (p) => p.store(wid);
  await sync(ann, bob);
  await at(ann).set('meta', { name: 'Ours', day: 1, savedAt: Date.now() }); await at(ann).set('0,0', 'house'); await at(ann).set('1,0', 'hill');
  await ann.worlds.mine(wid).set({ bag: 'ann 1' }); await ann.worlds.name(wid, 'Ours'); await sync(ann);
  const uuid = (await ann.c.worldInfo('cragmoor', wid)).uuid;
  await bob.c.joinInvite((await ann.c.invite(uuid)).code); await sync(bob);
  const tab = phone(); await sync(tab); await tab.c.signIn(await ann.c.playerCode()); await sync(tab);
  const days = () => ann.c.worldDays('cragmoor', wid);
  check('no days yet; a friend can’t ask for them', !(await days()).length && await bob.c.worldDays('cragmoor', wid).then(() => false, (e) => e.code === 'owner_only'));

  // an update converts the world: how it was is a point
  await ann.worlds.converting(wid);
  await at(ann).set('meta', { name: 'Ours', day: 5, savedAt: Date.now() }); await at(ann).set('0,0', 'ruin'); await at(ann).set('2,0', 'tower');
  await ann.worlds.mine(wid).set({ bag: 'ann 5' });
  await sync(ann); await sync(bob, tab);
  check('an update that converts the world keeps how it was before', (await days()).map((d) => d.why).join() === 'update' && await at(bob).get('0,0') === 'ruin');
  await at(ann).set('0,0', 'ruin 2'); await sync(ann); await sync(bob, tab);
  check('…once', (await days()).length === 1);

  // both others have changes nobody has seen; Bob plays on after the going back, still offline
  bob.offline(); tab.offline();
  await at(bob).set('0,0', 'bob’s ruin'); await at(bob).set('7,7', 'bob’s hut'); await bob.worlds.mine(wid).set({ bag: 'bob 9' });
  await at(tab).set('1,0', 'hole');
  await at(ann).set('3,0', 'not uploaded yet');
  await ann.c.goBack('cragmoor', wid, (await days())[0].id);
  await at(bob).set('2,0', 'bob’s tower, after');
  await sync(bob, tab);
  bob.online(); tab.online(); await sync(bob, tab, ann, bob, tab);
  const whole = async (p) => JSON.stringify([await at(p).get('0,0'), await at(p).get('1,0'), await at(p).get('2,0'), await at(p).get('3,0'), await at(p).get('7,7'), (await at(p).get('meta')).day]);
  const then = JSON.stringify(['house', 'hill', null, null, null, 1].map((x) => x ?? undefined));
  const all = [await whole(ann), await whole(bob), await whole(tab)];
  check('every phone has that day’s world, whatever they had unsent or built since on the old one', all.every((x) => JSON.stringify(JSON.parse(x)) === JSON.stringify(JSON.parse(then))), all.join(' '));
  check('…their changes are put aside, not lost', (await bob.v.entries('cragmoor', 'keep')).some(([, x]) => x === 'bob’s hut') && (await bob.v.entries('cragmoor', 'keep')).some(([, x]) => x === 'bob’s tower, after'));
  check('…and what each player carries is theirs still', (await ann.worlds.mine(wid).get()).bag === 'ann 5' && (await bob.worlds.mine(wid).get()).bag === 'bob 9');
  await at(bob).set('4,0', 'built since'); await sync(bob, ann);
  check('playing on from there works as ever', await at(ann).get('4,0') === 'built since' && ann.v.status().cloud.pending === 0 && bob.v.status().cloud.pending === 0);

  // open in a game on another device that didn't hear of it
  const heard = [];
  tab.c.onRewound((g, id) => heard.push(`${g}/${id}`));
  await sync(tab); tab.worlds.playing(wid); await new Promise((r) => setTimeout(r, 20));
  tab.offline(); await at(tab).set('0,0', 'played on');
  const list = await days();
  check('going back can be undone: today was kept too', list[0].why === 'back');
  await ann.c.goBack('cragmoor', wid, list[0].id);
  tab.online(); await sync(tab);
  check('a world open in a game isn’t changed under it: the game is told', heard[0] === `cragmoor/${wid}` && await at(tab).get('0,0') === 'played on', heard.join());
  await sync(ann);
  check('…and nothing of it goes up meanwhile', await at(ann).get('0,0') === 'ruin 2', await at(ann).get('0,0'));
  tab.worlds.playing(null); await sync(tab);
  check('…once it’s closed it has the world as it is', await at(tab).get('0,0') === 'ruin 2' && await at(tab).get('3,0') === 'not uploaded yet');

  // a world archived with something unsent, restored: that isn't taken for something from before the going back
  await at(ann).set('5,0', 'late'); await ann.worlds.remove(wid, { everyone: true }); ann.offline(); await sync(ann); await ann.c.restoreWorld('cragmoor', wid); ann.online(); await sync(ann, bob);
  check('archived and restored since: what was still unsent goes up', await at(bob).get('5,0') === 'late');
} finally {
  await srv.stop();
}
done();
