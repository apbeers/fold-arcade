# Cragmoor land 7: era dungeons and bosses, plus land 6 leftovers (WIP, nothing pushed)

Worktree: /home/user/fold-arcade/.claude/worktrees/agent-a0fabc1680d249a79, branch worktree-agent-a0fabc1680d249a79
(local commits only, origin/main merged at a549303). Head: f0804d5 "WIP: ...".
NOT pushed: land 7 is the default for new worlds in these commits, and the full suite hasn't been run.

## Done in the branch (tested where noted)
- Land-6 pins taken first (a82ce55): landpins `6@5150`, eras PINNED6. landpins 3/3 and eras 104/104 still pass with all
  the land 7 changes, so lands 1–6 are byte-identical.
- Land 7 (worldgen GEN_VERSION/LAND_MAX/DEFAULT_GEN.v = 7; keys dungeons, dungeonSize, dungeonTraps, dungeonKinds).
- Dungeons: gen/dungeons.js (planned per 8x8-chunk region, 9 era styles in dungeons/styles.js), with traps (darts
  from pressure plates, a falling ceiling, flooded rooms), puzzles (levers in order, braziers, weighted plates)
  guarding a sealed vault, chest loot tiers, and a boss chamber. Runtime is in dungeons/ (store, traps, puzzles,
  boss, index). Villagers' rumours, map marks, noticeboard "Wanted:" line, places list.
- 9 bosses (mobs/bosses.js, boss/fights/gentle): telegraphed moves, 3 phases (60%/30%), health bar with phase marks,
  a music sting and fight music, scaled by party size (x1+0.6 per extra player) and difficulty. Peaceful players are
  left alone unless they strike first. The host runs the fight and guests get it through `bfx`. The 9 trophies are
  curios with an optional book set and achievements.
- Recipe section recipe/sections/dungeons.js: count, size, traps and kinds are locked; difficulty and bosses are live.
  It has maker words and hints (follows the new maker router).
- Main thread never plans dungeons (lookup.lazy + world.planAhead). New: world.genJob hands the realms' and
  dungeons' plans it already has to the worker (world.plansFor), so chunks don't re-plan (~50-150 ms per worker
  each time otherwise). Proven to give the same chunk.
- Land 7 fixes (C.fix7 / w.fix7 / G.v>=7): furnish keeps a way to every free spot and piece and gives the same result
  from both chunks a room crosses. No lots more than 7 into a hill or 9 over a drop (town.js). Each door's yard is
  kept clear of other lots. doorCut cuts the 2 cells in front of a door through ground or a higher road, and
  stepsDown runs after all lots, with support under it.
- Tests: bots/cragmoor-dungeons.mjs 26/26, cragmoor-bosses.mjs 16/16, browser/cragmoor-dungeons.cjs 12/12,
  cragmoor-land7.mjs 8/8, docs 8/8, saves (dungeons field added) passes. Registered in run.sh cragmoor-play.
  cragmoor-land7 falls under cragmoor-land*.
- Docs: AGENTS.md rule 8 (land 7 live, next 8), cragmoor AGENTS, lands.md, gen/AGENTS, parallel-work, sweep README
  (`--report <file>` added to sweep/run.mjs), mobs/README (bosses), guide/dungeons.js (Guide topics).

## Not yet verified
- The last area run (biomes, realms, land6, land7, dungeons, bosses, maker, manual, collect, book) was stopped
  unfinished. The biomes fix (guest's land check 6→7) hasn't been rerun yet. Run these, then the full suite.
- After that: merge origin/main, push, deploy-wait, then pin land 7 (landpins '7@...', eras PINNED7).

## Sweep counts (quick, all recipes + eras + giants)
- seed 9001: land 6 had 12 issues (steep 7, sealed-room 3, villager-stuck 1, spawn 1).
  Land 7 has 8 (steep 1 in a burned village's farm, sealed-room 3, villager-stuck 1, spawn 1, unsupported 2).
  That land 7 run was before doorCut and the clear yards.
- seed 5150: land 6 had 22 (steep 10, floating 8, …); land 7 also has 22 (steep 0, but floating-leaves 10: one
  ruined-village spot, Oakdown at -216,73,-210, repeated across 6 recipes; sealed-room 4).
- Deep land 6 (both seeds): 154 issues; reports are in scratchpad/sw/d6-*.md. Deep land 7 was stopped, not run.
- Dungeons sweep (--dungeons, seeds 9001 and 5150): 0 dungeon issues.

## Known gaps / next
- Not fixed: Brambleford fisher house (door path raised 2 over the ground, a lamp post in line), Marcalis hall
  facing a 1-wide trench (new on land 7 because the lot layout changed), Corvorum tavern upstairs, Fengcheng fisher
  upstairs. Also ladders on walls in the next chunk (Rum cove, Lucralis, Isuhotep, Fabruna), chunk-edge floating
  bits (ruined villages, leaves at chunk sides: the tidy stage can't see neighbours), and stray single blocks.
- First-chunk plan time: the plan hand-off is done; the dungeon planning itself (its clash checks plan realms and
  big sites) is still 50–150 ms per region in the worker when not handed over.
- Before pushing, decide whether the steep-lot rule stays: it moves lots and opens a few new cases.
