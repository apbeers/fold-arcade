// Ask's thinking about words (kit/ask-guide.js): the pieces of a guide that fit a question, what the model is told, and
// where the pictures go in a text.
//
//   node kit/tests/ask-guide.mjs

import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { askMessages, contextFor, guideAnswer, marker, plurals, saidBy } from '../ask-guide.js';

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
check('the model gets the pieces that fit, within its room', contextFor(GUIDE, 'pickaxe').startsWith('Tools:') && contextFor(GUIDE, 'pickaxe', { budget: 40 }).length <= 40 && contextFor(GUIDE, 'zebra') === '');
check('…in the guide’s own order, whichever fits best', contextFor(GUIDE, 'wheat').indexOf('Plant seeds') < contextFor(GUIDE, 'wheat').indexOf('Wheat grows') && contextFor(GUIDE, 'wheat').includes('Plant seeds'), contextFor(GUIDE, 'wheat'));
check('a player’s own word finds the guide’s', !guideAnswer(GUIDE, 'corn').length && guideAnswer(GUIDE, 'corn', { means: { corn: 'wheat' } })[0]?.title === 'Farming');
check('…and is told to keep to them, right beside the question', /guide only/.test(askMessages('X', 'y', 'q?')[1].content) && /y\n\nQuestion: q\?/.test(askMessages('X', 'y', 'q?')[1].content));
// what the real model said of Cragmoor's guide (2026-12-23), with the right text in front of it
const FARM = 'Cows eat grain, hens eat seeds.\nFeed a horse crabapples until it likes you. A Saddle is made at a Workbench. Cook fish at a Forge.\nCrops are ripe in about 2 to 3 minutes. Iron ore is deep.';
check('what the guide says too may be shown', saidBy('Cows eat grain.', FARM) && saidBy('Crops are ripe in 2 to 3 minutes. Feed a horse crabapples.', FARM));
const MADE_UP = ['Grain takes 24 hours to grow.', 'Crops are ripe in about 7 minutes.', 'Feed a horse with apples until it likes you.', 'To make a boat, get a Saddle from a Workbench and then cast the rod at a Forge.', 'Cows eat grain. Water the wheat gently until it has roots.', 'At a Forge.', ''];
check('what it made up is not', !MADE_UP.some((t) => saidBy(t, FARM)), MADE_UP.filter((t) => saidBy(t, FARM)).join(' | '));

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
