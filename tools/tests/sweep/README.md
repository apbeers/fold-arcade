# Cragmoor's bug sweep

Builds Cragmoor worlds headlessly and looks for what's broken in them: for every built-in recipe and every era,
the land round spawn and a sample of its towns and cities, big places, small places, wonders and (in the
`giants-1` and `giants-3` worlds, the default recipe with every giant build) the giant builds; on land 5, the
nearest deep realms (`gen/realms.js`) too.

```
node tools/tests/sweep/run.mjs                      # every recipe and era, land 4, seed 9001 (about a minute)
node tools/tests/sweep/run.mjs --era roman          # one era (or --era roman,aztec; --recipe islands)
node tools/tests/sweep/run.mjs --era roman --fix    # with the fixed builders (FIXED_LAND, eras/common.js)
node tools/tests/sweep/run.mjs --land 3             # land 3 (no eras: the classic villages)
node tools/tests/sweep/run.mjs --land 5             # land 5 (the deep realms under the land)
node tools/tests/sweep/run.mjs --land 6             # land 6 (land 5 with the sweep's fixes)
node tools/tests/sweep/run.mjs --land 7             # land 7 (new worlds: land 6 with dungeons and the leftovers fixed)
node tools/tests/sweep/run.mjs --dungeons           # the eras' dungeons (land 7): three of each era's
node tools/tests/sweep/run.mjs --realms             # the deep realms: the deep and default recipes, land 5
node tools/tests/sweep/run.mjs --giants             # the giant builds: worlds giants-1 (large) and giants-3 (colossal)
node tools/tests/sweep/run.mjs --only floating,ladder
node tools/tests/sweep/run.mjs --land 7 --seed 5150 --report /tmp/r7.md   # the report elsewhere (runs side by side)
flock /tmp/fold-arcade-suite.lock node tools/tests/sweep/run.mjs --deep    # more places, two seeds (minutes)
node tools/tests/sweep/run.mjs --era roman --play   # also plays the world a while (villagers stuck or falling)
node tools/tests/sweep/shots.cjs --max 40   # screenshots of the spots (tools/test-server.sh start first)
node tools/tests/sweep/look.mjs --era roman --at -341,47,-58 --r 6 --up 3   # a spot's layers as letters
```

`run.mjs` writes `tools/tests/out/sweep-report.md` (counts by kind, the worlds, every issue with its seed,
place, coordinates and screenshot path) and `sweep-spots.json`, which `shots.cjs` reads: it starts each world in
the browser (device scale 1), takes a picture from above each spot, plays a little (walk, mine, place, the bag)
and adds any page or console error to the report.

| Kind | What it means |
|---|---|
| `floating`, `floating-leaves` | blocks joined to nothing (18-neighbour flood from the ground), a tree crown cut off |
| `unsupported` | something that needs support (`world.js` `hasSupport`) with none: it would pop off |
| `no-entrance`, `door-blocked` | a building no walker reaches from the streets; a door walled in or blocked |
| `sealed-room`, `ladder` | floor inside you can't get to; a ladder whose top leads nowhere |
| `villager-stuck` | where `villagers.js` would spawn a building's villager: no free floor, or no way out |
| `border-cut` | a town reaching a chunk its bounds don't include (cut off at the border) |
| `water-inside`, `lava-inside`, `in-water`, `steep` | wet floors, a town in the sea, a lot far off the ground |
| `no-chests`, `spawn`, `error`, `slow` | shops without their chest; spawn in a tree or water; exceptions; slow chunks |
| `mob-stuck`, `mob-fell` (`--play`) | a villager that never moves or stands inside blocks; creatures falling out |

The walker steps up one block with room for its head, falls, swims and climbs ladders. Attics, open lots
(farms, parks, markets, aqueducts) and burned or ruined towns' rooms are left out of the room checks.

A deep realm (`sweepRealm`) is checked from its heart's floor: every side cavern and the way down from the
surface must reach it (`no-entrance`), doors open (`door-blocked`), each home has a villager's spot that walks
out (`villager-stuck`) and no water or lava inside, ladders don't end under a ceiling. Its floating and
unsupported blocks and ladders are compared with the same world with the realm not built (`realmTest.noBuild`),
so only what the realm made (or cut) is reported, not the caves, old mines and towns that were there already.

`bots/cragmoor-sweep.mjs` (in the suite) is its quick part: the fixed builders must stay clean of the kinds
the sweep found and fixed, and three deep realms of the `deep` recipe must have none of them, their people
walking about when played. Builders that have shipped can't change (their towns are in players' worlds), so
fixes go behind `C.fix` for the next land version (`games/cragmoor/eras/README.md`). Land 6 is where the fixes of
this sweep went (`C.fix6`, `gen/tidy.js`); the bot keeps four eras' land 6 worlds clean of everything but steep
lots, and `bots/cragmoor-land6.mjs` checks each fix where land 5 shows the bug. Land 7 took what land 6 left
(`C.fix7`) and added the dungeons, each swept by `sweepDungeon` (every room reached from the gate, the boss's
chamber too, chests, traps and puzzles in place, nothing floating; `bots/cragmoor-land7.mjs`). The next fixes go
behind land 8.
