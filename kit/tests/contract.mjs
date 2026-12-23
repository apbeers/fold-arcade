// The kit's promise to games is the first comment of kit/kit.js. The games made for testing the platform
// (kit/tests/games/) use every part of it, so the platform's tests notice when one breaks, and a part added to it is
// added to one of them too.
//
//   node kit/tests/contract.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const code = (text) => text.replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const text = readFileSync(ROOT + 'kit/kit.js', 'utf8');
const head = text.slice(0, text.search(/^import /m));
const games = readdirSync(ROOT + 'kit/tests/games', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const source = games.map((g) => code(readFileSync(`${ROOT}kit/tests/games/${g}/game.js`, 'utf8'))).join('\n');

// what a game may export: the keys of the example `export default {` in the comment
const example = head.slice(head.indexOf('export default {'), head.indexOf('// `k` gives the game'));
const options = [...new Set([...example.matchAll(/^\/\/ {5}(\w+)(?=[:(])/gm)].map((m) => m[1])), 'menuTheme'];
const gone = options.filter((o) => !new RegExp(`^\\s*(async )?${o}\\s*[:(]|[{,]\\s*${o}\\s*[:(,]`, 'm').test(source));
check('the test games use every option a game can have', options.length > 20 && !gone.length, gone.join(', ') || options.join(', '));

// what `k` gives: every k.<name> of the comment
const names = [...new Set([...head.matchAll(/\bk\.(\w+)/g)].map((m) => m[1]))];
const taken = new Set([...source.matchAll(/\bkk?\.(\w+)/g), ...source.matchAll(/\{([^{}]*)\}\s*=\s*k\b/g)].flatMap((m) => m[1].split(',').map((n) => n.split(/[:=]/)[0].trim())));
const unused = names.filter((n) => !taken.has(n));
check('…and every part of k', names.length > 25 && !unused.length, unused.join(', ') || names.join(', '));
done();
