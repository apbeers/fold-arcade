// Ask's thinking about words (kit/ask-guide.js): the pieces of a guide that fit a question, what the model is told, and
// where the pictures go in a text.
//
//   node kit/tests/ask-guide.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { contextFor, guideAnswer, marker, plurals, systemPrompt } from '../ask-guide.js';

const GUIDE = [
  ['Tools', 'A pickaxe takes 2 sticks and 3 planks.\nBetter tools last longer.'],
  ['Farming', 'Plant seeds on wet soil.\nWheat grows in the rain. Feed a hen seeds.'],
  ['Friends', 'Pick Multiplayer to meet a friend.'],
];
const first = (q) => guideAnswer(GUIDE, q)[0];
check('a question finds its topic', first('How do I make a pickaxe?')?.title === 'Tools' && /2 sticks/.test(first('How do I make a pickaxe?').text[0]));
check('…whatever the ending of its words', first('planting a seed')?.title === 'Farming' && first('friends?')?.title === 'Friends');
check('…also where the word changes', guideAnswer([['Dying', 'Your things wait.']], 'I died!').length === 1);
check('a question the guide knows nothing about finds nothing', guideAnswer(GUIDE, 'what about zebras').length === 0);
check('the model gets the pieces that fit, within its room', contextFor(GUIDE, 'pickaxe').startsWith('## Tools') && contextFor(GUIDE, 'pickaxe', 40).length <= 40 && contextFor(GUIDE, 'zebra').includes('## Tools'));
check('…and is told to keep to them', /ONLY the guide/.test(systemPrompt('X', 'y')) && systemPrompt('X', 'y').endsWith('y'));

const mark = marker({ things: [{ id: 1, name: 'Stick' }, { id: 2, name: 'Berry', also: ['fruit'] }, { id: 3, name: 'Stone Pickaxe' }, { id: 4, name: 'Stone' }, { id: 5, name: 'Button', exact: true }, { id: 6, name: 'Torch' }], plain: ['the stick'] });
const got = (t) => mark(t).filter((p) => typeof p !== 'string').map((p) => p.thing ?? p.button ?? p.key).join(' ');
const same = (t) => mark(t).map((p) => (typeof p === 'string' ? p : p.text)).join('') === t;
check('names get their picture, small letters and plurals too', got('Two sticks, berries and TORCHES.') === '1 2 6' && got('a fruit') === '2', got('Two sticks, berries and TORCHES.'));
check('…the longest name wins, a word inside another is not one', got('a stone pickaxe of stone; stickers, tombstone') === '3 4');
check('…once a paragraph, and not where the word means something else', got('A stick, a stick; push the stick') === '1' && got('press the button on a Button') === '5');
check('buttons of the controller', got('A: jump. Press B, or hold X; (Y) opens it. L / R changes, SELECT and START too.') === 'a b x y lr select start', got('A: jump. Press B, or hold X; (Y) opens it. L / R changes, SELECT and START too.'));
check('…but not the word "a", or a capital in a name', got('A hen sat. Then A Hen. I’m I') === '', got('A hen sat. Then A Hen. I’m I'));
check('keys of a computer', got('W A S D: walk. Space: jump. Shift: sneak. E: bag. Ctrl+Q: all. P or Esc: menu. F11: full screen') === 'W A S D Space Shift E Ctrl+Q P Esc F11');
check('nothing of the text is lost', ['A: jump (tap twice).', 'Two sticks, berries', 'nothing', ''].every(same));
check('plurals', plurals('Leaf').includes('Leaves') && plurals('Berries').includes('Berry') && plurals('Bush').includes('Bushes'));
done();
