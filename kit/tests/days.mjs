// Daily snapshots (kit/days.js), against the real platform server: how a game or a world was left on an earlier day is
// kept by itself, once, only if it changed; it reaches the player's other devices and works with no connection; Restore
// takes the game back, never its best scores, and can itself be undone; everyone in a shared world keeps its days and
// only its owner restores it; the copies stay within their room, out of Archived saves and out of a backup.
//
//   node kit/tests/days.mjs

import { createVault } from '../vault.js';
import { createCloud } from '../vault-cloud.js';
import { makeWorlds, makeScores, hasSave } from '../storage.js';
import { archivedSaves } from '../archive.js';
import { keepDays, gameDays, restoreGame, dayWorlds, localWorldDays, restoreLocalWorld, dropCopies } from '../days.js';
import { startServer } from '../../tools/tests/lib/platform-server.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

let srv;
try { srv = await startServer({ env: { RATE_CODES: '1000' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const DAY = 864e5, NOWHERE = 'http://127.0.0.1:9';
const phone = (o = {}) => {
  const v = createVault({ local: null, idb: null, report: false }), c = createCloud(v, { url: srv.url, socket: false, ...o });
  return { v, c, worlds: makeWorlds('cube', v, c), at: (id) => v.store('cube', `world.${id}`), offline() { c.configure({ url: NOWHERE }); }, online() { c.configure({ url: srv.url }); } };
};
const sync = async (...ps) => { for (const p of ps) await p.c.syncNow(); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const save = async (p, len) => { await wait(3); p.v.set('dots', 'stats', 'save', { at: Date.now(), v: 1 }); p.v.set('dots', 'store', 'level', len); await p.v.write('dots', 'save', 'slot', { v: 1, at: Date.now(), data: { len } }); };
const len = async (p) => (await p.v.read('dots', 'save', 'slot'))?.data.len ?? null;
const refused = (promise) => promise.then(() => null, (e) => e);
const days = (p) => gameDays('dots', p.v);
let day = 1;
const nextDay = (p, game = 'dots') => keepDays(game, p.v, { now: Date.now() + DAY * day++ });

try {
  // ---------------------------------------------------------------- a game, with no connection
  const ann = phone({ url: null });
  await nextDay(ann);
  check('nothing saved: nothing kept', !(await days(ann)).length);
  await save(ann, 5); makeScores('dots', 10, ann.v).submit(50);
  await keepDays('dots', ann.v);
  check('the same day: not yet', !(await days(ann)).length);
  await nextDay(ann); await nextDay(ann);
  check('opened on a later day, how it was left is kept; once, though days pass', (await days(ann)).length === 1);
  await save(ann, 9); makeScores('dots', 10, ann.v).submit(90); ann.v.set('dots', 'store', 'extra', 1); await nextDay(ann);
  let list = await days(ann);
  check('played again: another, newest first', list.length === 2 && list[0].at > list[1].at);
  check('it isn’t an archived save', !(await archivedSaves(['dots'], ann.v, ann.c)).length);
  await save(ann, 12);
  await restoreGame('dots', list[1].id, ann.v);
  check('Restore: the game and its progress are that day’s', await len(ann) === 5 && ann.v.get('dots', 'store', 'level') === 5 && ann.v.get('dots', 'store', 'extra', null) === null && hasSave('dots', ann.v));
  check('…the best score stays', makeScores('dots', 10, ann.v).best === 90);
  list = await days(ann);
  check('…and how it was before is kept', list.length === 3 && list[0].why === 'back', JSON.stringify(list));
  await restoreGame('dots', list[0].id, ann.v);
  check('…to go back to', await len(ann) === 12 && ann.v.get('dots', 'store', 'extra') === 1);
  ann.v.set('dots', 'stats', 'save', { cleared: true, at: Date.now() }); await ann.v.remove('dots', 'save', 'slot');
  await restoreGame('dots', (await days(ann)).at(-1).id, ann.v);
  check('a finished game’s day has its game in progress again', await len(ann) === 5 && hasSave('dots', ann.v));
  for (let i = 0; i < 16; i++) { await save(ann, 20 + i); await nextDay(ann); }
  list = await days(ann);
  check('14 are kept, the newest', list.length === 14, String(list.length));

  // ---------------------------------------------------------------- on the player's other devices
  ann.online(); await sync(ann);
  const tab = phone(); await sync(tab); await tab.c.signIn(await ann.c.playerCode()); await sync(tab);
  check('another device has the same days', JSON.stringify(await days(tab)) === JSON.stringify(list));
  await save(ann, 70); await sync(ann); await sync(tab);
  await nextDay(ann); await nextDay(tab); await sync(ann); await sync(tab); await sync(ann);
  check('both keep the same day: it is one', (await days(ann)).length === 14 && JSON.stringify(await days(ann)) === JSON.stringify(await days(tab)));
  await restoreGame('dots', (await days(tab))[3].id, tab.v); const was = await len(tab); await sync(tab); await sync(ann);
  check('restored on one, it is on the other', was !== 70 && await len(ann) === was, `${was} ${await len(ann)}`);

  // ---------------------------------------------------------------- worlds
  const bob = phone(), wid = ann.worlds.newId(); await sync(bob);
  const build = async (p, n, house) => { await wait(3); await p.at(wid).set('0,0', house); await p.at(wid).set('meta', { name: 'Ours', day: n, savedAt: Date.now() }); };
  const kept = (p) => localWorldDays('cube', wid, p.v), house = (p) => p.at(wid).get('0,0');
  await build(ann, 1, 'hut'); await ann.worlds.mine(wid).set({ bag: 1 });
  await nextDay(ann, 'cube');
  await build(ann, 2, 'ruin'); await ann.at(wid).set('9,9', 'pit'); await ann.worlds.mine(wid).set({ bag: 2 }); await nextDay(ann, 'cube'); await nextDay(ann, 'cube');
  check('a world has a copy of each day on the device', (await kept(ann)).length === 2 && !(await gameDays('cube', ann.v)).length);
  await restoreLocalWorld('cube', wid, (await kept(ann))[1].id, ann.v, ann.c);
  check('Restore: the world is that day’s, but what the player carries', await house(ann) === 'hut' && await ann.at(wid).get('9,9') === null && (await ann.at(wid).get('meta')).day === 1 && (await ann.worlds.mine(wid).get()).bag === 2);
  await ann.worlds.name(wid, 'Ours'); await sync(ann);
  await bob.c.joinInvite((await ann.c.invite((await ann.c.worldInfo('cube', wid)).uuid)).code); await sync(bob);
  await nextDay(bob, 'cube');
  check('a friend who plays in it keeps its days too', (await kept(bob)).length === 1);
  const theirs = (await dayWorlds('cube', bob.v))[0], hers = (await dayWorlds('cube', ann.v))[0];
  check('…and knows whose it is to restore', theirs.name === 'Ours' && !theirs.mine && hers.mine && hers.online, JSON.stringify([theirs, hers]));
  check('…it isn’t theirs', /Only its owner/.test((await refused(restoreLocalWorld('cube', wid, (await kept(bob))[0].id, bob.v, bob.c)))?.message));
  const ruin = (await kept(ann)).at(-2);
  ann.offline();
  check('offline, the owner of a world that is online waits: others may be in it', (await refused(restoreLocalWorld('cube', wid, ruin.id, ann.v, ann.c)))?.offline === true && await house(ann) === 'hut');
  ann.online(); await restoreLocalWorld('cube', wid, ruin.id, ann.v, ann.c); await sync(ann); await sync(bob);
  check('online, it is that day’s for everyone', await house(ann) === 'ruin' && await house(bob) === 'ruin' && await bob.at(wid).get('9,9') === 'pit', String(await house(bob)));

  // ---------------------------------------------------------------- room
  for (let i = 0; i < 9; i++) { await build(ann, 10 + i, `h${i}`); await nextDay(ann, 'cube'); }
  check('7 of a world are kept', (await kept(ann)).length === 7);
  check('a backup leaves a device’s copies of its worlds out', !(await ann.v.dump()).big.some(([n]) => n.includes('/keep/day.')));
  ann.v.set('cube', 'stats', 'dev.x', { plays: 1 });      // (as any game that was opened has)
  await dropCopies(ann.v);
  check('a full device lets all but the newest go, and nothing else', (await kept(ann)).length === 1 && await house(ann) === 'h8' && (await days(ann)).length === 14, `${(await kept(ann)).length} ${await house(ann)} ${(await days(ann)).length}`);
} catch (e) { check('no surprises', false, e.stack); }
await srv.stop();
done();
