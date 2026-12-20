# The weather's parts (`weather/`, beside `weather.js` and `climate.js`)

`climate.js` (pure) says which weather a land gets and what it looks like; `weather.js` runs it: the host picks
the weather and the next one (`S.weather`: `kind`, `amt`, `next`, `t`, wind `dir`/`dirT`), every phone works out
what it is where it stands, its look (`weatherView`), lightning, and shelter from the wind (`exposure`). The parts
here each own one thing and register their own scheduler system (`weather/index.js` loads them; `_debug.wx`).

## How it fits together

- **The plan is pure and shared** (`sky.js`): the prevailing wind from the seed and the world's clock
  (`worldSeconds`), weather systems drifting on it (`cellsNear`: the same on every phone and the online
  server), cloud styles per kind (`STYLE`) and the cloud field (`fieldRows`). The host's next weather may be a
  system arriving (`arriving`); `frontNow()` shows it coming for `LEAD` seconds before it does.
- **Drawing:** `clouds.js` builds the field a few rows a frame and turns it into boxes; `render/clouds.js`,
  `render/precip.js` and `render/skyfx.js` (meteors, moons, glints, dust devils, waterspouts) draw (the only
  render files the weather owns; elsewhere one line each: the ground's cloud shade in `render/materials.js`,
  `CLOUD_SHADE_GLSL`, the sea's swell `uSea`, boats rocking in `render/frame.js`).
- **Rules other ticks ask** through `hooks.js` (`WX`: stand-ins that `index.js` fills, so `farm.js`, `player.js`,
  `fire.js`... load without the weather's files: NEVER import `weather/` parts other than `hooks.js` and the pure
  `sky.js`/`micro.js` from outside `weather/` (`weather.js` also reads `clouds.js`, `sounds.js`): it makes cycles): `life.js` (`soilWet` in `farm.js`, crop
  `growRate`, creature goals through `mobHooks`, `bugWeather`), `events.js` (`strikeAt` in `fire.js`,
  `setMonsterBoost` in `mobs.js`), `winter.js` (`groundFeel` in `player.js`, snowballs in `farm.js` `throwEgg`).
  Sky events are sums of the seed and the day: nothing sent, nothing saved.
- **For other features:** `weatherNow()` and `forecast()` in `weather.js` (villagers' talk), `forecast.js`
  (`windFrom`, `pressure`, `almanacLines`), `events.js` (`skyEvent`, `eventsOf`), `exposure()`, `wetness()`,
  `windHere()`, `stormy()`.

## Rules

- Everything here is configurable from the recipe's `skies` section (`recipe/sections/skies.js`, all
  'live'; `skiesOf(recipe)` gives the values with defaults). A recipe without `skies` plays as before.
- Nothing here changes generated land: weather only changes blocks at run time, recorded in saved lists
  (`S.snowed`, `S.frozen`, `S.drifted`) so only what the weather made melts.
- Hits on players go through `harmPlayer` (cold, lightning) and never kill (cold stops at two hearts).
  The weather on you is per player (`S.weatherBody`, saved with the player).
- Each part's per-frame work is budgeted (`system()`), and its numbers are in `bots/cragmoor-perf.mjs`.

## Files

<!-- filemap: . -->
| File | What it is |
|---|---|
| `body.js` | Cragmoor weather: the weather on you (Survival). |
| `clouds.js` | Cragmoor weather: the blocky clouds' plan, kept on every phone that draws (render/clouds.js draws it). |
| `events.js` | Cragmoor weather: sky events and what lightning does to the ground (the recipe's skies.events, .redMoon). |
| `forecast.js` | Cragmoor weather: reading the weather to come. |
| `ground.js` | Cragmoor weather: what the wind does to the snow on the ground (the host, round each player: 'drifts'). |
| `hooks.js` | Cragmoor weather: the rules other files ask of the weather (farm.js, player.js, actions.js, fire.js, bugs.js, creatures.js), as one object with harmless stand-ins. |
| `index.js` | Cragmoor weather's parts (weather/AGENTS.md): importing this registers each part's system with the scheduler; game.js imports it once (and gives it to the bots as… |
| `life.js` | Cragmoor weather: life reacts to it (the recipe's skies.life, on by default). |
| `micro.js` | Cragmoor weather: microclimates (the recipe's skies.microclimates, on by default): the weather where you stand can differ from the world's. |
| `sky.js` | Cragmoor weather: the sky's plan, as pure sums (no game state: the game, the bots and the online server agree). |
| `sounds.js` | Cragmoor weather: its sounds, made by the kit's synth (no audio files). |
| `winter.js` | Cragmoor weather: winter fun (the recipe's skies.winter, on by default). |
<!-- /filemap -->

## Test

`tools/tests/run.sh cragmoor-weather cragmoor-skies cragmoor-wonders` (Node), `browser/cragmoor-skies.cjs` (screenshots of
fronts, storms, blizzards, drifts), `cragmoor-perf`.
