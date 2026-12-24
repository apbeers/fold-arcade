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
    'On a computer the world fills the window. Click it to look around with the mouse; P or Esc lets the mouse go and pauses (after P your browser doesn\'t show its notice about the mouse again).\n' +
    'W A S D: walk. Space: jump (twice in Creative to fly). Shift: sneak (slow, and you stop at edges; flying: down). ' +
    'Ctrl, or tap W twice: sprint.\n' +
    'Left click (hold): mine or attack. Right click (hold): use, place, eat. Middle click: pick the block you look at. ' +
    'Mouse wheel or 1 to 9: what you hold. Q: drop one (Ctrl+Q: the stack).\n' +
    'E: your bag. C: crafting. M: the map (one in your hotbar). T or Enter: this Guide. H: "I\'m here". /: ask a question. Tab: players, playing together. ' +
    'F1: hide the HUD. F3: debug info. F11: full screen.\n' +
    'In the bag: click to take and put, drag to move, right click to take half or put one, shift-click to move a stack ' +
    'between the bag and the hotbar (or a chest), or to wear armor. Hover over a slot to see what it is. To drop: drag it out, or Q.\n' +
    'Change any key, the mouse speed or Invert mouse in the pause menu → Controls. Graphics → Resolution there makes a big window faster.'],
  ['First day',
    'New here, and not sure what to do first? Punch a tree (hold B) to get logs. Open crafting (SELECT) and turn logs into planks, then planks into a Workbench and sticks.\n' +
    'Make a Wooden Pickaxe by hand (3 planks and 2 sticks): with it you can mine stone, which gives rubble. Place the Workbench (X) and stand near it to make stone tools, which are better.\n' +
    'Before dark, make torches (stick + coal) and a shelter: monsters come out at night and in dark caves.\n' +
    'A Bedroll (3 planks and 3 hide or silk, at a Workbench) sets where you come back if you fall, and sleeping in it skips the night.'],
  ['Crafting',
    'SELECT opens the recipe list. Recipes you can make now are bright; tap one (or press A) to make it, or hold the Craft button to make many.\n' +
    'Some recipes need a station nearby: the Workbench (4 planks) for tools, chests, beds and boats, and the Forge (8 rubble, made at a Workbench) ' +
    'for smelting ore into ingots, baking bricks, glass and cooking food. Forge recipes also need fuel: coal, sticks, planks or logs.\n' +
    'Tools get better in this order: a wooden pickaxe, a stone pickaxe, a copper pickaxe, an iron pickaxe, then a sunstone pickaxe, and the same for the other tools. Better ones mine faster, last longer and can mine harder ores.\n' +
    'Every pickaxe and axe takes 2 sticks and 3 of one material. By hand: planks for a wooden pickaxe. At a Workbench: rubble for a stone pickaxe. At a Forge: copper ingots for a copper pickaxe, iron ingots for an iron pickaxe, sunstone for a sunstone pickaxe.\n' +
    'Where to find ore: coal ore is in hillsides and caves. Copper ore is lower down, iron ore deeper still, mostly below the level of the sea, and sunstone veins only near the very bottom, by the magma.\n' +
    'Coal ore needs a wooden pickaxe or better, copper ore and iron ore a stone pickaxe, sunstone veins an iron pickaxe. With a weaker one the block breaks and leaves nothing; the game says which it needs when you start.'],
  ['Health and food',
    'Hearts are your health and drumsticks are your hunger. Running, jumping and fighting make you hungry; when you are full, health comes back by itself.\n' +
    'To eat, hold food and keep holding X for a moment: you hear yourself munch, and letting go stops. A quick tap does not eat, so you can plant seeds or lead animals with food in hand. With nothing in reach, holding your thumb on the look pad eats too.\n' +
    'Cooked food fills you more: roast meat, bread, fried eggs, root pie, grilled fish.\n' +
    'Falling far, drowning, magma and cactus hurt. Armor, made from hide, copper ingots, iron ingots or sunstone, takes some of each hit.'],
  ['Farming',
    'Grain (that is wheat) and sweetroot are farmed the same way. Punch grass tufts to get grain seeds and sweetroot. Make a Hoe (2 planks and 2 sticks). Use it (X) on grass or dirt within 4 blocks of water to till it into soil, then plant the seeds on the soil (X). They are ripe in about 2 to 3 minutes.\n' +
    'Crops need water: soil with water within 4 blocks (on its level or one below) turns dark and wet, and only then do crops grow. Dry soil stays pale, and left bare it turns back to dirt.\n' +
    'No water near? Bring some in a Bucket: 3 copper ingots at a Forge (copper is the metal you find most of). Hold it, look at still water and press X to fill it. Dig a hole one block deep beside your soil and press X there to pour the water in. Poured on open ground it runs, and washes crops away; press X where it starts with an empty bucket to take it back.\n' +
    'Running water goes 7 blocks from where it starts, and waters soil all along it: poured into the end of a straight ditch 8 blocks long, it waters 4 blocks on every side of the ditch. Where it drops a level it runs 7 blocks more. It carries dropped things, creatures, boats (in a ditch 2 wide) and you along with it.\n' +
    'Crops grow through stages, faster in the rain. Tap a ripe one to pick it: you get the crop and 1 to 3 seeds, and the soil is left bare to plant again.\n' +
    'Jumping or falling onto tilled soil tramples it back to dirt and knocks off what grows there, and animals do it too, so walk on your farm, don\'t jump.\n' +
    'Saplings (from leaves) grow into trees, and berry bushes regrow. Grass slowly creeps back over bare dirt next to it.\n' +
    'Fences and fence gates keep animals in; X opens and closes a gate.'],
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
    'Two wool make three carpets; three wool and three planks at a Workbench make a bed, in the wool\'s colour. Any bed sets where you wake and lets you sleep.'],
  ['Pets',
    'Wild dogs and cats leave you alone unless you hit them. Feed a dog meat, or a cat meat or eggs, a few times: hearts mean it likes you.\n' +
    'A tame pet follows you around and goes for anything that attacks you.'],
  ['Horses and boats',
    'Feed a horse crabapples until it likes you, then put a Saddle on it (made at a Workbench from 5 hide and an iron ingot). Tap it with X to ride; steer with the stick, A jumps, X gets off.\n' +
    'A Boat (5 planks at a Workbench) goes on water with X. Get in with X; hit a boat to pick it back up.'],
  ['Fishing',
    'Make a Fishing Rod from 3 sticks and 2 silk. Hold it and press X facing water to cast. Wait for the float to bob under ("A bite!"), then press X quickly to reel in.\n' +
    'Different places hold different fish: silverfin everywhere, mudcat in lakes and shallows, moor trout in deep water and by the hills, ' +
    'frostperch in the cold, and glowgills only at night. Deep water and boats turn up more sunken treasure.\n' +
    'You can fish from a boat: with the rod in hand, X casts instead of getting out. Cook fish at a Forge.'],
  ['Bow and shield',
    'Make a Bow at a Workbench (3 sticks, 3 silk) and arrows by hand (a stick, a feather and a rubble make four). Hens sometimes drop feathers.\n' +
    'Hold the bow and hold X to draw it; the bar under the crosshair fills up. Let go to shoot: a full draw flies far and hits hard. A tap on the pad shoots a quick, weak arrow.\n' +
    'Arrows that miss stay where they land: walk over them to pick them up.\n' +
    'A Shield (6 planks and an iron ingot at a Workbench) blocks hits from in front while you hold X. You walk slower with it up, and it wears out as it takes hits.'],
  ['Ruins and dungeons',
    'Explore and you will find ruined hamlets: broken cottages with a well and a wild field. Their chests hold food, seeds and tools, and the ripe crops give you seeds.\n' +
    'Deep in caves there are mossy dungeons, dark enough for monsters, with better chests: iron, arrows, glowgel, sometimes a bow or a saddle.'],
  ['Map and compass',
    'A Compass (4 copper ingots and a coal at a Workbench) shows which way you face, and its red needle points home: to your bedroll, or where you began. It tells you how far, too.\n' +
    'A Map (2 hide, a coal and a compass at a Workbench) shows the land around you in the corner while you hold it.\n' +
    'Press X with the map to open the big map: you are the white arrow, home is gold, friends are blue. A zooms out; B or a tap outside closes it.'],
  ['Levers and plates',
    'Levers, buttons and pressure plates open every door and fence gate within 2 blocks of them.\n' +
    'A Lever (a stick and rubble) flips on and off with X, and the doors stay open until you flip it back.\n' +
    'A Button (made from planks) opens them for a moment, then they shut by themselves.\n' +
    'A Pressure Plate (2 planks) opens them while someone stands on it: you, a friend or an animal. Put one on each side of a door and it opens as you walk through.\n' +
    'Levers and buttons go on floors or walls; plates go on the floor.'],
  ['Weather',
    'Now and then the sky clouds over and it rains or snows for a few minutes, anything from a drizzle to a storm. Crops grow faster in the rain, and fish bite sooner.\n' +
    'A heavy thunderstorm turns the day almost to night, with lightning and thunder. Monsters like the gloom, so stay near shelter.\n' +
    'Snow settles on the ground as it falls, deeper the longer it snows. Plants poke up through it, and it melts once the sun is out. Torches keep the ground round them clear.\n' +
    'In the Tundra and high up in the mountains it always snows instead of raining, and the snow stays. In the hottest places it only rains.\n' +
    'A roof keeps the rain off. In Creative, Options -> Weather sets it.'],
  ['Dying and your things',
    'If you die, you keep everything: your bag and your armor stay with you. Then pick where you wake: at your bedroll (where you began, if you have none), near where you fell, or next to a friend who is in the world. For a few seconds nothing can hurt you.\n' +
    'Whatever you mine, and what animals and monsters drop, pops out as a little block or item: walk close and it comes to you.'],
  ['Building and light',
    'Hold a block and press X to place it against what you look at; hold X to keep placing. Doors, ladders, fences, glass and torches all place the same way.\n' +
    'Light spreads from the sky and from torches, glowgel and lanterns. Monsters only appear in the dark, so light up your home and your mines.\n' +
    'Chests (8 planks) store things: tap one with X. Drag items between slots; dropping one on another swaps them.'],
  ['Modes and worlds',
    'Survival: health, hunger and monsters. Peaceful: no monsters and no hunger, for building and farming. Creative: every item, flying, no harm, and you can set the time of day.\n' +
    'Cragmoor opens on its main menu. Continue goes back to the world you played last. Singleplayer lists your own worlds, also those you share, newest first: play one, create a new one (pick its name, mode and seed, and Goals on for hints on what to do next), edit one (rename it, change its mode) or delete one (it asks first). Worlds that belong to friends are under Multiplayer.\n' +
    'While playing, Options → Main menu (or X there) saves and goes back to the menu. Your own mode (Survival or Peaceful) is picked in Options and stays yours in every world and on every phone of yours.\n' +
    'Playing together, each player has their own mode: night monsters ignore a Peaceful player unless that player hits them, and come out only near Survival players (with everyone Peaceful there are none). An animal that hits back only nibbles a Peaceful player. When you join a game you choose to start next to a player already there, or where you left off.\n' +
    'Game updates keep your worlds: an old world is brought up to date when you open it. A world that can\'t be opened yet (made by a newer Cragmoor, or needing an update) stays in the list marked "kept safe", untouched; open it again after the next update.'],
  ['Graphics',
    'Graphics (in Options, and in the menu START opens) keeps the game smooth. Auto uses the best look your phone can draw at full speed, and steps down by itself only when frames are being missed. Low, Medium, High or Ultra fix it instead.\n' +
    'At the best look, torches and glowgel light rooms in their own colours, the ground shines after rain, grass and flowers sway around you, and fireflies come out on warm evenings.'],
  ['Giving things, dropping',
    'To drop something, open your bag and drag it out of the window, then let go: the whole stack lands on the ground in front of you. For half a stack, press X on it first, then drag. Or pick it and press the Drop button. On a computer, Q drops one of what you hold, Ctrl and Q the stack.\n' +
    'To give something to a friend, drop it near them: whoever walks over it has it. It doesn\'t come straight back to you. Things on the ground vanish after 20 minutes.'],
  ['Finding each other',
    'With friends in your world, tap the pin button at the bottom right of the game screen (H on a computer): "I\'m here". For a minute everyone else gets an arrow that points to you, with how far, and how far up or down. A tall beam of light stands over you too. Tap it again to turn it off. It goes by itself once they\'ve found you.\n' +
    'A friend close by has their name over their head. The Players tab in your bag says how far away everyone is.'],
  ['Playing together',
    'Up to four phones can share a world, over the internet. On the main menu, Multiplayer → Host a game: pick a world of yours and your phone shows its invite code. On the other phone, Multiplayer → Join a friend and scan it (or type the words). From then on that world is in your friend\'s Multiplayer list, with your name on it, and they tap Join to come back. While together, the Players tab shows who is here, invites more friends, or leaves.\n' +
    'Each phone keeps a copy of a shared world and can play it alone. When you meet again, the changes are merged; where you both changed the same block, the host\'s version wins.\n' +
    'You can also share a world you are already in: pause and pick Invite (or Players → Invite friends): its invite card has a QR code and four words, and your world goes online. Friends pick Multiplayer → Join a friend and scan it (or type the words), or tap Join next to you at the top of the arcade\'s home screen. A shared world is under Singleplayer for its owner and under Multiplayer for everyone else, with who is playing; picking it plays it online. The first phone in hosts the world; if it leaves or drops out, another player\'s phone carries on with everything built, and with nobody there a friend plays from their own copy. Anyone in a world can invite. On the invite card the owner decides whether friends can play without them. The chat button sends quick messages.'],
];

