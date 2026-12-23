// What the kit's Ask (the "?" beside the chat button) needs from Cragmoor: the guide, the names its pictures go beside,
// and a few questions to start with. The kit puts the pictures in, here in the answers and in our own Guide (screens.js).

import { ITEMS } from './defs.js';
import { GUIDE } from './guide.js';

// Short names players and the guide use
const ALSO = {
  'Ashwood Log': ['log'], 'Ashwood Planks': ['planks'], 'Ashwood Sapling': ['sapling'], 'White Wool': ['wool'], 'White Carpet': ['carpet'], 'White Bed': ['bed'],
  'Grain Seeds': ['seeds'], 'Raw Meat': ['meat'], 'Wooden Pickaxe': ['pickaxe'], 'Wooden Axe': ['axe'], 'Wooden Shovel': ['shovel'], 'Wooden Sword': ['sword'],
  'Coal Seam': ['coal ore'], 'Iron Coat': ['armor'],
};
export const ASK = {
  guide: GUIDE,
  things: ITEMS.flatMap((it, id) => (it ? [{ id, name: it.name, also: ALSO[it.name], exact: it.name === 'Button' }] : [])),
  // (words that sound like an item: the thumb stick, an arrow on the screen, "it snows")
  plain: ['left stick', 'the stick', 'white arrow', 'an arrow that', 'hide the', 'it snows', 'or snows', 'always snows', 'bare dirt', 'tilled soil tramples'],
  same: { b: 'zr' },        // (a computer mines with the left mouse button)
  tips: ['How do I make a pickaxe?', 'Where do I find iron?', 'How do I sleep?', 'How do I play with a friend?'],
};
