// Ask's small model as it is on a phone (kit/ask-meaning.js, kit/vendor/minilm/): the same numbers as the published one,
// nearness in meaning, and a guide's numbers going with its text.
//
//   node kit/tests/ask-meaning.mjs

import { readFileSync } from 'node:fs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { openModel, openVectors } from '../ask-meaning.js';
import { GUIDE } from './games/meet/guide.js';

const read = (f) => { const b = readFileSync(new URL(f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const m = openModel(read('../vendor/minilm/v1.bin')), dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
// what the published model makes of it (its first 24 numbers, from its own 8-bit build: rounded another way than ours)
const REAL = [-0.022, -0.08, 0.014, 0.034, 0.014, -0.018, 0.073, -0.018, -0.021, 0.005, 0.056, -0.064, -0.067, -0.031, -0.003, -0.034, 0.067, -0.025, 0.095, -0.048, 0.04, 0.03, -0.001, 0.019];
const e = m.embed('Cows eat grain'), off = Math.max(...REAL.map((x, i) => Math.abs(x - e[i])));
check('it says what the published model says', e.length === 384 && Math.abs(dot(e, e) - 1) < 1e-4 && off < 0.03, off.toFixed(4));
const near = (a, b) => dot(m.embed(a), m.embed(b));
check('the same meaning in other words is nearer than the same words with another', near('the plants got squashed', 'jumping on crops tramples them') > near('the plants got squashed', 'the friends got lost') + 0.1);
check('no text, odd signs and a very long one are fine', ['', '🐄 ¿?', 'berry '.repeat(900)].map((t) => m.embed(t)).every((v) => Math.abs(dot(v, v) - 1) < 1e-3));

const vec = read('./games/meet/guide.vec'), of = openVectors(vec, GUIDE)(m.embed('how do I go faster'));
check('a guide’s numbers: one for each paragraph, the right one nearest', of.length === 4 && of.every((n) => n > -1 && n < 1) && Math.max(...of) === Math.max(of[0], of[1]), of.map((n) => n.toFixed(2)).join());
const changed = openVectors(vec, [['Racing', GUIDE[0][1].replace('push', 'shove')], ...GUIDE.slice(1)])(m.embed('berry'));
check('…a paragraph that was changed has none until they are made again', changed[1] === null && changed.filter((n) => n === null).length === 1);
let threw = false; try { openModel(new ArrayBuffer(64)); } catch { threw = true; }
check('a broken file says so', threw);
done();
