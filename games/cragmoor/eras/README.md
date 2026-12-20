# Eras: how villages, towns and cities are built (land 4)

A land 4 world (every new world) builds its settlements in **eras**: the Frontier's timber villages (the
default, like the first worlds' villages), Medieval walled towns, Norse longhouses, Roman forums, Egyptian
river towns, Samurai castle towns, Aztec lake cities, Dynasty walled cities and Pirate ports. A world's recipe
says which eras it has and how much of each (`settlements.eras` in `recipes/README.md`); a settlement's era is
picked by those weights and by how well the era suits the land there.

Each era is a folder, `eras/<key>/index.js`, of plain data and a few builders of its own. Everything else is
shared:

| File | What it does |
|---|---|
| `eras/index.js` | The list of eras (`ERAS`), the shared base palette, palettes by kind of land (`paletteFor`), how well an era suits a land (`eraFit`), the story places and roles every era offers (`ERA_PLACE_KINDS`, `ERA_ROLES`) |
| `eras/common.js` | The building helpers: materials (`mat`), `put`, `fill`, `clear`, `foundation` (levelled ground, terraces or stilts), `walls` (posts, timber, bands, columns, windows, upper floors), `roof` (gable, hip, flat, dome, cone, tiered, stepped, shed, turf, thatch, pyramid), `doorway`, `furnish` (insides by use and trade), `props` (barrels, crates, carts, gardens, washing lines, stalls, signs, lamps, benches, wells), `wear` and `ruin` (moss, cracks, patched roofs, vines), `lampPost`, `ship` |
| `eras/buildings.js` | The kinds of building every era has, made from the era's data: `house`, `shop`, `workshop`, `tavern`, `store`, `barracks`, `hall`, `temple`, `bath`, `library`, `tower`, `park`, `market`, `farm`, `pen` (`BUILD`); `building()`, the common shape they share |
| `eras/trades.js` | The shops' trades (`TRADES`): name, colour, chest loot, what stands inside, offers. Villagers trade by them (`villagers.js`) |
| `gen/town.js` | The planner: a settlement's roads in the era's style, its centre, lots by kind along the roads, walls and gates, docks and ships, lamps |
| `gen/build.js` | Building a plan a chunk at a time: roads (bridges, canals, causeways), the centre, each lot, walls, docks, lamps |
| `gen/settlements.js` | Where settlements go: a city on a coarse grid, towns and villages by the recipe's numbers; the era by weight and land |

## Files

<!-- filemap: . -->
| File | What it is |
|---|---|
| `buildings.js` | The kinds of building every era has (eras/README.md), built from an era's data with the shared builders (eras/common.js): homes, shops by trade, workshops, taverns,… |
| `common.js` | The eras' shared builders (eras/README.md): everything an era's buildings are made with, so an era is mostly data. |
| `index.js` | The eras (eras/README.md): every era a land 4 world's villages, towns and cities can be built in, by key. |
| `trades.js` | The trades of the eras' towns and cities (eras/README.md): who keeps a shop, what they buy and sell, what stands in their shop and what their chests hold. |
| `aztec/` | Aztec (the Sun Temple lakes): cities on lakes and marsh, canals for streets and causeways over the water, flat-roofed houses of plaster and red stone, a great stepped… |
| `dynasty/` | The Jade Dynasty: walled cities in a grid with gate towers over the gates, red-pillared houses under green and dark tiled roofs curving up at the corners, pagodas, a… |
| `egyptian/` | Egyptian (the River Kings): towns of mud brick and sandstone along the river, flat roofs with terraces, palm groves, an obelisk in the square, temples behind a great… |
| `frontier/` | Frontier: the classic villages of Cragmoor's first worlds, and the default era: timber houses with thatch, a well and a bell in a little square, fields and pens at the… |
| `medieval/` | Medieval: walled market towns of timber-framed houses on stone ground floors under slate and thatch, a cathedral with a spire, a guildhall, mills turning in the fields,… |
| `norse/` | Norse: steadings of longhouses under turf roofs round a mead hall, rune stones at the crossings, a palisade of logs, and harbours where longships with striped sails are… |
| `pirates/` | Pirates and ships (the Pirate Isles): port towns on the coast with a harbour of piers and ships at anchor you can board (captain's cabin, hold, crow's nest), a tavern,… |
| `roman/` | Roman: straight paved streets on a grid, a forum with a colonnade and a statue, column temples on podiums, houses round an open atrium with a pool, tall plastered… |
| `samurai/` | Samurai (the Blossom Shogunate): towns climbing hillsides in terraces, dark timber and paper-screen houses under curved tiled roofs, a castle keep of stacked roofs on a… |
<!-- /filemap -->

## Adding an era, step by step

1. **Pick a key and a name.** The key is a short lower-case word (`roman`). It never changes once shipped:
   worlds keep it in their settings. Names, places and people are our own, inspired by history, never copied
   from a game, film or book.
2. **Make the folder** `eras/<key>/` with an `index.js` that exports the era (below). Start from the minimal
   example and add only what your era changes.
