# Cragmoor saves (they must survive every update)

A player may be several updates behind, and may have many worlds on the phone. Every save from any older
version must still open, and nothing may ever destroy one: an update with a bug must leave the save
untouched so the next update can open it.

What is saved, and where:

| What | Where | Version |
|---|---|---|
| The world being played: player, chests, creatures, time… (`game.save()`'s JSON; the features' fields from `saved.js`, same key names as always; keys it doesn't know, from a newer version, written back as they came) | the kit's save slot (localStorage), and a copy in `k.db` `save:<id>` once the world has opened | `F.save` (`game.saveVersion`), also written as `sv`: 2 |
| Other worlds on the phone, same JSON | `k.db` `save:<id>`; the list in `k.store` `worlds` | `sv` |
| Edited chunks, a shared world's change list | `k.db` `<id>:<cx>,<cz>` (`{ b, m }`: blocks and meta, each run-length coded as `[value, count, ...]` in a `Uint16Array`), `<id>:changes` (`[x, y, z, id, meta, ...]`) | `<id>:format` (`{ v }`; none = 1): `F.world` 2 |
| Kept copies | `<id>:was<v>:<key>` (before a conversion), `<id>:bad:<key>` (a chunk that couldn't be read), `save:<id>.v<n>` (a save before conversion) | |

**Changing a saved shape**: never change how old data is read in place. In `formats.js`:

- The JSON save: bump `F.save` and add `F.saveSteps[n] = (save) => newSave` (from `n - 1` to `n`). The kit runs
  it for the save slot (`saveMigrations`), `upgradeSave()` for the other worlds and for shared copies.
- Blocks or meta (renumbering blocks, a new meta layout): bump `F.world` and add
  `F.worldSteps[n] = { chunk(blocks, meta, key), changes(list) }`. It runs when a world is opened
  (`World` → `prepareWorld`), for every saved chunk, oldest step first. When the stored data is already
  right and only older versions must keep out (they'd misread it), the step is `{ same: true }`: opening
  the world just records the new format, nothing is copied or rewritten.
- World formats so far: **1** block ids in a byte (1–127 blocks); **2** block ids in 16 bits (blocks up to
  4095; `{ same: true }`: chunks were always coded in 16-bit numbers, so format 1 worlds read as they are).
  In memory, chunk blocks are a `Uint16Array` and meta a `Uint8Array`; meta is stored 16-bit too, so widening
  it later needs only a `{ same: true }` step and the arrays.
- Never remove or change a shipped step: old saves still need it. Steps get plain data and must not
  depend on anything else in the game that may change later.
- Add a check to `tools/tests/bots/cragmoor-saves.mjs` for the new step with data in the old shape.
- Save versions so far: **1** the first; **2** adds `edits` (`edit/history.js`: the world's recipe revisions and
  land revisions, and which land revision each 8-chunk region was made with). An old world gets revision 0
  for its own land and an `old` box round every place it knew (players, spawn, bed, found places) plus a
  margin, widened at open by the regions of its saved chunks, so the land it had made stays at revision 0.
  **3** gives every world without a recipe of its own a copy of the base game's settings as they were then
  (`EVERYTHING_3`, preset `everything`), its land parts from its own `gen`, so it keeps every feature now that
  new worlds start Plain (`recipes/presets/`).

**What keeps saves safe** (keep it that way when changing `world.js`, `worlds.js` or `together.js`):

- A world is converted in memory first. Only when every chunk converted are the originals copied to
  `was<v>:`, the converted ones written and the new format recorded. A run cut off half way starts again
  from the copies. The copies are deleted after the converted world has been played for 30 seconds
  (`world.confirm()`).
- If a conversion throws, or the world is from a newer version, nothing is written: `world.failed` is set,
  the world never loads chunks or writes, and `parkWorld()` takes the player back to the title with
  "… needs an update to open; it's kept safe". The world stays in the list, marked; picking it again
  (after an update) tries again. A save conversion that throws does the same from `switchWorld()`.
- A chunk record that can't be decoded (`decodeChunk` checks its length and block ids) is copied to
  `bad:` before anything can save over it, and the chunk is made fresh from the seed meanwhile. A
  database error while loading a chunk never makes it look like untouched ground.
- Playing together: the host sends its world format in `welcome`; a guest with another format leaves with
  a message, and a guest whose own copy can't be converted yet doesn't share it (`copyOf` → `kept`).

