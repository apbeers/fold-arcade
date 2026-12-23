// The one-time import of what the arcade kept before the vault (kit/migrations/legacy-fold-arcade.js,
// which stays: copy this test for the next migration). A fake pre-vault phone, built from the old key shapes (lib/legacy-phone.mjs), is run
// through the real startup migration: the old Cragmoor world opens and plays, scores, settings and favourites
// carry over, nothing old is deleted or changed, a second run imports nothing twice, a record that can't be
// read leaves the old data intact and is retried, a phone with nothing old is unaffected.
//
//   node games/cragmoor/tests/migrate-legacy.mjs

import '../../../tools/tests/lib/clock.mjs';
import { createVault } from '../../../kit/vault.js';
import { runMigrations, migrationRecord } from '../../../kit/migrate.js';
import { legacyFoldArcade } from '../../../kit/migrations/legacy-fold-arcade.js';
import { makeStore, makeSave, makeWorlds, openSaves, makeScores, hasSave, bestScore } from '../../../kit/storage.js';
import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { LAYOUT_VERSION } from '../../../kit/versions.js';
import { legacyPhone, fakeLocal, fakeOldIdb, snapshot, OLD_WORLD } from './lib/legacy-phone.mjs';

const tick = () => new Promise((r) => setTimeout(r, 0));
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; return Promise.resolve(fn()).finally(() => { console.warn = w; }); };
const newVault = () => createVault({ local: null, idb: null, report: false });
const phone = await legacyPhone();
const before = snapshot(phone.local, phone.kv);
const local = fakeLocal(phone.local);
const idb = fakeOldIdb(phone.kv);
const start = (V, o = {}) => runMigrations({ vault: V, lock: false, legacy: { local, idb: o.idb || idb }, ...o });
const keysOf = async (V, space, store) => (await V.list(space, store)).sort();

// ---------------------------------------------------------------- a phone with nothing old on it
{
  const V = newVault();
  const none = fakeOldIdb(new Map(), { none: true });
  const r = await start(V, { idb: none, legacy: { local: fakeLocal({}), idb: none } });
  const rec = migrationRecord(V);
  check('a phone with nothing old: the migration runs, imports nothing, and is recorded', r.ran[0] === 'legacy-fold-arcade' && rec.layout === LAYOUT_VERSION && /nothing/.test(rec.ran['legacy-fold-arcade'].result), JSON.stringify(rec.ran));
  check('…it made no database of the old name', none.log.opened === 0);
  check('…and the vault holds only the record', V.keys('platform', 'device').filter((k) => k !== 'vault.saved').join() === 'migrations' && !V.keys('platform', 'settings').length);
  const r2 = await start(V, { legacy: { local: fakeLocal({}), idb: none } });
  check('…and next start does nothing', !r2.ran.length);
  const noList = fakeOldIdb(phone.kv, { noList: true });
  const V2 = newVault();
  await start(V2, { legacy: { local: fakeLocal({}), idb: noList } });
  check('a browser that can’t list its databases opens the old one directly and still imports', (await V2.list('trucks', 'db')).length === 1);
}

// ---------------------------------------------------------------- the import
const V = newVault();
const r = await start(V);
const rec = migrationRecord(V);
const res = rec.ran['legacy-fold-arcade'];
check('the import runs once and is recorded with when and what', r.ran.filter((x) => x === 'legacy-fold-arcade').length === 1 && res?.result === 'imported' && res.at > 0 && res.written > 20 && res.verified === res.written && rec.layout === LAYOUT_VERSION, JSON.stringify({ ...res, notes: undefined }));
check('nothing old was deleted or changed (the old database was only read)', snapshot(phone.local, phone.kv) === before && snapshot(local._m ? Object.fromEntries(local._m) : {}, phone.kv) === before);

