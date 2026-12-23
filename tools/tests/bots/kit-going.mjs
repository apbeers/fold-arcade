// One wait at a time (kit/going.js), in plain Node with the real menu: it says what it's waiting for, always has
// Cancel, always ends, and what a stopped one finds out later changes nothing.
//
//   node tools/tests/bots/kit-going.mjs

import '../lib/clock.mjs';
import { createGoing } from '../../../kit/going.js';
import { createMenu } from '../../../kit/menu.js';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise(() => {});
const menu = createMenu({}), going = createGoing({ menu });
const labels = () => menu.items().map((i) => i.label).join(' | ');

let v = await going.to({ title: 'Opening A', run: async () => 7 });
check('quick: what it found, and nothing shown', v === 7 && !menu.open && !going.on);

let stopped = null, p = going.to({ title: 'Opening B', words: 'Reading it…', run: never, stopped: (why) => { stopped = why; } });
await wait(700);
check('slow: it says what it waits for, with a Cancel', menu.page()?.title === 'Opening B' && labels() === 'Reading it… | Cancel', labels());
menu.back();
check('B cancels: gone at once', await p === null && stopped === 'cancelled' && !menu.open && !going.on);

let late = null;
const slow = (async (g) => { await wait(300); late = g.on; return 'old'; });
p = going.to({ title: 'Opening C', run: slow });
const q = going.to({ title: 'Opening D', run: async () => { await wait(900); return 'new'; } });
check('a new one takes the place of the one before', await p === null);
await wait(600);
check('…and only the new one is shown, the old one’s work not wanted', menu.depth === 1 && menu.page().title === 'Opening D' && late === false);
check('…and the new one ends as it should', await q === 'new' && !menu.open);

let tries = 0;
p = going.to({ title: 'Opening E', secs: 1, run: (g) => (++tries > 1 ? Promise.resolve('there') : never()), failed: (e) => (e.code === 'late' ? 'No answer.' : 'Other.') });
await wait(1600);
check('no answer: it ends, with the words, Try again and Back', menu.page()?.warn === 'No answer.' && labels() === 'Try again | Back' && !going.on, labels());
menu.choose('Try again');
check('…Try again, and whoever asked hears how that went', await p === 'there' && tries === 2 && !menu.open);

p = going.to({ title: 'Opening F', secs: 1, run: async (g) => { for (let i = 0; i < 8; i++) { await wait(250); g.alive(); } return 'big'; } });
check('slow but moving: left to finish', await p === 'big');

menu.show({ title: 'Home', items: [{ label: 'Play' }] });
p = going.to({ title: 'Opening G', run: () => Promise.reject(new Error('x')), failed: () => 'Broken.' });
await wait(20);
check('over a game’s own menu', menu.depth === 2 && menu.page().warn === 'Broken.');
menu.choose('Back');
check('…which is there again after Back', await p === null && menu.page().title === 'Home');

done();
