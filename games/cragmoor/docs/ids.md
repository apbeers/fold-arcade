# Cragmoor ids: blocks, items and their kinds

Read this before adding a block, an item, a piece of furniture or a collectible. The rules in short: never
renumber a shipped id (saves keep them); take the next free id of the right range; test with `isBlock(id)`,
never `id < 128`.

**Ids.** Blocks and items share one number space (a bag slot, chest or loose item holds either):

| Range | What | Today |
|---|---|---|
| 1–127 | blocks (the first ones) | full except 127 |
| 128–255 | items only (the first ones) | full except 253–255 |
| 256–4095 | blocks | 256 Sign, 257 Memorial Stone; the lands' woods (`WOODS`, four each: log, planks, leaves, sapling): 258–261 Birch (Silverbirch), 262–265 Gloamwood, 266–269 Thornwood, 270–273 Blossomwood, 274–277 Mangrove; 278 Red Sand, 279 Banded Clay (4 colours by meta & 3), 280 Granite, 281 Mud, 282 Packed Ice, 283 Blue Ice, 284 Moss, 285 Heather, 286 Fallen Petals, 287 Lily Pad, 288 Vine, 289 Cane, 290 Coral (4 colours by meta & 3), 291 Tall Grass, 292 Melon, 293 Woodcap; land 3's: 294 Basalt, 295 Volcanic Ash (falls), 296 Obsidian, 297 Lava (not placeable: burns, thick like water), 298 Sinter, 299 Salt Crust, 300 Skyiron Ore, 301 Star Rock, 302 Dripstone, 303 Stalagmite (falling onto one hurts), 304 Stalactite, 305 Glowberry Vine (light), 306 Hanging Roots, 307 Crystal Bud; 308 Fire (not placeable: `fire.js`); 309 Snow Layer (not placeable: the weather's, `seasons.js`); the eras' materials (land 4, `eras/`): 310 White Plaster, 311 Ochre Plaster, 312 Red Lacquer, 313 Clay Roof Tiles, 314 Slate Roof Tiles, 315 Jade Roof Tiles, 316 Ink Roof Tiles, 317 Marble, 318 Marble Column, 319 Marble Bricks, 320 Mud Brick, 321 Painted Stone, 322 Cobbles, 323 Flagstones, 324 Timber Frame, 325 Paper Screen, 326 Jade Stone, 327 Carved Relief, 328 Woven Mat, 329 Gilded Stone; the deep realms' (land 5, `gen/realms.js`): 330 Deepstone Bricks, 331 Heart Crystal (light; drops shards), 332 Rope Bridge Planks (a slab), 333–336 Glowroot (a crop that glows more as it grows; 336 ripe), 337 Spore Loam (plants grow on it); the weather's (`weather/`): 338 Storm Glass, 339 Lightning Rod, 340 Weather Vane; the pastimes' (`pastimes/`, 360–399 kept for them): 360 Waystone, 361 Rumour Board, 362 Stove, 363–366 Tomato Plant, 367–370 Onions, 371–374 Herbs (four stages each, the last ripe), 375 Fruit Sapling, 376 Fruit Tree Leaves, 377 Blossom, 378 Fruiting Leaves (the kind of tree in meta & 3: apple, pear, cherry, plum); 400 Pet Bed (`pets.js`); new blocks from 341 up (360–399: the pastimes', 400 up: pets') |
| 4096–65535 | items only | 4096 Book (its book's number in `dmg`: 1–999 the land's, 1001–1026 the Moor Chronicle's), 4097 Wayfarer’s Journal, 4098 Chronicle Map, 4099 Heart-shard, 4100 Melon Slice, 4101 Woodcap Stew, 4102 Skyiron, 4103 Glow Berries, 4104–4107 Skyiron Pickaxe, Axe, Shovel and Sword (tier 6), 4108 Reef Darter (a fish, not in the Fish set), 4109 Flint (from gravel), 4110 Flint and Steel (a lighter that wears out), 4111 Fire Charge; 4112–4199 furniture's (`furniture.js` KINDS past the first 22: 4112 + i − 22); 4200 Glowroot (food; plants a glowroot); the weather's: 4201 Star Fragment, 4202 Snowball, 4203 Sled, 4204 Barometer, 4205 Sky Almanac; 4230 Town Charter (`community/owntown.js`); the pastimes' (4240–4299 kept for them): 4240 Tomato, 4241 Onion, 4242 Garden Herbs, 4243 Apple, 4244 Pear, 4245 Cherries, 4246 Plum, 4247–4250 Apple, Pear, Cherry and Plum Saplings, 4251–4259 dishes (Garden Stew, Tomato Soup, Herb Bread, Apple Pie, Cherry Pie, Plum Jam, Pear Tart, Onion Soup, Fish Chowder); new items from 4206 up (4230 up taken: skip past them; 4240–4299: the pastimes') |

Chunks keep block ids in 16 bits (world format 2), so every block id fits in the world, saves and messages.
Test with `isBlock(id)` / `isItemOnly(id)` (`defs.js`), never `id < 128`. `block()` and `item()` refuse an id
outside their range or one already taken. Never renumber a shipped id: saves keep them. Ids from 256 up get
icon cells after the first 384 (`iconCell`), in the order they're made. The texture atlas (512 tiles,
`ATLAS_ROWS`) is shared by every block's and item's tiles; it throws when full (add rows then).
Adding a block needs no world format: a phone a version behind (in a shared world) shows a block id it doesn't
have as an unbreakable "Unknown Block" and keeps its id (`isKnownBlock`).
A kind in `dmg` (like the Specimen, Curio and Brew items) or in a block's meta (like decor, glowcap or carving)
is still the way for many looks of one thing; meta is a byte per block (8 bits of state).

- **A block:** `block(id, key, name, {...})` in `defs.js` with the next free id from 256, a texture painter
  `P.<key>` in `textures.js`, and a recipe if it's craftable. Special behaviour goes in `world.js` (rules) or
  `actions.js` (`interact`, `place`). One block can have up to four looks chosen by `meta & 3` with
  `variants: [tile or { top, side, bottom }, ...]` (like `charred`, 121: charred planks, charred log, ash, scorched stone).
- **An item:** `item(id, key, name, {...})` in `defs.js` with the next free id from 4096, an icon
  painter in `textures.js`, a recipe. Item flags the game already understands: `food`, `fuel`, `tool`, `armor`,
  `plants`, `throws`, `places`, `vehicle`.
- **An era** (a people and age land 4's towns are built in): a folder in `eras/` and a line in `eras/index.js`
  (`eras/README.md`). The recipe, the Customise page, the world maker and the stories pick it up by themselves.
- **A creature:** a file in `mobs/` (`mobs/README.md`).
- **A piece of furniture:** an entry in `KINDS` (`furniture.js`) with its box parts and block (`decor`, `decorlit`,
  `decorsoft`, `painting`, `display`); its item (ids 227 up, in `KINDS` order: add new kinds at the end), icon and model come from the parts. No new block id needed
  (up to 64 kinds per block). New tiles go in `paintDecor` (`decorart.js`). A painting: a name in `PAINTINGS` and a painter.
- **A collectible** (a bug, shell or fossil): an entry at the end of `BUGS`, `SHELLS` or `FOSSILS` in `collect.js`
  (original name and look; a bug also says where it lives, `home`, and when, `when`), drawn by `collectart.js`.
  It's a kind of the one Specimen item (its number in `dmg`, `SPECIMEN_KINDS`), not a new id: keep each family
  in its own range of `dmg` (bugs 0–15, shells 16–29, the bottle 30, fossils 32 up) so saved stacks never change
  kind. The book's set, the museum's cases (`museumCases` in `sites.js`, one per entry) and the hints follow
  from `SETS`; give a museum room for a new case there. A new set needs a curio reward (`CURIOS`, added at the
  end). Stacks of different kinds never merge (`sameKind`), and names, icons and models go by kind
  (`slotName`, `iconCell`, `modelOf` in `defs.js`).