// settings, favourites, controls
check('settings carry over (sound off, left-handed, buttons)', V.get('platform', 'settings', 'sound') === false && V.get('platform', 'settings', 'lefty') === true && V.get('platform', 'settings', 'buttons')?.a === 'b');
check('favourites carry over', V.get('platform', 'settings', 'favorites')?.join() === 'snake,cragmoor');
check('…the per-phone ones go to this phone’s store (stats overlay, keys, split, helper)', V.get('platform', 'device', 'stats') === true && V.get('platform', 'device', 'statsGen') === 2 && V.get('platform', 'device', 'keys')?.sens === 7 && V.get('platform', 'device', 'creases')?.['390x800']?.frac === 0.5 && V.get('platform', 'device', 'helper.done') === true);
check('logs and leases are not carried', !V.keys('platform', 'device').includes('problems') && !V.keys('platform', 'device').includes('updates') && !V.keys('snake', 'device').includes('writer'));

// scores, stats, k.store, k.db
check('scores carry over, and a single old “best” becomes a score', JSON.stringify(V.get('snake', 'scores', 'list')) === JSON.stringify([{ score: 90, at: 1 }, { score: 50, at: 2 }]) && bestScore('breakout', V) === 120 && makeScores('snake', 10, V).best === 90);
check('play stats carry over as one device’s piece, and the stats override', V.get('snake', 'stats', 'dev.legacy')?.plays === 4 && V.get('snake', 'device', 'stats-override')?.gen === 2);
check('a game’s k.store values carry over, a big one from the old database too', V.get('snake', 'store', 'speed') === 3 && JSON.stringify(V.get('karts', 'store', 'laps')) === '[1,2,3]');
const lvl = await V.read('trucks', 'db', 'level:3');
check('a game’s k.db values carry over, typed data as typed data', lvl?.name === 'Three' && lvl.cells instanceof Uint8Array && lvl.cells[3] === 250);

// saves: the database's newest slot beats localStorage's older one; kept and backup copies come along
const snake = makeSave('snake', 1, {}, await openSaves('snake', V), V);
check('a game’s newest save is the one carried (the database’s, not the older localStorage one)', snake.read()?.data?.from === 'database a' && snake.read().v === 1, JSON.stringify(snake.read()));
check('…and the home screen sees a game in progress', hasSave('snake', V) && hasSave('breakout', V));
check('a save that was only in localStorage carries too', (await V.read('breakout', 'save', 'slot'))?.data?.level === 4);
const keptKeys = await keysOf(V, 'snake', 'keep');
check('kept and backup copies come along under the same names', keptKeys.includes('save.kept.v2') && keptKeys.includes('save.backup.v1'), keptKeys.join());

// Cragmoor: list, options, the resume slot (gzip), the world
check('Cragmoor’s worlds list and options carry over (options also to this phone’s store)', V.get('cragmoor', 'store', 'worlds')?.[0]?.id === OLD_WORLD && V.get('cragmoor', 'store', 'opts')?.shadows === false && V.get('cragmoor', 'device', 'opts')?.shadows === false && V.get('cragmoor', 'device', 'playerId') === 'abc123');
const slot = await V.read('cragmoor', 'save', 'slot');
check('the resume slot (compressed in the old database) carries over whole', slot?.data?.worldId === OLD_WORLD && slot.v === phone.world.slot.v && JSON.stringify(slot) === JSON.stringify(phone.world.slot));
const wstore = `world.${OLD_WORLD}`, wkeys = await keysOf(V, 'cragmoor', wstore);
check('the world’s save, format, changes and edited chunks are all there under the new names', wkeys.includes('meta') && wkeys.some((k) => /^-?\d+,-?\d+$/.test(k)) && wkeys.includes('format'), wkeys.join(' '));
check('…exactly as the old code stored them (nothing converted: the game does that when it opens them)', JSON.stringify(await V.read('cragmoor', wstore, 'meta')) === JSON.stringify(phone.kv.get(`cragmoor:save:${OLD_WORLD}`)) && (await V.read('cragmoor', wstore, 'format'))?.v === 1);
check('records written by the import carry the record version', (await V.version('cragmoor', wstore, 'meta')) === 1 && (await V.version('snake', 'scores', 'list')) === 1);
check('the imported records wait to be uploaded like any write (and only after the import: the cloud was held)', (await V.sync.dirtyStores()).includes('g:snake') && (await V.sync.dirtyStores()).includes(`w:cragmoor/${wstore}`));