3. **Register it** in `eras/index.js`: import it and add it to the end of `ERAS`. Never reorder the list.
4. **New blocks** (if the era needs a material no block has): `block(id, key, name, {...})` in `defs.js` with
   the next free id (310–329 are the eras' first ones: plaster, roof tiles, marble, mud brick, cobbles,
   paper screens, jade, gilded stone and the rest), and a painter `P.<key>` in `textures.js`, drawn in code.
   New furniture: an entry at the end of `KINDS` in `furniture.js` (`AGENTS.md`).
5. **New trades** (a shop the era has that no other has): an entry in `eras/trades.js`. Its goods are keys of
   `B` and `I` in `defs.js`; `villagers.js` turns them into offers. Every trade an era lists must have at
   least two offers (the bot checks).
6. **Story places and roles:** name the era's places (`story.places`: lot kind to place kind) and people
   (`story.roles`). They join `ERA_PLACE_KINDS` and `ERA_ROLES` by themselves, so a data-only story can send
   the player to your `forum` or have a `centurion` speak (`stories/README.md`).
7. **The recipe and the world maker** pick the era up by themselves: `RECIPE_SCHEMA` (`settlements.eras`),
   the catalog line, the Customise page's "Towns and eras" sliders and the maker's prompt all list `ERAS`.
   Add a word or two that should choose it to `ERA_ALIAS` in `recipe.js` (like `viking` for `norse`), and,
   if it deserves one, a built-in recipe in `recipes/` (a file and a line in `recipes/index.js`) and its
   keywords in `MATCH_WORDS` (`maker.js`) so "a Roman city in the desert" finds it without the model.
8. **Test it:** `node tools/tests/bots/cragmoor-eras.mjs` builds a town of every era in every kind of land it
   allows, and checks cities (roads joined to the centre, shops with traders, furnished rooms, lamps, no two
   buildings alike). Look at it: start a world from a recipe with only your era (`settlements: { eras:
   { <key>: 1 }, towns: 2, cities: 1 }`) and take screenshots (`node tools/cragmoor-shot.cjs`). Then
   `node tools/precache.mjs`, and update the Guide's "Eras" topic (`guide.js`).

