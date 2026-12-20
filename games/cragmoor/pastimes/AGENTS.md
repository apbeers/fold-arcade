# Pastimes (`pastimes/`): travel, noticeboards, cooking and orchards, skills

Four features players do between the big ones, each in its own file, registering itself (saved data, systems,
screens, talk facts, achievements) when `index.js` loads it; `game.js` only imports `index.js` (pause menu
items, the HUD line, `_debug.pastimes`). Tests: `bots/cragmoor-pastimes.mjs`, `browser/cragmoor-pastimes.cjs`
(`run.sh --area cragmoor-pastimes`).

## How it fits together

- **Hooks, not imports:** core files call the pastimes only through `hooks.js` (`PERK` stand-ins, `PLACED`,
  `EAT` lists) and `actions.js` `useHooks` (tapping a block), so they load without them. NEVER import a pastime
  from a core file; add a hook.
- **Screens:** every pastime screen is a `panel.js` description (tabs, rows, detail, buttons); it draws them
  and takes taps and the controller alike, with ✕, B and a tap outside to close. Tests read `panelLayout`.
- **Playing together:** `sync.js`. The host owns the world's side (`S.stones`, `S.townSpots`, `S.bountyDone`,
  `S.orchard`, sent to guests as `pastst`); a guest asks (`pastact`) and the host answers that guest
  (`pastres`). Per player (scope 'player'): attunements, the way followed, skills, recipes known, bounty kills.
- **Reuse:** the noticeboard reads the villagers' talk through `sheetOf` (news, requests, leads) and the living
  towns' own page (`towns/board.js` `boardPages`: folk, food, building, history); a bounty done counts as
  help with the giver (`noteBond`: the town's reputation, `towns/trade.js`) and feeds the town; dishes'
  buffs are `P.fx` (`brews.js`); fruit follows `seasonNow()` and `S.weather`; skills count `S.stats`.

## Rules

- NEVER change generation: a town's waystone and noticeboard are set down at run time on open ground
  (`towns.js`), recorded in `S.townSpots` so it happens once; trees grow into air only.
- Everything is configurable from the recipe's `pastimes` section (`recipe/sections/pastimes.js`, all 'live';
  `pastimesOf(recipe)` in `settings.js`). A recipe without it plays with every pastime on.
- Ids: blocks 360–399, items 4240–4299 (`docs/ids.md`). Saved keys are new keys: no save version.
- Every system is in `system()` with a budget, and the bot checks their cost together.

## Files

<!-- filemap: . -->
| File | What it is |
|---|---|
| `boards.js` | Rumour boards: a town's noticeboard (set in its square the first time someone comes: pastimes/towns.js; or made at a workbench and put anywhere near a town). |
| `hooks.js` | Pastimes: the hooks other files call (player.js, actions.js, fishing.js, mobs.js, mapview.js, brews.js), as one object with harmless stand-ins that pastimes/index.js… |
| `index.js` | Pastimes (the feature's front door: game.js imports it). |
| `kitchen.js` | Cooking: tap a Cooking Pot or a Stove (made at a workbench) for the kitchen. |
| `orchard.js` | Orchards: fruit trees you plant. |
| `panel.js` | Pastimes: one list screen for all of them (the travel screen, the noticeboard, the kitchen, the Skills page), drawn and driven through screens.js ownScreen. |
| `settings.js` | Pastimes: the recipe's pastimes section as values with defaults (pure: recipe/sections/pastimes.js and the pastimes' own files read it). |
| `skills.js` | Skills: eight gentle skills that grow with use (mining, farming, fishing, cooking, building, combat, exploring, taming), each with a small perk that grows with its… |
| `sync.js` | Pastimes when playing together. |
| `towns.js` | A town's waystone and noticeboard. |
| `travel.js` | Travel: waystones and the roads. |
<!-- /filemap -->