// the old world opens and plays in the real game on the vault
{
  const g = await loadGame('cragmoor');
  const d = g.debug;
  g.k.store = makeStore('cragmoor', V);
  g.k.worlds = makeWorlds('cragmoor', V, null);
  g.k.save = makeSave('cragmoor', g.game.saveVersion, g.game.saveMigrations, await openSaves('cragmoor', V), V);
  d.reset(g.k, 12345);
  for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
  check('the game lists the old world', d.worldList().some((w) => w.id === OLD_WORLD));
  const resumed = g.k.save.read();
  check('the kit resumes the old slot', resumed?.data?.worldId === OLD_WORLD);
  await d.switchWorld(OLD_WORLD);
  let open = false;
  for (let i = 0; i < 900 && !open; i++) { g.game.update(1 / 60, g.k); await tick(); open = d.S.phase !== 'title' && d.world?.ready && !d.S.player.frozen; }
  check('the old world opens', open && d.S.worldId === OLD_WORLD, d.S.notice?.text);
  const [x, y, z] = phone.world.block;
  check('…with the block the player placed, and the player’s health as it was', d.world.get(x, y, z) === phone.world.blockId && d.S.player.hp === phone.world.hp, `block ${d.world?.get(x, y, z)}`);
  for (let i = 0; i < 240; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); }
  check('…and plays on (it moves, nothing is kept aside as unreadable)', d.S.phase !== 'title' && !d.S.badNoted && !d.worldList().find((w) => w.id === OLD_WORLD)?.kept);
  d.world.set(x + 1, y, z, d.world.get(x, y, z));
  await d.stashWorld(); await V.idle();
  check('…and saves back into the vault', (await V.read('cragmoor', wstore, 'meta'))?.worldId === OLD_WORLD);
}

// ---------------------------------------------------------------- again: nothing twice
{
  const dump = JSON.stringify(await V.dump());
  const r2 = await start(V);
  check('started again, the import does not run', !r2.ran.length, JSON.stringify(r2));
  check('…and changes nothing', JSON.stringify(await V.dump()) === dump);
  const writes = [];
  const spy = { ...V, write: (...a) => { writes.push(a.slice(0, 3).join('/')); return V.write(...a); }, set: (...a) => { writes.push(a.slice(0, 3).join('/')); return V.set(...a); } };
  const wrote = () => writes.splice(0).filter((w) => !/^platform\/device\/migrations/.test(w) && !/dev\.legacy/.test(w));
  // (Cragmoor has converted its save since, to its next version: the old one is kept aside, once)
  await legacyFoldArcade.run({ vault: spy, legacy: { local, idb } });
  const aside = wrote();
  check('run by hand over its own work, it only keeps aside the save that has been converted since', aside.join() === `cragmoor/keep/save.legacy.v2.${phone.world.slot.at}`, aside.join());
  const again = await legacyFoldArcade.run({ vault: spy, legacy: { local, idb } }), more = wrote();
  check('even run by hand over its own work, it writes nothing new', again.written <= 3 && more.length === 0 && again.skipped > 20, `${again.written} written, ${again.skipped} skipped, ${more.slice(0, 4)}`);
  check('…and the scores don’t double', V.get('snake', 'scores', 'list').length === 2);
}

// ---------------------------------------------------------------- newer data is never written over
{
  const W = newVault();
  W.set('platform', 'settings', 'sound', true);
  W.set('snake', 'scores', 'list', [{ score: 200, at: 9 }]);
  await W.write('snake', 'save', 'slot', { v: 1, at: 999999, data: { from: 'new' } });
  await start(W);
  check('a setting already chosen in the new version is kept', W.get('platform', 'settings', 'sound') === true);
  check('scores are merged, best first', W.get('snake', 'scores', 'list').map((e) => e.score).join() === '200,90,50');
  check('a game already saved since is not replaced, and the older save is kept aside', (await W.read('snake', 'save', 'slot')).data.from === 'new' && (await keysOf(W, 'snake', 'keep')).some((k) => k.startsWith('save.legacy.')));
}

