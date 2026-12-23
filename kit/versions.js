// Every kind of data the arcade keeps, and the version of each, in one place (the migration runner, migrate.js,
// and Settings → Copy report read it). Two numbers matter:
//
//   LAYOUT_VERSION   the vault's own layout: where and under what names everything lives.
//                    0 = before the vault (localStorage 'fold-arcade.*', database 'fold-arcade'); 1 = the vault
//                    (localStorage 'fa:*', database 'fold-arcade-vault', records '<space>/<store>/<key>'); 2 = saves
//                    are archived, not deleted (stores 'archive.<id>', kit/migrations/archived-saves.js).
//                    Raise it only with a migration script (kit/migrations/, listed in migrate.js) that moves
//                    data from the old layout to the new one.
//   record version   `sv` on every vault record: the kit's format for that kind of record (KINDS below). A
//                    record without one is version 1, the oldest. Raise a kind's number when its stored shape
//                    changes, and say in a migration script how old records are converted.
//
// The code version that wrote a record is stamped too: `cm`, the short commit of the deploy (7 characters, from
// build.json like the rest of the arcade's version; 'dev' without one). Data with no `cm` was written by an
// unknown, older version. It is on every record the vault writes except the many chunk pieces of a world
// (a world's `meta` and `format` carry it, refreshed whenever they are written), and in the migration record.
// A stamp is never added by rewriting a record, and a reader that doesn't know it just ignores it.
//
// What a game owns has its own number, inside its data: a save's `v` (the game's `saveVersion`, converted by
// its `saveMigrations`, storage.js), a Cragmoor world's save `sv` (F.save) and block format record `{ v }`
// (F.world, formats.js). Games name theirs once at start: `registerGame(id, { save: n, ... })` (kit.js does
// that from `saveVersion` and the game's `dataVersions`), so the report lists them.

export const LAYOUT_VERSION = 2;

// The commit of the code running now (set once build.json is known: migrate.js; the vault remembers the last one)
let commit = 'dev';
export const codeCommit = () => commit;
export function setCommit(sha) { if (typeof sha === 'string' && /^[0-9a-f]{7,40}$/i.test(sha)) commit = sha.slice(0, 7).toLowerCase(); }
// Which records carry the stamp: all but a world's many chunk pieces (only its meta and format do)
export const stamped = (store, key) => !store.startsWith('world.') || key === 'meta' || key === 'format';

// store kinds the kit keeps ('world.<id>' stores are all kind 'world'): the version of their record format
export const KINDS = {
  settings: 1,   // the arcade's settings: platform/settings/<name>
  store: 1,      // a game's k.store
  scores: 1,     // a game's high-score table: <id>/scores/list
  stats: 1,      // play stats per device: <id>/stats/dev.<device>, and the home screen's save index <id>/stats/save
  device: 1,     // this phone only: graphics, split, keys, the device token, the migration record
  save: 1,       // the game in progress, { v: game's saveVersion, at, data }
  db: 1,         // a game's k.db
  world: 1,      // a world's own store: meta (its save), format, changes, chunks
  archive: 1,    // a game's saves out of use, restored in Settings (archive.js)
  keep: 1,       // copies kept aside (saves that couldn't convert, unread, legacy)
};
export const kindOf = (store) => (store.startsWith('world.') ? 'world' : store.startsWith('archive.') ? 'archive' : store);
export const recordVersion = (store) => KINDS[kindOf(store)] ?? 1;

// the games' own data versions, registered when a game starts
const games = new Map();
export function registerGame(id, versions) { games.set(id, { ...games.get(id), ...versions }); }

// What the version of a stored value says about itself, for the data a game owns (null: it carries none).
export function ownVersion(store, key, value) {
  if (!value || typeof value !== 'object') return null;
  if (store === 'save' && key === 'slot') return Number.isInteger(value.v) ? value.v : null;
  if (store.startsWith('world.')) {
    if (key === 'meta') return Number.isInteger(value.sv) ? value.sv : 1;
    if (key === 'format') return Number.isInteger(value.v) ? value.v : 1;
  }
  return null;
}

export function versionsReport() {
  return { layout: LAYOUT_VERSION, commit, kinds: { ...KINDS }, games: Object.fromEntries([...games].sort(([a], [b]) => (a < b ? -1 : 1))) };
}
