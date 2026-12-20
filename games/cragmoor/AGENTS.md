# Cragmoor (`games/cragmoor/`)

An endless 3D block world: digging, building, survival, farming, animals, riding, and up to four phones
playing together. The biggest game in the arcade, so read this map before changing it.

## Files

| File | What's in it |
|---|---|
| `defs.js` | Every block and item, by id (ranges below, `isBlock`): names, shapes, textures, hardness, drops (`dropsOf`), food, tools, armor; recipes (`RECIPES`, with stations `bench` and `forge`); sizes (`CHUNK`, `HEIGHT`, `SEA`) |
| `gen.js` | World generation from the seed: `column()` (height and biome), `generateChunk()`, caves, ores, trees, ruins; then `structures.js`. Land 1 (worlds from before lands) is the original code, untouched; land 2 is `generateLand2` with `land2.js`; land 3 is `gen3.js`'s `generateLand3`; land 4 and land 5 (new worlds) are `gen/`'s `generateLand4`. `chunkTints` (biome colours for the mesher), `biomeName` |
| `recipe.js`, `recipes/` | World recipes (pure; **`recipes/README.md`**): what a new world is made of, as JSON: land, places and wonders by kind, village names and materials, creatures, rules, story (built-in, none, or written as data), the air's colour, (land 4) the eras, towns and cities (`settlements`), and (land 5) the deep realms (`realms`: count, size, depth, kinds, folk, hidden). `RECIPE_SCHEMA` (a JSON Schema made from the registries), `DEFAULT_RECIPE`, `repairRecipe` (anything in, a working recipe and notes out), `recipeCatalog` (every part in a line, for a model's prompt), `recipeGen` (a recipe's `gen`); the built-in recipes (the land presets and themed worlds) in `recipes/`. A world keeps its recipe as the saved field `recipe` |
| `maker.js` | The world maker (pure): Describe a world… writes a recipe from a player's words with the game helper's model (`k.helper.generate`) in two passes, because the model reads and writes 4,096 tokens at most: the world (`worldSchema`, `worldMessages`: the compact catalog and two worked examples) and, if asked, a story (`storySchema`, data-only steps talk, visit, bring, read and one choice; `storyMessages`, `draftToStory` turns it into a story recipe's chapters); `makeWorld`, `makeRecipe` (then `repairRecipe`), `summarize` for the summary page; without the model, `closestRecipe` (the built-in recipe nearest the words, by keyword). `promptTokens` and `PROMPT_BUDGET` (3,000): `bots/cragmoor-maker.mjs` keeps each pass's prompt under it; changing a written world: `reviseWorld` (the model, given `recipeBrief`, the recipe's differences from the default) and `tweakRecipe` (plain words, no model); `bigWishes` ("a giant castle", "an enormous city") |
| `chatmaker.js` | Making a world by talking in the kit's helper chat (`k.chat.addMode`, tab Make a world, only on the title: `S.phase === 'title'`; `game.js` sets `k.chat.menus` there): describe, one quick question if very short, a card of what it will be with Make world (`createFromRecipe`) / Change something (`reviseWorld`, or `tweakRecipe` without the model) / Cancel; Create New World → Chat… opens it (`openWorldChat`) |
| `worldgen.js` | A world's land settings (pure, no imports): `DEFAULT_GEN` (every tunable: size, variety, ocean, mountains, rivers, lakes, trees, plants, caves, ores, places, villages, structures, story, biome weights; land 3 adds volcanic, wonders, underground; land 4 eras, towns, cities, citySize, walls, ports, detail, crews; land 5 realms, realmSize, realmDepth, realmKinds, realmFolk, realmHidden: `RANGE5`, `REALM_KINDS`), `landDefaults(v)`, `RANGE`, `PRESETS` (Default, Empty, Wild, Bustling, Islands, Mountains, Compact), `cleanGen`, `presetGen`; a recipe's extras, only present when set (`GEN_EXTRAS`: `kinds`, `wkinds`, `names`, `palette`, `keep`; `kindWeight`); the settings of each seed in play (`setGen`, `genOf`, `landOf`, `onGenChange`: caches in `sites.js` and the others forget a seed whose settings change) |
| `gen/` | **Land 4** (every new world): the generator as ordered stages, one module each, listed in `gen/index.js` (`stageList()`: shape, ground, caves, underground, ores, plants, trees, wonders, ruins, places, settlements, giants, realms). A stage is `{ name, reads (the settings it goes by), plan?(seed, rx, rz, G) (a region's plan, cached by its caller), chunk(ctx) }`; `ctx` (`gen/chunk.js` `makeChunk`) has the chunk's blocks, meta, columns, writer and `colAt`. Land 4's ground is land 3's (the stages reuse its code); what's new is `settlements`: `gen/settlements.js` (where villages, towns and cities go, by the recipe's numbers; the era by weight and land; `settleRegion`, called first by `sites.js` `bigSiteBase` for land 4; `settlementAt` for tests), `gen/town.js` (`planSettlement`: roads in the era's style, the centre, civic buildings, lots by kind, shops, walls and gates, docks and ships, lamps), `gen/build.js` (`buildSettlement`, a chunk at a time; `rebuildLot` for a burned village's rebuilding). **Land 5** adds the `realms` stage, `gen/realms.js`: the deep realms, towns in huge caverns far under ground, one at most in a cell of 3 × 3 regions (`realmAt`, a plan cached per cell: the caverns, tunnels, levels and ledges, stairs, ladders, rope bridges, homes in the walls, the heart, farms, mines and markets, the ways in and a rail line, its chests and people; then `buildRealm` a chunk at a time). Its cells have no buried city or mushroom caverns (`sites.js`); `sitesNear` lists realms; stories find their heart (`realmheart`), the way down (`realmgate`) and kinds (`realm:<kind>`) through `libraries.js` `nearestPlace`. `timeStages` times each stage. `gen/giants.js` (stage giants, before realms): really big builds, a recipe's `giants` (`{ k, n, s }` in `gen`): citadels, pyramids, temples, statues, great walls, bridges, ships and ruined arenas, large to colossal, at most one per 3 × 3 regions, planned with the region (`giantRegion`, first in `sites.js` `bigSiteBase`, cached) and built a chunk at a time straight into its arrays; on a terrace cut and filled to a level base, away from cities, Emberhold and the start; huge and colossal towns (`citySize` 3 and 4) are `gen/town.js`'s |
| `eras/` | The eras land 4's settlements are built in (**`eras/README.md`**: how to add one, every field, a minimal example): `eras/index.js` (`ERAS`: frontier (the default), medieval, norse, roman, egyptian, samurai, aztec, dynasty, pirates; palettes by land, `eraFit`, `ERA_PLACE_KINDS` and `ERA_ROLES` for stories), `eras/common.js` (the shared builders: materials, foundations, walls, roofs of many shapes, doors, furnishing by use and trade, props, wear and ruin, lamps, ships), `eras/buildings.js` (`BUILD`: house, shop, workshop, tavern, temple, hall and the rest from an era's data), `eras/trades.js` (the shops' trades and goods), and one folder per era (`eras/<key>/index.js`: data and its own builders) |
| `gen3.js` | Land 3's chunks (`generateLand3`, from `generateChunk`): land 2's ground made faster (whole layers of stone at once), the new kinds' materials (salt crust, basalt columns, a volcano's ash, basalt and obsidian with its crater's lava lake and lava flows, a star crater's star rock round skyiron ore), and kinds of cave by place (`caveKindAt`: lush, dripstone, crystal), lava tubes (`inLavaTube`), underground lakes (`caveLakeAt`) and lava pools deep down; then the wonders (`wonders.js`) and the places as land 2 |
| `wonders.js` | Land 3's small wonders of nature, one chunk each, pure from the seed (`wonderAt`): geysers, hot vents, sinkholes and cenotes, natural arches, stone bridges over rivers, sea stacks and sea arches, mountain waterfalls, glacial boulders and fallen logs (`buildWonder`); never in a chunk a place uses. Chances go by the `volcanic` and `wonders` settings |
| `geysers.js` | Land 3's wonders near you (every phone, nothing sent: the clock is the shared day and time): geysers spout and throw you up, vents steam; notes the wonders and kinds of cave you find (`S.wondersSeen`, saved with the player; `noteWonder`) for the book's Wonders set |
| `land2.js` | Land 2's shape and biomes (pure): `K` and `KINDS` (25 kinds, and land 3's Salt Flats, Basalt Coast, Volcano and Star Crater: name, family (one of land 1's seven, which the places and fishing go by), map colour, grass, leaf and water tints, fog, Guide line), `column2` (continents, hills, mountain ranges with cliffs and plateaus, rivers, mountain lakes and oases, climate, the kind), `biomeTints` (a chunk's colours, blended). Land 3's changes are inside `g.v >= 3` (rivers ending in head pools that make lakes, salt flats, basalt coasts, volcanoes and craters planned on their own grids), so land 2 is untouched |
| `trees.js` | The trees of the lands (pure): `TREES` builders (ash, pine, spruce, birch, Gloamwood and giant 2 × 2 Gloamwood, Blossomwood, jungle and giant jungle, Thornwood, swamp, mangrove on roots, toadstool, granite tor, ice spike), `SAPLING_TREE` (a new wood's sapling to its tree, `farm.js`) |
| `world.js` | The live world: chunks loading around players, `get/set`, block rules (support, falling sand, water flow, fences joining), saving edited chunks to `k.db`, the change list for shared worlds |
| `mesh.js`, `worker.js` | Light flood-fill and chunk meshes, in web workers (or inline in Node); torches as leaning sticks, with where their flames go (`flames`, drawn by `render.js`) |
| `physics.js` | Moving boxes through blocks (`step`), collision shapes; `canHop` (what a walker may jump onto: never fences or gateways) and `gateNudge` |
| `mobs.js` | Every creature (`MOBS`): models, food, taming, AI (`updateMobs`), breeding, riding and floating, spawning (the wild lands' own by kind of land: `WILD`, `wildSpawn`, `fishSpawn` for reef darters, which swim: `swims`), saving kept animals; soldiers (`soldier`, by `side`: the siege's allies, guards and archers, the Regent and the young Cragmaw, whose minds are `siege.js`'s), and creatures that `yield` (kneel at their last hit point) |
| `game.js` | The entry the kit loads: `init/update/draw/save/load`, the frame loop, time of day and fast forward, options, the `_debug` export. Keep it thin: features live in the files below |
| `state.js` | Shared live state every module imports: `S` (game state), `world`, `R` (renderer), `kk` (the kit's `k`), `T` (together); `newState`, `newPlayer`, `DEFAULT_OPTS`, `give`, `toast`. Change them only with `setS`, `setWorld`, ... |
| `player.js` | Player movement (sprint: double flick of the stick), falling, trampling, swimming, eating (hold X), hurting, dying, respawning, hunger and air |
| `actions.js` | Mining (`breakBlock`), using (`interact`), placing, eating, tilling |
| `farm.js` | Crops and growers, wet and dry tilled soil (`soilWet`, `moisten`), trampling, grass spreading back (`tickSoil`, `S.sprout`), saplings and trees, leaves withering, eggs and loose items on the ground (`dropLoose`: what you mine, mob drops, your things when you die) |
| `fishing.js` | Fishing: casting, the float, bites, what you catch where (`catchTable`) |
| `combat.js` | The bow (drawing, arrows flying, hitting, sticking) and the shield (blocking hits from in front) |
| `structures.js` | Structures built by `gen.js` (ruined hamlets, cave dungeons, sunken vaults), where they are (`vaultAt`, `nearestStructure`), what every chest holds, `sites.js` places' too (`chestKind`, `chestLoot`) |
| `sites.js` | Places to discover, from the seed alone (pure; runs in the world worker too): big places per region of 8 × 8 chunks planned whole (villages with houses by trade, fields, pens, lamps, in kinds by seed and biome: plain, desert, snowy, ruined, burned, fishing on stilts (`VILLAGE_KINDS`, the kind in the name); abandoned mines with rail tunnels and a ladder shaft; castles and mountain places from `landmarks.js`), roads between villages, and small places per chunk (camps, standing stones, watchtowers, fishing docks, lighthouses, shipwrecks, geodes, toadstool groves, buried treasure, and `landmarks.js`'s hill forts, ice caves, frozen shrines; `explore.js`'s temples, deep places and the rest); `buildSites` builds each chunk's slice; `siteChestKind` for loot; names (`KIND_NAMES`) |
| `landmarks.js` | The second batch of places (pure, like `sites.js`): castles on hilltops (moat, curtain walls, corner towers, gatehouse with levers and a drawbridge (`bridgeUp`/`bridgeDown`, moved by `switches.js`), keep with throne room, dungeon cells, vault; intact or ruined), fishing villages on stilts, mountain monasteries and watch posts with a winding stair, hill forts, ice caves, frozen shrines; built in a rotated local frame (`frame`) |
| `explore.js` | The fourth batch of places (pure, like `sites.js`): deep places in regions nothing else took (`planDeep`: buried cities with streets, ruined houses, a plaza, a hall of records and a spiral stair up to a marked arch; mushroom caverns with giant toadstools, glowcaps, a camp and a tunnel up; `deep: true`, so the small places above them stay) and small places on rolls 0.75 up in even chunks (`smallExplore`: forest temples and desert pyramids with their puzzle (`levers`, `pattern`, `door`, `vault`), witch huts on stilts, hot springs, hermits' isles, sky islands, rooms behind waterfalls, wizards' towers); `exploreChestKind`, `exploreClear` |
| `places.js` | Discovering places (`S.found`, the banner; a kind of land's name the first time you walk into it, again only after a long while in another, one land banner per half minute: `noteBiome`, `LAND_*`, `S.biomesSeen`), treasure maps (`treasureSpot`, `mapTarget`), the Places list data |
| `emberhold.js` | Emberhold (pure, like `sites.js`): the one great fortress in each world, 1,500 to 2,500 blocks from spawn on the flattest dry land the seed offers (`emberholdPlan`, worked out only for regions in its ring: `emberholdIn`, `emberholdNear`), and the camp outside it; built a chunk at a time (`buildEmberhold`); the plan's lists for the siege (gate, levers, seal, posts, banners, traders) |
| `siege.js` | The siege of Emberhold (the host runs it): the garrison at its posts, the war bell (`warBell`, from `villagers.js` ringBell), allies, soldiers' AI (`soldierStep`, called by `mobs.js` for `soldier` creatures), their arrows (`S.bolts`), the gate (open by lever, hand or ram), the Regent and the young Cragmaw, losing and trying again (`loseSiege`, waking at the camp: `wakeAt`); 'siege' messages for guests. Not saved |
| `aftermath.js` | What the story's ending changes in the world (`S.aftermath`): the harvest festival in villages, Deephollow's lamps relit, Emberhold at peace with blue banners and traders |
| `villagers.js` | Villagers (spawned by the host near villages, doors, the bell; in an era's town or city only the houses near a player, up to `VILLAGE_CAP`), trading (`OFFERS` by trade, with the eras' trades from `eras/trades.js`; stock per day in `S.trades`, the Trade screen's rows) and pen animals; fishing villages' and ports' boats (sloops in pirate ports); a port's crew (`crewAt`: friendly sailors, or a hostile recipe's corsairs, `S.crewed`); a burned village's survivor and rebuilding (`S.rebuilt`, host only) |
| `carts.js` | Minecarts rolling along rails (`cartStep`); rails join up in `world.js` (`railLinks`, meta = sides joined, `railLook` in `defs.js`) |
| `vault.js` | The Cragmaw mini-boss: waking it in its vault, its ground slam, sealed chests until it falls, the boss bar |
| `mapview.js` | The compass dial and the map (small while held, big with X), vaults you've seen, places you've found (Y: the Places list), a held treasure map |
| `switches.js` | Levers, buttons and pressure plates opening doors and gates near them (state in the block's meta bit 8); castle levers also lower the drawbridge (`drawbridge`); a temple's levers open its vault door when set as its carvings say (`templeAt`, `templeSolved`, `templeDoor`; the door won't open by hand and the vault chests stay sealed until then, `actions.js`) |
| `enchant.js` | The Enchanting Table (block 124): one upgrade per tool, weapon or armor (`ENCH` in `defs.js`: Keen, Sturdy, Sharp, Warded), stored as `slot.ench` (kept through `addItem`, chests, drops, saves; enchanted things never stack), for coins and shards; its screen is the trade screen's (`talk.enchant`) |
| `brews.js` | Brews (item 252, kind in `dmg`: `BREWS` in `collect.js`): drinking (Mending, Glowsight, Swiftfoot, Hearthwarm), effects in `P.fx` (saved), the HUD line; hot springs healing and warming, their steam |
| `quests.js` | Villager tasks (`S.quests`: find a place, bring 5 of something, catch a bug; saved with the player and carried into shared worlds): the trade screen's rows (`talk.rows`), rewards, the Book's Quests page (`book.js`) |
| `bees.js` | Beehives filling with honey near flowers, bees coming and going, harvesting with a jar or shears (the Cooking Pot is a station in `defs.js`) |
| `fire.js` | Fire (block 308): what burns is `burn` in `defs.js` (`{ catch, last, char }`, `BURN_CATCH`); the host's fires in `S.fires` (saved), visited round-robin a step a second within budgets (`BUDGET` visits, `CHANGES` blocks changed, `MAX_FIRES`), spreading and burning things away to charred wood or air, put out by rain on open sky, water and hits; lit by flint and steel and fire charges (`useLighter`, items 4110, 4111), lightning (`lightningStrike`, the host in a storm), lava now and then (`lavaSparks`) and burning arrows (`arrowFire`, `combat.js`); you alight (`P.burning`, `updateBurning`, through `harmPlayer`) and creatures (`m.burnT`); smoke, embers and the crackle near you on every phone (`updateFireFx`, from the fires seen through `noteFire`); "Fire spreads" (`S.fireSpread`, a world setting; unset: the recipe's `rules.fireSpread`, `fireSpreads()`) |
| `climate.js` | Pure: the weather kinds (`WEATHER`, `LOOK`: how each looks; `WEATHER_GROUPS`: what a recipe weighs), each land's climate (`KIND_CLASS`, `climateAt`, the recipe's `weather.climate` and `weather.biomes`), `temperature`, what falls where (`formAt`: rain is snow in the cold, sandstorms only over dry land), the mix by climate, season and recipe (`weatherMix`, `pickWeather`), the wind; seasons (`seasonAt` on the 28-day year, `leafLook`, `cropSeason`); the saved weather's shape (`cleanWeather`) |
| `weather.js` | The weather: the host picks it by the climate where the players are (`tickWeather`; an online server's around its first player), guests get it in `mobs` (`we`: kind, amount, wind, direction, what lingers); each phone works out what it is where you stand (`lookAround`: snow in the cold, mist on low ground in the morning), lightning and thunder, the rain sound, hail stinging (through the `hurt` it's given: `harmPlayer`), the rainbow after rain, the heat shimmer, what `render.js` draws (`weatherView`, scaled by Options → Weather effects, `S.opts.weatherFx`); `wetness()`, `windNow()` for the rest of the game (boats in `mobs.js` and arrows in `combat.js` drift with it, `ambient.js`'s wind loop rises) |
| `seasons.js` | The seasons: the toast on a change, the leaves' look (`seasonView`: render.js's `uSeason` tints deciduous leaves, marked in the mesh by `MARK.deciduous`, without remeshing) and autumn's falling leaves; the host settles snow layers (block 309) while it snows in the cold and in winter and freezes still water to ice, remembering what it made (`S.snowed`, `S.frozen`, saved) to melt and thaw it in the warmth (`tickSeasons`); `cropSeason()` for growth |
| `furniture.js` | Furniture and decor data (pure): the pieces (`KINDS`: box parts, seats, wall or floor, light), the five shared decor blocks 116–120 (meta = kind × 4 + facing), curios at kind `CURIO_SLOT` (32) and up, the museum case (block 123, `CASE_KIND`), the paintings' names (`PAINTINGS`), `turnBox`, `decorBounds` |
| `decor.js` | Decorating: placing pieces facing you, cycling paintings, sitting (`P.seat`), item frames, stands and pedestals (contents in `S.chests`, guests send `display`), what's on show (`displayBits`) |
| `decorart.js` | Decor tiles and the 20 paintings drawn in code (`paintDecor`), furniture icons (`drawDecorIcon`) |
| `collect.js` | Collecting data (pure): the Bug Net (item 249), specimens (item 250: bugs, shells, the message bottle, unknown and identified fossils, the kind in the stack's `dmg`, `SPECIMEN_KINDS`), curios (item 251: special furniture, `CURIOS`, kind in `dmg`), brews (item 252, `BREWS`), the collection book's sets (`SETS`: fish, bugs, shells, fossils, flowers, each with its curio reward; and Lands and Wonders, which count places seen (`seen`: `S.biomesSeen`, `S.wondersSeen`), not things carried: `LAND_KINDS`, `WONDERS`), `bookEntry`. Bugs marked `wild` (the Bog Firefly) aren't in the Bugs set: adding to a set moves the museums' cases, which are built into the ground |
| `collectart.js` | Bug, shell, fossil, bottle, net, dig spot and curio tiles drawn in code (`paintCollect`) |
| `book.js` | The collection book (`S.book`: `got`, `donated`, `rewards`, saved with the player and carried into shared worlds): noting what you carry, set rewards, the Book tab |
| `bugs.js` | Bugs: a small pool (8 at most) round the player, on each phone (not synced or saved), where each kind lives and when, flight, the net (`swingNet`) |
| `beach.js` | The host each morning: shells and a message bottle washing up on beaches near players (loose items), dig spots (block 122, meta 0 grass, 1 sand, 2 snow; `S.digSpots`); opening a bottle |
| `museum.js` | Museums (a `sites.js` small place) and their glass cases (block 123, contents in `S.chests` like a display's; guests send `display`): giving things, the curator (spawned by the host), identifying fossils |
| `daily.js` | Things that come round each day (`S.daily`): shaking trees, villager gifts and birthdays (`S.friends`, `S.bdays`, a 28-day year), the travelling seller, the weekly home rating (`S.rating`, and the decorator's Rate my home) |
| `wool.js` | Sheep: shearing, dyeing, wool growing back (colours, wool, carpets, beds and dyes are `COLORS` in `defs.js`) |
| `creatures.js` | Feeding, taming, saddles, riding, boats, the hooks `mobs.js` calls back into, spit |
| `worlds.js` | Starting a world, the list of worlds on the phone (`worldList`; `ownWorlds` for Singleplayer, `copiedWorlds` for Multiplayer, by each world's origin `from`, saved with it: `originOf`), switching (`switchWorld`: ends a session left over from before, never fails silently: on the menu "Opening …" (`openingName`) and any failure as its notice, noted in `k.problem`), editing (`editWorld`) and deleting, merging shared worlds |
| `title.js` | Game modes (Survival, Creative, Peaceful: each player's own, `S.pmode` saved with the player; `S.guestCreative`, the world's Creative for guests; `setMode`, `creativeAllowed`) and the main menu over the turning world, laid out like the classic block-game menus: main (Singleplayer, Multiplayer, Options, Guide, a Continue line), Select World (this phone's own worlds; Play, Create, Edit, Delete with a confirmation, Back), Create New World (name, mode, seed, goal hints, story, Recipe: a built-in one from `recipes/` or one loaded from a file (Load recipe…, kept in `k.store` `recipes`), the world behind remade to match; Customise (Y) with sliders for `RANGE`'s settings (`SLIDERS`), a page of biome weights and one of kinds of place and wonders, "Custom" once changed, the world behind remade after a pause or on leaving; names and seeds can be typed with `k.online.ui.askName`; `addRecipe` and `createFromRecipe` for code; Describe… (`describeWorld`, `k.online.ui.askText`) writes a recipe with `maker.js`: the Writing page (progress, Cancel) and the summary page (Create, Tweak… into Customise, Try again, Save…, Create online server; without the model, the closest built-in recipe with the reason)), Edit World (rename, mode, goal hints, Creative for guests, Host nearby, Save recipe…, Share… (`share.js`; Import… on Select World and Create), the world's Recipe and land shown read-only: a land never changes), Play Multiplayer (online servers and copies of nearby phones' worlds, `multiRows`; Join, Direct Connect, Add Server (a page: its recipe, Creative for everyone), Host Nearby, Delete, Refresh), Direct Connect, joining a nearby world again; a join under way shows with Cancel. Pages are `pageOf()`'s items, by touch (through `k.ui.fitMenu`/`menuPoint`) and controller; its state is `H`, not `S` |
| `photo.js` | Photo mode and the Photo Album, from the pause menu (the kit's `menuItems`: `photoMenu`): a free camera (orbit or fly), preview time and weather (only the picture's: `photoFrame` gives `render.frame` its camera, sun, weather, fov, haze, the grade `v.grade` for `post.js` and you as a posed figure, `pose` in `render.js`), the shutter (`photoAfter`, run by `k.three.render` right after a frame is drawn: the WebGL canvas as a JPEG); photos in `k.db` `photo:<id>` (`{ t, world, w, h, jpg }`, through `vault`), listed in `k.store` `photos`, `ALBUM_MAX` 60; the album (`S.album`: browse, Save to phone, Delete). Not saved with worlds |
| `pets.js` | Pets and companions: a tamed dog, cat or horse is its tamer's (`m.pet`, `cleanPet` in `mobs.js`: owner `o` by player id, name `n`, collar `c`, told `md` follow / sit / stay / home, its spot `sp` and pet bed `h` (block 400), `dg` until it digs; saved as the kept animal's 13th element, sent to guests as the `mobs` row's 16th); `usePet` (X, `player.js`, before feeding), the menu through the reader's talk, `applyPet` (the host; guests send `pet`), `farmGoal` in `mobs.js` for what it was told, `tickPets` (the host: digging up `treasure()` by the recipe's `rules.pets`), `drawPetNames` over heads |
| `share.js` | Sharing a world (title's Edit World → Share… and Import… pages): `packWorld` (the save and its edited chunks and change list, Fresh start giving a new player's bag), the file (`{ kind: 'cragmoor-world', v, gz }`: gzip by `CompressionStream`, plain `body` without; typed arrays as `{ $ta, d }`), `readWorldFile` (checks, `upgradeSave`, refuses a newer save), `addSharedWorld` (a new id, "(shared)", records first and the list last, so a bad file never touches a world); world codes (`worldCode`: `CRAG1.` + deflated `{ s, k \| r, n }`, the recipe and seed only; `readCode`), shown and scanned with the kit's `showCode` / `scanCode` |
| `sounds.js` | Every Cragmoor sound effect (`snd.<name>(k)`): steps by ground, creature calls, nature |
| `ambient.js` | Music mood (title, day, night, cave) through `k.music`, wind and water loops, birds, crickets, drips, animals calling |
| `desktop.js` | Keyboard and mouse on a computer: the key map (`KEYS`, the game's `keys`), the keys that aren't kit buttons (hotbar 1–9, drop, pick block, talk, map, book, hide HUD, photo, stats: `desktopKeys`), what Esc closes first (`escapeKey`), when the mouse is free for menus (`wantsMouse`). Mouse clicks and drags in the menus are `mouseScreen` in `screens.js` |
| `screens.js` | HUD and the touch menus: Bag, Craft, Book (`book.js`), Items (Creative), Options, Worlds, Guide; what's under the crosshair |
| `goals.js` | Goals for new players (`GOALS`: id, name, how, done-check), the HUD hint (`S.goalHints`, a world's setting saved with it, off unless turned on) and the Guide's Goals topic |
| `guide.js` | The Guide tab's topics. **Add or update a topic whenever you add a feature players need to learn** |
| `render.js`, `atmos.js`, `post.js` | Three.js scene: chunks, creatures, items, sky and sun, shadows, the Shaders look |
| `farland.js`, `farsample.js`, `farworker.js` | Distant land (Options → Distant land, `S.opts.farLand`: Off, Near, Far, Very far; `FAR_DIST`): past the chunks, height-field tiles sampled from `column()` in their own worker (`sampleTile`: colour by kind, trees, snow; `farTiles`: a quadtree, finer near you), one material lit and fogged like the blocks; skipped where chunks are drawn (`uMask`); render.js calls `chunk()` and `frame()` (which also reaches the fog out) |
| `textures.js` | Every texture and icon, drawn in code into one atlas; the texture packs (`PACKS`, `paintPack`) |
| `saved.js` | The features' saved data: each feature declares its fields (`saved(key, { fresh, clean, scope })`) in its own file; `game.js`'s save/load and shared worlds walk the list (`saveFields`, `loadFields`); keys from a newer version are kept (`keepUnknown`) |
| `formats.js` | Save formats and the conversions from every older version (`F`: `save`, `saveSteps`, `world`, `worldSteps`); opening old worlds safely (`prepareWorld`) |
| `together.js` | Playing together through `k.net.session()`: the host owns the world and creatures, guests send what they do; merging shared worlds. `T.active` only while really connected (`s.connected`); a host whose guests all left, a guest whose link died or went quiet (`quietLimit`) or was never welcomed (`welcomeLimit`) ends; `T.clearStale()` ends a leftover session |
| `story.js` | The story engine (`stories/README.md`; step types talk, read, visit, bring, choose (by a person or a place), rebuild, rally, win): a world's story (`S.story`, shared by everyone, the host runs it; guests send `storyact`, the host sends `storyst`, `storygive`, `storysay` through `T.extra`), steps by type (`STEP_TYPES`), story places found per world (`placeOf`, `findPlace`), characters (villagers with `prof: 'story'`), the Wayfarer's Journal's pages, the Chronicle Map's ink (`ink`, `inkedList`), rumours and the librarian's inking (`storyRows`), library shelves (`useShelf`, `S.shelves`), signs and memorial stones (`useSign`, `S.signs`), story books in chests (`LOOT_EXTRA`), each player's reading (`S.reading`) |
| `stories/` | Story data (`moor.js`, the Moor Chronicle), the land's own books (`library.js`), the list (`index.js`) and **`README.md`: how stories work and how to write one** |
| `reader.js` | The reader over the game (`S.reader`): a book's pages, the journal (Now, Known, Lore, Choices), a sign or stone, someone talking with options, the "Are you sure? This changes the story" before a choice |
| `books.js` | Every book by number (`BOOKS`, `registerBooks`, `shelfPool`): the Book item (4096) keeps its number in `dmg` and is named by its title |
| `libraries.js` | Story generation (pure, like `sites.js`): where you begin (`spawnPoint`), the cottage near it (`homeChunk`, `buildCottage`), Great Libraries (`planGreatLibrary`, a big site in regions nothing else took, 250+ blocks out), village libraries (`libraryInside`), what kind of library a shelf is in (`shelfKind`), the nearest place of some kinds (`nearestPlace`) |
| `inventory.js` | Bags, stacks, crafting, wear |
| `online.js` | Online servers (`docs/online.md`): creating (`createServer`) and joining (`joinServer`) used by the title's Multiplayer, and the screen of rows over the game (the Worlds tab's Online servers; on a server: who's here, its code, leaving); uses `k.online` |
| `dedicated.js` | The online server's headless host (run by `server/world/cragmoor.mjs`): `startDedicated`, `tickDedicated`, `saveDedicated`; with `T.dedicated` in `together.js` (no host player sent or drawn, creatures and spawning around guests only, chunks loaded and lit around guests) |

## How to add things

**Ids.** Blocks and items share one number space (a bag slot, chest or loose item holds either):

| Range | What | Today |
|---|---|---|
| 1–127 | blocks (the first ones) | full except 127 |
| 128–255 | items only (the first ones) | full except 253–255 |
| 256–4095 | blocks | 256 Sign, 257 Memorial Stone; the lands' woods (`WOODS`, four each: log, planks, leaves, sapling): 258–261 Birch (Silverbirch), 262–265 Gloamwood, 266–269 Thornwood, 270–273 Blossomwood, 274–277 Mangrove; 278 Red Sand, 279 Banded Clay (4 colours by meta & 3), 280 Granite, 281 Mud, 282 Packed Ice, 283 Blue Ice, 284 Moss, 285 Heather, 286 Fallen Petals, 287 Lily Pad, 288 Vine, 289 Cane, 290 Coral (4 colours by meta & 3), 291 Tall Grass, 292 Melon, 293 Woodcap; land 3's: 294 Basalt, 295 Volcanic Ash (falls), 296 Obsidian, 297 Lava (not placeable: burns, thick like water), 298 Sinter, 299 Salt Crust, 300 Skyiron Ore, 301 Star Rock, 302 Dripstone, 303 Stalagmite (falling onto one hurts), 304 Stalactite, 305 Glowberry Vine (light), 306 Hanging Roots, 307 Crystal Bud; 308 Fire (not placeable: `fire.js`); 309 Snow Layer (not placeable: the weather's, `seasons.js`); the eras' materials (land 4, `eras/`): 310 White Plaster, 311 Ochre Plaster, 312 Red Lacquer, 313 Clay Roof Tiles, 314 Slate Roof Tiles, 315 Jade Roof Tiles, 316 Ink Roof Tiles, 317 Marble, 318 Marble Column, 319 Marble Bricks, 320 Mud Brick, 321 Painted Stone, 322 Cobbles, 323 Flagstones, 324 Timber Frame, 325 Paper Screen, 326 Jade Stone, 327 Carved Relief, 328 Woven Mat, 329 Gilded Stone; the deep realms' (land 5, `gen/realms.js`): 330 Deepstone Bricks, 331 Heart Crystal (light; drops shards), 332 Rope Bridge Planks (a slab), 333–336 Glowroot (a crop that glows more as it grows; 336 ripe), 337 Spore Loam (plants grow on it); 400 Pet Bed (`pets.js`); new blocks from 338 up (400 up: pets') |
| 4096–65535 | items only | 4096 Book (its book's number in `dmg`: 1–999 the land's, 1001–1026 the Moor Chronicle's), 4097 Wayfarer’s Journal, 4098 Chronicle Map, 4099 Heart-shard, 4100 Melon Slice, 4101 Woodcap Stew, 4102 Skyiron, 4103 Glow Berries, 4104–4107 Skyiron Pickaxe, Axe, Shovel and Sword (tier 6), 4108 Reef Darter (a fish, not in the Fish set), 4109 Flint (from gravel), 4110 Flint and Steel (a lighter that wears out), 4111 Fire Charge; 4112–4199 furniture's (`furniture.js` KINDS past the first 22: 4112 + i − 22); 4200 Glowroot (food; plants a glowroot); new items from 4201 up |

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
- **A creature:** an entry in `MOBS` (`mobs.js`) with its box model (parts tagged `leg`, `arm`, `saddle`),
  food (`eats`), taming (`tames`, `tameAfter`, `pet`, `rideable`), drops, and add it to the spawn mix in
  `trySpawn`. Saved automatically once kept or tamed.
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
- **An option:** a row in `optionRows()` (`screens.js`) and a default in `DEFAULT_OPTS` (`state.js`). Options are
  saved per phone, not per world; a world's own setting (like Goal hints, `S.goalHints`) is a saved field
  (`saved.js`) with its row in `optionRows()` hidden on the main menu.

- **A story, or more of one:** data in `stories/` (`stories/README.md` has the format, the step types, the
  engine's API and how to add a place kind); the engine (`story.js`) shouldn't need to know what it's about.
  A story can also be written into a world recipe as data, with no code (`recipes/README.md`).
- **A world recipe, or a part recipes can use:** a built-in recipe is a file in `recipes/` and a line in its
  `index.js`. New blocks, items, creatures, kinds of land and place appear in `RECIPE_SCHEMA` by themselves;
  a new spawning creature goes in `SPAWNS` (`mobs.js`), a new kind of story step in `stories/steps.js`.
  Anything new a recipe can set must leave a world without it exactly as before (default `gen` byte for byte:
  `bots/cragmoor-recipes.mjs`).
  A book is an entry in a story's `books` (or `stories/library.js`) with a number that never changes.
- **A feature:** put it in the file of its area above, or a new file for a new area (fishing, weather, ...),
  and call it from `game.js`'s loop. Don't grow `game.js`.
- **A feature's saved data:** declare it in the feature's own file, not in `game.js`:
  `saved('key', { fresh: () => default, clean: (v, save) => value, scope: 'world' | 'player' })` (`saved.js`).
  It's saved as `key` in the JSON save and loaded onto `S.key`; `clean` gets whatever was saved (missing in older
  saves, maybe damaged) and returns what the game uses. `scope: 'player'` is the player's own (like the book and
  quests): it goes with them into shared worlds by itself. A new field needs no save version; changing what an
  existing one means does (`F.saveSteps`). Never rename a key.

## Rules specific to Cragmoor

- Multiplayer: anything that changes the world or creatures must work for a guest too. The guest sends a
  message (`T.s.send(...)`) and the host applies it in `together.js`; only the host runs creatures, crops and
  spawning. If a guest can't do something yet, show a toast saying so.
- Saves: plain JSON from `save()`/`load()`; a feature's own fields through `saved.js` (above); changed chunks in
  `k.db` by `world.js`. New saved fields must load from older saves (default them). Anything more than a new
  field: see "Saves" below.
- Keep the frame rate: heavy work goes in the workers or runs once, not every frame for every block.
- To see how something looks: `node tools/cragmoor-shot.cjs <name> "<js with d = _debug>"` (server running)
  writes `tools/tests/out/shot-<name>.png`, e.g. `"d.openScreen(d.S, 'guide')"`.
- Modes are per player (Survival, Peaceful, Creative; `title.js`). `S.creative`/`S.peaceful` are this phone's
  player's mode; another player's figure carries `mode` (sent in their `p` messages). Anything the host's
  creatures decide about a player goes by `playerMode(S, p)` / `isPeaceful(S, p)` (`mobs.js`): night
  monsters (`isMonster`: hostile, not a boss, or `source.monster`) don't target, spawn near or hurt Peaceful
  players, and with everyone Peaceful there are none. **Every hit a creature lands on a player goes through
  `harmPlayer(p, amount, source, k)` (`player.js`)**: you or a guest, it skips monsters for a Peaceful
  player and makes anything else gentle for them (a quarter, at least 0.5, never the last heart in one hit).
  A new attacker (a story's soldiers) calls it too; mark a monster-like source with `monster: true`.
  The siege's soldiers (`siege.js`) aren't monsters: Peaceful players take gentle hits from them, and the
  garrison only goes for a Peaceful player once the siege is on or they've struck one.
- Online servers: the world worker runs this game's own code headless (`server/world/`), so `game.js` and
  everything it imports must load in Node (no DOM at import time). Test with `bots/online.mjs` and `browser/online.cjs`.
- Test with `tools/tests/run.sh cragmoor` (the `bots/cragmoor-*.mjs` files, split by area, plus the browser test; they play land 3,
  land 4's ground, `LAND` in `tools/tests/lib/cragmoor.mjs`; `bots/cragmoor-biomes.mjs` checks land 1's and land 2's
  ground by hash, `bots/cragmoor-geology.mjs` land 3's wonders, caves, creatures and speed, and `bots/cragmoor-land1.mjs`,
  `cragmoor-land2.mjs` and `cragmoor-land4.mjs` run the place bots on the other lands (`cragmoor-realms.mjs` on land 5); `CRAG_LAND=1` (2, 4, 5)
  runs them all on that land: `docs/testing.md`), `bots/cragmoor-eras.mjs` (land 4: every era in every land
  it allows, cities' roads, shops, rooms, lamps and variety, the light default, every era recipe, the recipe
  as the only way to make a world, pirate crews and sloops, a guest), `bots/cragmoor-realms.mjs` (land 5's deep realms: every kind, lit, lived in, nothing floating, their chests, people, recipe settings, story places and speed), `bots/cragmoor-recipes.mjs` (world recipes, a data-only story, servers), `bots/cragmoor-fire.mjs` (fire: burning, spreading, putting out, hurting, a guest, saving, its cost), `bots/cragmoor-maker.mjs` and
  `browser/cragmoor-maker.cjs` (Describe a world, with a stand-in for the model), `browser/cragmoor-chat.cjs` (making a world in the chat, the chat's sizes), `bots/cragmoor-giants.mjs` (giant builds and huge cities: every kind and scale, nothing floating, cost, pinned land), `bots/together.mjs`
  (two copies playing together), and `browser/cragmoor.cjs` and `browser/together.cjs`.

## Saves (they must survive every update)

A player may be several updates behind, and may have many worlds on the phone. Every save from any older
version must still open, and nothing may ever destroy one: an update with a bug must leave the save
untouched so the next update can open it.

What is saved, and where:

| What | Where | Version |
|---|---|---|
| The world being played: player, chests, creatures, time… (`game.save()`'s JSON; the features' fields from `saved.js`, same key names as always; keys it doesn't know, from a newer version, written back as they came) | the kit's save slot (localStorage), and a copy in `k.db` `save:<id>` once the world has opened | `F.save` (`game.saveVersion`), also written as `sv`: 1 |
| Other worlds on the phone, same JSON | `k.db` `save:<id>`; the list in `k.store` `worlds` | `sv` |
| Edited chunks, a shared world's change list | `k.db` `<id>:<cx>,<cz>` (`{ b, m }`: blocks and meta, each run-length coded as `[value, count, ...]` in a `Uint16Array`), `<id>:changes` (`[x, y, z, id, meta, ...]`) | `<id>:format` (`{ v }`; none = 1): `F.world` 2 |
| Kept copies | `<id>:was<v>:<key>` (before a conversion), `<id>:bad:<key>` (a chunk that couldn't be read), `save:<id>.v<n>` (a save before conversion) | |

**Changing a saved shape**: never change how old data is read in place. In `formats.js`:

- The JSON save: bump `F.save` and add `F.saveSteps[n] = (save) => newSave` (from `n - 1` to `n`). The kit runs
  it for the save slot (`saveMigrations`), `upgradeSave()` for the other worlds and for shared copies.
- Blocks or meta (renumbering blocks, a new meta layout): bump `F.world` and add
  `F.worldSteps[n] = { chunk(blocks, meta, key), changes(list) }`. It runs when a world is opened
  (`World` → `prepareWorld`), for every saved chunk, oldest step first. When the stored data is already
  right and only older versions must keep out (they'd misread it), the step is `{ same: true }`: opening
  the world just records the new format, nothing is copied or rewritten.
- World formats so far: **1** block ids in a byte (1–127 blocks); **2** block ids in 16 bits (blocks up to
  4095; `{ same: true }`: chunks were always coded in 16-bit numbers, so format 1 worlds read as they are).
  In memory, chunk blocks are a `Uint16Array` and meta a `Uint8Array`; meta is stored 16-bit too, so widening
  it later needs only a `{ same: true }` step and the arrays.
- Never remove or change a shipped step: old saves still need it. Steps get plain data and must not
  depend on anything else in the game that may change later.
- Add a check to `tools/tests/bots/cragmoor-saves.mjs` for the new step with data in the old shape.

**What keeps saves safe** (keep it that way when changing `world.js`, `worlds.js` or `together.js`):

- A world is converted in memory first. Only when every chunk converted are the originals copied to
  `was<v>:`, the converted ones written and the new format recorded. A run cut off half way starts again
  from the copies. The copies are deleted after the converted world has been played for 30 seconds
  (`world.confirm()`).
- If a conversion throws, or the world is from a newer version, nothing is written: `world.failed` is set,
  the world never loads chunks or writes, and `parkWorld()` takes the player back to the title with
  "… needs an update to open; it's kept safe". The world stays in the list, marked; picking it again
  (after an update) tries again. A save conversion that throws does the same from `switchWorld()`.
- A chunk record that can't be decoded (`decodeChunk` checks its length and block ids) is copied to
  `bad:` before anything can save over it, and the chunk is made fresh from the seed meanwhile. A
  database error while loading a chunk never makes it look like untouched ground.
- Playing together: the host sends its world format in `welcome`; a guest with another format leaves with
  a message, and a guest whose own copy can't be converted yet doesn't share it (`copyOf` → `kept`).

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
  is made exactly as before; land 5 likewise, as it shipped (chunks round realms too, and the realms' plans). `DEFAULT_GEN` is the newest land's; `landDefaults(v)` is a land's defaults
  (a land 2 world saved as the number 2 gets land 2's). Changing land 2's or land 3's code or a default
  changes every world already made on it: add a new land version instead (`v: 4`, a `generateLand4`, the
  next `GEN_VERSION`), and keep the others as they are (`bots/cragmoor-biomes.mjs` hashes land 1 and 2).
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

## Texture packs

Options → Textures (`S.opts.textures`, saved per phone): **Classic** (the 16-pixel tiles), **Detailed**
(32-pixel tiles: the main ground, stone, wood, leaves, bricks and ores have their own painters, `D.<tile>`
in `textures.js`; every other tile is drawn up from Classic with Scale2x and soft shading) and **Relief**
(Classic colours plus a height map from each pixel's brightness, `paintHeights`; `RELIEF_GLSL` in
`render.js` raises and lowers the pixels for the sun and, in `litMaterial`, for torchlight and sky light,
with Shaders on or off). A pack is painted the first time it's picked; `R.setTextures(name)` swaps the
picture of the one atlas texture, so nothing is rebuilt. HUD icons and flat item models stay Classic.

To add a pack: add its name to `PACKS` and `PACK_NAMES` and build it in `paintPack()` (same tile order,
16 tiles per row, any power-of-two tile size; art painted in code, no image files). A new block's tile
appears in every pack (Detailed draws it up from Classic unless you add a `D.<tile>` painter too).