// ---------------------------------------------------------------- a record that can’t be read
{
  const W = newVault();
  const flaky = fakeOldIdb(phone.kv, { failOn: (k) => k === 'trucks:level:3' });
  const r1 = await quiet(() => start(W, { idb: flaky }));
  const rc = migrationRecord(W);
  check('an unreadable record: the import fails, says so, and isn’t marked done', r1.failed === 'legacy-fold-arcade' && rc.layout === 0 && !rc.ran['legacy-fold-arcade'] && rc.failed['legacy-fold-arcade'].tries === 1 && /unreadable/.test(rc.failed['legacy-fold-arcade'].error), JSON.stringify(rc.failed));
  check('…the old data is exactly as it was', snapshot(phone.local, phone.kv) === before);
  const r2 = await quiet(() => start(W, { idb: flaky }));
  check('…and it is tried again at the next start', r2.failed === 'legacy-fold-arcade' && migrationRecord(W).failed['legacy-fold-arcade'].tries === 2);
  const r3 = await start(W);
  const rd = migrationRecord(W);
  const ref = newVault();
  await start(ref);
  check('…once the record reads, it completes', r3.ran[0] === 'legacy-fold-arcade' && rd.layout === LAYOUT_VERSION && !Object.keys(rd.failed).length, JSON.stringify({ ...rd.ran['legacy-fold-arcade'], notes: undefined }));
  check('…and the vault ends up the same as an import that never failed', JSON.stringify((await W.dump()).big) === JSON.stringify((await ref.dump()).big) && JSON.stringify((await W.dump()).small.filter(([n]) => !/migrations|vault\.saved/.test(n))) === JSON.stringify((await ref.dump()).small.filter(([n]) => !/migrations|vault\.saved/.test(n))));
  // a write the phone refuses half way: what was copied stays, the rest is copied next time, nothing twice
  const P = newVault();
  let refuse = true;
  const half = { ...P, write: async (space, store, key, value) => { if (refuse && key === 'level:3') throw new Error('storage full'); return P.write(space, store, key, value); } };
  const h1 = await quiet(() => runMigrations({ vault: half, lock: false, legacy: { local, idb } }));
  check('a write refused half way fails the import with what was copied left in place', h1.failed === 'legacy-fold-arcade' && migrationRecord(P).layout === 0 && (await P.list('cragmoor', `world.${OLD_WORLD}`)).length > 1);
  refuse = false;
  const h2 = await runMigrations({ vault: half, lock: false, legacy: { local, idb } });
  const hr = migrationRecord(P).ran['legacy-fold-arcade'];
  check('…and the next start copies only the rest', h2.ran[0] === 'legacy-fold-arcade' && hr.skipped > 20 && hr.written < 12 && JSON.stringify((await P.dump()).big) === JSON.stringify((await ref.dump()).big), JSON.stringify({ w: hr?.written, s: hr?.skipped }));
  // a copy that doesn’t read back the same is a failure too
  const X = newVault();
  const liar = { ...X, write: async (space, store, key, value) => X.write(space, store, key, key === 'level:3' ? { cells: new Uint8Array(1) } : value) };
  const r4 = await quiet(() => runMigrations({ vault: liar, lock: false, legacy: { local, idb } }));
  check('a copy that doesn’t read back the same fails the import (nothing marked)', r4.failed === 'legacy-fold-arcade' && migrationRecord(X).layout === 0);
  // a damaged record is set aside, not a failure
  const bad = fakeLocal({ 'fold-arcade.keys': 'not json', 'fold-arcade.settings': '{"sound":false', 'fold-arcade.snake.save': '{"v":1,"data":{"snake":' });
  const Y = newVault();
  const r5 = await runMigrations({ vault: Y, lock: false, legacy: { local: bad, idb: fakeOldIdb(new Map()) } });
  const keeps = [...await keysOf(Y, 'platform', 'keep'), ...await keysOf(Y, 'snake', 'keep')];
  check('damaged old records are kept aside (not lost, not a failure) and the rest goes on', !r5.failed && keeps.length === 3 && migrationRecord(Y).ran['legacy-fold-arcade'].setAside === 3, keeps.join());
}

// ---------------------------------------------------------------- Settings → erase everything
{
  const fresh = newVault();
  check('older data is reported as pending until it is carried over', await legacyFoldArcade.present({ local, idb }) === true && await legacyFoldArcade.present({ local: fakeLocal({}), idb: fakeOldIdb(new Map(), { none: true }) }) === false);
  const { olderDataPending } = await import('../../../kit/migrate.js');
  check('…and not once it has been (the record says so)', (await olderDataPending(V)) === false && !!fresh);
}
done();