Once an era has shipped, its buildings are part of players' worlds: changing a builder changes towns that
players already walk in (the parts they haven't edited move). Change a shipped era's look only for a new
land version; add new kinds of building, props or variants instead.

The fixes the bug sweep (`tools/tests/sweep/`) found in the shared builders (ladders into ceilings, furniture
over ladder holes, lamps and awnings in doorways, washing lines through walls, wings with no way in, burned
towns' bits left in the air, trees and ruins cut by a town) are behind `C.fix`: on from `FIXED_LAND`
(`eras/common.js`), the next land version, so towns already in players' worlds keep their look. Write a new
fix the same way (`if (C.fix) ...`) until that land ships; once it has, a further change needs the land after.
`node tools/tests/sweep/run.mjs --era <key> --fix` sweeps an era with the fixes on. Land 5 has shipped with
them; land 6's (`C.fix6`, `FIX6_LAND`: shops' chests, ships clear of the houses, ways up into belfries, keeps'
upper storeys and taverns, ladders, bells and lanterns with something to hang on) have shipped too
(`--land 6`), so the next fix goes behind land 7.

## An era's fields

Only `key`, `name` and `about` are required: everything else falls back to the shared defaults.

| Field | What it is |
|---|---|
| `key`, `name`, `about` | Its key, its name (towns are "<Name> town") and a line for the recipe catalog and the model |
| `biomes: { prefer, avoid }` | Kinds of land (`meadow`, `desert`, ...) or groups (`temperate`, `desert`, `snow`, `jungle`, `coast`) it prefers (twice as likely there) or avoids (a tenth as likely, and the bot doesn't test it there) |
| `plan` | The street plan: `'organic'` (a main street with jogs, side streets, back lanes), `'grid'` (straight streets), `'radial'` (a cross of main streets and a ring), `'canal'` (a grid with canals), `'terraced'` (organic, on steeper ground) |
| `palette` | Materials by part, each a block key, `'key:look'` or a colour (`'wool_red'`): `wall`, `wall2`, `post`, `beam`, `column`, `floor`, `ceiling`, `found`, `yard`, `roof`, `roof2`, `ridge`, `flat`, `trim`, `gable`, `window`, `chimney`, `path`, `road`, `street`, `lane`, `kerb`, `plaza`, `plaza2`, `step`, `fence`, `light`, `lampPost`, `bridge`, `rail`, `deck`, `cityWall`, `crenel`, `statue`, `obelisk`, `leaves`, `treeLog`, `rug`, `inLight` (`BASE_PALETTE` in `eras/index.js`) |
| `variants: { desert, snow, jungle, coast }` | Palette changes by the land's group (sandstone in the desert, dark roofs in the snow) |
| `roofs`, `walls`, `window` | Weighted picks: roof shapes, wall frames (`plain`, `timber`, `banded`, `base`, `columns`), the window kind (`glass`, `shutter`, `slit`, `open`, `screen`) |
| `centre: { kind, name, feature }` | The middle: its story place kind (`forum`), name, and feature (`well`, `fountain`, `statue`, `obelisk`, `firepit`, `tree`, `pool`, `head`, `shrine`, `guardian`) |
| `civic: { village, town, city }` | The special buildings each size has, nearest the centre first (`temple`, `hall`, `tavern`, `market`, `bath`, `park`, `tower`, `store`, `library`, or the era's own kinds) |
| `lots` | Sizes by kind: `[minWidth, maxWidth, minDepth, maxDepth]` |
| `trades`, `homeTrades`, `hallTrade` | Shopkeepers' trades (keys of `eras/trades.js` or the classic ones), what people at home do, who keeps the hall |
| `people: { colors }` | Villagers' clothes (wool colour numbers, `defs.js` `COLORS`) |
| `names: { a, b, people }` | Place names (a part from `a`, then one from `b`) and people's names |
| `props: { any, shop }` | What stands outside homes and shops (`barrel`, `crate`, `cart`, `garden`, `line`, `woodpile`, `hay`, `flowers`, `bench`, `stall`, `sign`, `amphora`, `pots`, `lamp`, `well`) |
| `ships`, `boat`, `docks` | Ships at the harbour (`style`, `len`, `beam`, `colors`, `name`), the boat that spawns at docks (`'boat'` or `'sloop'`), how many docks a port has |
| `wall`, `wallTop`, `towerRoof`, `towerCap` | City walls: `{ h }` (or `false` for none), the top, the towers' roof |
| `stilts`, `causeways`, `canals`, `floors`, `storey`, `wear`, `chimney`, `openDoors`, `table`, `seat`, `inLight`, `templeFrame`, `templeRoof` | Smaller touches: houses on stilts over water, causeways over lakes, canals in grids, most storeys, storey height, how worn old buildings look, chimneys, open doorways, the table, seat and indoor light pieces, the temple's frame and roof |
| `build` | The era's own builders: any lot kind (`build.temple`, `build.house`, or a new kind like `pyramid` listed in `civic`), `build.centre(w, c, C, s)`, `build.lamp(w, x, y, z, C)`, `build.gate(w, x, y, z, dir, C)` |
| `story: { places, roles }` | Lot kinds that are story places (`{ temple: 'temple', arena: 'arena' }`), and roles (`{ senator: { title, at, color } }`: a character with this role stands at a place of kind `at`) |

A builder is `(w, L, C) => void`: `w` the chunk writer (world coordinates; anything outside the chunk is
ignored, so a building is built a slice at a time), `L` the lot (`x0, z0, x1, z1`, ground `y`, `door`
direction 0–3 as `DIRS`, `seed`, `floors`, `trade`, `age`, `n`), `C` the build context (`E` the era, `P` its
palette for this land as `[id, meta]` pairs, `colAt(x, z)` the ground, `seed`, `site`, `detail` 0–2 from the
recipe, `snow`, `ruined`). Take every random choice from `rng(L.seed)`, never from the chunk, so each chunk
builds the same building. Call `building(w, L, C, { use, floors, roof, ... })` for the common shape and add
to what it returns (`{ body, top }`).

## A minimal era

```js
// eras/hillfolk/index.js: round stone huts with turf roofs round a fire
import { building } from '../buildings.js';

export default {
  key: 'hillfolk', name: 'Hillfolk', about: 'round stone huts with turf roofs round a fire',
  biomes: { prefer: ['highlands', 'moor'], avoid: ['desert', 'jungle'] },
  plan: 'organic',
  palette: { wall: 'rubble', post: 'stonebrick', roof: 'turf', floor: 'path', road: 'path' },
  variants: { snow: { roof: 'snow' } },
  roofs: { cone: 3, turf: 1 },
  centre: { kind: 'firering', name: 'Fire ring', feature: 'firepit' },
  civic: { village: [], town: ['hall', 'market'], city: ['hall', 'market', 'temple'] },
  trades: ['farmer', 'shepherd', 'smith'],
  homeTrades: ['farmer', 'shepherd'],
  names: { a: ['Cairn', 'Brae', 'Tor', 'Fell', 'Crag', 'Scaur'], b: ['holm', 'ness', 'by', 'side', 'mere', 'head'],
    people: ['Ailsa', 'Bran', 'Cora', 'Doon', 'Elspa', 'Finn', 'Grier', 'Ewan'] },
  build: { hall: (w, L, C) => building(w, L, C, { use: 'hall', roof: 'cone', fh: 6, wide: true }) },
  story: { places: { hall: 'clanhall' }, roles: { chieftain: { title: 'Chieftain', at: 'clanhall', color: 6 } } },
};
```

Then in `eras/index.js`: `import hillfolk from './hillfolk/index.js';` and add `hillfolk` at the end of `ERAS`.
