// The arcade's codes and QR codes (kit/codes.js, kit/qr.js): the word count tells a code's kind (6 player, 5 friend,
// 4 invite), links from a QR (#p= / #f= / #w=) and loosely typed words read the same, anything else
// is "not a Fold Arcade code"; the word list is the server's; a QR made by the kit decodes back to the same
// link (made → drawn as pixels → read).
//
//   node tools/tests/bots/kit-codes.mjs

import { readFileSync } from 'node:fs';
import { readCode, codeLink, linkHash, WORDS, KINDS } from '../../../kit/codes.js';
import { qrMatrix, readQR } from '../../../kit/qr.js';
import { check, done } from '../lib/kit-stub.mjs';

const server = readFileSync(new URL('../../../server/accounts/codes.py', import.meta.url), 'utf8').split('WORDS = """')[1].split('"""')[0].split(/\s+/).filter(Boolean);
check('the kit’s word list is the server’s, in the same order', WORDS.length === 256 && server.join() === WORDS.join(), `${WORDS.length} vs ${server.length}`);

const six = 'otter-maple-ruby-cedar-acorn-bagel', five = 'otter-maple-ruby-cedar-acorn', four = 'otter-maple-ruby-cedar';
check('6 words: a player code', readCode(six)?.kind === 'player' && readCode(six).code === six);
check('5 words: a friend code (safe to share)', readCode(five)?.kind === 'friend' && readCode(five).code === five && readCode(codeLink('friend', five))?.kind === 'friend');
check('the friend link uses #f=', codeLink('friend', five) === `https://andrewbeers.me/fold-arcade/#f=${five}` && linkHash(`#f=${five}`)?.kind === 'friend' && readCode(`#f=${four}`) === null);
check('4 words: an invite', readCode(four)?.kind === 'invite');
check('typed loosely (any case, spaces, dots) reads the same', readCode('  Otter MAPLE. ruby,  cedar ')?.code === four);
check('a link from a QR reads the same', readCode(codeLink('invite', four))?.code === four && readCode(codeLink('player', six))?.kind === 'player');
check('a pasted link still reads with words after it, or its dashes turned into spaces', readCode(`${codeLink('invite', four)} see you!`)?.code === four && readCode(codeLink('invite', four).toUpperCase().replace(/-/g, ' '))?.code === four && readCode('#w=%') === null);
check('the link is the arcade’s address with the code after #', codeLink('invite', four) === `https://andrewbeers.me/fold-arcade/#w=${four}`);
check('a page opened from a link knows its code', linkHash(`#w=${four}`)?.kind === 'invite' && linkHash('#keys') === null && linkHash('') === null);
const bad = ['', 'hello there', 'otter-maple', 'otter-maple-ruby', '#a=otter-maple-ruby', 'otter-maple-ruby-zzz', `#w=${six}`, `#f=${four}`, `#p=${five}`, 'https://example.com/', 'FA1Oabc', 'x'.repeat(400)];
check('anything else is not a Fold Arcade code', bad.every((t) => readCode(t) === null), bad.filter((t) => readCode(t)).join(' | '));
check('every kind has its own word count and tag', new Set(Object.values(KINDS).map((k) => k.words)).size === 3 && new Set(Object.values(KINDS).map((k) => k.tag)).size === 3);

// QR round trip: make → draw as pixels → read
for (const [kind, code] of [['player', six], ['invite', four]]) {
  const text = codeLink(kind, code), m = qrMatrix(text), px = 4, size = (m.n + 8) * px;
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (m.dark(x, y)) {
    for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++) { const i = (((y + 4) * px + dy) * size + (x + 4) * px + dx) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 0; }
  }
  const read = readQR(rgba, size, size);
  check(`the ${kind} QR made by the kit reads back as the same code`, read === text && readCode(read)?.code === code, read);
}
done();
