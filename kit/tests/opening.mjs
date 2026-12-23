// Opening a page (kit/opening.js), in plain Node: the watch inside each page is the same in all of them and says
// which steps it knows; and a game's save that couldn't be read is never taken for no save.
//
//   node kit/tests/opening.mjs

import '../../tools/tests/lib/clock.mjs';
import { readFileSync } from 'node:fs';
import { createVault, memoryBig } from '../vault.js';
import { openSaves, makeSave } from '../storage.js';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- the pages
const PAGES = ['play.html', 'index.html', 'settings.html', 'achievements.html'];
const part = (f, re) => read(f).match(re)?.[1];
for (const [what, re] of [['the watch', /<script id="opening"[^>]*>([\s\S]*?)<\/script>/], ['its look', /<style id="first-look">([\s\S]*?)<\/style>/]]) {
  const all = PAGES.map((f) => part(f, re));
  check(`${what} is in every page, the same in each`, all.every((x) => x && x === all[0]), PAGES.filter((f, i) => all[i] !== all[0]).join(', '));
}
const watch = part('play.html', /<script id="opening"[^>]*>([\s\S]*?)<\/script>/);
check('it comes before anything the page waits for', PAGES.every((f) => { const s = read(f); return s.indexOf('id="opening"') < Math.min(s.indexOf('rel="stylesheet"'), s.indexOf('type="module"')); }));
check('it needs nothing else to run', !/\bimport\b/.test(watch));
const steps = [read('kit/kit.js'), ...PAGES.map(read)].flatMap((t) => [...t.matchAll(/opening\.step\('(\w+)'\)/g)].map((m) => m[1]));
check('every step the kit names has its words', steps.length >= 4 && steps.every((s) => new RegExp(`\\b${s}: '`).test(watch)), steps.join());

// ---------------------------------------------------------------- a save that can't be read
const v = createVault({ local: null, idb: null, report: false });
const real = memoryBig();
let mode = 'ok';
const big = { ...real, get: (n) => (mode === 'ok' ? real.get(n) : Promise.reject(Object.assign(new Error('x'), { name: mode }))) };
v._setBig(big);
await v.write('dots', 'save', 'slot', { v: 1, at: 5, data: { len: 50 } });
const now = () => real.get('dots/save/slot').then((r) => r.v.data.len);

mode = 'StorageTimeout';
let slot = null;
openSaves('dots', v).then((s) => { slot = s; });
await wait(1200);
check('storage that doesn’t answer: it keeps asking, and the game doesn’t start on an empty save', slot === null);
mode = 'ok';
for (let i = 0; i < 40 && !slot; i++) await wait(50);
check('…and has the save once it answers', slot && makeSave('dots', 1, {}, slot, v).read()?.data.len === 50);

mode = 'DataError';
const e = await openSaves('dots', v).catch((x) => x);
check('storage that refuses: said so, not an empty save', e?.name === 'StorageUnread', e?.name);

// a game with no slot at all (nothing read): what it writes waits until the save there is safely aside
const blind = makeSave('dots', 1, {}, null, v);
blind.write({ len: 1 });
await wait(30);
check('a save never read isn’t written over while it can’t be put aside', (await now()) === 50);
mode = 'ok';
blind.write({ len: 2 });
await blind.flushed();
const aside = await v.entries('dots', 'keep', 'save.unread.');
check('…and once it can, it’s put aside first', (await now()) === 2 && aside.length === 1 && aside[0][1].data.len === 50, JSON.stringify(aside));

done();
