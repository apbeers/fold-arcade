# Cragmoor lands: the ground a world is made of

**Lands (the ground a world is made of) never change for a world.** Unedited chunks are made fresh from the
seed every time, so a world must always be built by the generator it was made with, or seams appear at its
saved chunks and its villages, Emberhold and story places move. Each world saves its land settings as `gen`
(`worlds.js`, world scope; `worldgen.js`):

- A save with no `gen` (every world made before lands) is **land 1**: `S.gen` is `1`, written back as `1`,
  and `gen.js` uses its original code for it, byte for byte (`bots/cragmoor-biomes.mjs` checks chunk,
  column and place hashes taken before lands were added). Never change land 1's code or anything it reads
  (`column()`'s first half, `generateChunk`'s land 1 body, the places' choices for land 1 columns).
- A land 2 world has `{ v: 2, ...settings }` (`land2.js`, `generateLand2`); a land 3 world `{ v: 3, ... }`
  (`gen3.js`, `wonders.js`, and `land2.js` behind `g.v >= 3`), with three more settings (`volcanic`,
  `wonders`, `underground`). A new world gets `{ v: 4, ... }`: **land 4** (`gen/`, `eras/`): land 3's ground
  with the eras' villages, towns and cities in place of the classic villages, and eight more settings, only
  in land 4's `gen` (`cleanGen`): `eras` (`{ era: weight }`; none: the Frontier), `towns`, `cities`,
  `citySize`, `walls`, `ports`, `detail`, `crews` (`RANGE4`, `LAND4_KEYS`). Land 3's ground is pinned by hash
  (`bots/cragmoor-biomes.mjs`), so land 4 shares its code safely; the settlements are land 4's own. A new world
  now gets `{ v: 5, ... }`: **land 5**, land 4 with the deep realms (`gen/realms.js`) and six more settings, only in
  land 5's `gen`: `realms`, `realmSize`, `realmDepth`, `realmKinds`, `realmFolk`, `realmHidden` (`RANGE5`,
  `LAND5_KEYS`). Land 4 is pinned by hash too (chunks round towns and cities, and its places), so a land 4 world
  is made exactly as before; land 5 likewise, as it shipped (chunks round realms too, and the realms' plans;
  `bots/cragmoor-landpins.mjs`, `cragmoor-eras.mjs` `PINNED5`). A new world now gets `{ v: 6, ... }`: **land 6**,
  land 5 with what the generation sweep (`tools/tests/sweep/`) found fixed and no new settings: the builders'
  fixes behind `C.fix6` (`FIX6_LAND`, `eras/common.js`; `w.v6` in `sites.js`, `G.v >= 6` in the stages and
  planners), and a last stage, `gen/tidy.js`, that takes away what's left hanging on nothing or loose in the
  air inside a chunk. Each fix is checked at a spot where land 5 shows the bug (`bots/cragmoor-land6.mjs`), and
  the sweep bot keeps land 6's worlds clean. Land 6 is pinned as it shipped (`cragmoor-landpins.mjs` `6@5150`,
  `cragmoor-eras.mjs` `PINNED6`). A new world now gets `{ v: 7, ... }`: **land 7**, land 6 with the eras'
  dungeons (`gen/dungeons.js`: a stage after the realms, planned whole per region like them; `dungeons/` makes
  them work in play) and four more settings, only in land 7's `gen`: `dungeons`, `dungeonSize`, `dungeonTraps`,
  `dungeonKinds` (`RANGE7`, `LAND7_KEYS`; the recipe's `dungeons` section, whose `difficulty` and `bosses` are
  live, not land), and what land 6 still left behind `C.fix7` (`FIX7_LAND`, `eras/common.js`; `G.v >= 7` in the
  stages), checked where land 6 shows each (`bots/cragmoor-land7.mjs`). `DEFAULT_GEN` is the newest land's; `landDefaults(v)` is a land's defaults
  (a land 2 world saved as the number 2 gets land 2's). Changing land 2's or land 3's code or a default
  changes every world already made on it: add a new land version instead (`v: 4`, a `generateLand4`, the
  next `GEN_VERSION`), and keep the others as they are (`bots/cragmoor-biomes.mjs` hashes land 1 and 2).
- **Changing a made world** (`edit/`) never changes `gen`. Only the chunk-local settings (`LOCAL_KEYS`:
  trees, plants, ores, caves, underground; read by chunk stages only, never by the planners or `column()`)
  may change, as a land revision: `generateChunk(seed, cx, cz, gen, local)` merges `local` with `withLocal`
  (the same `G` when nothing differs, so revision 0 is byte for byte the world's own land), and each
  8-chunk region keeps the revision it was first made with (`edits.land`), also when rebuilt from the seed.
  Everything planned across chunks (places, towns, realms, giants, the shape of the ground) stays locked.
- The settings reach everything that asks the seed about the ground through `setGen(seed, gen)`
  (`World` calls it; the world worker gets `gen` with every message; the online server's `server:meta`
  keeps `gen`, none = land 1). The host's welcome carries `gen`; a land N world's `wf` is the world format
  plus `LAND_WF` × (N − 1) (100, `together.js`), so phones that don't have that land are told to update instead of
  building other ground for it.
- A recipe's extras (`kinds`, `wkinds`, `names`, `palette`, `keep`, `GEN_EXTRAS`) are in `gen` only when set,
  so a world without them is exactly as before. A world with any of them is welcomed with `RECIPE_WF` (50)
  added to its `wf` (`together.js`): a phone from before recipes would make other places for it, so it's
  told to update. The recipe itself is saved whole as `recipe` (`recipe.js`); `gen` stays the land's truth.
- **Every world is made from a recipe.** Create New World (presets are built-in recipes), Load recipe,
  Describe…, Add Server and the online server (`server/world/cragmoor.mjs`: the recipe sent, else one made
  from old settings, else the default recipe) all end in a recipe and its `recipeGen`; a world just made
  without one gets the default recipe's land (`newWorldGen`, set by `recipe.js`). The default recipe is a
  plain world: varied lands, caves and ores, a few light Frontier villages, the odd ruin and wonder, and the
  Moor Chronicle (its story places are kept within reach of the start). Busier worlds are recipes
  (Bustling, and the eras' worlds).
- Story places: with `story` on (the default) the story's kinds (`STORY_KINDS`) within `STORY_RANGE` of the
  middle are kept even when places or villages are thinned out or off. With `story: false` and `places: 0`
  there is no Emberhold (the Empty preset); the Create page then picks no story, and picking a story there
  turns `story` back on.
- `world.prune()` removes every key of a world (chunks, format, copies) only when the world is deleted.

