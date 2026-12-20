// Guide topics: building and light, fire. Each [title, text] is one topic of the Guide tab (and a section of the
// manual and the Ask helper); `order` places this file's topics among the others (guide/index.js).

export const order = 1000;
export const topics = [
  ["Building and light",
    "Hold a block and press X to place it against what you look at; hold X to keep placing. Doors, ladders, fences, glass and torches all place the same way.\n" +
    "Light spreads from the sky and from torches, glowgel and lanterns. Monsters only appear in the dark, so light up your home and your mines.\n" +
    "Chests (8 planks) store things: tap one with X. Drag items between slots; dropping one on another swaps them."],
  ["Fire",
    "Fire burns on wood (logs, planks, fences, doors, ladders, the workbench), leaves, wool, carpets and beds, hay and thatch, furniture and paintings, and grass, flowers, vines and crops. Stone, brick, glass, metal, sand, dirt, ice and water never burn, and neither do chests and barrels, so what you keep in them is safe.\n" +
    "Fire spreads to anything that burns beside it, upward fastest, and burns it away, leaving charred wood or nothing. A wooden house can burn down and set the next one alight; a stone wall or a gap stops it. Fire on its own, with nothing to burn, soon goes out.\n" +
    "To light one: flint and steel (a flint and an iron ingot; it wears out) or a fire charge (flint and coal make two; one fire each): hold it and press X on a block. Gravel sometimes gives flint when you dig it. Lightning in a thunderstorm can set trees and grass alight (never what people built, though a fire can spread there), and lava can light what burns beside it. An arrow shot through fire or lava burns, and lights what it hits.\n" +
    "To put one out: hit it (hold B), let water flow onto it, or wait for rain: rain puts out fires under open sky, not under a roof.\n" +
    "Standing in fire or lava sets you alight: it hurts for a few seconds after, and the edge of the screen flickers orange. Jump into water to put yourself out; rain helps too. Creatures burn as well.\n" +
    "Options → Fire spreads (the host's, for each world): turn it off and fire still burns where you light it, but never spreads or burns anything away. A world recipe can turn it off too (rules.fireSpread), as Cozy Village Life does."],
];
