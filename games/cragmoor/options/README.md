# Options rows (`games/cragmoor/options/`)

The rows of Cragmoor's Options screen, a file per feature. `screens.js` lists every file's `rows(S)` by the
file's `order` (and draws, scrolls and taps them). `options/index.js` is generated: run `node tools/precache.mjs`.

## To add an option

1. Copy `_example.js` to `options/<feature>.js` (or add a row to the file of its kind: graphics, controls…).
2. A phone's setting: a default in `DEFAULT_OPTS` (`state.js`); it's saved per phone, not per world, and read
   as `S.opts.<name>`. A world's own setting (like Goal hints): a saved field in the feature's file
   (`saved.js`), with the row hidden on the main menu (`S.phase === 'title'`) and, if it's the host's to
   change, hidden for guests (`S.isGuest?.()`).
3. Twelve rows show at once and the list scrolls past that (▲▼, the wheel or a drag; `browser/cragmoor-towns.cjs`
   checks every row can be reached), but a long list is slow to use: prefer a value on an existing row, or the pause menu (`menuItems` in `game.js`) for an action. Labels are short (the screen is 320 game pixels wide); tests find rows by their label or its start
   (`optionY`, which scrolls the row into view), so never rename one a test uses without updating it.
4. If the world maker or a recipe should set it too, it belongs in the recipe (`recipe/sections/`), not here.
5. `node tools/precache.mjs`, then `tools/tests/run.sh --area cragmoor-ui`.
