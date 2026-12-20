# Roadmap: where Cragmoor and the platform stand, and what's next

Read this when picking the project back up after a pause. It lists work that was paused part-way through and
work that is queued. Everything already on `main` is live, and the area maps describe it. This page doesn't
repeat that.

## Direction (from the owner)

- Cragmoor is a **platform for living through and telling stories**. Everything about a world is set from
  its world recipe (`games/cragmoor/recipe/`), and the local chatbot can build or change any of it. The code
  exposes settings; worlds decide. The base game's settings belong in one data file.
- Speed: run 4–5 agents in parallel worktrees (`docs/parallel-work.md`). Push each piece to `main` once its
  tests pass.
- Graphics: Auto quality aims for 60 fps on phones and the headset's own rate in VR. It only lowers quality
  when frames actually drop, and a level the player picks is always kept.

## Paused part-way

These were running when work paused. Their finished parts are on `main`. The rest is on draft branches on
GitHub, each with a `WIP-STATUS.md` at its root saying what's done, what's untested and the next steps.
None of them is live. To resume one: check out its branch, merge `main`, finish the tests and push to
`main`.

| Item | Branch |
|---|---|
| 1. Graphics looks, fog fix, wind, `k.quality` | `claude/wip-graphics-fog` |
| 2. VR headsets | `claude/wip-vr-headsets` |
| 3. Dungeons, bosses, land 7 | `claude/wip-land7-dungeons` |
| 4. Survival, nature, collecting, loot, rides, goals settings | `claude/wip-world-tuning` |
| 5. Eco mode | `claude/wip-eco-mode` |
| 6. Blocky distant land (only the sampler is written; don't merge alone) | `claude/wip-blocky-farland` |

Items 4's base-settings file and 7 are already live.

1. **Graphics looks, part A:**
   - Coloured light, water reflections, mist and light shafts, night sky with moon phases and aurora, wet
     ground and puddles, fireflies, emissive glow, colour grading, grass tufts.
   - **Fog bug, priority:** a flat, opaque pink fog or cloud layer cuts through the terrain at ground level
     and hangs low over the player. It also shows underground and flickers where it meets the ground. Fix:
     soft depth fade, keep it off the camera, make it translucent, nothing underground.
   - **Wind sway:** only slightly faster in strong wind; bend farther and lean downwind instead.
   - **Shared Auto quality** (`kit/quality.js`, `k.quality`), as described under Direction. Cragmoor gets
     Graphics: Auto / Low / Medium / High / Ultra. It replaces the old dynamic resolution.
   - **Two flaky checks:** rain lean in `browser/cragmoor-skies.cjs`, and "60 creatures" in
     `browser/cragmoor-perf.cjs`.
2. **VR headsets (WebXR):**
   - `kit/xr.js` / `k.xr` shows every game on a floating screen, using controllers like a Bluetooth pad.
   - Cragmoor becomes fully immersive (one block = 1 m, break and place with the controller ray). Comfort
     options. VR quality uses `k.quality` with the headset's refresh rate; nothing is lowered in advance.
   - Tested only with an emulated headset.
3. **Era dungeons and bosses, land 7:**
   - Each of the 9 eras gets a dungeon with traps, puzzles, loot and an original boss. Bosses scale to the
     party and respect Peaceful players. A `dungeons` recipe section.
   - Land 7 also fixes what land 6 left: rooms crossing chunk borders, a few ladders and stray blocks, the
     Coatepec weaver's entrance, steep lots, the 50 ms first-chunk plan, and floating-bit cleanup that can
     see neighbouring chunks.
   - Land 6 pins come first. Land 7 becomes the default only once it is complete.
4. **Everything configurable:**
   - New recipe settings for survival (difficulty, damage, hunger, regen, death rules), nature and farming,
     collecting and fishing, loot richness per place, rides, and custom goals.
   - The **base game's settings move into one data file**, with sections taking their defaults from it.
   - Also fixes the flaky `bots/together.mjs` "change count starts afresh" check by turning grass spread off
     in that test's world. The check itself must stay just as strict.
5. **Eco mode (battery saver):**
   - `k.eco`: 30 fps cap, lower resolution, no idle redraws, background downloads paused.
   - In Cragmoor, systems declare an eco policy (off / slower / summary). The world's own settings don't
     change. Target: at least 50% less work per second.
6. **Blocky distant land:**
   - Replace the smooth far mesh with voxel rings at 2, 4, 8 and 16 blocks per cell, stepped like near land,
     with no seams.
7. **Room in the world maker:**
   - The maker's prompt picks only the recipe sections relevant to the request, so prompts stay under budget
     however many sections there are.
   - The tests index is generated from test headers instead of a hand-edited table.

## Queued (not started)

- **Plain by default, then presets with more and more** (planned, not built). Too many features at once can
  overwhelm new players, so a new world starts plain and players opt into more.
  - Items, blocks and crafting stay fixed game content. Worlds do not define their own.
  - `recipes/base.js` stays the full list of every setting's default. A new `plain` preset becomes what a new
    world starts as. It is close to regular block-survival: land, caves, ores, day and night, monsters at
    night, farming, animals, simple villages with trading, plain weather (rain, snow, storms), fishing and
    the core crafting. Everything else is off: the story, eras and cities, giants, deep realms, dungeons,
    living-town routines, building and commissions, villager talk and the on-phone model, community, roads
    and waystones, cooking, skills, sky events, weather affecting you, extra collecting and goal hints.
  - Presets stack, each adding to the one before:
    1. **Plain**: the default, as above.
    2. **Classic Plus**: adds cooking, gardens and orchards, waystones, rumour boards, the collection book
       and museum, pets, and richer weather and skies.
    3. **Explorer**: adds eras and cities, giant builds, deep realms, dungeons and bosses, wonders and the
       story.
    4. **Living World**: adds living towns, talking villagers with the on-phone model, commissions, your
       own town, projects, party roles and "add to world".
    5. **Everything**: all of it, with today's amounts.
  - The era, theme and mood recipes (aztec, cozy, deep, frozen, islands …) build on a preset instead of on
    everything, so "cozy" can be cozy Plain or cozy Living World.
  - New World screen: a big preset choice first (Plain highlighted, one line each on what it adds), then
    Customise for the sliders, then the chatbot. The chatbot starts from the chosen preset and turns on
    only what the player asks for.
  - Change world can move a world up or down a preset later. Features that only affect new land say so;
    switching things off keeps what was already built.
  - **Saves:** existing worlds keep exactly the settings they have, so nobody's world loses features. When
    the default changes, give every saved world without its own copy of the settings a copy matching
    today's "Everything" (saveVersion + saveMigrations). Lands 1–7 output stays pinned.
  - **Tests:**
    - Each preset makes a valid world.
    - Plain really has the extras off: no villager-model calls, no story items, no dungeons on the map.
    - Presets stack: every feature in one is in the next.
    - An old save still has all its features after the update.
    - The maker starts from the chosen preset.
  - Also helps battery life: Plain turns off most background systems, so it pairs well with eco mode.
- **Adventures:** D&D-style campaigns, solo or with a party, lasting from an hour to two weeks, generated by
  the world maker.
- **Small follow-ups:**
  - A progress bar for Create online server.
  - Changing an online server's world from a phone, which needs proof of ownership.
  - Settlers resettling ruins.
  - The "tend your crops" job handing over the harvest.
  - Boats getting the road speed bonus.
  - The duplicate board in town squares.
  - Weather leftovers: river floods, icicles, shutters, gales stripping leaves.

## Never tested on real hardware

Real phones (iPhone Duo, Android); the real on-phone model (only a stand-in was used); Safari's shared memory
and worker threads; two real phones or online play; VR headsets; battery life.
