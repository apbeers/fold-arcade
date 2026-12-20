// Guide topics: the controls (touch, keyboard and mouse), the first day, crafting, health and food. Each [title, text] is one topic of the Guide tab (and a section of the
// manual and the Ask helper); `order` places this file's topics among the others (guide/index.js).

export const order = 100;
export const topics = [
  ["Controls",
    "Left stick: walk. To sprint, flick the stick forward twice quickly and keep holding it forward (on a keyboard, tap W twice and hold it).\n" +
    "Drag on the right half of the controller to look around. Hold still there to mine or hit; tap there to use.\n" +
    "A: jump (tap twice in Creative to fly). B: mine or attack. X: use, place, eat. Y: your bag. SELECT: crafting. L / R: change what you hold, or tap a slot along the bottom of the screen. START: the menu.\n" +
    "Every screen works by touch too: tap things, drag items, and tap outside a screen to close it."],
  ["Keyboard and mouse",
    "On a computer the world fills the window. Click it to look around with the mouse; Esc lets the mouse go and pauses.\n" +
    "W A S D: walk. Space: jump (twice in Creative to fly). Shift: sneak (slow, and you stop at edges; flying: down). Ctrl, or tap W twice: sprint.\n" +
    "Left click (hold): mine or attack. Right click (hold): use, place, eat. Middle click: pick the block you look at. Mouse wheel or 1 to 9: what you hold. Q: drop one (Ctrl+Q: the stack).\n" +
    "E: your bag. C: crafting. B: the book. M: the map (one in your hotbar). T or Enter: Ask. Tab: players, playing together. F1: hide the HUD. F2: a photo into the album. F3: debug info. F11: full screen.\n" +
    "In the bag: click to take and put, drag to move, right click to take half or put one, shift-click to move a stack between the bag and the hotbar (or a chest), or to wear armor. Hover over a slot to see what it is.\n" +
    "Change any key, and the mouse's speed, in the pause menu → Controls (Options → Stick speed is a controller's). Options → Resolution: Auto lowers the sharpness a little while frames are slow; a number fixes it. Controls → Interface size makes the menus and HUD smaller on a big screen."],
  ["First day",
    "Punch a tree (hold B) to get logs. Open crafting (SELECT) and turn logs into planks, then planks into a Workbench and sticks.\n" +
    "Place the Workbench (X) and stand near it to craft wooden tools. A pickaxe lets you mine stone; stone tools are better.\n" +
    "Before dark, make torches (stick + coal) and a shelter: monsters come out at night and in dark caves.\n" +
    "A Bedroll sets where you come back if you fall, and sleeping in it skips the night."],
  ["Crafting",
    "SELECT opens the recipe list. Recipes you can make now are bright; tap one (or press A) to make it, or hold the Craft button to make many.\n" +
    "Some recipes need a station nearby: the Workbench (4 planks) for tools, chests, beds and boats, and the Forge (8 rubble, made at a Workbench) for smelting ore into ingots, baking bricks, glass and cooking food. Forge recipes also need fuel: coal, sticks, planks or logs.\n" +
    "Tool tiers: wooden, stone, copper, iron, then sunstone. Better tools mine faster, last longer and can mine harder ores."],
  ["Health and food",
    "Hearts are your health and drumsticks are your hunger. Running, jumping and fighting make you hungry; when you are full, health comes back by itself.\n" +
    "To eat, hold food and keep holding X for a moment: you hear yourself munch, and letting go stops. A quick tap does not eat, so you can plant seeds or lead animals with food in hand. With nothing in reach, holding your thumb on the look pad eats too.\n" +
    "Cooked food fills you more: roast meat, bread, fried eggs, root pie, grilled fish.\n" +
    "Falling far, drowning, lava and cactus hurt. Armor (hide, copper, iron, sunstone) takes some of each hit."],
];
