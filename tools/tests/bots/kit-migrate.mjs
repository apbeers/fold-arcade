// The migration runner (kit/migrate.js) and the version registry (kit/versions.js): scripts run in order,
// once, recorded with when; a failing script keeps everything as it was, stops the ones after it and runs
// again next start; nothing ever throws into the app; the cloud sync is held while it runs; every kind of
// record carries a version that can be read, and a record without one is version 1.
//
//   node tools/tests/bots/kit-migrate.mjs

import '../lib/clock.mjs';
import { createVault } from '../../../kit/vault.js';
import { runMigrations, migrationRecord, MIGRATIONS } from '../../../kit/migrate.js';
import { LAYOUT_VERSION, setCommit, codeCommit, stamped, KINDS, recordVersion, kindOf, ownVersion, registerGame, versionsReport } from '../../../kit/versions.js';
import { check, done } from '../lib/kit-stub.mjs';

const fresh = () => createVault({ local: null, idb: null, report: false });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = (fn) => { const w = console.warn; console.warn = () => {}; return Promise.resolve(fn()).finally(() => { console.warn = w; }); };

// ---------------------------------------------------------------- the real list
{
  const tos = MIGRATIONS.map((s) => s.to);
  check('the real scripts are in order, each starting where the one before ended', MIGRATIONS.every((s, i) => s.to > s.from && (i === 0 || s.from <= MIGRATIONS[i - 1].to) && typeof s.run === 'function' && s.id && s.title));
  check('…ids are unique and the layout version is the last one’s `to`', new Set(MIGRATIONS.map((s) => s.id)).size === MIGRATIONS.length && Math.max(0, ...tos) === LAYOUT_VERSION, `layout ${LAYOUT_VERSION}`);
}

// ---------------------------------------------------------------- running them
{
  const V = fresh();
  const calls = [];
  let t = 1000;
  const mk = (id, from, to, f = () => ({ did: id })) => ({ id, title: id, from, to, run: async (ctx) => { calls.push(id); return f(ctx); } });
  const scripts = [mk('one', 0, 1), mk('two', 1, 2), mk('three', 2, 3)];
  const r = await runMigrations({ vault: V, scripts, lock: false, now: () => (t += 10) });
  const rec = migrationRecord(V);
  check('every pending script runs, in order', calls.join() === 'one,two,three' && r.ran.join() === 'one,two,three' && !r.failed);
  check('the record says which ran, when, from and to, and the layout now', rec.layout === 3 && rec.ran.two.from === 1 && rec.ran.two.to === 2 && rec.ran.two.at > 1000 && rec.ran.two.did === 'two' && !Object.keys(rec.failed).length, JSON.stringify(rec.ran.two));
  check('the record is this phone’s only (never synced)', (await V.sync.recOf('platform/device/migrations')).d === undefined);
  const r2 = await runMigrations({ vault: V, scripts, lock: false });
  check('started again, nothing runs twice', calls.length === 3 && !r2.ran.length);
  const later = [...scripts, mk('four', 3, 4)];
  await runMigrations({ vault: V, scripts: later, lock: false });
  check('a script added later runs by itself, the old ones don’t', calls.join() === 'one,two,three,four' && migrationRecord(V).layout === 4);
  const gone = await runMigrations({ vault: V, scripts: scripts.slice(1), lock: false });
  check('a script taken out of the list later is simply never run (nothing refers to it)', !gone.failed && !gone.ran.length);
}

