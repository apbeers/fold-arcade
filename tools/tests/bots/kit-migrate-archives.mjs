// The migration 'archived-saves' (kit/migrations/archived-saves.js): each game's sync starts from the beginning once,
// so archives an older app passed over arrive; no save, and nothing about a world, changes; a second run does nothing,
// and one that failed is run again.
//
//   node tools/tests/bots/kit-migrate-archives.mjs

import '../lib/clock.mjs';
import { createVault } from '../../../kit/vault.js';
import { runMigrations, migrationRecord } from '../../../kit/migrate.js';
import { archivedSaves } from '../../../kit/migrations/archived-saves.js';
import { check, done } from '../lib/kit-stub.mjs';

const V = createVault({ local: null, idb: null, report: false }), meta = V.sync.meta, scripts = [archivedSaves];
await V.write('snake', 'save', 'slot', { v: 1, data: { len: 9 } });
V.set('snake', 'scores', 'list', [{ score: 5 }]);
await meta.put('g:snake', { since: 41, etag: 'e' }); await meta.put('w:cragmoor/world.a', { uuid: 'u', since: 7, registered: true });
const saves = async () => JSON.stringify([await V.read('snake', 'save', 'slot'), V.get('snake', 'scores', 'list')]), was = await saves();
const real = meta.put;
V.sync.meta.put = () => Promise.reject(new Error('storage said no'));
const warn = console.warn; console.warn = () => {};
const r0 = await runMigrations({ vault: V, scripts, lock: false });
console.warn = warn; V.sync.meta.put = real;
check('a failure changes nothing and isn’t marked done', r0.failed === 'archived-saves' && (await meta.get('g:snake')).since === 41);
const r1 = await runMigrations({ vault: V, scripts, lock: false });
check('run again: a game’s store is asked for from the start, a world’s isn’t', r1.ran.join() === 'archived-saves' && (await meta.get('g:snake')).since === 0 && (await meta.get('w:cragmoor/world.a')).since === 7);
check('no save changed', (await saves()) === was && migrationRecord(V).layout === 2);
await meta.put('g:snake', { since: 50 });
const r2 = await runMigrations({ vault: V, scripts, lock: false });
check('it runs once', !r2.ran.length && (await meta.get('g:snake')).since === 50);
done();
