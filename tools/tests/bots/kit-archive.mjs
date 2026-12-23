// Saves are archived, never deleted (kit/archive.js, vault-cloud.js), against the real platform server: Clear and
// Delete take a save out of use and Restore brings it back, offline too, on every device and for everyone in a shared
// world; Clear leaves shared worlds alone, also when nobody can say whether they're shared; and nothing old takes a
// restored save away again: a delete from a phone that was offline, an older app, another player signing in, a phone
// that is full, an app closed half way.
//
//   node tools/tests/bots/kit-archive.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { makeWorlds, makeScores, hasSave } from '../../../kit/storage.js';
import { archiveGame, clearGame, archivedSaves, restoreArchived } from '../../../kit/archive.js';
import { archivedSaves as migration } from '../../../kit/migrations/archived-saves.js';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const GAMES = ['snake', 'cragmoor'], NOWHERE = 'http://127.0.0.1:9';
const phone = (o = {}) => {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false, roomEvery: 0, ...o });
  return {
    v, c, worlds: makeWorlds('cragmoor', v, c), store: (id) => v.store('cragmoor', `world.${id}`),
    offline() { c.configure({ url: NOWHERE }); }, online() { c.configure({ url: srv.url }); },
    list: () => archivedSaves(GAMES, v, c), clear: (g) => clearGame(g, v, c), restore: (e) => restoreArchived(e, v, c),
  };
};
const sync = async (...ps) => { for (const p of ps) await p.c.syncNow(); };
const save = (p, len) => { p.v.set('snake', 'stats', 'save', { at: 1, v: 1 }); return p.v.write('snake', 'save', 'slot', { v: 1, at: 1, data: { len } }); };
const len = async (p) => (await p.v.read('snake', 'save', 'slot'))?.data.len ?? null;
const join = async (host, guest, wid) => { await guest.c.joinInvite((await host.c.invite((await host.c.worldInfo('cragmoor', wid)).uuid)).code); await sync(guest); };
const games = async (p) => (await p.list()).filter((e) => e.kind === 'game').length;
const second = async (p) => { const q = phone(); await sync(q); await q.c.signIn(await p.c.playerCode()); await sync(q); return q; };

