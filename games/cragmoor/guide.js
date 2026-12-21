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
    'E: your bag. C: crafting. M: the map (one in your hotbar). T or Enter: Ask. Tab: players, playing together. ' +
    'F1: hide the HUD. F3: debug info. F11: full screen.\n' +
    'In the bag: click to take and put, drag to move, right click to take half or put one, shift-click to move a stack ' +
    'between the bag and the hotbar (or a chest), or to wear armor. Hover over a slot to see what it is.\n' +
    'Change any key, the mouse speed or Invert mouse in the pause menu → Controls. Options → Resolution makes a big window faster.'],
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
  ['Horses and boats',
    'Feed a horse crabapples until it likes you, then put a Saddle on it (made at a Workbench from hide and iron). Tap it with X to ride; steer with the stick, A jumps, X gets off.\n' +
    'A Boat (5 planks at a Workbench) goes on water with X. Get in with X; hit a boat to pick it back up.'],
  ['Fishing',
    'Make a Fishing Rod from 3 sticks and 2 silk. Hold it and press X facing water to cast. Wait for the float to bob under ("A bite!"), then press X quickly to reel in.\n' +
    'Different places hold different fish: silverfin everywhere, mudcat in lakes and shallows, moor trout in deep water and by the hills, ' +
    'frostperch in the cold, and glowgills only at night. Deep water and boats turn up more sunken treasure.\n' +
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
  ['Map and compass',
    'A Compass (4 copper and a coal at a Workbench) shows which way you face, and its red needle points home: to your bedroll, or where you began. It tells you how far, too.\n' +
    'A Map (2 hide, a coal and a compass at a Workbench) shows the land around you in the corner while you hold it.\n' +
    'Press X with the map to open the big map: you are the white arrow, home is gold, friends are blue. A zooms out; B or a tap outside closes it.\n' +
    'Sunken vaults you have passed near are marked in orange, and turn grey once their Cragmaw is beaten.'],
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
    'Now and then the sky clouds over and it rains for a few minutes. Crops grow faster in the rain, and fish bite sooner.\n' +
    'Sometimes it is a thunderstorm instead: dark skies, lightning and thunder. Monsters like the gloom, so stay near shelter.\n' +
    'In the Tundra and high up in the mountains it snows instead of raining.\n' +
    'A roof keeps the rain off. In Creative, Options -> Weather sets it.'],
  ['Dying and your things',
    'In Survival, if you fall, everything in your bag and your armor drops where you fell. Go back for it: walk over your things to pick them up. They wait there, even if you leave the world.\n' +
    'In Peaceful and Creative you keep everything.\n' +
    'Whatever you mine, and what animals and monsters drop, pops out as a little block or item: walk close and it comes to you.'],
  ['Building and light',
    'Hold a block and press X to place it against what you look at; hold X to keep placing. Doors, ladders, fences, glass and torches all place the same way.\n' +
    'Light spreads from the sky and from torches, glowgel and lanterns. Monsters only appear in the dark, so light up your home and your mines.\n' +
    'Chests (8 planks) store things: tap one with X. Drag items between slots; dropping one on another swaps them.'],
  ['Modes and worlds',
    'Survival: health, hunger and monsters. Peaceful: no monsters and no hunger, for building and farming. Creative: every item, flying, no harm, and you can set the time of day.\n' +
    'Cragmoor opens on its main menu. Continue goes back to the world you played last. Singleplayer lists every world on this phone, newest first, with its mode, day and when you last played it: play one, create a new one (pick its name, mode and seed), edit one (rename it, change its mode) or delete one (it asks first).\n' +
    'While playing, Options → Main menu (or X there) saves and goes back to the menu. Your own mode (Survival or Peaceful) is picked in Options and stays yours in every world and on every phone of yours.\n' +
    'Playing together, each player has their own mode: night monsters ignore a Peaceful player unless that player hits them, and come out only near Survival players (with everyone Peaceful there are none). Other creatures, like wolves, bees or the Cragmaw, only nibble a Peaceful player. When you join a game you choose to start next to a player already there, or where you left off.\n' +
    'Game updates keep your worlds: an old world is brought up to date when you open it. A world that can\'t be opened yet (made by a newer Cragmoor, or needing an update) stays in the list marked "kept safe", untouched; open it again after the next update.'],
  ['Looks',
    'Options → Textures picks how blocks look. Classic: the original pixels. Detailed: finer, sharper textures in the same colours. Relief: the classic pixels, each one a little raised or sunk, so sunlight and torchlight pick out their edges, with Shaders on or off.\n' +
    'Graphics keeps the game smooth: Auto (the start) uses the best look your phone can draw at full speed, and steps down by itself only when frames are being missed. Low, Medium, High or Ultra fix it instead; your own options below are kept and used again at the higher levels.\n' +
    'Shaders turns on the richer light, sky and water: torches, magma and glowgel light rooms in their own colours, light dances under clear water, the ground shines after rain, grass and flowers grow on the turf near you and bend in a storm, the moon goes through its phases, fireflies come out on warm evenings. Shadows and View distance trade looks for speed on older phones: the land is drawn block by block as far as the view reaches, then fades into the distance.'],
  ['Playing together',
    'Up to four phones can share a world. On the main menu, Multiplayer → Host a game: pick a world and your phone shows a code. On the other phone, Multiplayer → Join a game and scan it. The phones talk directly, so be on the same Wi-Fi or a hotspot. While together, the Players tab shows who is here, invites another phone, or ends the game.\n' +
    'Each phone keeps a copy of a shared world and can play it alone. When you meet again, the changes are merged; where you both changed the same block, the host\'s version wins.\n' +
    'Online, friends anywhere can play your world. In your world, pause and pick Share world (or Players → Invite friends): its invite card has a QR code and four words, and your world goes online. Friends pick Multiplayer → Join a friend and scan it (or type the words), or tap Join next to you at the top of the arcade\'s home screen. A shared world is in Select World for everyone in it, with who is playing; picking it plays it online. The first phone in hosts the world; if it leaves or drops out, another player\'s phone carries on with everything built, and with nobody there a friend plays from their own copy. On the invite card the owner decides whether friends can play without them. The chat button sends quick messages.'],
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
