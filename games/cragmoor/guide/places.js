// Guide topics: ruins and the Cragmaw, places to discover, temples, deep and wild places, enchanting, brews, castles, burned villages. Each [title, text] is one topic of the Guide tab (and a section of the
// manual and the Ask helper); `order` places this file's topics among the others (guide/index.js).

export const order = 300;
export const topics = [
  ["Ruins and the Cragmaw",
    "Explore and you will find ruined hamlets: broken cottages with a well and a wild field. Their chests hold food, seeds and tools, and the ripe crops give you seeds.\n" +
    "Deep in caves there are mossy dungeons, dark enough for monsters, with better chests: iron, arrows, glowgel, sometimes a bow or a saddle.\n" +
    "Rarest of all are sunken vaults. Look for a ring of mossy stone with lanterns on the surface, and climb down its ladder shaft to a great brick hall near the bottom of the world.\n" +
    "The Cragmaw guards each vault: huge, slow and hard-hitting, and it leaps and slams the ground, so keep your distance when it jumps. Its chests stay sealed until it falls.\n" +
    "Beat it for its Maw Heart. At a Forge, the heart, 2 sunstone and a stick make the Heartblade, the strongest sword there is."],
  ["Places to discover",
    "The land is full of places to find. Come near one and its name shows across the screen, and it goes on your map.\n" +
    "Villages: houses round a well and a bell, with fields, animal pens and lamp posts, joined to nearby villages by roads. Desert villages are sandstone with striped awnings; snowy villages have pine houses with snow on the roofs and lanterns by the doors.\n" +
    "Fishing villages stand on the shore: houses on stilts over the water, a boardwalk, piers with lanterns and boats tied up, and mostly fishers living there.\n" +
    "Ruined villages are overgrown and empty: walls fallen in, grass over the paths, cobwebs, but their chests were never emptied and hold better things. Burned villages are charred and covered in ash; see Burned villages.\n" +
    "Abandoned mines: a wooden headframe over a ladder shaft, down to timbered tunnels with rails, cobwebs and storerooms. Bring torches and a sword.\n" +
    "Castles on hilltops, monasteries and watch posts on mountain peaks, hill forts, ice caves and frozen shrines: see Castles and Mountains.\n" +
    "On the shore: fishing docks, red and white lighthouses and shipwrecks. On the land: camps, standing stones, broken watchtowers and giant toadstool groves. Underground: crystal geodes that glow.\n" +
    "Ancient temples, buried cities, mushroom caverns, wizards’ towers, witch huts, hot springs, hermits’ isles, sky islands and hidden falls: see Temples and Deep places and Wild places.\n" +
    "Most places have a chest or a barrel: open it to see what was left behind. Moorcoins are the coins villagers trade in."],
  ["Temples",
    "Ancient temples hide in the forests: mossy stone in three steps, a stair up the outside to a shrine on top. In the deserts stand sandstone pyramids.\n" +
    "Inside, a puzzle guards the vault door, which won’t open by hand. In a forest temple three levers line the wall, a carving over each: a sun means the lever should be on (pulled), a moon means off. Set all three right and the door grinds open; get one wrong and it shuts again.\n" +
    "In a pyramid the lever is hidden: look for the sun carved over the bookshelves along the wall. Move that bookshelf (mine it) and pull the lever in the nook behind.\n" +
    "The vault’s chests are sealed by old magic until the puzzle is solved, so digging in won’t help. They hold the best treasure: coins, sunstone, curios and enchanted tools.\n" +
    "Mind the floor: there’s a pit of water to fall into. A ladder takes you back up."],
  ["Deep places",
    "Buried cities lie deep underground: streets of ruined stone houses, pillars and a plaza with a fountain, lit by their own glowing lamp stones. Look on the surface for a ruined arch of mossy pillars with lamps on top: a spiral stair goes down from it. Caves sometimes break into them too.\n" +
    "The hall of records at the north end of the city holds its richest chests.\n" +
    "Mushroom caverns are huge caves of giant toadstools on mossy ground, lit by glowing glowcaps on the floor and hanging from the roof, with a pool and a forager’s camp. A tunnel climbs from the cavern to the surface.\n" +
    "Glowcaps and lamp stones give light like torches. Mine a glowcap to carry it home."],
  ["Wild places",
    "Witch huts stand on stilts at the water’s edge in meadows and forests: a bubbling cauldron, herbs hanging to dry, a cat, and a chest of brews.\n" +
    "Hot springs steam in the snow and up in the highlands. Stand or swim in one: it heals you slowly and warms you through.\n" +
    "An island hermit lives on a little island in a big lake, with a pier. They trade rare curios, treasure maps and enchanted tools for Moorcoins.\n" +
    "Sky islands float far above the ground: grass, a tree, a waterfall pouring off the edge and a chest. Below one stands an old pillar with a ladder; climb it, then build the rest of the way up.\n" +
    "Where water pours over a cliff, look behind the waterfall: sometimes a small room is hidden there with a chest.\n" +
    "Wizards’ towers are tall and thin with a pointed purple roof: a spiral stair climbs past a library and a study to the Enchanting Table at the top (see Enchanting)."],
  ["Enchanting",
    "At an Enchanting Table (on top of a wizard’s tower, or make one at a Workbench from a bookshelf, 4 crystal shards and 4 stone brick) press X to enchant.\n" +
    "Pick the upgrade (left and right): Keen (tools mine faster), Sturdy (lasts twice as long), Sharp (swords and axes hit 3 harder) or Warded (armor protects 2 more). Then pick a thing in your bag.\n" +
    "Each upgrade costs 6 Moorcoins and 2 Crystal Shards. A thing takes only one, and its name shows it: a Keen Iron Pick. Enchanted things shimmer and never stack.\n" +
    "Some chests and the island hermit have enchanted tools already."],
  ["Brews",
    "Brews are drunk like food (hold X), even when you’re full. Mending Brew heals 8 health. Glowsight Brew lets you see in the dark for 3 minutes. Swiftfoot Brew makes you quicker for 2 minutes. Hearthwarm Brew warms you, so you get hungry half as fast, for 5 minutes.\n" +
    "What’s working and for how long shows at the top right.\n" +
    "Brew them at a Cooking Pot, each in a Glass Jar: Mending from 3 berries and a honey jar; Glowsight from a glowgill and 2 glowgel; Swiftfoot from 2 sweetroot and a feather; Hearthwarm from 2 ember blooms and coal. Witches keep chests of them."],
  ["Castles",
    "Castles stand on hilltops: stone curtain walls with a walk along the top, four corner towers with ladders, a moat of water all round and a gatehouse.\n" +
    "The drawbridge: pull the lever on the far bank of the moat (X) to lower the bridge, and pull it again to raise it. Inside, a lever over the gates opens them and works the bridge too. While any of its levers is on, the bridge stays down.\n" +
    "The keep in the middle has the throne room, the quarters above with a chest, and a roof to look out from. A ladder in its front corner goes down to the dungeon: cells behind bars, and at the end of the corridor a door to the treasure vault with the best chests in the castle.\n" +
    "Some castles are ruined: crumbling, overgrown walls and a rotten bridge already down.\n" +
    "At night monsters gather inside castles, in the courtyard, the towers and the dark dungeon (not in Peaceful). Bring light and a sword."],
  ["Burned villages",
    "Some villages have burned down: charred walls, ash on the ground and roofs fallen in. Only one survivor is left, waiting by the well.\n" +
    "Use the survivor (X) to talk. They ask you to help rebuild: bring 20 planks (any wood) and 10 stone (rubble, stone or stone brick), and use them again to hand them over.\n" +
    "Each delivery rebuilds one house, with fresh walls, a door, a roof and a bed, and the family who lived there comes home. Keep going until every house stands again; the villagers trade like any others.\n" +
    "Playing together, the host takes the deliveries."],
];
