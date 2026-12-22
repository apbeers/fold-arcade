# Cragmoor saves (they must survive every update)

Read `docs/saves.md` first: the rules for every game.

A player may be several updates behind, and may have many worlds on the phone. Every save from any older
version must still open, and nothing may ever destroy one: an update with a bug must leave the save
untouched so the next update can open it.

What is saved, and where:

| What | Where | Version |
|---|---|---|
| **Your part of a world** (bag, place, health, goals…: `MINE` in `formats.js`) | `k.worlds.mine(id)`: a record per player in the world's store, never in `meta`, so players of a shared world don't overwrite each other (`saveWorld`, `myPart` in `worlds.js`) | `sv` |
| The world being played: player, chests, creatures, time… (`game.save()`'s JSON) | the kit's save slot, and, once the world has opened, split into its store's `meta` and your part | `F.save` (`game.saveVersion`), also written as `sv` |
| Every world on the phone | its own store, `k.worlds.store(id)` (kept and synced by the kit): `meta` (the save JSON); the list in `k.store` `worlds` | `sv` |
| Edited chunks, a shared world's change list | the world's store: `<cx>,<cz>` (`{ b, m }`, run-length coded), `changes` | `format` (`{ v }`; none = 1) |
| Kept copies | `was<v>:<key>` (before a conversion), `bad:<key>` (a chunk that couldn't be read), `meta.v<n>` (a save before conversion) | |

Versions are listed for Copy report through `dataVersions` in `game.js` (`F.save`, `F.world`). Options are per phone (`k.deviceStore`). Cragmoor never picks storage names beyond these keys: the kit does.

**Changing a saved shape**: never change how old data is read in place. In `formats.js`:

- The JSON save: bump `F.save` and add `F.saveSteps[n] = (save) => newSave` (from `n - 1` to `n`). The kit runs
  it for the save slot (`saveMigrations`), `upgradeSave()` for the other worlds and for shared copies.
- Blocks or meta (renumbering blocks, a new meta layout): bump `F.world` and add
  `F.worldSteps[n] = { chunk(blocks, meta, key), changes(list) }`. It runs when a world is opened
  (`World` → `prepareWorld`), for every saved chunk, oldest step first.
- A save step may get a whole save (the slot), or only the world's part or a player's part: touch only what's there.
- Never remove or change a shipped step: old saves still need it. Steps get plain data and must not
  depend on anything else in the game that may change later.
- Add a check to `tools/tests/bots/cragmoor-saves.mjs` for the new step with data in the old shape.

**What keeps saves safe** (keep it that way when changing `world.js`, `worlds.js` or `together.js`):

- A world is converted in memory first. Only when every chunk converted are the originals copied to
  `was<v>:`, the converted ones written and the new format recorded. A run cut off half way starts again
  from the copies. The copies are deleted after the converted world has been played for 30 seconds
  (`world.confirm()`).
- If a conversion throws, or the world is from a newer version, nothing is written: `world.failed` is set,
  the world never loads chunks or writes, and `parkWorld()` takes the player back to the worlds list with
  "… needs an update to open; it's kept safe". The world stays in the list, greyed ("Made by a newer
  Cragmoor · kept safe"); Continue skips it, Edit refuses it; picking it again (after an update) tries again.
  A save conversion that throws does the same from `switchWorld()`.
- A chunk write the phone refuses stays in memory and is retried (`World.put`); the kit shows its notice.
- A chunk record that can't be decoded (`decodeChunk` checks its length and block ids) is copied to
  `bad:` before anything can save over it, and the chunk is made fresh from the seed meanwhile. A
  database error while loading a chunk never makes it look like untouched ground.
- Playing together: the host sends its world format in `welcome`; a guest with another format leaves with
  a message, and a guest whose own copy can't be converted yet doesn't share it (`copyOf` → `kept`).
- A world's store is removed (`k.worlds.remove`) only when the world is deleted.
