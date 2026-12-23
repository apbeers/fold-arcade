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
  things: ITEMS.flatMap((it, id) => (it ? [{ id, name: it.name, also: ALSO[it.name], exact: it.name === 'Button' }] : [])),
  // (words that sound like an item: the thumb stick, an arrow on the screen, "it snows", what a tool is made of)
  plain: ['left stick', 'the stick', 'white arrow', 'an arrow that', 'hide the', 'it snows', 'or snows', 'always snows', 'bare dirt', 'tilled soil tramples', 'the arrow points', 'follow the arrow', 'cooked meat', 'stick to', 'stick where',
    ...['tool', 'tools', 'one', 'ones', 'armor'].flatMap((w) => ['stone', 'sunstone', 'hide'].map((m) => `${m} ${w}`))],
  same: { b: 'zr' },        // (a computer mines with the left mouse button)
  tips: ['How do I make a pickaxe?', 'Where do I find iron?', 'How do I sleep?', 'How do I play with a friend?'],
};
