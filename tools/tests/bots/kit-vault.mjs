// The vault's contract on the phone (kit/vault.js), no server: the naming convention, small and big stores,
// device-only records never marked for upload, deletes that upload as tombstones, reads that answer from the
// write queue, many writes in one transaction, and a connection that stops answering (bug: "The phone's
// storage isn't answering"): a read times out, the stuck connection is torn down, the read is answered on a
// fresh one and the queued writes still land.
//
//   node tools/tests/bots/kit-vault.mjs

import '../lib/clock.mjs';
import { createVault, memoryBig, nameOf, cloudOf, isDeviceOnly, encode, decode } from '../../../kit/vault.js';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const V = createVault({ local: null, idb: null, report: false });

// ---------------------------------------------------------------- naming
check('names are <space>/<store>/<key>', nameOf('snake', 'store', 'best') === 'snake/store/best');
check('a game store syncs to the game, a world store to the world, device and keep stores nowhere',
  cloudOf('snake', 'store') === 'g:snake' && cloudOf('platform', 'settings') === 'g:platform' && cloudOf('cragmoor', 'world.abc') === 'w:cragmoor/world.abc'
  && cloudOf('cragmoor', 'device') === null && cloudOf('snake', 'keep') === null && isDeviceOnly('device'));
let threw = 0;
for (const bad of [['Snake', 'store', 'x'], ['snake', 'stuff', 'x'], ['snake', 'store', ''], ['snake', 'world.a b', 'x'], ['snake_x', 'store', 'x']]) { try { V.set(...bad, 1); } catch { threw++; } }
check('names outside the convention are refused', threw === 5, threw);
threw = 0;
try { V.set('snake', 'save', 'x', 1); } catch { threw++; }
try { V.get('snake', 'db', 'x'); } catch { threw++; }
check('big stores are only reached asynchronously', threw === 2);

// ---------------------------------------------------------------- small stores
V.set('snake', 'store', 'speed', 3);
V.set('snake', 'device', 'graphics', 'low');
const raw = (n) => V.sync.recOf(n);
check('a small record reads back at once', V.get('snake', 'store', 'speed') === 3 && V.get('snake', 'store', 'nope', 'fb') === 'fb');
check('a synced record waits to upload; a device record never does', (await raw('snake/store/speed')).d === 1 && !(await raw('snake/device/graphics')).d);
check('…and only the synced one is listed for upload', (await V.sync.dirtyOf('g:snake')).map((d) => d.key).join() === 'speed');
await V.sync.markPushed('snake/store/speed', (await raw('snake/store/speed')).at, 7);
check('uploaded: clean, with its revision', !(await raw('snake/store/speed')).d && (await raw('snake/store/speed')).r === 7);
V.del('snake', 'store', 'speed');
check('deleting an uploaded record leaves a tombstone to upload', (await raw('snake/store/speed')).x === 1 && (await raw('snake/store/speed')).d === 1 && V.get('snake', 'store', 'speed') === null && !V.keys('snake', 'store').includes('speed'));
V.set('snake', 'store', 'tmp', 1); V.del('snake', 'store', 'tmp');
check('deleting one never uploaded just removes it', (await raw('snake/store/tmp')) === null);

