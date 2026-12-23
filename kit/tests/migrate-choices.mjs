// The migration 'synced-choices' (kit/migrations/synced-choices.js): choices once kept on one device move to where they
// sync, for this kind of device, with the time they were made; the old records stay, a newer choice is never written
// over, a second run does nothing, and one that failed is run again. (Between devices: vault-sync.mjs.)
//
//   node kit/tests/migrate-choices.mjs

import '../../tools/tests/lib/clock.mjs';
import { createVault } from '../vault.js';
import { makePrefs } from '../prefs.js';
import { runMigrations, migrationRecord } from '../migrate.js';
import { syncedChoices } from '../migrations/synced-choices.js';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const V = createVault({ local: null, idb: null, report: false }), scripts = [syncedChoices];
V.set('platform', 'device', 'keys', { sens: 7 }); V.set('platform', 'device', 'stats', true); V.set('platform', 'device', 'creases', { '390x800': { frac: 0.5 } });
V.set('platform', 'device', 'cloud', { token: 'secret' });
V.set('cube', 'device', 'graphics', { mode: 'low' }); V.set('cube', 'device', 'opts', { v: 6, sens: 3 }); V.set('cube', 'device', 'playerId', 'me');
V.set('dots', 'device', 'graphics', { mode: 'low' });
makePrefs('dots', V, () => 'phone').set('graphics', { mode: 'high' });
const made = (await V.sync.recOf('cube/device/graphics')).at;
const real = V.sync.applyCloud, warn = console.warn;
V.sync.applyCloud = () => Promise.reject(new Error('storage said no')); console.warn = () => {};
const r0 = await runMigrations({ vault: V, scripts, lock: false });
V.sync.applyCloud = real; console.warn = warn;
check('a failure isn’t marked done, and loses nothing', r0.failed === 'synced-choices' && V.get('cube', 'device', 'graphics').mode === 'low');
await new Promise((r) => setTimeout(r, 20));
const r1 = await runMigrations({ vault: V, scripts, lock: false });
const P = makePrefs('platform', V, () => 'phone'), C = makePrefs('cube', V, () => 'phone');
check('run again: keys, the stats overlay, the fold, graphics and a game’s options are where they sync', r1.ran.join() === 'synced-choices' && P.get('keys').sens === 7 && P.get('stats') === true && P.get('creases')['390x800'].frac === 0.5 && C.get('graphics').mode === 'low' && C.get('opts').sens === 3);
const rec = await V.sync.recOf('cube/settings/graphics.phone');
check('each with the time it was chosen, waiting to upload', rec.at === made && rec.d === 1, JSON.stringify(rec));
check('a choice made since is not written over', makePrefs('dots', V, () => 'phone').get('graphics').mode === 'high');
check('the sign-in and which device this is stay here', !V.keys('platform', 'settings').some((k) => /cloud/.test(k)) && !V.keys('cube', 'settings').some((k) => /playerId/.test(k)));
check('the old records are still there', V.get('cube', 'device', 'opts').sens === 3 && migrationRecord(V).layout === 3);
C.set('graphics', { mode: 'ultra' });
const r2 = await runMigrations({ vault: V, scripts, lock: false });
check('it runs once', !r2.ran.length && C.get('graphics').mode === 'ultra');
done();
