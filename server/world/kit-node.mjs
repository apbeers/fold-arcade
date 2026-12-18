// A stand-in for the arcade's kit (`k`) on the server, so a game's own code can run headless in Node:
// no screen, no sound, no input. One per room. Storage is the room's: k.db is given (RPC to Django
// in main.mjs, a Map in tests), k.store is kept in memory and written through to k.db as `store:<key>`.
//
//   const { game, mod, k } = await loadGame('cragmoor', { db, gameRoot })
//
// Every load gets its own copy of the game's modules (a game keeps its state in module variables):
// a resolve hook passes the entry's ?inst= query on to each relative import inside games/, as the
// test bots do (tools/tests/lib/kit-stub.mjs).

import { pathToFileURL, fileURLToPath } from 'node:url';
import * as nodeModule from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
globalThis.Path2D ||= class { moveTo() {} lineTo() {} closePath() {} };

// Where the game code is: GAME_ROOT (relative to where node runs), else server/game (the Heroku
// build copies games/ and kit/ there), else the repo root (running from a checkout).
export function gameRoot() {
  if (process.env.GAME_ROOT) return resolve(process.cwd(), process.env.GAME_ROOT);
  const built = join(here, '..', 'game');
  return existsSync(join(built, 'games')) ? built : join(here, '..', '..');
}

let hooked = false;
// Runs in-thread with registerHooks (Node 22.15+, the only way on Node 26), or on the loader thread with
// the older register(), which gets the same function's source.
function instUrl(spec, ctx, r) {
  const m = ctx.parentURL && ctx.parentURL.match(/[?&]inst=([^&]+)/);
  if (m && (spec.startsWith('./') || spec.startsWith('../')) && r.url.startsWith('file:') && !r.url.includes('?')
      && r.url.includes('/games/') && !r.url.includes('/kit/')) return { ...r, url: r.url + '?inst=' + m[1] };
  return r;
}
function addHook() {
  if (nodeModule.registerHooks) {
    nodeModule.registerHooks({ resolve: (spec, ctx, next) => instUrl(spec, ctx, next(spec, ctx)) });
  } else {
    nodeModule.register('data:text/javascript,' + encodeURIComponent(
      `${instUrl}\nexport async function resolve(spec, ctx, next) { return instUrl(spec, ctx, await next(spec, ctx)); }`));
  }
}

// Typed arrays travel as { $ta: 'Uint8Array', d: '<base64>' } (as kit/backup.js does).
export function encode(v) {
  if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') };
  if (v instanceof ArrayBuffer) return { $ta: 'ArrayBuffer', d: Buffer.from(v).toString('base64') };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = encode(v[k]); return o; }
  return v;
}
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (typeof v.$ta === 'string' && typeof v.d === 'string') {
      const b = Buffer.from(v.d, 'base64');
      const bytes = new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      if (v.$ta === 'ArrayBuffer') return bytes.buffer;
      const T = globalThis[v.$ta];
      return typeof T === 'function' && T.BYTES_PER_ELEMENT ? new T(bytes.buffer, 0, bytes.byteLength / T.BYTES_PER_ELEMENT) : bytes;
    }
    const o = {};
    for (const k of Object.keys(v)) o[k] = decode(v[k]);
    return o;
  }
  return v;
}

export async function loadGame(id, { db, root = gameRoot(), autosaveSecs = 60 } = {}) {
  if (!hooked) { hooked = true; addHook(); }
  const kitUrl = (f) => pathToFileURL(join(root, 'kit', f)).href;
  const { Session, Smooth } = await import(kitUrl('session.js'));
  const mod = await import(`${pathToFileURL(join(root, 'games', id, 'game.js')).href}?inst=${Date.now()}${Math.random().toString(36).slice(2)}`);
  const store = {};
  if (db) for (const key of await db.keys('store:')) store[key.slice(6)] = await db.get(key);
  const none = { held: () => false, pressed: () => false, dir: () => ({ x: 0, y: 0 }), axis: () => 0, look: () => ({ x: 0, y: 0 }), pointer: () => ({ x: 0, y: 0, down: false, pressed: false, released: false }) };
  const net = { pairing: false, link: null, Smooth };
  net.session = (opts) => new Session(null, opts);
  const k = {
    headless: true, autosaveSecs, newGameMode: null,
    input: none,
    sound: { tone() {}, noise() {}, play() {}, loop: () => ({ set() {}, stop() {} }), setMuted() {} },
    music: { play() {}, set() {}, stop() {}, playing: () => false },
    store: {
      get: (key, d = null) => (key in store ? structuredClone(store[key]) : d),
      set: (key, v) => { store[key] = structuredClone(v); db?.set(`store:${key}`, v).catch(() => {}); return true; },
      remove: (key) => { delete store[key]; db?.del(`store:${key}`).catch(() => {}); },
    },
    db: db || null,
    save: { clear() {}, write() {}, read: () => null, keep() {}, exists: () => false },
    scores: { submit: () => ({ rank: -1, best: false }), best: 0, list: [] },
    fx: { burst() {}, text() {}, clear() {} },
    ui: { hudY: () => 49, menuFit: () => null, fitMenu: (ctx, fn) => fn(), menuPoint: (p) => p, text() {}, hud() {}, panel() {}, blink() {} },
    util: {}, achieve() {}, achieved: () => false,
    net, shake() {},
    width: 320, height: 225, insetTop: 40, cover: null, hudRight: 320, time: 0,
  };
  return { game: mod.default, mod, k, Session };
}