// A topic's text in lines that fit `width` (measured with the canvas): [[{ x, text } or { x, thing } or { x, piece }]].
// ask (k.ask) says where a picture goes: an item's beside its name, a button or key in place of its letter.
export function wrapGuide(ctx, body, width, ask, size = 7) {
  const lines = [], space = ctx.measureText(' ').width, pic = size + 2;
  for (const para of body.split('\n')) {
    let line = [], x = 0;
    const put = (parts, w, gap) => {          // (what belongs together stays on one line)
      if (x && x + gap + w > width) { lines.push(line); line = []; x = 0; gap = 0; }
      for (const p of parts) {
        const last = line[line.length - 1];
        if (p.o.text && last?.text) last.text += (gap ? ' ' : '') + p.o.text; else line.push({ x: x + gap, ...p.o });
        x += gap + p.w; gap = 0;
      }
    };
    let glue = true;                          // no space before the next word
    let held = [];                            // a picture, or a word cut by one: goes with what touches it
    const flush = () => { if (held.length) put(held, held.reduce((n, p) => n + p.w, 0), glue ? 0 : space); held = []; glue = false; };
    const words = (t) => t.split(/( )/).forEach((w) => { if (w === ' ') flush(); else if (w) held.push({ o: { text: w }, w: ctx.measureText(w).width }); });
    for (const p of ask.mark(para)) {
      if (typeof p === 'string') words(p);
      else if (p.sign) held.push({ o: { piece: p }, w: ask.signWidth(ctx, p, size - 1) + 0.5 });
      else { held.push({ o: { thing: p.thing }, w: pic + 0.5 }); words(p.text); }
    }
    flush();
    lines.push(line, []);
  }
  return lines;
}