try {
  // ---------------------------------------------------------------- a game, with no connection at all
  const ann = phone({ url: null });
  await save(ann, 30);
  makeScores('snake', 10, ann.v).submit(300);
  ann.v.set('snake', 'stats', 'dev.a', { plays: 4, seconds: 60, last: 5, got: { long: 7 } });
  await ann.v.write('snake', 'keep', 'save.kept.v0', { v: 0, at: 1, data: 'old' });
  await ann.clear('snake');
  check('Clear: no save, no scores, no older save the game would take up again', (await len(ann)) === null && !hasSave('snake', ann.v) && !makeScores('snake', 10, ann.v).best && !(await ann.v.entries('snake', 'keep')).length);
  let got = await ann.list();
  check('…it is one archived save that says what it holds', got.length === 1 && got[0].game === 'snake' && got[0].save && got[0].best === 300 && got[0].ready, JSON.stringify(got));
  await save(ann, 5);                                          // played on since
  makeScores('snake', 10, ann.v).submit(80);
  ann.v.set('snake', 'stats', 'dev.a', { plays: 1, seconds: 10, last: 9, got: { fast: 8 } });
  await ann.restore(got[0]);
  const st = ann.v.get('snake', 'stats', 'dev.a');
  check('Restore: the save is back, scores and play time are added to those since', (await len(ann)) === 30 && hasSave('snake', ann.v) && makeScores('snake', 10, ann.v).list.map((e) => e.score).join() === '300,80' && st.plays === 5 && st.seconds === 70 && st.got.long === 7 && st.got.fast === 8, JSON.stringify(st));
  got = await ann.list();
  check('…and the game in progress it replaced is archived in its place', got.length === 1 && (await ann.v.read('snake', `archive.${got[0].id}`, 'save/slot')).data.len === 5);
  const real = ann.v.write;
  ann.v.write = (g, s, k, x) => (s.startsWith('archive.') && k === 'save/slot' ? Promise.reject(new Error('full')) : real(g, s, k, x));
  const refused = await archiveGame('snake', {}, ann.v).then(() => null, (e) => e.message);
  ann.v.write = real;
  check('a save that can’t be archived stays in use', !!refused && (await len(ann)) === 30 && hasSave('snake', ann.v));

  const alone = ann.worlds.newId();
  await ann.store(alone).set('meta', { name: 'Never online', day: 2 });
  await ann.worlds.remove(alone);
  check('a world that was never online: deleted, it leaves the lists and its data stays', !(await ann.worlds.ids()).length && !(await ann.worlds.list()).length && (await ann.store(alone).get('meta')).day === 2);
  await ann.restore((await ann.list()).find((e) => e.kind === 'world' && e.name === 'Never online'));
  check('…and it is restored with no connection', (await ann.worlds.ids()).join() === alone && !(await ann.worlds.gone()).length);
  await ann.worlds.remove(alone);
  ann.online();
  await sync(ann);
  check('an archived world isn’t uploaded as a live one', !(await ann.c._call('GET', '/api/worlds')).worlds.length && ann.v.status().cloud.pending === 0, JSON.stringify(ann.v.status().cloud));

  // ---------------------------------------------------------------- on the player's other devices
  const annTab = await second(ann);
  await ann.clear('snake'); await sync(ann, annTab);
  check('cleared on one device: gone from the other, where it is archived too', (await len(annTab)) === null && (await annTab.list()).some((e) => e.game === 'snake' && e.save && e.ready) && (await games(annTab)) === (await games(ann)));
  annTab.offline(); await save(annTab, 31); await annTab.clear('snake');         // the other one, offline, clears its own
  for (const e of (await ann.list()).filter((x) => x.kind === 'game' && x.save)) if ((await ann.v.read('snake', `archive.${e.id}`, 'save/slot')).data.len === 30) await ann.restore(e);
  await sync(ann); annTab.online(); await sync(annTab, ann, annTab);
  check('restored: a clear made offline before that doesn’t take it away again, on either device', (await len(ann)) === 30 && (await len(annTab)) === 30, `${await len(ann)} ${await len(annTab)}`);

  // an app from before archiving clears: only its deletes arrive
  const old = await second(ann);
  await old.v.remove('snake', 'save', 'slot'); old.v.del('snake', 'stats', 'save'); old.v.del('snake', 'scores', 'list');
  const before = await games(ann);
  await sync(old, ann, annTab, ann);
  check('cleared by an older app: the device that hears of it archives its copy first, once', (await len(ann)) === null && (await games(ann)) === before + 1 && (await games(annTab)) === before + 1, `${before} ${await games(ann)} ${await games(annTab)}`);
  await ann.restore((await ann.list())[0]); await sync(ann, annTab);
  check('…and it can be restored', (await len(ann)) === 30 && (await len(annTab)) === 30);
  // an app from before archiving passed over the archives another device sent; updated, it asks for them again
  const at = await annTab.v.sync.meta.get('g:snake');
  for (const s of await annTab.v.storesOf('snake')) if (s.startsWith('archive.')) await annTab.v.dropStore('snake', s);
  await annTab.v.sync.meta.put('g:snake', at); await sync(annTab);
  const missed = await games(annTab);
  await migration.run({ vault: annTab.v }); await sync(annTab);
  check('a device updated later gets the archives it had passed over', missed === 0 && (await games(annTab)) === (await games(ann)) && (await games(ann)) > 0 && (await len(annTab)) === 30, `${missed} ${await games(annTab)} ${await games(ann)}`);

  // ---------------------------------------------------------------- a shared world
  const bob = phone(), wid = ann.worlds.newId(), own = ann.worlds.newId();
  const whole = async (p) => (await p.store(wid).get('meta'))?.day === 3 && (await p.store(wid).get('0,0'))?.b[1] === 2 && (await p.worlds.ids()).includes(wid);
  await ann.store(wid).set('meta', { name: 'Ours', day: 3 }); await ann.store(wid).set('0,0', { b: new Uint8Array([1, 2]) });
  await ann.store(own).set('meta', { name: 'Mine', day: 1 });
  await ann.worlds.name(wid, 'Ours'); await ann.worlds.name(own, 'Mine');
  await sync(ann, bob); await bob.c.setName('Bob'); await sync(bob); await join(ann, bob, wid); await sync(ann, annTab);
  ann.offline();
  let r = await ann.clear('cragmoor');
  check('Clear with no connection: any world that has been online counts as shared, and stays', r.unsure && r.kept.sort().join() === 'Mine,Ours' && await whole(ann), JSON.stringify(r));
  ann.online();
  r = await ann.clear('cragmoor'); await sync(ann, bob, annTab);
  check('Clear with one: the shared world stays for everyone, one’s own is archived', !r.unsure && r.kept.join() === 'Ours' && await whole(ann) && await whole(bob) && await whole(annTab) && !(await ann.worlds.ids()).includes(own), JSON.stringify(r));
  // shared just after the phone last looked: the server has the last word
  await ann.restore((await ann.list()).find((e) => e.id === own)); await sync(ann);
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cragmoor', own)).uuid)).code);
  await ann.c.dropWorld('cragmoor', own, { alone: true }); await sync(ann, bob);
  check('…and a world someone joined meanwhile isn’t cleared after all', (await ann.worlds.ids()).includes(own) && (await bob.worlds.ids()).includes(own));

  const ask = await ann.worlds.losing(wid), leave = await bob.worlds.losing(wid);
  check('the question before Delete names who loses it, and where to get it back', ask.shared && ask.names.join() === 'Bob' && /for everyone: Bob too/.test(ask.text[0]) && /Archived saves/.test(ask.text.join()), JSON.stringify(ask));
  check('…a friend’s world is left', leave.verb === 'Leave' && !/Archived/.test(leave.text.join()), JSON.stringify(leave));
  await sync(annTab); annTab.offline();
  await annTab.worlds.remove(wid, { everyone: true });                               // decided on the other device, not sent yet
  await ann.worlds.remove(wid, { everyone: true }); await sync(ann, bob);
  const there = async (p) => !!(await p.store(wid).get('0,0'));
  check('deleted: off everyone’s lists, on both phones its data stays', !(await ann.worlds.ids()).includes(wid) && !(await bob.worlds.ids()).includes(wid) && await there(ann) && await there(bob));
  const bobs = (await bob.list()).find((e) => e.id === wid);
  check('…only its owner can restore it, and Bob’s list says so', bobs?.mine === false && !bobs.left && await bob.restore(bobs).then(() => false, () => true), JSON.stringify(bobs));
  ann.offline();
  await ann.restore((await ann.list()).find((e) => e.id === wid));
  check('restored with no connection: whole on that phone at once', await whole(ann));
  await sync(ann); ann.online(); await sync(ann, bob);
  check('…and with one, on everyone’s', await whole(bob) && (await bob.worlds.list()).some((w) => w.id === wid && w.role === 'member'));
  annTab.online(); await sync(annTab, ann, bob, annTab);
  check('a delete another device decided before that doesn’t take it away again', await whole(ann) && await whole(bob) && await whole(annTab), `${await whole(ann)} ${await whole(bob)} ${await whole(annTab)}`);

  // from a device that never had it
  await ann.worlds.remove(wid, { everyone: true }); await sync(ann);
  const fresh = await second(ann);
  const e2 = (await fresh.list()).find((e) => e.uuid === wid);
  check('a new device lists what was deleted before it', !!e2 && !e2.here && e2.name === 'Ours', JSON.stringify(e2));
  await fresh.restore(e2); await sync(fresh, ann, bob);
  check('…and restores it for everyone', await whole(fresh) && await whole(ann) && await whole(bob));

  // left, and asked back
  await bob.worlds.remove(wid); await sync(bob);
  const l = (await bob.list()).find((e) => e.id === wid);
  check('a world Bob left is listed as left', l?.left && !l.mine && !(await bob.worlds.ids()).includes(wid));
  await join(ann, bob, wid);
  check('…a new invite brings it back', await whole(bob) && !(await bob.list()).some((e) => e.id === wid));

  // ---------------------------------------------------------------- a full phone
  await ann.store(own).set('0,0', { b: 9 }); await sync(ann);
  await ann.worlds.remove(own, { everyone: true }); await ann.worlds.remove(wid, { everyone: true }); await sync(ann);
  await ann.store(own).set('late', 1);                          // (something the server hasn't seen)
  const local = ann.worlds.newId(); await ann.store(local).set('meta', { name: 'Only here' }); await ann.worlds.remove(local);
  for (let i = 0; i < 4; i++) await ann.c.makeRoom();
  check('a full phone lets go of an archived world the server holds whole', !(await there(ann)));
  check('…never of one that has something only this phone has', !!(await ann.store(own).get('0,0')) && !!(await ann.store(local).get('meta')));
  await ann.restore((await ann.list()).find((e) => e.uuid === wid)); await sync(ann, bob);
  check('…and that one still comes back', await whole(ann) && await whole(bob));

  // ---------------------------------------------------------------- another player signs in here; a backup
  const dump = JSON.parse(JSON.stringify(await ann.v.dump()));
  const cat = phone(); await sync(cat);
  await ann.c.signIn(await cat.c.playerCode()); await sync(ann, cat);
  const alive = [...await ann.worlds.ids(), ...await cat.worlds.ids()];
  check('another player signing in on the phone doesn’t bring archived worlds to life', !alive.includes(own) && !alive.includes(local), alive.join());
  const dan = phone({ url: null });
  await dan.v.restore(dump);
  const kept = (await dan.list()).filter((e) => e.kind === 'world').map((e) => e.id);
  check('a backup keeps what is archived archived', (await dan.worlds.ids()).join() === wid && kept.includes(own) && kept.includes(local) && kept.includes(alone), kept.join());
} finally {
  await srv.stop();
}
done();
