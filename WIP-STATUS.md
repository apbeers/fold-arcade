# World tuning / base game file — status

## Done and live (main 5bd0df4, deployed)
- games/cragmoor/recipes/base.js: the base game. Every recipe section's defaults as plain commented data.
  Sections no longer export `defaults`; recipe.js builds DEFAULT_RECIPE from base. The runtime DEFAULTS now come
  from base too: talk/store, towns/store, community/store, weather/sky DEFAULT_SKIES, climate DEFAULT_SEASONS,
  pastimes/settings DEFAULT_PASTIMES (the pastimes section was merged in and moved over as well).
- recipe/AGENTS.md "The base game: one file", _example.js and recipes/README.md updated.
- bots/cragmoor-recipes.mjs new checks: every section field has a default in base, no stray defaults in
  sections, the default recipe equals base, base land == DEFAULT_GEN, runtime stores read base.

## WIP (local commit 7c6b248 on branch worktree-agent-a1285fc64b78de7df, NOT pushed)
- New live sections, defaults in base.js: survival (difficulty easy/normal/hard/brutal scaling monsterDamage,
  monsterHealth, hunger, regen, aggression; plus fallDamage, drowning, hazards, starvation hurts/kills/off,
  fightBack designed/all/none, deathDrops all/half/keep, respawnHealth/Food, respawnAt bed/spawn, spawnLight),
  nature (crops + cropKinds, water, trees, berries, leafDecay, grass, breeding, babyGrowth, eggs, wool, honey,
  fire), collecting (bite, reelTime, fish weights, junk, treasure, bugs, shells, digs), loot (richness,
  places by group, maps, rare; applied at chest open in structures.js chestLoot), rides (taming, horseSpeed,
  boatSpeed, cartSpeed), goals (on, hide, first, custom goals with checks has/placed/stat/found/lands/
  wonders/day/goals).
- tune.js: tune(sec, ...path) reads S.recipe with a fallback to base. tunedebug.js plus one `tuning` line in
  game.js _debug, for tests.
- Hooks are in player.js, mobs.js, farm.js, actions.js, together.js, fire.js, bees.js, wool.js, fishing.js,
  bugs.js, beach.js, carts.js, goals.js. At the default values they're built to keep the same numbers and the
  same Math.random calls.
- recipe.js: a section's own fields stay in that section during repair (nature.trees no longer moves to land).
- util.js: plainFields/plainSchema helpers.
- New bot tools/tests/bots/cragmoor-tuning.mjs: 39/39 passing. cragmoor-recipes.mjs: 74/74 passing.

## Next steps
1. Run the existing behaviour tests on the WIP: cragmoor-farm, fishing, goals, animals, combat, fire, bees,
   sheep, collect, grass, modes, play, maker (bot and browser), edit-world, together, docs, files. The run I
   started was stopped by the pause.
2. Register cragmoor-tuning in run.sh AREA (cragmoor-play and cragmoor-saves) and the tests README row.
3. Add the new sections to recipes/README.md (format) and a Guide or manual line if needed.
4. together.mjs flake (coordinator's extra task): give that scene's world nature.grass 0, or pause tickSoil,
   so grass can't regrow during the 0.2 s wait. Then run it 10 times. Not started.
5. Merge origin/main, run the full suite, push to main and claude/zen-cerf-tyq4nc, then deploy-wait.

## Known issues / gaps
- Changing a speed setting live applies to the next timer, not to growers already counting down.
- Bosses and soldiers are left out of monsterHealth, monsterDamage and aggression.
- Still hard-coded: museum rewards, daily gifts and the traveller's frequency, villager trade tables (only
  towns.economy), a separate night length (only rules.dayLength), per-biome fish (only global weights),
  peaceful regen, the stalagmite fall, and the creature cap per device tier (a platform limit, on purpose).