// ---------------------------------------------------------------- a failure
{
  const V = fresh();
  const calls = [];
  let broken = true;
  const scripts = [
    { id: 'a', title: 'a', from: 0, to: 1, run: async () => { calls.push('a'); if (broken) throw new Error('storage said no'); return { ok: 1 }; } },
    { id: 'b', title: 'b', from: 1, to: 2, run: async () => { calls.push('b'); } },
  ];
  const r = await quiet(() => runMigrations({ vault: V, scripts, lock: false }));
  let rec = migrationRecord(V);
  check('a script that throws is reported, not thrown, and stops the ones after it', r.failed === 'a' && calls.join() === 'a' && rec.layout === 0 && !rec.ran.a);
  check('…the record says why and how many tries', rec.failed.a?.tries === 1 && /storage said no/.test(rec.failed.a.error));
  const { problemLog } = await import('../../../kit/problems.js');
  check('…and it is in Copy report’s problems', problemLog().some((p) => /didn’t finish/.test(p.text) && /a/.test(p.text)));
  await quiet(() => runMigrations({ vault: V, scripts, lock: false }));
  check('it is tried again at the next start (tries counted)', migrationRecord(V).failed.a.tries === 2 && calls.join() === 'a,a');
  broken = false;
  const r3 = await runMigrations({ vault: V, scripts, lock: false });
  rec = migrationRecord(V);
  check('…and once it works the rest follow and the failure is forgotten', r3.ran.join() === 'a,b' && rec.layout === 2 && !rec.failed.a && rec.ran.a.ok === 1);
  // a runner whose own storage fails still never throws
  const hostile = { get() { throw new Error('no storage'); }, set() { throw new Error('no storage'); }, hold() {} };
  let threw = false;
  const r4 = await quiet(() => runMigrations({ vault: hostile, scripts, lock: false }).catch(() => { threw = true; }));
  check('even with no storage at all the runner never throws', !threw && r4?.failed);
}

// ---------------------------------------------------------------- the cloud waits
{
  const V = fresh();
  let release;
  const gate = new Promise((r) => { release = r; });
  const p = runMigrations({ vault: V, scripts: [{ id: 's', title: 's', from: 0, to: 1, run: () => gate }], lock: false });
  let held = false;
  V.held().then(() => { held = true; });
  await wait(20);
  check('the cloud sync is held while a script runs', !held);
  release();
  await p; await wait(5);
  check('…and let go when it has finished', held);
  const p2 = runMigrations({ vault: V, scripts: [{ id: 't', title: 't', from: 1, to: 2, run: async () => { throw new Error('x'); } }], lock: false });
  await quiet(() => p2);
  await Promise.race([V.held(), wait(500).then(() => { throw new Error('held for ever'); })]);
  check('…even when it failed', true);
}

// ---------------------------------------------------------------- versions on every kind of record
{
  const V = fresh();
  V.set('platform', 'settings', 'sound', false);
  V.set('snake', 'store', 'x', 1);
  V.set('snake', 'scores', 'list', [{ score: 5 }]);
  V.set('snake', 'stats', 'dev.a', { plays: 1 });
  V.set('snake', 'device', 'graphics', 'low');
  await V.write('snake', 'save', 'slot', { v: 2, at: 1, data: {} });
  await V.write('snake', 'db', 'level', { a: 1 });
  await V.write('snake', 'keep', 'save.kept.v1', { v: 1 });
  await V.write('cragmoor', 'world.abc', 'meta', { sv: 3 });
  await V.write('cragmoor', 'world.abc', 'format', { v: 3 });
  const kinds = [['platform', 'settings', 'sound'], ['snake', 'store', 'x'], ['snake', 'scores', 'list'], ['snake', 'stats', 'dev.a'], ['snake', 'device', 'graphics'],
    ['snake', 'save', 'slot'], ['snake', 'db', 'level'], ['snake', 'keep', 'save.kept.v1'], ['cragmoor', 'world.abc', 'meta']];
  const got = [];
  for (const [s, st, k] of kinds) got.push(await V.version(s, st, k));
  check('every kind of record the vault writes carries a version you can read', got.every((v) => v === 1), got.join());
  check('…the registry names each kind', ['settings', 'store', 'scores', 'stats', 'device', 'save', 'db', 'world', 'keep'].every((k) => KINDS[k] >= 1) && kindOf('world.x') === 'world' && recordVersion('world.x') === KINDS.world);
  check('a record with no version (written before there were any) reads as version 1', await (async () => {
    await V.sync.applyCloud('snake/db/old', { v: 5, at: 1, r: 2 });          // a record as the cloud merge makes it, no sv
    return (await V.version('snake', 'db', 'old')) === 1;
  })());
  check('a record that is not there has no version', (await V.version('snake', 'db', 'nope')) === null);
  check('what a game owns is read from its data: a save’s v, a world’s sv and format',
    ownVersion('save', 'slot', { v: 4 }) === 4 && ownVersion('world.a', 'meta', { sv: 3 }) === 3 && ownVersion('world.a', 'meta', {}) === 1 && ownVersion('world.a', 'format', { v: 2 }) === 2 && ownVersion('world.a', 'format', {}) === 1);
  registerGame('snake', { save: 2 });
  const rep = versionsReport();
  check('Copy report’s list has the layout, the kinds and each game’s own versions', rep.layout === LAYOUT_VERSION && rep.kinds.save === 1 && rep.games.snake.save === 2);
  // the version survives an upload (clean record) and is not lost on a cloud round trip
  const rec = await V.sync.recOf('snake/store/x');
  await V.sync.markPushed('snake/store/x', rec.at, 3);
  check('…and an upload keeps it', (await V.sync.recOf('snake/store/x')).sv === 1);
}

