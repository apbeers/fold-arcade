// A phone from before the vault (before 2026-12-21, commit 5f82746), as data: the localStorage keys and the
// IndexedDB 'fold-arcade' records the old kit wrote (git show 5f82746^:kit/storage.js, saves.js, db.js and
// games/cragmoor/worlds.js), with an old-style Cragmoor world made by the real game. Used by
// games/cragmoor/tests/migrate-legacy.mjs (fakes) and games/cragmoor/tests/migrate.cjs (a real browser's storage).
//
//   const phone = await legacyPhone();           { local: { 'fold-arcade.x': text }, kv: Map(key -> value), world }
//   fakeLocal(phone.local)                       a localStorage stand-in
//   fakeOldIdb(phone.kv, { none, failOn })       an IndexedDB factory with that one database, READ ONLY (a put throws)
//   encodeKv(phone.kv) / decodeKv(list)          for sending it into a page (typed arrays as base64)
//   snapshot(local, kv)                          a string to compare "nothing was touched"

import { loadGame } from '../../../../tools/tests/lib/kit-stub.mjs';
import { encode, decode } from '../../../../kit/vault.js';
import { SEED, flatSpot, fakeWorlds } from './cragmoor.mjs';
import { B } from '../../defs.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
export const OLD_WORLD = 'wlegacy01';
const R = 'fold-arcade.';
const j = JSON.stringify;

async function gz(text) {
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// A Cragmoor world made by the current game but in the formats of then (save 2, blocks 1), laid out in the old k.db keys ('save:<id>', '<id>:<piece>').
async function oldCragmoorWorld() {
  const g = await loadGame('cragmoor');
  const d = g.debug, db = fakeWorlds();
  Object.assign(d.F, { save: 2, world: 1 });
  g.k.worlds = db;
  d.reset(g.k, SEED);
  const play = async (secs) => { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } };
  for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
  d.S.startQueued = true;
  for (let i = 0; i < 600 && !(d.S.phase !== 'title' && d.world?.ready); i++) { g.game.update(1 / 60, g.k); await tick(); }
  const at = flatSpot(d);
  await play(0.3);
  const [x, y, z] = at;
  d.world.set(x, y + 1, z, B.ashplanks);
  d.S.player.hp = 13;
  await d.stashWorld();
  await tick(); await tick();
  const id = d.S.worldId, list = g.k.store.get('worlds', []);
  const rename = (s) => s.split(id).join(OLD_WORLD);
  const kv = new Map();
  for (const [k, v] of db.m) kv.set(`cragmoor:${rename(k)}`, v && typeof v === 'object' && v.worldId ? { ...v, worldId: OLD_WORLD } : v);
  const slot = { v: 2, at: Date.now(), data: { ...g.game.save(g.k), worldId: OLD_WORLD } };
  return { kv, slot, list: list.map((w) => (w.id === id ? { ...w, id: OLD_WORLD } : w)), block: [x, y + 1, z], blockId: B.ashplanks, hp: 13 };
}

