// Guide topics: the eras' dungeons (land 7: gen/dungeons.js, dungeons/): what they are and how to find them, their
// traps, their puzzles and sealed vaults, and the bosses in their deepest rooms.

export const order = 350;
export const topics = [
  ['Dungeons',
    'New worlds hide dungeons of the old peoples under the ground: a collapsed mine, a crypt, a barrow, catacombs, a tomb, a mountain shrine, temple depths, an underground palace or a sea cave, each built the way its people built.\n' +
    'Look for a gate of two pillars with a lintel standing on its own, and a stairway going down. Villagers tell of the nearest one and mark it on your map, and a town’s noticeboard asks for someone brave.\n' +
    'Inside are rooms joined by corridors: chests in the halls, trapped rooms, flooded rooms with stepping stones, a hidden treasure room, and a boss in the deepest room.\n' +
    'The world recipe sets how many dungeons there are, how big, how many traps, which eras’ kinds, how hard the bosses fight and whether there are bosses at all.'],
  ['Dungeon traps and puzzles',
    'Pressure plates in a trapped room loose darts from slits in the walls (step past them quickly) or bring a cracked ceiling down: watch for rubble in the ceiling above a row of plates.\n' +
    'The vault behind its door stays shut, and its chests sealed, until you solve the puzzle in the room before it:\n' +
    'Levers: pull the three levers in order, fewest gold marks above first. A wrong one and they all snap back.\n' +
    'Braziers: four stone bowls stand in the dark room. Put a flame on each (a torch, a lantern, a campfire or fire).\n' +
    'Weights: three gilded tiles in the floor must all bear weight at once: set a block on each, or stand on the last.'],
  ['Dungeon bosses',
    'The deepest room holds the dungeon’s boss, one for each era: the Gravelgut, the Hollow Abbot, the Barrow Jarl, the Bone Legate, the Gilded Sleeper, the Ashblade, Jadecoatl, the Kilnheart and Brineharrow. It rises when you come into its chamber, and its bar shows across the top.\n' +
    'Every move is warned first: a glowing ring before a slam or a leap, a line of sparks before a charge, marks on the floor where stones or sand will fall, a fan of sparks before a sweep, a swirl before it pulls you in. Step out of the warning and it misses.\n' +
    'At 60% and 30% of its health it grows fiercer: new moves, less rest. Playing together it has more health for each player near. A Peaceful player is left alone unless they strike it.\n' +
    'Its hoard stays sealed until it falls. Beaten, it leaves a trophy for each player near (a curio for your home, and the Trophies page of your collection book). Leave and it sinks back to wait, whole again.'],
];
export const ask = [
  ['where do I find a dungeon with a boss', 'Dungeons'],
  ['how do I solve the lever puzzle and open the vault door', 'Dungeon traps and puzzles'],
  ['how do I light the braziers in the dark room', 'Dungeon traps and puzzles'],
  ['how do I dodge the boss slam', 'Dungeon bosses'],
  ['what trophy does a dungeon boss drop', 'Dungeon bosses'],
];
