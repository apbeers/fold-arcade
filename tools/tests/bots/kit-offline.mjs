// Contract of kit/offline.js, in plain Node with a stand-in for the browser's caches and network: a download
// that fails keeps the working copy and what already arrived, and the next try fetches only the rest, also when
// a newer version was published in between; nothing half-downloaded is ever switched to or left behind.
// (The real thing, with a service worker: browser/updates.cjs.)
//
//   node tools/tests/bots/kit-offline.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { fakeCaches } from '../lib/fakecaches.mjs';

const store = fakeCaches();
globalThis.caches = store;
let down = () => false, asked = [];
globalThis.fetch = async (url) => {
  const path = new URL(url).pathname.replace(/^.*\/(?=[^/]+$)/, '');
  asked.push(path);
  await null;
  if (down(path)) throw new TypeError('Load failed');
  return new Response(`${path} ${new URL(url).searchParams.get('check')}`);
};
const { syncAll, offlineState } = await import('../../../kit/offline.js');

const names = Array.from({ length: 12 }, (_, i) => `f${i}.js`);
const version = (hash, files) => ({ platform: { hash, size: files.length, files: files.map(([p, h]) => [p, 1, h]) }, games: {} });
const v1 = version('aaa', names.map((n) => [n, `${n}-1`]));
const v2 = version('bbb', names.map((n, i) => [n, `${n}-${i < 3 ? 2 : 1}`]));
const v3 = version('ccc', names.map((n, i) => [n, `${n}-${i < 6 ? 3 : 1}`]));
const mine = async () => (await store.keys()).filter((k) => k.startsWith('fa-platform-')).sort().join();
const text = async (cache, n) => (await [...store.all.get(cache)].find(([k]) => k.endsWith(`/${n}`))?.[1].clone().text());

// ---- the very first download breaks off
down = (p) => p === 'f7.js';
let r = await syncAll({ manifest: v1 });
check('a download with a file missing fails', r.platform instanceof Error && !(await offlineState()).groups.platform);
const first = asked.length;
asked = []; down = () => false;
r = await syncAll({ manifest: v1 });
check('the next try asks only for what is missing', first >= 11 && r.platform === 'updated' && asked.join() === 'f7.js', `${first} files, then ${asked.join()}`);
check('…and the phone then has all of it', store.all.get('fa-platform-aaa')?.size === 12 && (await offlineState()).groups.platform.cache === 'fa-platform-aaa');

// ---- the connection goes: it stops asking, and carries on from there
asked = []; let n = 0; down = () => ++n > 1;
r = await syncAll({ manifest: v3 });
const lost = asked.length;
check('with the connection gone it stops soon', r.platform instanceof Error && lost < 7, `${lost} asked`);
check('…and the old version is still the one in use', (await offlineState()).groups.platform.cache === 'fa-platform-aaa' && store.all.get('fa-platform-aaa').size === 12);
asked = []; down = () => false;
r = await syncAll({ manifest: v3 });
check('…then it fetches only the changed files it lacks', r.platform === 'updated' && asked.length === 5, asked.join());
check('…and the copies it no longer needs are gone', (await mine()) === 'fa-platform-ccc', await mine());

// ---- a newer version is published before the first one finished
await syncAll({ manifest: v1 });
down = (p) => p === 'f0.js'; await syncAll({ manifest: v2 });          // f1, f2 of v2 arrive
const v2b = version('ddd', names.map((n, i) => [n, `${n}-${i === 5 ? 9 : i < 3 ? 2 : 1}`]));
asked = []; down = () => false;
r = await syncAll({ manifest: v2b });
check('a newer version uses what the unfinished one already fetched', r.platform === 'updated' && asked.sort().join() === 'f0.js,f5.js', asked.join());
check('…with the right contents', (await text('fa-platform-ddd', 'f1.js')) === 'f1.js f1.js-2' && (await text('fa-platform-ddd', 'f5.js')) === 'f5.js f5.js-9' && (await text('fa-platform-ddd', 'f8.js')) === 'f8.js f8.js-1');
check('…and nothing of either older one stays', (await mine()) === 'fa-platform-ddd' && !Object.keys((await offlineState()).partial || {}).length, await mine());

// ---- no connection at all with an unfinished one: nothing already fetched is lost
down = (p) => p === 'f11.js'; await syncAll({ manifest: v3 });
down = () => true; const v3b = version('eee', names.map((n, i) => [n, `${n}-${i < 1 ? 8 : i < 6 ? 3 : 1}`]));
await syncAll({ manifest: v3b });
asked = []; down = () => false;
r = await syncAll({ manifest: v3b });
check('failing again, on a newer version, loses nothing that had arrived', r.platform === 'updated' && asked.join() === 'f0.js', asked.join());

// ---- the phone's storage is full: half a download doesn't sit on the space saves need
const open = store.open;
store.open = async (name) => { const c = await open(name); return name === 'fa-platform-aaa' ? { ...c, put: async () => { throw new DOMException('full', 'QuotaExceededError'); } } : c; };
r = await syncAll({ manifest: v1 });
check('with no room left the unfinished download is dropped, the working copy stays', r.platform instanceof Error && (await mine()) === 'fa-platform-eee' && !(await offlineState()).partial.platform, await mine());
done();