export async function legacyPhone() {
  const w = await oldCragmoorWorld();
  const local = {}, kv = w.kv;
  const ls = (name, v) => { local[R + name] = j(v); };
  ls('settings', { sound: false, music: true, lefty: true, buttons: { a: 'b' }, stats: true, statsGen: 2, favorites: ['snake', 'cragmoor'] });
  ls('keys', { buttons: { a: ['KeyJ'] }, sens: 7 });
  ls('crease.v2', { '390x800': { axis: 'horizontal', frac: 0.5 } });
  ls('crease', { old: 1 }); ls('problems', [{ at: 'x', game: 'snake', text: 'old problem' }]); ls('updates', [{ at: 1 }]);
  ls('helper.done', true);
  // snake: the database's newest slot wins over an older save in localStorage; scores; stats; a kept copy
  ls('snake.save', { v: 1, at: 50, data: { from: 'localStorage', score: 1 } });
  ls('snake.save.idb', { n: 2, v: 1, at: 200, bytes: 40 });
  ls('snake.scores', [{ score: 90, at: 1 }, { score: 50, at: 2 }]);
  ls('snake.stats', { plays: 4, seconds: 300, last: 5, got: { first: 1000 } });
  ls('snake.stats-override', { on: true, gen: 2 });
  ls('snake.save.kept.v2', { v: 2, at: 9, data: { kept: true } });
  ls('snake.writer', { tab: 'x', at: 1 });
  ls('snake.speed', 3);
  kv.set('@save/snake/a', { n: 2, v: 1, at: 200, json: j({ v: 1, at: 200, data: { from: 'database a', score: 77 } }) });
  kv.set('@save/snake/b', { n: 1, v: 1, at: 100, json: j({ v: 1, at: 100, data: { from: 'database b' } }) });
  kv.set('@save/snake/ptr', { slot: 'a', n: 2, at: 200 });
  kv.set('@save/snake/backup.v1', { json: j({ v: 1, at: 10, data: { backup: true } }), at: 11 });
  // breakout: a single old "best" and a save only in localStorage
  ls('breakout.best', 120);
  ls('breakout.save', { v: 1, at: 300, data: { level: 4 } });
  // karts: a big k.store value (stub in localStorage, value in the database)
  ls('karts.laps', { $idb: 7 });
  kv.set('@store/karts/laps', { json: j([1, 2, 3]), at: 1 });
  // a game's k.db, with typed data
  kv.set('trucks:level:3', { cells: new Uint8Array([1, 2, 3, 250]), name: 'Three' });
  // cragmoor: its list, options and player id, the resume slot (gzip), the world
  ls('cragmoor.worlds', w.list);
  ls('cragmoor.opts', { shadows: false, v: 3 });
  ls('cragmoor.playerId', 'abc123');
  kv.set('@save/cragmoor/a', { n: 5, v: w.slot.v, at: w.slot.at, gz: await gz(j(w.slot)) });
  kv.set('@save/cragmoor/ptr', { slot: 'a', n: 5, at: w.slot.at });
  ls('cragmoor.save.idb', { n: 5, v: w.slot.v, at: w.slot.at, bytes: 1 });
  return { local, kv, world: { id: OLD_WORLD, block: w.block, blockId: w.blockId, hp: w.hp, slot: w.slot } };
}

export function fakeLocal(obj = {}) {
  const m = new Map(Object.entries(obj));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear(), _m: m,
  };
}

// The old database as an IndexedDB factory, read only: its get / getAllKeys answer, anything that would write throws.
//   none: there is no such database (databases() lists nothing; opening it would create one, which is refused)
//   failOn: (key) -> true: a read of that key fails
export function fakeOldIdb(kv, { none = false, failOn = null, noList = false } = {}) {
  const log = { opened: 0, created: 0 };
  const later = (fn) => setTimeout(fn, 0);
  const factory = {
    log,
    databases: noList ? undefined : async () => (none ? [] : [{ name: 'fold-arcade', version: 1 }]),
    open(name) {
      const req = { result: null, error: null };
      later(() => {
        if (name !== 'fold-arcade') { req.error = new Error('no such database'); req.onerror?.(); return; }
        if (none) {
          log.created++;
          req.transaction = { abort() {} };
          req.onupgradeneeded?.();
          req.error = Object.assign(new Error('aborted'), { name: 'AbortError' });
          req.onerror?.();
          return;
        }
        log.opened++;
        req.result = {
          objectStoreNames: { contains: (n) => n === 'kv' },
          close() {},
          transaction() {
            const t = { error: null };
            const reqs = [];
            t.objectStore = () => ({
              getAllKeys() { const r = { result: undefined, run: () => { r.result = [...kv.keys()].sort(); } }; reqs.push(r); return r; },
              get(k) { const r = { result: undefined, run: () => { if (failOn?.(k)) throw Object.assign(new Error('unreadable'), { name: 'UnknownError' }); r.result = kv.get(k); } }; reqs.push(r); return r; },
              put() { throw new Error('the old database must never be written'); }, delete() { throw new Error('the old database must never be written'); },
              clear() { throw new Error('the old database must never be written'); },
            });
            later(() => {
              try { for (const r of reqs) r.run(); } catch (e) { t.error = e; t.onerror?.(); t.onabort?.(); return; }
              t.oncomplete?.();
            });
            return t;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase() { throw new Error('the old database must never be deleted by the import'); },
  };
  return factory;
}

export const encodeKv = (kv) => [...kv].map(([k, v]) => [k, encode(v)]);
export const decodeKv = (list) => new Map(list.map(([k, v]) => [k, decode(v)]));
export const snapshot = (local, kv) => JSON.stringify([Object.entries(local).sort(), [...kv].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, encode(v)])]);
