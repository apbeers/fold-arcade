// What Cragmoor hands the kit's Ask (games/cragmoor/ask.js), and its Guide with the same little pictures (guide.js):
// the names are items, the pictures go where they should, and every topic fits its lines with nothing lost.
//
//   node games/cragmoor/tests/ask.mjs

import { readFileSync } from 'node:fs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { guideAnswer, marker } from '../../../kit/ask-guide.js';
import { openModel, openVectors } from '../../../kit/ask-meaning.js';
import { ASK } from '../ask.js';
import { GUIDE, wrapGuide } from '../guide.js';
import { ITEMS } from '../defs.js';

const mark = marker(ASK);
const name = (p) => (p.thing != null ? ITEMS[p.thing].name : p.key ? `<${p.key}>` : `[${p.button}]`);
const pics = (t) => mark(t).filter((p) => typeof p !== 'string').map(name).join(', ');
check('every item can have its picture', ASK.things.length === ITEMS.filter(Boolean).length && ASK.things.filter((t) => t.also).length === 9);
check('items and short names', pics('3 planks, two sticks and an iron pickaxe; torches, wool') === 'Ashwood Planks, Stick, Iron Pickaxe, Torch, White Wool', pics('3 planks, two sticks and an iron pickaxe; torches, wool'));
check('…not the stick you walk with, nor snow that falls', pics('Left stick: walk. Push the stick. It snows. F1: hide the HUD') === '<F1>', pics('Left stick: walk. Push the stick. It snows. F1: hide the HUD'));
check('…nor the block or the material where a tool of it is meant, nor one tool for all of them', pics('a stone one, stone tools, sunstone ones, hide armor; a pickaxe, armor') === '', pics('a stone one, stone tools, sunstone ones, hide armor; a pickaxe, armor'));
const crafting = GUIDE.find(([t]) => t === 'Crafting')[1].split('\n').find((p) => /^Every pickaxe/.test(p));
check('each pickaxe in the Guide has its own picture', ['Wooden', 'Stone', 'Copper', 'Iron', 'Sunstone'].every((m) => pics(crafting).includes(`${m} Pickaxe`)) && !/(^|, )Stone(,|$)/.test(pics(crafting)), pics(crafting));
const controls = GUIDE.find(([t]) => t === 'Controls')[1];
check('the controller’s buttons in the Controls topic', pics(controls).endsWith('[a], [b], [x], [y], [select], [lr], [start]'), pics(controls));

// in the Guide tab: a letter is 4 wide here
const ctx = { measureText: (t) => ({ width: t.length * 4 }) };
const ask = { mark: (t) => mark(t).map((p) => (p.key || p.button ? { sign: p.text, as: 'key' } : p)), signWidth: (_, p) => p.sign.length * 4 + 5 };
const long = [], lost = [];
for (const [title, body] of GUIDE) {
  const lines = wrapGuide(ctx, body, 204, ask), end = (p) => p.x + (p.text ? p.text.length * 4 : p.piece ? p.piece.sign.length * 4 + 5 : 9);
  if (lines.some((l) => l.some((p) => end(p) > 204.5 && l.length > 1) || l.some((p, i) => i && p.x < end(l[i - 1]) - 0.01))) long.push(title);
  const words = (t) => t.replace(/\s/g, '');
  if (words(lines.flat().map((p) => p.text || p.piece?.sign || '').join('')) !== words(body)) lost.push(title);
}
check('every topic fits its lines, nothing over anything', !long.length, long.join());
check('…and no word is lost', !lost.length, lost.join());

const about = (q) => { const a = guideAnswer(GUIDE, q, { means: ASK.means })[0]; return `${a?.title}: ${a?.text[0]}`; };
check('the questions it offers have their answer', /2 sticks and 3 .*planks for a wooden pickaxe/.test(about(ASK.tips[0])) && /iron ore deeper/.test(about(ASK.tips[1])) && /Bedroll/.test(about(ASK.tips[2])) && /^Playing together/.test(about(ASK.tips[3])), ASK.tips.map(about).join(' | ').slice(0, 300));
// (each was asked by a player, or answered wrongly once)
const ASKED = [['How do I farm wheat', /Hoe.*within 4 blocks of water.*plant the seeds.*2 to 3 minutes/], ['How long does wheat take to grow?', /2 to 3 minutes/], ['why won’t my crops grow', /Crops need water/], ['how do I get away from zombies', /monsters/i], ['how do I run faster', /sprint/], ['the game is laggy', /Graphics/], ['how do I tame a horse', /crabapples/], ['how do I make a boat', /5 planks/], ['how can I give my wife something', /drop it near them/], ['how do I get leather', /hide/]];
const read = (f) => { const b = readFileSync(new URL(f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const model = openModel(read('../../../kit/vendor/minilm/v1.bin')), near = openVectors(read('../guide.vec'), GUIDE);
const old = near(model.embed('')).filter((n) => n === null).length;
check('every paragraph of the guide has its numbers (after a change to the guide: node tools/ask.mjs guides)', !old, `${old} without`);
// (no word of these is in the guide where the answer is, or few: the small model finds them)
const MEANT = [['I just started, what should I do first', /Punch a tree/], ['how do I travel quicker', /sprint|horse/], ['how do I kill something far away', /Hold the bow/], ['how do I cross a lake', /A Boat/], ['can I get a kitten', /cat meat/], ['where do I put my extra junk', /Chests/], ['what does lava do', /magma/], ['I got killed and lost everything', /you keep everything/], ['How do I farm wheat', /within 4 blocks of water/]];
const unmet = MEANT.filter(([q, re]) => !re.test(guideAnswer(GUIDE, q, { means: ASK.means, near: near(model.embed(q)) }).flatMap((a) => a.text).join(' ')));
check('…and questions that only mean the same find theirs', !unmet.length, unmet.map(([q]) => q).join(' | '));
const wrong = ASKED.filter(([q, re]) => !re.test(guideAnswer(GUIDE, q, { means: ASK.means }).flatMap((a) => a.text).join(' ')));
check('questions in a player’s own words find their answer', !wrong.length, wrong.map(([q]) => q).join(' | '));
const titles = (q, o) => guideAnswer(GUIDE, q, { means: ASK.means, near: near(model.embed(q)), ...o }).map((t) => t.title);
check('buckets and carrying water find how', ['Does the game have buckets?', 'how do I move water to my farm', 'how do I make a bucket'].every((q) => /3 copper ingots at a Forge/.test(guideAnswer(GUIDE, q, { means: ASK.means, near: near(model.embed(q)) }).flatMap((x) => x.text).join(' '))));
check('…and nothing else when asked if there are any', titles('Does the game have buckets?').join() === 'Farming', titles('Does the game have buckets?').join());
check('“does it have…” a thing there is none of finds nothing', ['Does the game have cars?', 'Are there dragons?', 'is there a rocket'].every((q) => !titles(q).length), titles('Are there dragons?').join());
check('…and one there is finds it', ['Are there monsters?', 'Does Cragmoor have boats?', 'is there wheat'].every((q) => titles(q).length));
check('a phone is not told about keys, unless it asks', GUIDE.some(([t]) => t === ASK.computer[0]) && !titles('how do I jump', { skip: ASK.computer }).includes(ASK.computer[0]) && titles('can I use a keyboard', { skip: ASK.computer }).includes(ASK.computer[0]));
check('“I died” finds that you keep your things', /you keep everything/.test(about('I died! Where are my things?')), about('I died! Where are my things?'));
done();
