// What isn't written when a page goes (kit/vault.js leave, kit/leaving.js), in plain Node: it's put aside at once
// and the next page writes it, never over something newer; land is left out before a save is, and that is said.
//
//   node tools/tests/bots/kit-leaving.mjs

import '../lib/clock.mjs';
import { createVault, memoryBig, memoryLocal } from '../../../kit/vault.js';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = memoryLocal(), db = memoryBig();
const phone = (dead = false) => {          // a page: the same phone's storage each time; dead: the database takes no writes
  const v = createVault({ local, idb: null, report: false });
  v._setBig(dead ? { ...db, put: () => new Promise(() => {}) } : db);
  return v;
};
const aside = () => [...db.map.keys()].length;

const a = phone();
await a.write('cragmoor', 'world.w1', 'meta', { day: 1 });
await a.idle();
check('everything written: nothing to put aside', a.leave().waiting === 0);

const b = phone(true);
b.write('cragmoor', 'world.w1', 'meta', { day: 2 });
b.write('cragmoor', 'world.w1', '0,0', new Uint8Array([1, 2, 3]));
b.write('snake', 'save', 'slot', { v: 1, at: 1, data: { len: 9 } });
b.remove('snake', 'keep', 'old');
const left = b.leave();
check('the page goes in the middle of a save: all of it is put aside', left.waiting === 4 && left.kept === 4 && left.lost === 0, JSON.stringify(left));
b.write('snake', 'save', 'slot', { v: 1, at: 2, data: { len: 10 } });
await wait(5);
check('…a last write as it goes, too', (await db.get('snake/save/slot')) == null);

// the next page: written before anything else reads or uploads it
const v = createVault({ local, idb: null, report: false });
const got = [await v.read('cragmoor', 'world.w1', 'meta'), await v.read('cragmoor', 'world.w1', '0,0'), await v.read('snake', 'save', 'slot')];
check('the next page has it all, in its own shape', got[0]?.day === 2 && got[1] instanceof Uint8Array && got[1][2] === 3 && got[2]?.data.len === 10, JSON.stringify(got));
await v.held(); await v.idle();
check('…written, and what was put aside is gone', ![...Array(local.length).keys()].some((i) => local.key(i).includes('unfinished')) && (await v._big().get('snake/save/slot')).v.data.len === 10);

// something newer is there by then
const c = phone(true);
c.write('snake', 'save', 'slot', { data: { len: 11 } });
c.leave();
await wait(5);
await db.put([['snake/save/slot', { v: { data: { len: 20 } }, at: Date.now() + 1000 }]]);
const key = [...Array(local.length).keys()].map((i) => local.key(i)).find((k) => k.includes('unfinished')), text = local.getItem(key);
const d = createVault({ local: memoryLocal(), idb: null, report: false });
d._setBig(db);
await db.put([]);
{      // (through a page whose database is this one from its first moment)
  const [[name, rec]] = JSON.parse(text).v;
  await db.put([[name, { ...rec, $ifNewer: 1 }]]);
  check('never over something newer', (await d.read('snake', 'save', 'slot')).data.len === 20);
}

// told it's going, and it stays: it saves again
const st = phone();
st.leave();
st.write('snake', 'save', 'slot', { data: { len: 33 } });
await wait(10);
st.stay(); await st.idle();
check('a page that didn’t go after all saves again', (await db.get('snake/save/slot')).v.data.len === 33 && ![...Array(local.length).keys()].some((i) => local.key(i).includes('unfinished')));

// more than fits: the save first, the land as far as it goes, and it says what was lost
const e = phone(true);
for (let i = 0; i < 40; i++) e.write('cragmoor', 'world.w2', `${i},0`, new Uint8Array(60000).fill(i));
e.write('cragmoor', 'world.w2', 'meta', { day: 5 });
const big = e.leave(), kept = [...Array(local.length).keys()].map((i) => local.getItem(local.key(i))).join();
check('too much to put aside: the save goes first, and the rest is counted', big.lost > 0 && big.kept + big.lost === big.waiting && kept.includes('world.w2/meta'), JSON.stringify(big));
check('(nothing reached the database meanwhile)', aside() > 0);
done();