// ---------------------------------------------------------------- big stores
const big = memoryBig(), put = big.put;
let puts = 0;
big.put = (e) => { puts++; return put(e); };
V._setBig(big);
const writes = [];
for (let i = 0; i < 300; i++) writes.push(V.write('cragmoor', 'world.w1', `${i},0`, { b: new Uint8Array([i & 255]) }));
check('a read answers from the write queue (no waiting behind the writes)', (await V.read('cragmoor', 'world.w1', '5,0'))?.b?.[0] === 5);
await Promise.all(writes);
check('300 writes go in a few transactions, not 300', puts <= 3, `${puts} transactions`);
check('typed arrays come back as typed arrays', (await V.read('cragmoor', 'world.w1', '7,0')).b instanceof Uint8Array);
check('a world store lists its keys', (await V.list('cragmoor', 'world.w1')).length === 300 && (await V.storesOf('cragmoor')).includes('world.w1'));
check('its pieces wait to upload to the world', (await V.sync.dirtyOf('w:cragmoor/world.w1')).length === 300);
const value = { a: 1 };
const p = V.write('cragmoor', 'db', 'x', value);
value.a = 2;
await p;
check('a value is copied when written (later changes to it aren’t saved by accident)', (await V.read('cragmoor', 'db', 'x')).a === 1);
await V.dropStore('cragmoor', 'world.w1');
check('a dropped store is gone', !(await V.list('cragmoor', 'world.w1')).length);
check('values survive the trip to JSON and back', decode(JSON.parse(JSON.stringify(encode({ t: new Int16Array([-3, 4]), n: [1, { u: new Uint8Array([9]) }] })))).t[0] === -3);

// ---------------------------------------------------------------- a connection that stops answering
// A stand-in database: while stuck, nothing it's asked ever answers, until reset() tears it down (as aborting
// the transactions and closing the connection does).
function stuckBig() {
  const inner = memoryBig();
  let stuck = false, pending = [], resets = 0;
  const hang = (fn) => (...a) => (stuck ? new Promise((res, rej) => pending.push(rej)) : fn(...a));
  const b = { ...inner, kind: 'stuck', gen: 0 };
  for (const k of ['get', 'put', 'keys', 'entries', 'dirty', 'dirtyStores', 'metaGet', 'metaPut', 'metaAll']) b[k] = hang(inner[k]);
  b.reset = () => { resets++; b.gen++; stuck = false; const p = pending; pending = []; p.forEach((rej) => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); };
  return { b, inner, stick: () => { stuck = true; }, get resets() { return resets; } };
}
const S = stuckBig();
const V2 = createVault({ local: null, idb: null, report: false });
V2._setBig(S.b);
await V2.write('cragmoor', 'world.w2', 'meta', { name: 'Amber Mere' });
S.stick();
const late = V2.write('cragmoor', 'world.w2', '1,1', { b: [1] });     // stuck behind it
const t0 = Date.now();
const got = await V2.read('cragmoor', 'world.w2', 'meta', { timeout: 300 }).catch((e) => e);
check('a read on a stuck connection is answered on a fresh one (the world opens)', got?.name === 'Amber Mere' && S.resets >= 1, `${got?.name || got} after ${Date.now() - t0} ms`);
await late;
check('…and the write that was stuck lands too', S.inner.map.get('cragmoor/world.w2/1,1')?.v?.b?.[0] === 1);
// a database that never answers at all: the read fails in the end, with the name the game says why with
const V3 = createVault({ local: null, idb: null, report: false });
const dead = { ...memoryBig(), kind: 'dead', gen: 0, reset() { this.gen++; }, get: () => new Promise(() => {}) };
V3._setBig(dead);
const t1 = Date.now();
const e3 = await V3.read('cragmoor', 'world.w3', 'meta', { timeout: 100 }).catch((e) => e);
check('a database that never answers fails the read with StorageTimeout, after trying fresh connections', e3?.name === 'StorageTimeout' && Date.now() - t1 < 2000, `${e3?.name} after ${Date.now() - t1} ms`);
// writes never time out: a slow one still lands
const slow = memoryBig(), sp = slow.put;
slow.put = async (e) => { await wait(400); return sp(e); };
const V4 = createVault({ local: null, idb: null, report: false });
V4._setBig(slow);
await V4.write('snake', 'save', 'slot', { v: 1, data: 1 });
check('a slow write still lands', slow.map.get('snake/save/slot')?.v.data === 1);

// ---------------------------------------------------------------- status
const st = V.status();
check('status says when this device last saved, and that saving works', st.local.savedAt > Date.now() - 60e3 && st.local.ok === true && st.cloud.state === 'off');
let heard = 0;
const off = V.onStatus(() => heard++);
V.set('snake', 'store', 'x', 1);
await wait(10);
off();
check('…and tells listeners when it changes', heard >= 1);

done();
