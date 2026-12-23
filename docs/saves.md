# Saves, updates and offline play

Read this before changing anything that is saved or downloaded. A player may be several versions behind, on three
devices, with no connection. Whatever happens, nothing they made may be lost: an update with a bug must leave the save
alone, so the next update can open it.

## Where things are kept

- **One layer:** `kit/vault.js` on the phone, `kit/vault-cloud.js` online. Records are `<space>/<store>/<key>`: a game's id
  or `platform`, then the kind. Its header lists the stores; games never choose these names.
- **Everything a player makes or chooses syncs.** A choice that suits the screen (graphics, keys) is kept once for their phones
  and once for their computers (`kit/prefs.js`). Only `device` (sign-in token, logs; each name is listed with its reason in
  `storage-only.mjs`, which fails on any other) and `keep` (copies put aside) stay on one device. Writes land on the phone and a queue uploads them. In a conflict the newest wins by the server's clock,
  because phones' clocks are wrong, and the other goes to `keep`. Scores are merged.
- Signing in, the account's saves win. Signed out by the server, a phone never becomes a new player without asking: the old
  saves would seem gone. A newer save arriving mid-game is offered, never forced (`newerProgress` in `kit/kit.js`).
- The kit saves every 3 minutes of play and on pause, leaving or switching apps (`k.saveReason`: `'auto'` may spread heavy
  writes over frames, `'now'` writes everything). Two tabs of one game: one writes, the other only reads (`locks.js`).
- **Nothing is deleted, only archived** (`kit/archive.js`; Settings → Archived saves restores it, any time). Clear and Erase all
  copy a game into a synced store of its own, then empty it; a deleted or left world stays where it is, marked in its sync
  state. The server keeps deleted worlds too; `restores` counts how often one came back, so an older delete can't take it
  away again. Clear leaves shared worlds alone, and counts a world as shared when the server can't be asked. A game asks
  before Delete with `k.worlds.losing(id)`.
- **Every day played is kept** (`kit/days.js`; Settings → Earlier days), for every game, by the kit alone. Saves go in a synced store;
  a world's days are the server's (`server/saves/points.py`), with a copy on each device in it. Only its owner restores it,
  all but each player's own record. A copy of a world kept elsewhere must remember `k.worlds.basis()`, or it could
  undo that (Cragmoor's `adoptSave`).
- **A world or a player's saves as a file** (`server/saves/files.py`): Django's save files and the phone's backup (`kit/backup.js`) are
  one format (`kit/tests/save-files.mjs`); change both together. Put back in Django, a world becomes the file's; a player's own
  saves are only written over or added to.
- **Real worlds are at stake** (since 2026-12-23 the owner's own, played by two people). Behind the copies above, the server keeps
  replaced pieces 30 days and Heroku backs the database up every day; Actions > Try a database backup restores and reads one
  every month. `games/cragmoor/tests/world-promise.mjs` takes a shared world through all of it. Tests and agents never
  touch the live server.
- `vault.status()` says whether the phone and the server are fine; the pause menu and home show it.

## Changing what is saved

**Every change to a saved shape ships with its conversion, in the same commit,** so all data reaches the newest version and stays
there. Steps are permanent: someone's phone still needs the oldest. A step depends on nothing else that may change.

- **A game's save:** raise `saveVersion`, add `saveMigrations: { 3: (data) => newData }` (from the version before). The kit
  chains them, copies the original first, and puts a save that fails to convert or load aside, to try again after the next
  update. A newer save than the game knows is kept, not opened. Cragmoor has its own rules: `games/cragmoor/SAVES.md`.
- **Where or how the kit stores things:** a script in `kit/migrations/`, run once at startup before any game reads
  (`migrate.js`). The cloud waits meanwhile; a failure changes nothing, is reported and tried again; play is never blocked.
  1. `kit/migrations/<name>.js`: only adds, checks what it wrote, copes with missing data and its own half-done work:
     ```js
     export const splitSettings = {
       id: 'split-settings', title: 'Sound settings per device', from: 1, to: 2,   // from: today's LAYOUT_VERSION
       kinds: { settings: 2 },                      // only if a record kind's version rises (KINDS, versions.js)
       async run({ vault }) {
         const old = vault.get('platform', 'settings', 'sound', null);
         if (old === null || vault.get('platform', 'device', 'sound', null) !== null) return { moved: 0 };
         vault.set('platform', 'device', 'sound', old);                            // add; leave the old record
         if (vault.get('platform', 'device', 'sound', null) !== old) throw new Error('sound was not kept');   // tried again
         return { moved: 1 };
       },
     };
     ```
  2. Its line in `MIGRATIONS` (`migrate.js`), and `LAYOUT_VERSION` (and the kind's) raised in `kit/versions.js`.
  3. `kit/tests/migrate-<name>.mjs`, like `kit/tests/migrate.mjs`: old data arrives, nothing old is lost, a second run changes
     nothing, a failure is retried. `tools/tests/checks/versions.mjs` fails when a version has no way up from 1.
- **Never delete or overwrite the only copy.** What can't be read goes to `keep`; Settings → Saved games can put it back.
- Records say which code wrote them (`cm`, the commit) and their format (`sv`). Don't add either by rewriting old records.

## Offline and updates

Everything must work in airplane mode once the arcade has been opened online.

- `tools/precache.mjs` writes `files.json`: every file, with a hash, grouped into the platform and one group a game. It is
  generated by the deploy, the test runner and the test server, never committed. Every file in a game's folder and the kit is
  in it by itself; a new top-level page needs adding to `PLATFORM` there.
- `kit/offline.js` downloads each group whose hash changed into a new cache, and switches only when every file has arrived.
  A failed download keeps the old copy and what it already has. The platform goes first: games need the current kit.
- `sw.js` answers from the phone, then the network. It never decides what to download, so it rarely changes. A mistake in it is
  hard to take back, because phones keep running the old one.
- Nothing reloads under a game: a new version is used the next time it opens. So old versions stay in use for days.
- `files.json?check=…` and downloads (`?check=<hash>`) go past the service worker.

## Testing it

Don't wait for the 3 minutes: `play.html?g=<id>&autosave=2`, or `k.autosaveSecs` in a bot. `savedGame(p, id)`
(`lib/browser.cjs`) reads a landed save. `tools/tests/smoke/saves.cjs`, `kit/tests/updates.cjs` and `kit/tests/offline.mjs` are the examples.
