// The data migration runner: moves what the arcade keeps from one layout to the next (versions.js:
// LAYOUT_VERSION), once, at startup, before any game reads its storage. Each script is a small file in
// kit/migrations/ listed in MIGRATIONS below, in order:
//
//   { id: 'name', title: 'what it does, for a person', from: 0, to: 1, async run(ctx) { ... return { ... } } }
//
//   ctx = { vault, now(), legacy }   (legacy: where tests put a fake old phone; scripts that read nothing old ignore it)
//   run(ctx) must be idempotent (running it again over its own work changes nothing), only add or convert
//   (never delete a player's only copy), and verify what it wrote before it returns. It returns a small
//   summary object (kept in the record); throwing means "not done": nothing is marked, and it runs again at
//   the next start.
//
// The record, this phone only: 'platform/device/migrations' = { layout, ran: { <id>: { at, ms, from, to,
// ...summary } }, failed: { <id>: { at, tries, error } } } (Settings → Copy report shows it). `layout` is the
// layout version this phone's data is in. A script runs when it hasn't run and its `to` is above the phone's
// layout; a script that fails stops the ones after it and is tried again next start. A failure never blocks
// play: the game starts anyway, on whatever the vault holds, and the problem goes to Copy report.
// The cloud sync waits for the run (vault.hold), so nothing half-moved is ever uploaded.
//
// Adding one: a file in kit/migrations/, a line here, `LAYOUT_VERSION` in versions.js raised to its `to`, a test.
// Each script has its own number: two with the same `to` would leave the second one skipped. Scripts stay: a phone
// may turn up after a year and needs every step in between.

import { vault as defaultVault, PLATFORM } from './vault.js';
import { LAYOUT_VERSION, codeCommit, setCommit } from './versions.js';
import { buildInfo } from './version.js';
import { noteProblem } from './problems.js';
import { legacyFoldArcade } from './migrations/legacy-fold-arcade.js';
import { archivedSaves } from './migrations/archived-saves.js';
import { syncedChoices } from './migrations/synced-choices.js';

export const MIGRATIONS = [legacyFoldArcade, archivedSaves, syncedChoices];
const RECORD = 'migrations';

export function migrationRecord(v = defaultVault) {
  const r = v.get(PLATFORM, 'device', RECORD, null);
  return r && typeof r === 'object' ? { layout: 0, ran: {}, failed: {}, ...r } : { layout: 0, ran: {}, failed: {} };
}

// Run what is pending. Never rejects. Returns { ran: [ids], failed: id | null, layout }.
//   o: { vault, scripts, now, legacy, lock: false (tests: no Web Lock) }
export function runMigrations(o = {}) {
  const v = o.vault || defaultVault;
  const p = locked(o, () => go(o, v));
  v.hold?.(p);                    // synchronously: the cloud sync can't start a round before this has finished
  return p;
}
async function locked(o, fn) {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : null;
  if (o.lock === false || !locks?.request) return fn();
  return locks.request('fold-arcade-migrate', fn);       // two tabs opening together: one runs, the other finds it done
}
async function go(o, v) {
  const out = { ran: [], failed: null, layout: 0 };
  const now = o.now || (() => Date.now());
  try {
    const rec = migrationRecord(v);
    out.layout = rec.layout;
    for (const s of o.scripts || MIGRATIONS) {
      if (rec.ran[s.id] || s.to <= rec.layout) continue;
      const t0 = now();
      try {
        const summary = await s.run({ vault: v, now, legacy: o.legacy });
        rec.ran[s.id] = { at: now(), ms: now() - t0, from: s.from, to: s.to, cm: codeCommit(), ...(summary && typeof summary === 'object' ? summary : {}) };
        delete rec.failed[s.id];
        rec.layout = Math.max(rec.layout, s.to);
        out.ran.push(s.id);
        out.layout = rec.layout;
        v.set(PLATFORM, 'device', RECORD, rec);
      } catch (e) {
        const was = rec.failed[s.id];
        rec.failed[s.id] = { at: now(), cm: codeCommit(), tries: (was?.tries || 0) + 1, error: String(e?.message || e).slice(0, 200) };
        v.set(PLATFORM, 'device', RECORD, rec);
        out.failed = s.id;
        console.warn(`migration ${s.id} didn’t finish (tried again next start): `, e);
        noteProblem('kit', `Moving older data (${s.id}) didn’t finish, tried again next start: ${rec.failed[s.id].error}`);
        break;                                            // the ones after it may depend on it
      }
    }
  } catch (e) {
    console.warn('migrations couldn’t run', e);
    out.failed = out.failed || 'runner';
  }
  return out;
}

// Which commit is running (build.json, the same stamp as everything else: version.js), so records written from
// now on say what wrote them. Waits at most a second; remembered for the next start (before build.json is read).
async function knownCommit() {
  try {
    const b = await Promise.race([buildInfo(), new Promise((r) => setTimeout(() => r(null), 1000))]);
    if (b?.sha && b.sha !== 'dev') { setCommit(b.sha); if (defaultVault.get(PLATFORM, 'device', 'commit') !== codeCommit()) defaultVault.set(PLATFORM, 'device', 'commit', codeCommit()); }
  } catch { /* no build.json: stamps say the last known commit, or dev */ }
}

const pending = () => { const r = migrationRecord(); return MIGRATIONS.some((s) => !r.ran[s.id] && s.to > r.layout); };

// Once per page: the first call starts it (everything that reads storage waits on this); with nothing to move,
// as on nearly every launch, it answers at once. `wait` ms at most (0: until it's done, for a game: it must not
// start over data that hasn't been moved; opening.js says what it's waiting for), and the run goes on.
let started = null;
export function migrate({ wait = 20000 } = {}) {
  started ||= (pending() ? knownCommit().then(() => runMigrations()) : (knownCommit(), Promise.resolve({ ran: [], failed: null, layout: migrationRecord().layout })))
    .catch(() => ({ ran: [], failed: 'runner', layout: 0 }));
  if (!wait) return started;
  let t;
  return Promise.race([started, new Promise((r) => { t = setTimeout(() => r({ ran: [], failed: 'late', layout: 0 }), wait); })]).finally(() => clearTimeout(t));
}

// Is there older data on this phone that hasn't been carried over yet? (Settings warns before erasing it.)
export async function olderDataPending(v = defaultVault) {
  try {
    const rec = migrationRecord(v);
    if (rec.ran[legacyFoldArcade.id]) return false;
    return await legacyFoldArcade.present();
  } catch { return false; }
}

export { LAYOUT_VERSION };
