// What the kit's Ask (the "?" beside the chat button) needs from Cragmoor: the guide, the names its pictures go beside,
// and a few questions to start with. The kit puts the pictures in, here in the answers and in our own Guide (screens.js).

import { ITEMS } from './defs.js';
import { GUIDE } from './guide.js';

// Short names players and the guide use. Only where one picture is right for all of them: not "pickaxe" or "armor",
// which could be any of five (a picture of the wrong one misleads more than none).
const ALSO = {
  'Ashwood Log': ['log'], 'Ashwood Planks': ['planks'], 'Ashwood Sapling': ['sapling'], 'White Wool': ['wool'], 'White Carpet': ['carpet'], 'White Bed': ['bed'],
  'Grain Seeds': ['seeds'], 'Raw Meat': ['meat'], 'Coal Seam': ['coal ore'],
};
export const ASK = {
  guide: GUIDE,
  numbers: new URL('./guide.vec', import.meta.url).href,        // (after a change to the guide: node tools/ask.mjs guides)
  things: ITEMS.flatMap((it, id) => (it ? [{ id, name: it.name, also: ALSO[it.name], exact: it.name === 'Button' }] : [])),
  // (words that sound like an item: the thumb stick, an arrow on the screen, "it snows", what a tool is made of)
  plain: ['left stick', 'the stick', 'white arrow', 'an arrow that', 'hide the', 'it snows', 'or snows', 'always snows', 'bare dirt', 'tilled soil tramples', 'the arrow points', 'follow the arrow', 'cooked meat', 'stick to', 'stick where',
    ...['tool', 'tools', 'one', 'ones', 'armor'].flatMap((w) => ['stone', 'sunstone', 'hide'].map((m) => `${m} ${w}`))],
  // what players say, and the guide's words for it
  means: {
    irrigate: 'bucket water', pail: 'bucket', wheat: 'grain', corn: 'grain', food: 'eat grain seeds', hungry: 'eat hunger', starving: 'eat hunger', farm: 'till plant seeds water', garden: 'till plant seeds',
    zombie: 'monsters', zombies: 'monsters', mob: 'monsters', enemy: 'monsters', enemies: 'monsters', bad: 'monsters', dark: 'night torches', night: 'dark shelter', scary: 'peaceful monsters', plants: 'crops', skeleton: 'monsters', spider: 'monsters', attacks: 'hits shield', leather: 'hide', climb: 'ladders', cross: 'boat', stormy: 'thunderstorm', bright: 'light torches', color: 'dye', colour: 'dye', easy: 'peaceful', attack: 'monsters',
    faster: 'sprint', run: 'sprint', fly: 'creative', jump: 'controls', slow: 'graphics smooth', lag: 'graphics smooth', laggy: 'graphics smooth', choppy: 'graphics smooth',
    friend: 'friends', wife: 'friend', husband: 'friend', brother: 'friend', sister: 'friend', kid: 'friend', multiplayer: 'friend host', lost: 'compass map', home: 'compass bedroll',
    furnace: 'forge', smelt: 'forge ore', cook: 'forge food', inventory: 'bag', backpack: 'bag', store: 'chests', storage: 'chests', build: 'place block',
    heal: 'health', health: 'hearts', hurt: 'health hearts', bed: 'bedroll', sleep: 'bedroll', respawn: 'bedroll die', stuff: 'bag drops', switch: 'levers', gun: 'bow', weapon: 'bow', block: 'place', dog: 'pet', puppy: 'dog', kitten: 'cat', baby: 'babies', breed: 'babies two', mine: 'pickaxe', diamond: 'sunstone', best: 'better',
  },
  computer: ['Keyboard and mouse'],
  same: { b: 'zr' },        // (a computer mines with the left mouse button)
  tips: ['How do I make a pickaxe?', 'Where do I find iron?', 'How do I sleep?', 'How do I play with a friend?'],
};
