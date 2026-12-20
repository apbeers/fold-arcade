// Cragmoor: The Guide tab: how the game works, in short topics. Drawn and driven by screens.js.
// Add a topic here when you add a feature players need to learn about.

export const GUIDE = [
  ['Controls',
    'Left stick: walk. To sprint, flick the stick forward twice quickly and keep holding it forward (on a keyboard, tap W twice and hold it).\n' +
    'Drag on the right half of the controller to look around. Hold still there to mine or hit; tap there to use.\n' +
    'A: jump (tap twice in Creative to fly). B: mine or attack. X: use, place, eat. Y: your bag. SELECT: crafting. ' +
    'L / R: change what you hold, or tap a slot along the bottom of the screen. START: the menu.\n' +
    'Every screen works by touch too: tap things, drag items, and tap outside a screen to close it.'],
  ['Keyboard and mouse',
    'On a computer the world fills the window. Click it to look around with the mouse; Esc lets the mouse go and pauses.\n' +
    'W A S D: walk. Space: jump (twice in Creative to fly). Shift: sneak (slow, and you stop at edges; flying: down). ' +
    'Ctrl, or tap W twice: sprint.\n' +
    'Left click (hold): mine or attack. Right click (hold): use, place, eat. Middle click: pick the block you look at. ' +
    'Mouse wheel or 1 to 9: what you hold. Q: drop one (Ctrl+Q: the stack).\n' +
    'E: your bag. C: crafting. B: the book. M: the map (one in your hotbar). T or Enter: Ask. Tab: players, playing together. ' +
    'F1: hide the HUD. F2: a photo into the album. F3: debug info. F11: full screen.\n' +
    'In the bag: click to take and put, drag to move, right click to take half or put one, shift-click to move a stack ' +
    'between the bag and the hotbar (or a chest), or to wear armor. Hover over a slot to see what it is.\n' +
    'Change any key in the pause menu → Controls. Options → Resolution makes a big window faster.'],
  ['First day',
    'Punch a tree (hold B) to get logs. Open crafting (SELECT) and turn logs into planks, then planks into a Workbench and sticks.\n' +
    'Place the Workbench (X) and stand near it to craft wooden tools. A pickaxe lets you mine stone; stone tools are better.\n' +
    'Before dark, make torches (stick + coal) and a shelter: monsters come out at night and in dark caves.\n' +
    'A Bedroll sets where you come back if you fall, and sleeping in it skips the night.'],
  ['Crafting',
    'SELECT opens the recipe list. Recipes you can make now are bright; tap one (or press A) to make it, or hold the Craft button to make many.\n' +
    'Some recipes need a station nearby: the Workbench (4 planks) for tools, chests, beds and boats, and the Forge (8 rubble, made at a Workbench) ' +
    'for smelting ore into ingots, baking bricks, glass and cooking food. Forge recipes also need fuel: coal, sticks, planks or logs.\n' +
    'Tool tiers: wooden, stone, copper, iron, then sunstone. Better tools mine faster, last longer and can mine harder ores.'],
  ['Health and food',
    'Hearts are your health and drumsticks are your hunger. Running, jumping and fighting make you hungry; when you are full, health comes back by itself.\n' +
    'To eat, hold food and keep holding X for a moment: you hear yourself munch, and letting go stops. A quick tap does not eat, so you can plant seeds or lead animals with food in hand. With nothing in reach, holding your thumb on the look pad eats too.\n' +
    'Cooked food fills you more: roast meat, bread, fried eggs, root pie, grilled fish.\n' +
    'Falling far, drowning, lava and cactus hurt. Armor (hide, copper, iron, sunstone) takes some of each hit.'],
  ['Farming',
    'Punch grass tufts for grain seeds and sweetroot. Make a Hoe and use it (X) on grass or dirt to till it, then plant seeds on the soil.\n' +
    'Crops need water: soil with water within 4 blocks (on its level or one below) turns dark and wet, and only then do crops grow. Dry soil stays pale, and left bare it turns back to dirt.\n' +
    'Crops grow through stages. Tap a ripe one to pick it: you get the crop and 1 to 3 seeds, and the soil is left bare to plant again.\n' +
    'Jumping or falling onto tilled soil tramples it back to dirt and knocks off what grows there, and animals do it too, so walk on your farm, don\'t jump.\n' +
    'Saplings (from leaves) grow into trees, and berry bushes regrow. Grass slowly creeps back over bare dirt next to it.\n' +
    'Fences and fence gates keep animals in; X opens and closes a gate.\n' +
    'Options → Grow while away lets crops keep growing while the game is closed. Fast forward speeds up the whole world for a while.'],
  ['Animals',
    'Cows eat grain, hens eat seeds, pigs and tuskers eat sweetroot (pigs like crabapples too), hoppers eat berries. Looking at an animal shows what it eats.\n' +
    'Hold its food and it follows you, a little faster than it walks, so you can lead it into a pen. Feed two of the same kind: hearts float up, they find each other, touch noses and have a baby. Babies are small with big heads, and grow up in a few minutes.\n' +
    'Hens lay eggs. Throw an egg (X) and sometimes a chick hatches.\n' +
    'Animals you have fed, led, bred or tamed are kept with your world.'],
  ['Sheep and colours',
    'Sheep eat grain and seeds. Use Shears (2 iron ingots) on a sheep with X to get its wool; it grows back in a couple of minutes.\n' +
    'Dyes come from flowers and other things: ember blooms make red, sun blooms yellow, frostbells blue, coal charcoal, eggs white, and a spineplant cooked at a Forge green. ' +
    'Mix two dyes to get orange, purple, pink, teal, silver or brown.\n' +
    'Dye white wool by crafting it with a dye, or use a dye on a sheep to colour it for good. ' +
    'Two wool make three carpets; three wool and three planks at a Workbench make a bed of that colour. Any bed sets where you wake and lets you sleep.'],
  ['Pets',
    'Wild dogs and cats leave you alone unless you hit them. Feed a dog meat, or a cat meat or eggs, a few times: hearts mean it likes you.\n' +
    'A tame pet follows you around and goes for anything that attacks you.'],
  ['Your pet: commands, names, beds',
    'A dog or cat you tame is yours. X on it with nothing it eats in hand opens its menu: Follow me, Sit (it waits right there), Stay here (it keeps near that spot), Go home to bed and Name…. Its name shows over its head.\n' +
    'A dye in hand gives it a collar of that colour. A Pet Bed is made at a workbench from 2 wool and 1 planks; put one down within 32 blocks, tell your pet Go home to bed, and it stays round its home by day and sleeps on the bed at night.\n' +
    'A dog or cat following you now and then digs up a little treasure: a shell, an unknown fossil, a few moorcoins, flint, and once in a while a rare curio (some worlds turn this off). A tame horse can be named and told to stay or roam too (take its saddle off first). In a shared world each pet follows only its owner.'],
  ['Horses and boats',
    'Feed a horse crabapples until it likes you, then put a Saddle on it (made at a Workbench from hide and iron). Tap it with X to ride; steer with the stick, A jumps, X gets off.\n' +
    'A Boat (5 planks at a Workbench) goes on water with X. Get in with X; hit a boat to pick it back up.'],
  ['Fishing',
    'Make a Fishing Rod from 3 sticks and 2 silk. Hold it and press X facing water to cast. Wait for the float to bob under ("A bite!"), then press X quickly to reel in.\n' +
    'Different places hold different fish: silverfin everywhere, mudcat in lakes and shallows, moor trout in deep water and by the hills, ' +
    'frostperch in the cold, glowgills only at night, and Reef Darters over a warm reef. Deep water and boats turn up more sunken treasure.\n' +
    'You can fish from a boat: with the rod in hand, X casts instead of getting out. Cook fish at a Forge.'],
  ['Bow and shield',
    'Make a Bow at a Workbench (3 sticks, 3 silk) and arrows by hand (a stick, a feather and a rubble make four). Hens sometimes drop feathers.\n' +
    'Hold the bow and hold X to draw it; the bar under the crosshair fills up. Let go to shoot: a full draw flies far and hits hard. A tap on the pad shoots a quick, weak arrow.\n' +
    'Arrows that miss stick where they land: walk over them to pick them up.\n' +
    'A Shield (6 planks and an iron ingot at a Workbench) blocks hits from in front while you hold X. You walk slower with it up, and it wears out as it takes hits.'],
  ['Ruins and the Cragmaw',
    'Explore and you will find ruined hamlets: broken cottages with a well and a wild field. Their chests hold food, seeds and tools, and the ripe crops give you seeds.\n' +
    'Deep in caves there are mossy dungeons, dark enough for monsters, with better chests: iron, arrows, glowgel, sometimes a bow or a saddle.\n' +
    'Rarest of all are sunken vaults. Look for a ring of mossy stone with lanterns on the surface, and climb down its ladder shaft to a great brick hall near the bottom of the world.\n' +
    'The Cragmaw guards each vault: huge, slow and hard-hitting, and it leaps and slams the ground, so keep your distance when it jumps. Its chests stay sealed until it falls.\n' +
    'Beat it for its Maw Heart. At a Forge, the heart, 2 sunstone and a stick make the Heartblade, the strongest sword there is.'],
  ['Places to discover',
    'The land is full of places to find. Come near one and its name shows across the screen, and it goes on your map.\n' +
    'Villages: houses round a well and a bell, with fields, animal pens and lamp posts, joined to nearby villages by roads. Desert villages are sandstone with striped awnings; snowy villages have pine houses with snow on the roofs and lanterns by the doors.\n' +
    'Fishing villages stand on the shore: houses on stilts over the water, a boardwalk, piers with lanterns and boats tied up, and mostly fishers living there.\n' +
    'Ruined villages are overgrown and empty: walls fallen in, grass over the paths, cobwebs, but their chests were never emptied and hold better things. Burned villages are charred and covered in ash; see Burned villages.\n' +
    'Abandoned mines: a wooden headframe over a ladder shaft, down to timbered tunnels with rails, cobwebs and storerooms. Bring torches and a sword.\n' +
    'Castles on hilltops, monasteries and watch posts on mountain peaks, hill forts, ice caves and frozen shrines: see Castles and Mountains.\n' +
    'On the shore: fishing docks, red and white lighthouses and shipwrecks. On the land: camps, standing stones, broken watchtowers and giant toadstool groves. Underground: crystal geodes that glow.\n' +
    'Ancient temples, buried cities, mushroom caverns, wizards’ towers, witch huts, hot springs, hermits’ isles, sky islands and hidden falls: see Temples and Deep places and Wild places.\n' +
    'Most places have a chest or a barrel: open it to see what was left behind. Moorcoins are the coins villagers trade in.'],
  ['Temples',
    'Ancient temples hide in the forests: mossy stone in three steps, a stair up the outside to a shrine on top. In the deserts stand sandstone pyramids.\n' +
    'Inside, a puzzle guards the vault door, which won’t open by hand. In a forest temple three levers line the wall, a carving over each: a sun means the lever should be on (pulled), a moon means off. Set all three right and the door grinds open; get one wrong and it shuts again.\n' +
    'In a pyramid the lever is hidden: look for the sun carved over the bookshelves along the wall. Move that bookshelf (mine it) and pull the lever in the nook behind.\n' +
    'The vault’s chests are sealed by old magic until the puzzle is solved, so digging in won’t help. They hold the best treasure: coins, sunstone, curios and enchanted tools.\n' +
    'Mind the floor: there’s a pit of water to fall into. A ladder takes you back up.'],
  ['Deep places',
    'Buried cities lie deep underground: streets of ruined stone houses, pillars and a plaza with a fountain, lit by their own glowing lamp stones. Look on the surface for a ruined arch of mossy pillars with lamps on top: a spiral stair goes down from it. Caves sometimes break into them too.\n' +
    'The hall of records at the north end of the city holds its richest chests.\n' +
    'Mushroom caverns are huge caves of giant toadstools on mossy ground, lit by glowing glowcaps on the floor and hanging from the roof, with a pool and a forager’s camp. A tunnel climbs from the cavern to the surface.\n' +
    'Glowcaps and lamp stones give light like torches. Mine a glowcap to carry it home.'],
  ['Wild places',
    'Witch huts stand on stilts at the water’s edge in meadows and forests: a bubbling cauldron, herbs hanging to dry, a cat, and a chest of brews.\n' +
    'Hot springs steam in the snow and up in the highlands. Stand or swim in one: it heals you slowly and warms you through.\n' +
    'An island hermit lives on a little island in a big lake, with a pier. They trade rare curios, treasure maps and enchanted tools for Moorcoins.\n' +
    'Sky islands float far above the ground: grass, a tree, a waterfall pouring off the edge and a chest. Below one stands an old pillar with a ladder; climb it, then build the rest of the way up.\n' +
    'Where water pours over a cliff, look behind the waterfall: sometimes a small room is hidden there with a chest.\n' +
    'Wizards’ towers are tall and thin with a pointed purple roof: a spiral stair climbs past a library and a study to the Enchanting Table at the top (see Enchanting).'],
  ['Enchanting',
    'At an Enchanting Table (on top of a wizard’s tower, or make one at a Workbench from a bookshelf, 4 crystal shards and 4 stone brick) press X to enchant.\n' +
    'Pick the upgrade (left and right): Keen (tools mine faster), Sturdy (lasts twice as long), Sharp (swords and axes hit 3 harder) or Warded (armor protects 2 more). Then pick a thing in your bag.\n' +
    'Each upgrade costs 6 Moorcoins and 2 Crystal Shards. A thing takes only one, and its name shows it: a Keen Iron Pick. Enchanted things shimmer and never stack.\n' +
    'Some chests and the island hermit have enchanted tools already.'],
  ['Brews',
    'Brews are drunk like food (hold X), even when you’re full. Mending Brew heals 8 health. Glowsight Brew lets you see in the dark for 3 minutes. Swiftfoot Brew makes you quicker for 2 minutes. Hearthwarm Brew warms you, so you get hungry half as fast, for 5 minutes.\n' +
    'What’s working and for how long shows at the top right.\n' +
    'Brew them at a Cooking Pot, each in a Glass Jar: Mending from 3 berries and a honey jar; Glowsight from a glowgill and 2 glowgel; Swiftfoot from 2 sweetroot and a feather; Hearthwarm from 2 ember blooms and coal. Witches keep chests of them.'],
  ['Castles',
    'Castles stand on hilltops: stone curtain walls with a walk along the top, four corner towers with ladders, a moat of water all round and a gatehouse.\n' +
    'The drawbridge: pull the lever on the far bank of the moat (X) to lower the bridge, and pull it again to raise it. Inside, a lever over the gates opens them and works the bridge too. While any of its levers is on, the bridge stays down.\n' +
    'The keep in the middle has the throne room, the quarters above with a chest, and a roof to look out from. A ladder in its front corner goes down to the dungeon: cells behind bars, and at the end of the corridor a door to the treasure vault with the best chests in the castle.\n' +
    'Some castles are ruined: crumbling, overgrown walls and a rotten bridge already down.\n' +
    'At night monsters gather inside castles, in the courtyard, the towers and the dark dungeon (not in Peaceful). Bring light and a sword.'],
  ['Burned villages',
    'Some villages have burned down: charred walls, ash on the ground and roofs fallen in. Only one survivor is left, waiting by the well.\n' +
    'Use the survivor (X) to talk. They ask you to help rebuild: bring 20 planks (any wood) and 10 stone (rubble, stone or stone brick), and use them again to hand them over.\n' +
    'Each delivery rebuilds one house, with fresh walls, a door, a roof and a bed, and the family who lived there comes home. Keep going until every house stands again; the villagers trade like any others.\n' +
    'Playing together, the host takes the deliveries.'],
  ['Lands and biomes',
    'New worlds have many kinds of land, each with its own trees, plants and colours. The first time you walk into a new kind, its name shows across the screen (Options → Debug info shows the land you\'re in all the time).\n' +
    'Woods: Birch Woods (white Silverbirch), Gloamwood (dark old woods with giant trees, moss and woodcaps), Pine Taiga, Blossom Grove (pink Blossomwood, petals on the grass) and Jungle (huge trees hung with vines, melons and canes).\n' +
    'Open land: Meadow, Flower Meadow, Savanna (tall grass, flat-topped Thornwood), Heather Moor (purple heather and granite tors), Snowy Plains, Ice Spikes and Glacier (packed and blue ice).\n' +
    'Dry land: Dunes (with the odd oasis), Badlands (red sand, banded clay cliffs and flat mesas) and, in the newest worlds, Salt Flats (a white crust of salt, flat as a table).\n' +
    'Fire and stone (the newest worlds): Volcanoes (cones of basalt and ash with lava in the crater), Basalt Coast (cliffs of dark columns by the sea) and the rare Star Crater, where a falling star struck long ago.\n' +
    'Water: rivers wind from the hills to the sea; Swamps (murky water, mud, lily pads), Mangrove Coast, Stony Shore, Warm Reef (coral) and Deep Ocean. Mountain ranges have cliffs, plateaus and lakes in the hills.\n' +
    'Every new wood makes planks (any planks work in recipes), and its leaves drop its sapling. Melons give slices; three woodcaps and planks make Woodcap Stew at a bench; heather and petals make dyes; canes make sticks.\n' +
    'Creating a world, pick its Recipe (see World recipes): Default, Empty (just the land, no places or people), Wild (no villages, more nature), Bustling (more villages, market towns, a city or two, and more places), Islands, Mountains, Compact (many lands in a short walk), or a themed world. Worlds made before lands keep their old land.\n' +
    'Customise (Y on Create New World) makes it your own: drag the sliders (or ▲▼ to pick one, ◀▶ to change it) for land size, variety, sea, mountains, rivers, lakes, caves, trees, grass and flowers, ores, places to find, villages and people, and old ruins, from none to loads, and in the newest worlds kinds of cave, volcanoes and geysers, and wonders of nature; Kinds of land turns each one off, or gives it more or lots, and Places does the same for each kind of place and wonder of nature (off, few, on or more). The world behind the menu changes to match a moment after you stop. Once made, a world keeps its land: Edit World shows it but can\'t change it. (Empty keeps nature\'s wonders but no places; Wild has more of them, and more volcanoes.)'],
  ['World recipes',
    'A recipe is what a new world is made of: its land, which places and wonders are in it and how many, what villages are called and built from, which animals and monsters live there, the rules (your game mode, how long a day lasts, what you start with, keeping your things when you fall), its story, and the colour of the air.\n' +
    'Create New World → Recipe picks one. Besides the lands above there are themed worlds: Frozen Isles (snowy islands, ice caves, geysers), Volcanic Wastes (ash, lava and basalt; no story), Cozy Village Life (busy villages, no monsters, longer days, and you keep your things), Lantern Coast (lighthouses and wrecks, with a short mystery of its own: a dark lighthouse, a wreck, and a choice) and the eras\' worlds (see Eras).\n' +
    'Picking a recipe sets the world\'s mode, story and goal hints too; change them after if you like. Customise changes its land and places, and the Recipe row then says Custom.\n' +
    'Load recipe… opens a recipe file (.cragmoor-recipe.json) someone shared with you; it is kept on this phone and listed after the others. Anything in it the game can\'t use is fixed to fit, and you\'re told. Edit World → Save recipe… saves any world\'s recipe as a file (with its name and seed), to make another world like it on any phone.\n' +
    'Multiplayer → Add Server makes an online server from a recipe. Friends who join a world get its recipe with it.'],
  ['Eras',
    'New worlds build their villages, towns and cities in eras: each has its own buildings, streets, people, shops and things to find. A world\'s recipe says which eras it has; the Default world keeps to the Frontier\'s light timber villages, as Cragmoor always had.\n' +
    'Frontier: thatched timber houses round a well and a bell. Medieval: walled towns round a market square, a castle keep, a cathedral and mills. Norse: turf-roofed longhouses, a mead hall, rune stones and harbours with longships. Roman: straight paved streets, a forum with a statue, column temples, atrium houses, baths, an arena and aqueducts.\n' +
    'Egyptian: mud-brick and sandstone towns by the river, palm groves, obelisks, temples with painted columns, a pyramid and the great Sun Warden statue. Samurai: castle keeps on stone bases, gateways, curved roofs, tea houses, dojos, rice terraces and blossom courtyards. Aztec: lake cities on causeways and canals, stepped temple pyramids with shrines, floating gardens, ball courts and great carved heads.\n' +
    'Dynasty: walled cities with gate towers, curved jade and ink tiled roofs, pagodas, a palace, moon gates, arched bridges over canals and silk and tea shops. Pirates: harbour towns with taverns, a governor\'s house, forts with cannons on the headlands, galleons at anchor you can board (captain\'s cabin, hold, crow\'s nest) and sloops to sail.\n' +
    'Pick worlds with eras in Create New World → Recipe (Roman Frontier, Norse Fjords, Pirate Isles, Jade Dynasty, Sands of the River Kings, Sun Temple Lakes, Blossom Shogunate, Castle Kingdoms, Crossroads of Ages), or mix your own: Customise (Y) → Kinds of place → Towns and eras… sets each era Off, Few, On or More, and how many towns and cities, how big (up to Huge and Colossal), walls, harbours, detail and whether pirate crews are friendly or hostile. Describe… understands eras too ("a Roman city in the desert").'],
  ['Towns and cities',
    'Towns and cities are bigger than villages: a centre (a square, a forum, a mead hall, a temple plaza) with the era\'s great buildings round it, main streets lined with shops, homes and workshops behind, parks and gardens, lamps along the streets, walls and gates, and docks and ships where they meet the water. They follow the land: levelled foundations and terraces on slopes, bridges over rivers, causeways over lakes, and the look of the land they stand in (sandstone in the desert, snow on the roofs in the cold).\n' +
    'Every shop has a keeper who trades by their trade: bakers, potters, weavers, jewellers, armourers, shipwrights, spice and silk merchants and more, each with its own goods. Homes are furnished for who lives there; old buildings are mossy and patched, and some villages lie ruined or burned.\n' +
    'Pirate ports have crews at their ships and forts: friendly sailors to trade with, or, in a world whose recipe makes them hostile, corsairs who guard them (they\'re monsters: not in Peaceful). Sloops at the docks sail faster than a rowing boat, and the wind fills their sail.\n' +
    'Stories can send you to an era\'s places: a forum, a mead hall, a pagoda, a pirate ship.'],
  ['Describe a world',
    'Create New World → Describe… makes a world from your own words. Say what you\'d like: the land, the places, the people, the mood, and a story if you want one ("Frozen islands with fishing villages and a ghost story", "A cozy farming valley with no monsters"). Tap an example to start from it. Tick With a story, or ask for a story, quest or mystery in your words, and it writes one too: people with names, places to go, things to bring, notes to read, and a choice with an ending for each side.\n' +
    'The game helper\'s model writes it on your phone, offline, in a minute or two; you see it working, and Cancel (B) stops it. It needs a phone that can run the helper with its model downloaded (Settings → Game helper, about 0.9 GB, once). Until then, or on a phone that can\'t, Describe… picks the ready-made world closest to your words (◀▶ for another).\n' +
    'Then you see what it made: its name and first words, its land, places, life and story, and anything that was fixed to fit. Create starts it; Tweak… opens Customise to change its land and places; Try again writes another from the same words; Save… keeps it as a recipe file to share; Create online server puts it online for friends. A world you make is kept on this phone with the other recipes, so Create New World → Recipe can make it again.'],
  ['Making a world by chat',
    'The helper chat can make worlds too. On the title screen, Create New World → Chat… (or START → Ask, then the Make a world tab) opens it nearly as big as the phone, since you\'re not playing yet. Say what you\'d like in your own words; if it\'s very short the helper asks one quick question (or say Just make it). It writes the world and shows a card: its name and first words, its lands, places, big builds, life, weather and story.\n' +
    'Make world creates it and starts playing. Change something lets you say what to change ("more snow", "a bigger castle", "no monsters", "call it Ashenmere") and shows the new card; ask for as many changes as you like. Cancel makes nothing. Send becomes Stop while it writes.\n' +
    'Without the helper\'s model (not downloaded yet, or a phone that can\'t run it) you get the ready-made world closest to your words, and changes in plain words still work. The Ask tab beside it answers questions about the game, in the same chat.\n' +
    'The chat has three sizes: maximized (nearly the whole screen, ⤢), normal (the game screen, ⤡) and collapsed into a corner (▾; the game keeps going, drag it or ⇄ to move it). It opens the way you last left it: one size for the menus and one for playing, so a chat you maximized on the title doesn\'t cover the controller mid-game. With a controller: ◀▶ picks a tab or button, A presses it, Y types, X collapses, B closes.'],
  ['Giant builds',
    'New worlds can have really big builds, if their recipe asks for them: citadels (rings of walls and towers round a towering keep), stepped pyramids with a treasure chamber, columned temples on a podium, colossal statues holding up a lantern, great walls that follow the hills, arched bridges over valleys and straits, huge ships at anchor, and ruined arenas. Each has a name on the map and chests inside.\n' +
    'They come in three sizes: Large, Huge and Colossal (a colossal citadel is over 140 blocks across and its keep nearly reaches the clouds). They stand on levelled ground with terraces sloping back to the land, away from towns and from where you start.\n' +
    'Ask for them in your words ("a giant castle", "colossal statues along the river", "an enormous city") with Describe… or the chat, or set them in Customise (Y) → Kinds of land → Places → Towns and eras… → Giant builds…: how many, how big, and each kind Off, On, More or Lots. Town size there goes up to Huge and Colossal, for sprawling cities with more streets, shops and a second ring of roads.'],
  ['Wonders of nature',
    'The newest worlds have wonders to find out in the land. The Book\'s Wonders page lists them, ticked off as you find them.\n' +
    'Volcanoes: a cone of basalt and ash with a lake of lava in the crater, obsidian round its rim and now and then a lava flow down the side. Lava burns badly: don\'t fall in. Obsidian needs an iron pickaxe or better.\n' +
    'Geysers: a mound of pale sinter round a steaming vent that spouts high into the air every minute or so. Stand on the vent when it goes and it throws you up! Vents are steaming cracks with glowing rock far down.\n' +
    'Sinkholes drop straight down into the ground; in warm green lands they are cenotes, with clear water at the bottom and vines hanging in. Natural arches stand in dry and rocky lands, and stone bridges cross rivers.\n' +
    'By the sea: sea stacks and sea arches stand off the coast, and Basalt Coasts are built of dark six-sided columns. Waterfalls pour off mountain cliffs into pools. Glacial boulders lie on the open land, and mossy fallen logs in the woods.\n' +
    'Salt Flats: white salt crust over sand. Star Craters: a ring of star rock round a bowl, and at its heart Skyiron Ore, which glows. Mine it with an iron pickaxe or better: forge skyiron (3 for a pick or an axe, 2 for a sword, 1 for a shovel, with sticks) for the best tools there are, or 1 skyiron and a torch for three bright lanterns. Crystal traders buy it too.'],
  ['Caves of the deep',
    'In the newest worlds the caves come in kinds (Customise land: Kinds of cave).\n' +
    'Lush caves: moss underfoot, hanging roots and glowberry vines that light the cave. Break a vine for Glow Berries: good to eat.\n' +
    'Dripstone caves: stalactites hang from the roof and stalagmites point up from the floor. Falling onto a stalagmite hurts a lot. Four stalagmites make a dripstone block.\n' +
    'Crystal caverns, low down: geode walls with crystal and glowing crystal buds that give shards.\n' +
    'Lava tubes: long round tunnels lined with basalt, left by old lava. Underground lakes lie deep under the land, and pools of lava wait at the very bottom of the world.\n' +
    'Wild creatures: frogs in swamps and mangroves (and fireflies there at night), foxes in the taiga (shy: they keep their distance), crag goats on the peaks and glaciers, sea turtles on the beaches and reefs, parrots in the jungle, and bright little Reef Darters swimming over the reefs.'],
  ['Deep realms',
    'Worlds made with this version have deep realms: towns of the deep folk in huge caverns far under ground. Homes are cut into the cavern walls, up to three levels high, with lit ledges and railings along each level, stairs and ladders between them and rope bridges across the middle. Tunnels lead out to smaller caverns: farms of glowroot and mushrooms, mines with rails and carts, and markets of stalls.\n' +
    'Each realm is built round a heart: a Crystal city round giant Heart Crystals, a Forge hold round a pool of lava ringed by forges under a great stone hood, a Mushroom village in a grove of giant toadstools, and a Miners\' town by an underground lake with docks and boats. A Ruined deep city has been empty a long time: dark, cobwebbed and broken, with rich chests and monsters in the dark. Bring torches.\n' +
    'The deep folk are miners, smiths, mushroom farmers, deep traders, guards and more. Talk to them (X) to trade or take a task, like any villager; at night they go home to their wall homes. Some realms are built in an era\'s style by Norse, Medieval, Dynasty or other folk. The deep folk keep night monsters out of their halls and tunnels: in a lived-in realm you\'re safe from them.\n' +
    'Finding one: look for a mine shaft with a headframe beside a village, a gateway cut into a hillside, or a stairwell going down, and climb or walk down. Miners\' towns and forge holds run a mine-cart line up to a platform on the surface. Some realms are hidden, with no way in at all: you find them by digging deep. Found realms go on your map\'s list.\n' +
    'New things down there: Glowroot (eat it, or plant it on watered soil: it glows brighter as it ripens and needs no sun), Spore Loam, Deepstone Bricks (3 stone and a basalt at a bench make 4), Rope Bridge Planks (3 plank slabs and a silk make 6) and Heart Crystal, which breaks into crystal shards.\n' +
    'Make your own: the recipe\'s realms part says how many, how big, how deep, which kinds and who builds them, and how many are hidden; Customise (Y) → Kinds of place → Towns and eras… → Deep realms… sets them on Create New World; The Underhalls recipe is full of them; and Describe… understands ("a dwarven world where everyone lives underground"). Older worlds keep their land as it was: realms only come in worlds made new.'],
  ['Mountains',
    'On high peaks you may find a monastery: a cloister with a chapel, a bell tower and a garden, at the top of a winding stone stair cut round the mountain. On lower peaks a stone watch post stands instead, with a signal fire on its roof. Follow the stair up from its foot.\n' +
    'Ice caves lie under snowy mountains and in the tundra: a hollow lined with ice, snow and glowing crystal, with a tunnel climbing down into it and a chest inside.\n' +
    'On the very tallest peaks there are frozen shrines: ice pillars topped with crystal round an altar, and a chest of rare things on it.\n' +
    'Hill forts sit on the tops of hills: a log palisade with a gate, a lookout tower with a ladder, a campfire and a supply chest.'],
  ['Villagers and trading',
    'Each village house has a villager, and their robe shows their trade: farmer (yellow), smith (charcoal), fisher (blue), shepherd (white), cartographer (purple) and cook (red).\n' +
    'By day they wander the village; at dusk they go home. Ringing the bell (X on it) sends everyone home at once.\n' +
    'Press X on a villager to trade. They buy what they need for Moorcoins (12 grain, 10 coal, 6 fish...) and sell what they make: bread, tools, rods, dyes, maps, rails and minecarts.\n' +
    'Each trade can be made 4 times a day; stock comes back every morning.'],
  ['Villager tasks',
    'Villagers sometimes have a task for you. Talk to one and choose Ask for a task (one a day each, five tasks at a time).\n' +
    'A task is to find a place near them and tell them about it, to bring them 5 of something, or to net a bug for them with the Bug Net.\n' +
    'Your tasks are on the Book tab’s Quests page, with where to look. When one is ready, talk to the villager again and choose Hand in.\n' +
    'They pay in Moorcoins and a curio or a piece of furniture. Finish five for Helping Hand. Playing together, everyone has their own tasks.'],
  ['Rails and minecarts',
    'Rails (6 iron and a stick at a Forge make 16) join up by themselves: lay them in a line, and turn a corner by laying them round it. They can step up or down one block.\n' +
    'Put a Minecart (5 iron at a Forge) on a rail with X, then press X on it to get in. Push the stick forward to roll the way you are looking along the track; pull back to slow down and go the other way.\n' +
    'A cart turns at corners and stops where the rails end. X gets you out. Old mines are full of rails, and their chests often hold more.'],
  ['Treasure maps',
    'Treasure maps turn up in chests (shipwrecks have the most) and cartographers sell them.\n' +
    'Hold one to see a scrap of map with a red X, how far it is and which way. The big map marks it too.\n' +
    'The treasure is a chest buried three blocks down under the X. Dig straight down when the map says “Dig here!”: it is full of Moorcoins, sunstone and sometimes the best tools.'],
  ['The Moor Chronicle',
    'A new world tells a story, the Moor Chronicle, unless you picked Story: None when you made it. You begin with a letter from Old Wren, who lives in a cottage on a hill a little way from where you start: go and see her. In an older world, the story begins when you find her cottage and talk to her.\n' +
    'The story leads you across the land: to a lighthouse on the coast, a library, a mountain monastery, a wizard\'s tower, the frozen shrine on the tallest peak and deep under the ground. Nothing points the way but the people you meet, the books you read and the map you carry.\n' +
    'Edit World turns the story off (or back on) for a world. Playing together, the story belongs to the world and everyone in it shares it.'],
  ['Wayfarer\'s Journal',
    'Old Wren gives you the Wayfarer\'s Journal. Hold it and use it (X) to read it. Now says what you mean to do next, in your own words; Known is what you\'ve learned so far; Lore lists the history in order, with gaps for the books you haven\'t found; Choices records the big decisions and who made them.\n' +
    'L / R or tapping a tab turns between them, up and down scroll, and B or the ✕ closes it. When someone else moves the story on, your journal gets a new page too.'],
  ['Chronicle Map',
    'Wren also gives you the Chronicle Map. It works like a map (hold it for the small map, X for the big one), and places you learn of are inked on it in red: a mark where each is, or, further away, a mark at the edge of the map pointing its way with how far it is. Inked places are on its Places list (Y) too.\n' +
    'A librarian will ink a place on it for 3 Moorcoins: the next place the story needs, or somewhere notable nobody has found yet.'],
  ['Books and libraries',
    'Books turn up on library shelves, in chests and for sale from librarians. Hold a book and use it (X) to read it: ◀▶, L / R or a tap on either side turns the page, B closes it. Books never stack, so each keeps its own title.\n' +
    'Some villages have a library, with a librarian, and every wizard\'s tower has shelves. Far from where you begin, a Great Library stands in ruins under a broken dome: reading rooms, a map room, and the rarest books. Use a shelf in a library to take its book: each shelf has one, and once it\'s taken it\'s gone for everyone.\n' +
    'Read 20 different books for the Bookworm award.'],
  ['Signs and memorial stones',
    'Signposts stand beside the roads between villages: use one to read where the road leads and how far. Memorial stones stand at old places (lighthouses, burned villages, the frozen shrine) and say what happened there.\n' +
    'Make your own signs at a Workbench (3 planks and a stick): place one and, where your phone can type, write a few words on it. Use it again to read it or write something new.'],
  ['Story choices',
    'Now and then the story asks you to choose, like who to give the heart-shard to: the wizards, or the monks. Before it counts you\'re asked "Are you sure? This changes the story", because it does: for everyone in the world, and the story goes a different way from there. Your journal\'s Choices page records who chose what.'],
  ['The road to Emberhold',
    'Later in the Moor Chronicle the story leads far from home: Emberhold, the Ashen Regent\'s fortress, stands 1,500 to 2,500 blocks from where you begin, a long road with plenty to find on the way. Your journal says what to do next; Old Wren, the books and the people you meet say where. The Chronicle Map inks Emberhold once you\'re heading for the camp outside its walls.\n' +
    'Take food, torches, a good weapon and armor, and a bedroll to set down at the camp.'],
  ['Allies',
    'You can\'t take a fortress alone. Marshal Hollin, at the camp outside Emberhold, counts how many will march with you: a few from the start, and more for every house you help rebuild in a burned village and every task you finish for villagers. What you decide about the deserters counts too. When there are enough, tell her.\n' +
    'Allies wear blue and green. They follow the nearest player, fight the Regent\'s soldiers, and can fall; your blows and arrows never hurt them.'],
  ['The siege of Emberhold',
    'Ring the war bell at the camp (use it, X) and your allies march out around you. The Regent\'s guards (ash grey and ember red) hold the wards, and archers stand on the towers: keep moving. A beaten guard sometimes kneels and gives up.\n' +
    'The great gate is shut with planks: a lever in the gatehouse or one on the wall walk beside it raises it, or lead your allies to it and they break it down (you can break it too). The Ashen Regent waits in the keep, behind the great hall.\n' +
    'If everyone near the fortress falls, or leaves, the siege is lost for now: the fighters go home, you wake at the camp, and you can ring the bell again when you\'re ready. A siege left half way when the game closes starts again from the bell.\n' +
    'The Regent\'s soldiers fight Peaceful players too once the siege is on, but gently, like anything you\'ve provoked. Playing together, the host runs the siege and everyone fights.'],
  ['Endings',
    'At the end of the Moor Chronicle you make one last choice, in the keep of Emberhold. What you can choose depends on what you chose before: who you gave the heart-shard to, and what you did about the deserters. There are three endings.\n' +
    'Each ending changes the world a little, for good, and has its own books to read afterwards. The world carries on after the story: keep playing.'],
  ['Map and compass',
    'A Compass (4 copper and a coal at a Workbench) shows which way you face, and its red needle points home: to your bedroll, or where you began. It tells you how far, too.\n' +
    'A Map (2 hide, a coal and a compass at a Workbench) shows the land around you in the corner while you hold it.\n' +
    'Press X with the map to open the big map: you are the white arrow, home is gold, friends are blue. A zooms out; B or a tap outside closes it.\n' +
    'Sunken vaults you have passed near are marked in orange, and turn grey once their Cragmaw is beaten. Places you have found are coloured dots.\n' +
    'Press Y on the big map for your Places: everywhere you have found, nearest first, with how far and which way.'],
  ['Levers and plates',
    'Levers, buttons and pressure plates open every door and fence gate within 2 blocks of them.\n' +
    'A Lever (a stick and rubble) flips on and off with X, and the doors stay open until you flip it back.\n' +
    'A Button (made from planks) opens them for a moment, then they shut by themselves.\n' +
    'A Pressure Plate (2 planks) opens them while someone stands on it: you, a friend or an animal. Put one on each side of a door and it opens as you walk through.\n' +
    'Levers and buttons go on floors or walls; plates go on the floor.'],
  ['Bees and cooking',
    'Wild beehives hang under the leaves of trees, most of all in meadows. Bees fly about near them by day and fill them with honey when flowers grow close by.\n' +
    'When a hive is full, use it with a Glass Jar (3 glass make 3 jars) for a Honey Jar, or with shears for 3 Honeycomb. The bees get angry and sting, unless a torch or lantern burns near the hive.\n' +
    'Honeycomb and 6 planks at a Workbench make a hive of your own: put it by your flowers and bees will come.\n' +
    'A Cooking Pot (3 iron, 2 copper at a Forge) cooks big meals: Honey Cake (3 grain, honey, an egg), Fish Stew (a fish, sweetroot, grain), Harvest Stew (2 sweetroot, 2 berries, grain) and Glazed Roast (roast meat and honey). Stand near it and open Craft.'],
  ['Weather',
    'The sky changes on its own: sunny, partly cloudy or grey and overcast, with drizzle, rain and thunderstorms, morning mist in the valleys and sea fog on the coasts.\n' +
    'Each land has its own climate. Deserts and badlands stay dry, with sandstorms that turn the air tan and hide the view. Jungles get heavy downpours. Glaciers and snowy lands get flurries, snow and blizzards, and in the cold it snows instead of raining.\n' +
    'Hail and sleet fall now and then. Hail stings a little out in the open, but never takes you below a few hearts: stand under a roof.\n' +
    'The wind blows from calm to a gale. Leaves, grass and flowers sway, rain and snow slant, and it pushes boats and arrows a little.\n' +
    'Crops grow faster in the rain, and fish bite sooner. Thunderstorms bring lightning that can start fires, and monsters like the gloom. When the sun comes out after rain, look for a rainbow.\n' +
    'When it snows in the cold, a thin layer of snow settles on the ground, and still ponds freeze over from their edges. Both melt when it warms up.\n' +
    'Options -> Weather effects (Full, Light or Off) draws less rain, snow and fog on slow phones; the weather itself stays the same. In Creative, Options -> Weather picks it.\n' +
    'A world\'s recipe can make any weather more or less common, set its wind and give it or one kind of land a climate (dry, wet, cold, stormy or calm).'],
  ['Seasons',
    'The year turns through four seasons, from the fresh green of the new year through summer, autumn and winter, a week of days each (the 28-day year). The time line shows the day and season, and a message tells you when it changes.\n' +
    'Early in the year the leaves are fresh and the flowers bright. In autumn the leaves of oak, birch, cherry and other broadleaf trees turn red, orange and gold, and fall around you. In winter those trees go bare; pines, spruce and other evergreens stay green.\n' +
    'In winter the temperate lands get snow on the ground and frozen ponds, which melt again as the year warms. Cold lands stay snowy all year, and deserts and jungles have no seasons at all.\n' +
    'Crops grow fastest in summer, a little slower before and after it, and slowly in winter. A greenhouse of light and water still helps.\n' +
    'The weather follows the season too: more rain in the wet seasons, storms in summer and snow in winter.\n' +
    'A world\'s recipe can turn seasons off, make them longer or shorter, keep one season forever ("always winter") or pick the season a new world starts in.'],
  ['Dying and your things',
    'In Survival, if you fall, everything in your bag and your armor drops where you fell. Go back for it: walk over your things to pick them up. They wait there, even if you leave the world.\n' +
    'In Peaceful and Creative you keep everything.\n' +
    'Whatever you mine, and what animals and monsters drop, pops out as a little block or item: walk close and it comes to you.'],
  ['Decorating your home',
    'Make your home cozy with furniture, crafted at a Workbench: chairs, tables, stools, a sofa, a garden bench, a cupboard, a bookshelf, wall shelves, lamps and paper lanterns, rugs, curtains, a wall clock, flower boxes, vases and potted plants. Some small things (pots, vases, rugs, curtains) you can make by hand.\n' +
    'Furniture turns to face you as you put it down, so stand where you want its front to look. Wall pieces (paintings, item frames, shelves, curtains, the clock) go on the side of a block. Lamps and paper lanterns light a room like torches, and rugs lie flat to walk on.\n' +
    'Sit down: use (X) a chair, sofa, stool or bench. Move the stick or jump (A) to stand up again.\n' +
    'Paintings: hang a painting (sticks, wool and a dye) on a wall and use it to change the picture. There are twenty, from the moor at sunset to a ginger cat.\n' +
    'Show things off: put an item frame on a wall, or a display stand or pedestal on the floor, hold anything and use it (X) to put one on show. Use it again to take it back. Breaking it drops what was on show.\n' +
    'In villages, the Decorator sells furniture for Moorcoins, different pieces every day, and the cook usually has one piece too. Village chests sometimes hold a painting or furniture.'],
  ['Bugs and the bug net',
    'Make a Bug Net by hand from 3 sticks and 3 silk (or 3 sticks and a wool). Hold it, look at a bug and press X to swing: if it is within reach, it’s in the net. Sprinting scares bugs away, so walk up slowly.\n' +
    'There are twelve kinds. Butterflies flutter near flowers by day (the Frost Skipper in snowy lands), Lantern Beetles glow over the grass at night and the rare Ghostwick by water, Barkback Beetles cling to tree trunks by day and the rare Mossjaw Stag to pines at dusk, Reedrunner dragonflies dart over water and the rare Copper Darter at dusk. Rain Moths only come out in the rain, the Dawn Sylph only at dawn, and the Dune Scarab lives on desert sand.\n' +
    'Only a few bugs are about at a time, near you. A bug you net goes in your bag and your collection book.'],
  ['Beachcombing',
    'Every morning a few shells wash up on beaches near you: walk along the sand by the water and pick them up by walking over them. There are seven kinds; the Starpetal and the Pearl Moonshell are rare.\n' +
    'Now and then a message in a bottle washes up too. Hold it and press X to open it: a note, some Moorcoins, sometimes a treasure map, and once in a while a rare curio.'],
  ['Fossils',
    'Each day a few patches of cracked earth appear in the ground near you, on grass, sand or snow. Dig one up (a shovel is quickest) to find an unknown fossil.\n' +
    'Take it to a museum\'s curator, or a village cartographer, and ask them to identify it for 1 Moorcoin. It turns out to be one of ten fossils, from a Moor-lizard Skull to a Great Strider Egg. New kinds come up more often.'],
  ['Collection book',
    'The Book tab in your bag keeps track of everything you collect, in sets: Fish, Bugs, Shells, Fossils and Flowers, and two of places you\'ve been: Lands (every kind of land you\'ve walked into) and Wonders (wonders of nature and kinds of cave). An entry shows its picture once you have found one, and ? until then. Pick an entry for a hint about where to find it. A gold mark means you gave one to a museum.\n' +
    'Finish a set for a special piece of furniture: a Fish Tank, a Bug Terrarium, a Shell Lamp, a Moor-lizard Skeleton, a Bloom Fountain, a Wayfarer\'s Cairn (Lands) or a Geode Lamp (Wonders), and the Collector\'s Cup for finishing them all. Place them like any furniture.\n' +
    'Your book is yours: playing in someone else\'s world, it comes with you.'],
  ['Museums',
    'Museums are stone halls in the grasslands and forests, with a glass case for every entry in the collection book. A cartographer can tell you the way to the nearest one.\n' +
    'To give something, hold it and use (X) any case: it goes into its own case and stays on show for good, for everyone to see. Or talk to the curator, who lives there: Give everything new hands over everything you carry that the museum hasn\'t got yet. The curator also identifies fossils and sells bug nets.'],
  ['Daily life',
    'Fruit trees: use an ash tree\'s trunk (X) with an empty hand to shake it. Crabapples, Moorcoins, a sapling or even a beetle may fall. Each tree only once a day. Pines may drop sticks, a honeycomb or a sapling.\n' +
    'Villagers get to know you: talk to them on different days and, once you are friends, they sometimes have a gift for you. Every villager has a birthday on one day of the 28-day year (the trade screen says which). Talk to them on it for a Honey Cake and some coins.\n' +
    'Some days a travelling seller turns up near you, by day only, with rare curios (a Brass Globe, a Ship in a Bottle, a Music Box, a Star Lantern) and furniture you won\'t find in villages that day.'],
  ['Home rating',
    'Once a week, on a morning near your home, your home is rated from one to five stars. A village decorator will rate it any time too (Rate my home). It looks at everything within 8 blocks of your bed (or where you began): pieces of furniture and how many kinds, paintings, things on show, curios, lamps and torches, rugs and carpets, and a bed.\n' +
    'Three stars and up earn Moorcoins once a week, and five stars a rare curio too. The rating says what to try next.'],
  ['Building and light',
    'Hold a block and press X to place it against what you look at; hold X to keep placing. Doors, ladders, fences, glass and torches all place the same way.\n' +
    'Light spreads from the sky and from torches, glowgel and lanterns. Monsters only appear in the dark, so light up your home and your mines.\n' +
    'Chests (8 planks) store things: tap one with X. Drag items between slots; dropping one on another swaps them.'],
  ['Fire',
    'Fire burns on wood (logs, planks, fences, doors, ladders, the workbench), leaves, wool, carpets and beds, hay and thatch, furniture and paintings, and grass, flowers, vines and crops. Stone, brick, glass, metal, sand, dirt, ice and water never burn, and neither do chests and barrels, so what you keep in them is safe.\n' +
    'Fire spreads to anything that burns beside it, upward fastest, and burns it away, leaving charred wood or nothing. A wooden house can burn down and set the next one alight; a stone wall or a gap stops it. Fire on its own, with nothing to burn, soon goes out.\n' +
    'To light one: flint and steel (a flint and an iron ingot; it wears out) or a fire charge (flint and coal make two; one fire each): hold it and press X on a block. Gravel sometimes gives flint when you dig it. Lightning in a thunderstorm can set trees and grass alight (never what people built, though a fire can spread there), and lava can light what burns beside it. An arrow shot through fire or lava burns, and lights what it hits.\n' +
    'To put one out: hit it (hold B), let water flow onto it, or wait for rain: rain puts out fires under open sky, not under a roof.\n' +
    'Standing in fire or lava sets you alight: it hurts for a few seconds after, and the edge of the screen flickers orange. Jump into water to put yourself out; rain helps too. Creatures burn as well.\n' +
    'Options → Fire spreads (the host\'s, for each world): turn it off and fire still burns where you light it, but never spreads or burns anything away. A world recipe can turn it off too (rules.fireSpread), as Cozy Village Life does.'],
  ['Modes and worlds',
    'Survival: health, hunger and monsters. Peaceful: no monsters and no hunger, for building and farming. Creative: every item, flying, no harm, and you can set the time of day.\n' +
    'Your mode is your own: change it in Options → Your mode. Playing together, each player picks theirs, so one friend can play Peaceful while another plays Survival. Night monsters leave a Peaceful player alone and only come out near Survival players (when everyone is Peaceful there are none at all). Wolves, guards, bees and other creatures still fight back if you provoke them, but they only nibble a Peaceful player: a quarter of the harm, and one hit never takes your last heart. The Cragmaw wakes only for a Survival player, then fights everyone in its hall, gently with Peaceful ones. When you join a world you keep the mode you last played there (a toast says which). Creative in someone else\'s world only if its owner allows it: Edit World → Creative for guests, or Options while hosting.\n' +
    'Every world stays on this phone. The main menu has Singleplayer, Multiplayer, Options and Guide. Singleplayer opens Select World: your own worlds, newest first and already picked, each with its mode, day and when you last played it. Play Selected World (A) goes in; Create New World (Y) picks a name, game mode, seed and goal hints; Edit (X) renames a world, changes its mode or goal hints, or hosts it for nearby phones; Delete asks before it removes one. Tap a world to pick it and tap it again to play. The Continue line under the main buttons opens your newest world too.\n' +
    'Goal hints show your next goal at the top of the screen. They are off unless you turn them on, for each world: when you create it, in Edit World, or in Options while you play.\n' +
    'While playing, the Main menu button beside Options (or X there) saves and takes you there. Menu → New game opens Create New World.\n' +
    'Game updates keep your worlds: an old world is brought up to date when you open it. If one can\'t be opened yet, it says it needs an update and is kept safe, untouched; open it again after the next update.'],
  ['Looks',
    'Options → Textures picks how blocks look. Classic: the original pixels. Detailed: finer, sharper textures in the same colours. Relief: the classic pixels, each one a little raised or sunk, so sunlight and torchlight pick out their edges, with Shaders on or off.\n' +
    'Shaders turns on the richer light, sky and water; Shadows and View distance trade looks for speed on older phones. ' +
    'Distant land (Off, Near, Far or Very far: about half a kilometre, one or two) draws the land beyond the view distance simply, so mountains, seas and forests show on the horizon; turn it down or off if a phone runs slow.'],
  ['Playing together',
    'Up to four phones can share a world. On the main menu one phone picks Multiplayer → Host Nearby and a world (or Edit World → Host for nearby phones), and shows a code; the others pick Multiplayer → Direct Connect → A nearby phone and scan it. The phones talk directly, so be on the same Wi-Fi or a hotspot. While you play together, the menu has a Players tab: who is here, invite another phone, or leave. When everyone has left, the host just plays on.\n' +
    'Worlds you joined are listed in Multiplayer, not Singleplayer, with who hosts them. To play one together again, the host hosts it again and you pick it and Join, then scan their code; Play my copy alone opens your copy without them.\n' +
    'Each phone keeps a copy of a shared world and can play it alone. When you meet again, the changes are merged; where you both changed the same block, the host\'s version wins.'],
  ['Online servers',
    'An online server keeps a world running on the internet all the time, so nobody\'s phone has to host and friends can play anywhere, any time. Open it from the main menu: Multiplayer lists the servers you made or joined, with whether each is online and how many are playing.\n' +
    'Add Server makes a server: name it, and it shows a QR code and the server id. Others choose Direct Connect → An online server and scan the code, or type or paste the id (Copy it and send it in a message). To rejoin, pick a server in the list and Join. Delete takes one off your list (the server stays on); Refresh checks them again.\n' +
    'There is no password: the server id is the key, so share it only with people you want there. Your character name is shown over your player; change it in the arcade\'s Settings → Account.\n' +
    'The world lives on the server and keeps time and growing crops while you\'re away; your phone also keeps a copy to play alone, like a shared world. Online play needs the internet; everything else works offline.'],
  ['Photo mode',
    'Pause (START) → Photo mode hides the HUD and your hand and gives you a free camera. Drag on the picture or use the look pad to aim. The camera orbits round you (the stick moves round and nearer or further) or flies (the stick moves, ZL / ZR go down and up), staying near you.\n' +
    'Along the bottom: tap a setting\'s name (or L / R) to pick Camera, Time, Weather, Zoom, Filter, Vignette, Depth haze or You, and ◀ ▶ (or X / Y) to change it. Time and Weather only change the picture: the world\'s own clock and weather carry on and are back when you leave. You can be hidden, standing, waving, cheering or sitting.\n' +
    'Tap the round shutter (or A) to take the picture; Hide (or SELECT) clears the bar for a look, and a tap brings it back. ✕ or B leaves.'],
  ['Photo album',
    'Pause (START) → Photo album shows your pictures one at a time, with the world each was taken in. L / R (or ◀ ▶) go through them. Save to phone (X) shares the picture or saves it to the phone; Delete (Y, twice) removes it.\n' +
    'The album keeps up to 60 photos on this phone (the space they take is shown at the top); delete some to make room. Photos are kept with the arcade\'s backup.'],
  ['Sharing worlds',
    'To give a friend your world, open Singleplayer, pick it, Edit → Share…. Share as a file… saves one file with everything you built; send it any way you like. Your things: Keep them sends your bag and where you stand, Fresh start sends the world with a new player\'s bag at the start.\n' +
    'World code… shows a short code and a QR code: the world\'s recipe and seed, but not your builds, so your friend gets the same land and places fresh.\n' +
    'To open one: Singleplayer → Import… (or Create New World → Import…) → From a file… or From a world code… (type it, paste it or scan the QR code). It becomes a new world called "… (shared)"; your own worlds are never touched, and a file from a newer version asks you to update first.'],
];

// Wrap a topic's text to lines that fit `width` (measured with the canvas).
export function wrapGuide(ctx, body, width) {
  const lines = [];
  for (const para of body.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > width && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line, '');
  }
  return lines;
}