// ---------------------------------------------------------------- the commit that wrote a record
{
  check('without build.json the stamp says dev', codeCommit() === 'dev');
  const V = fresh();
  setCommit('abc1234ffff');
  check('a commit is kept as 7 characters, and anything that isn’t one is ignored', codeCommit() === 'abc1234' && (setCommit('nonsense'), codeCommit() === 'abc1234'));
  V.set('platform', 'settings', 'sound', false);
  V.set('snake', 'scores', 'list', [{ score: 1 }]);
  await V.write('snake', 'save', 'slot', { v: 1, at: 1, data: { n: 1 } });
  await V.write('cragmoor', 'world.abc', 'meta', { sv: 3 });
  await V.write('cragmoor', 'world.abc', 'format', { v: 3 });
  await V.write('cragmoor', 'world.abc', '0,2', { b: new Uint16Array(2), m: new Uint16Array(2) });
  await V.write('cragmoor', 'world.abc', 'changes', [1, 2, 3, 4, 5]);
  const by = async (s, st, k) => V.writtenBy(s, st, k);
  check('settings, scores, a save, a world’s meta and format are stamped with the commit', (await by('platform', 'settings', 'sound')) === 'abc1234' && (await by('snake', 'scores', 'list')) === 'abc1234' && (await by('snake', 'save', 'slot')) === 'abc1234' && (await by('cragmoor', 'world.abc', 'meta')) === 'abc1234' && (await by('cragmoor', 'world.abc', 'format')) === 'abc1234');
  check('…a world’s chunk pieces and change list are not (the bytes would add up)', (await by('cragmoor', 'world.abc', '0,2')) === null && (await by('cragmoor', 'world.abc', 'changes')) === null && stamped('world.x', 'meta') && !stamped('world.x', '1,1'));
  check('the stamp changes nothing a game reads back', V.get('platform', 'settings', 'sound') === false && (await V.read('snake', 'save', 'slot')).data.n === 1 && JSON.stringify(V.get('snake', 'scores', 'list')) === '[{"score":1}]');
  setCommit('def5678');
  await V.write('cragmoor', 'world.abc', 'meta', { sv: 3 });
  check('a world written by a newer commit takes that commit', (await by('cragmoor', 'world.abc', 'meta')) === 'def5678' && (await by('cragmoor', 'world.abc', 'format')) === 'abc1234');
  check('a record is never rewritten just to add the stamp (reading changes nothing)', (await by('platform', 'settings', 'sound')) === 'abc1234');
  // data from before stamps
  await V.sync.applyCloud('snake/db/old', { v: 5, at: 1, r: 2 });
  await V.sync.applyCloud('snake/store/old', { v: 6, at: 1, r: 2 });
  check('data with no stamp is unknown (null), counts as version 1, and loads as ever', (await by('snake', 'db', 'old')) === null && (await V.version('snake', 'db', 'old')) === 1 && (await V.read('snake', 'db', 'old')) === 5 && V.get('snake', 'store', 'old') === 6);
  const rec = await runMigrations({ vault: V, lock: false, scripts: [{ id: 'z', title: 'z', from: 0, to: 1, run: async () => ({}) }] });
  check('the migration record says which commit ran each script, and carries the stamp', migrationRecord(V).ran.z.cm === 'def5678' && (await by('platform', 'device', 'migrations')) === 'def5678' && !rec.failed);
  check('Copy report lists the running commit with the versions', versionsReport().commit === 'def5678');
  setCommit('dev');
}
done();
