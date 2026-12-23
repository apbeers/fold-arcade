// The vault's contract on the phone (kit/vault.js), no server: the naming convention, small and big stores,
// device-only records never marked for upload, deletes that upload as tombstones, reads that answer from the
// write queue, many writes in one transaction, and a connection that stops answering (bug: "The phone's
// storage isn't answering"): a read times out, the stuck connection is torn down, the read is answered on a
// fresh one and the queued writes still land.
//
//   node kit/tests/vault.mjs

import '../../tools/tests/lib/clock.mjs';
import { createVault, memoryBig, nameOf, cloudOf, isDeviceOnly, encode, decode } from '../vault.js';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const V = createVault({ local: null, idb: null, report: false });

// ---------------------------------------------------------------- naming
check('names are <space>/<store>/<key>', nameOf('dots', 'store', 'best') === 'dots/store/best');
check('a game store syncs to the game, a world store to the world, device and keep stores nowhere',
  cloudOf('dots', 'store') === 'g:dots' && cloudOf('platform', 'settings') === 'g:platform' && cloudOf('cube', 'world.abc') === 'w:cube/world.abc'
  && cloudOf('cube', 'device') === null && cloudOf('dots', 'keep') === null && isDeviceOnly('device'));
let threw = 0;
for (const bad of [['Dots', 'store', 'x'], ['dots', 'stuff', 'x'], ['dots', 'store', ''], ['dots', 'world.a b', 'x'], ['snake_x', 'store', 'x']]) { try { V.set(...bad, 1); } catch { threw++; } }
check('names outside the convention are refused', threw === 5, threw);
threw = 0;
try { V.set('dots', 'save', 'x', 1); } catch { threw++; }
try { V.get('dots', 'db', 'x'); } catch { threw++; }
check('big stores are only reached asynchronously', threw === 2);

// ---------------------------------------------------------------- small stores
V.set('dots', 'store', 'speed', 3);
V.set('dots', 'device', 'graphics', 'low');
const raw = (n) => V.sync.recOf(n);
check('a small record reads back at once', V.get('dots', 'store', 'speed') === 3 && V.get('dots', 'store', 'nope', 'fb') === 'fb');
check('a synced record waits to upload; a device record never does', (await raw('dots/store/speed')).d === 1 && !(await raw('dots/device/graphics')).d);
check('…and only the synced one is listed for upload', (await V.sync.dirtyOf('g:dots')).map((d) => d.key).join() === 'speed');
await V.sync.markPushed('dots/store/speed', (await raw('dots/store/speed')).at, 7);
check('uploaded: clean, with its revision', !(await raw('dots/store/speed')).d && (await raw('dots/store/speed')).r === 7);
V.del('dots', 'store', 'speed');
check('deleting an uploaded record leaves a tombstone to upload', (await raw('dots/store/speed')).x === 1 && (await raw('dots/store/speed')).d === 1 && V.get('dots', 'store', 'speed') === null && !V.keys('dots', 'store').includes('speed'));
V.set('dots', 'store', 'tmp', 1); V.del('dots', 'store', 'tmp');
check('deleting one never uploaded just removes it', (await raw('dots/store/tmp')) === null);

// ---------------------------------------------------------------- big stores
const big = memoryBig(), put = big.put;
let puts = 0;
big.put = (e) => { puts++; return put(e); };
V._setBig(big);
const writes = [];
for (let i = 0; i < 300; i++) writes.push(V.write('cube', 'world.w1', `${i},0`, { b: new Uint8Array([i & 255]) }));
check('a read answers from the write queue (no waiting behind the writes)', (await V.read('cube', 'world.w1', '5,0'))?.b?.[0] === 5);
await Promise.all(writes);
check('300 writes go in a few transactions, not 300', puts <= 3, `${puts} transactions`);
check('typed arrays come back as typed arrays', (await V.read('cube', 'world.w1', '7,0')).b instanceof Uint8Array);
check('a world store lists its keys', (await V.list('cube', 'world.w1')).length === 300 && (await V.storesOf('cube')).includes('world.w1'));
check('its pieces wait to upload to the world', (await V.sync.dirtyOf('w:cube/world.w1')).length === 300);
const value = { a: 1 };
const p = V.write('cube', 'db', 'x', value);
value.a = 2;
await p;
check('a value is copied when written (later changes to it aren’t saved by accident)', (await V.read('cube', 'db', 'x')).a === 1);
await V.dropStore('cube', 'world.w1');
check('a dropped store is gone', !(await V.list('cube', 'world.w1')).length);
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
await V2.write('cube', 'world.w2', 'meta', { name: 'Amber Mere' });
S.stick();
const late = V2.write('cube', 'world.w2', '1,1', { b: [1] });     // stuck behind it
const t0 = Date.now();
const got = await V2.read('cube', 'world.w2', 'meta', { timeout: 300 }).catch((e) => e);
check('a read on a stuck connection is answered on a fresh one (the world opens)', got?.name === 'Amber Mere' && S.resets >= 1, `${got?.name || got} after ${Date.now() - t0} ms`);
await late;
check('…and the write that was stuck lands too', S.inner.map.get('cube/world.w2/1,1')?.v?.b?.[0] === 1);
// a database that never answers at all: the read fails in the end, with the name the game says why with
const V3 = createVault({ local: null, idb: null, report: false });
const dead = { ...memoryBig(), kind: 'dead', gen: 0, reset() { this.gen++; }, get: () => new Promise(() => {}) };
V3._setBig(dead);
const t1 = Date.now();
const e3 = await V3.read('cube', 'world.w3', 'meta', { timeout: 100 }).catch((e) => e);
check('a database that never answers fails the read with StorageTimeout, after trying fresh connections', e3?.name === 'StorageTimeout' && Date.now() - t1 < 2000, `${e3?.name} after ${Date.now() - t1} ms`);
// writes never time out: a slow one still lands
const slow = memoryBig(), sp = slow.put;
slow.put = async (e) => { await wait(400); return sp(e); };
const V4 = createVault({ local: null, idb: null, report: false });
V4._setBig(slow);
await V4.write('dots', 'save', 'slot', { v: 1, data: 1 });
check('a slow write still lands', slow.map.get('dots/save/slot')?.v.data === 1);

// ---------------------------------------------------------------- status
const st = V.status();
check('status says when this device last saved, and that saving works', st.local.savedAt > Date.now() - 60e3 && st.local.ok === true && st.cloud.state === 'off');
let heard = 0;
const off = V.onStatus(() => heard++);
V.set('dots', 'store', 'x', 1);
await wait(10);
off();
check('…and tells listeners when it changes', heard >= 1);

{
  const { makeWorlds } = await import('../storage.js');
  const { worldUUID } = await import('../vault.js'), own = crypto.randomUUID();
  const W = makeWorlds('cube', createVault({ local: null, idb: null, report: false }), null);
  check('k.worlds.uuid: a world’s id online, the one it syncs under', W.uuid('old-id') === worldUUID('cube', 'old-id') && W.uuid(own) === own, W.uuid('old-id'));
}
done();
