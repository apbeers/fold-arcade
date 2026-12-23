// Daily snapshots: every game's saves and every world as they were at the end of each day they were played, kept by
// the kit alone (no game knows of it), and put back from Settings (earlier-days.js).
//
//   await keepDays(game)                 when a game opens (kit.js), and when it is come back to: keeps how it was left on an
//                                        earlier day, if anything changed since the last one kept. Never throws
//   await gameDays(game)                 [{ id, at, why }] of a game's saves, newest first (why: null, or 'back': before going back)
//   await restoreGame(game, id)          the game in progress, its records and progress as they were. Best scores, trophies and
//                                        play time are never taken back
//   await dayWorlds(game)                [{ id, name, owner, mine, online }] of the worlds in use here; mine: theirs to take back
//   await localWorldDays(game, world)    [{ id, at, why }] of a world, kept on this device
//   await restoreLocalWorld(game, world, id)   the world as it was, all but what each player carries; its owner only
//
// Where: a game's saves go in a synced store of their own, '<game>/archive.day<date><time>' (vault.js; as archive.js
// does), so they are on this device, on the server and on the player's other devices. A world is too big for a copy a
// day to be sent: the server keeps the days of one that is online (server/saves/points.py, no copy at all), and
// each device that plays in it keeps its own in '<game>/keep/day.<world>.<at>.<bytes>', one record. They are copies: old ones
// make room for new ones, and for a save when the device is full.
// A game that has worlds is kept by world: its other saves only say which worlds there are.
// Putting one back first keeps how it is now, the same way, so that can be undone too.

import { vault as V, isWorldStore, isDayStore, sizeOf } from './vault.js';
import { cloud } from './vault-cloud.js';
import { isReadOnly } from './health.js';
import { PICTURE_KEY } from './storage.js';

const KEEP = 14, ROOM = 3e6;                    // days of a game's saves, and bytes for them all (they count towards the player's room online)
const KEEP_WORLD = 7, WORLD_ROOM = 60e6;        // days of a world on a device, and bytes for all of a game's
const SAID = [['stats', 'save'], ['stats', 'continue']];      // what the home screen says of the save: goes with it
const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const recAt = async (v, name) => { const r = await v.sync.recOf(name); return r && !r.x ? r.at || 0 : 0; };
const worldIds = async (game, v) => (await v.storesOf(game)).filter(isWorldStore).map((s) => s.slice(6));

// ---------------------------------------------------------------- a game's saves
async function saved(game, v) {
  const rows = [];
  for (const k of v.keys(game, 'store')) rows.push(['store', k, v.get(game, 'store', k)]);
  for (const s of ['save', 'db']) for (const [k, val] of await v.entries(game, s)) rows.push([s, k, val]);
  if (rows.length) for (const [s, k] of SAID) { const val = v.get(game, s, k); if (val != null) rows.push([s, k, val]); }
  return rows;
}
async function newestOf(game, rows, v) {
  let at = 0;
  for (const [s, k] of rows) if (s !== 'stats') at = Math.max(at, await recAt(v, `${game}/${s}/${k}`));
  return at;
}
async function dayStores(game, v) {
  const out = [];
  for (const store of (await v.storesOf(game)).filter(isDayStore)) {
    const e = await v.read(game, store, 'entry');
    if (e?.day) out.push({ id: store.slice(8), store, at: e.at, n: e.n, bytes: e.bytes || 0, why: e.why || null });
  }
  return out.sort((a, b) => b.at - a.at);
}
async function keepGame(game, v, { now = Date.now(), why = null } = {}) {
  const rows = await saved(game, v);
  if (!rows.length) return false;
  const at = await newestOf(game, rows, v), had = await dayStores(game, v);
  if (!at || had[0]?.at >= at || (!why && dayOf(at) === dayOf(now))) return false;
  // (named by what it is of: two devices keeping the same day make one)
  const id = `day${dayOf(at)}${at.toString(36)}`, store = `archive.${id}`, names = new Set(rows.map(([s, k]) => `${s}/${k}`)), bytes = sizeOf(rows);
  for (const k of await v.list(game, store)) if (!names.has(k)) await v.remove(game, store, k);      // (one begun when the app was closed)
  await Promise.all(rows.map(([s, k, val]) => v.write(game, store, `${s}/${k}`, val)));
  await v.write(game, store, 'entry', { day: true, at, n: rows.length, bytes, ...(why ? { why } : {}) });
  if ((await v.list(game, store)).length !== rows.length + 1) throw new Error('A copy of how it is now couldn’t be kept, so nothing was changed');
  let n = 1, sum = bytes;
  for (const old of had) if (++n > KEEP || (sum += old.bytes) > ROOM) for (const k of await v.list(game, old.store)) await v.remove(game, old.store, k);
  return true;
}
export async function gameDays(game, v = V) { return (await dayStores(game, v)).map(({ id, at, why }) => ({ id, at, why })); }
export async function restoreGame(game, id, v = V) {
  const store = `archive.${id}`, all = await v.entries(game, store), entry = all.find(([k]) => k === 'entry')?.[1], rows = all.filter(([k]) => k !== 'entry');
  if (!entry?.day || rows.length < entry.n) throw new Error('It hasn’t all reached this device yet. Try again in a moment');
  await keepGame(game, v, { why: 'back' });
  const then = new Set(rows.map(([k]) => k)), now = await saved(game, v);
  for (const [name, val] of rows) {
    const i = name.indexOf('/'), s = name.slice(0, i), k = name.slice(i + 1);
    // (the newest now, as far as any other device can tell)
    await v.write(game, s, k, s === 'save' && k === 'slot' && val && typeof val === 'object' ? { ...val, at: Date.now() } : val);
  }
  for (const [s, k] of now) if (!then.has(`${s}/${k}`)) { if (s === 'stats' && k === 'save') v.set(game, s, k, { cleared: true, at: Date.now() }); else await v.remove(game, s, k); }
  await v.idle();
}

// ---------------------------------------------------------------- worlds, on this device
const keyOf = (world, at, bytes, why) => `day.${world}.${at}.${bytes}${why ? `.${why}` : ''}`;
const partsOf = (key) => { const [, world, at, bytes, why] = /^day\.([^.]+)\.(\d+)\.(\d+)(?:\.(\w+))?$/.exec(key) || []; return world && { world, at: +at, bytes: +bytes, why: why || null, key }; };
const copies = async (game, v, world = null) => (await v.list(game, 'keep', world ? `day.${world}.` : 'day.')).map(partsOf).filter(Boolean).sort((a, b) => b.at - a.at);
async function keepWorld(game, world, v, { now = Date.now(), why = null } = {}) {
  const meta = `${game}/world.${world}/meta`, at = await recAt(v, meta), had = await copies(game, v, world);
  if (!at || had[0]?.at >= at || (!why && dayOf(at) === dayOf(now))) return false;
  const rows = (await v.entries(game, `world.${world}`)).filter(([k]) => k !== PICTURE_KEY);
  if (await recAt(v, meta) !== at) { if (why) throw new Error('This world is being saved just now. Try again in a moment'); return false; }      // (half of one save and half of the next is no copy)
  await v.write(game, 'keep', keyOf(world, at, sizeOf(rows), why), { at, rows });
  for (const old of had.slice(KEEP_WORLD - 1)) await v.remove(game, 'keep', old.key);
  return true;
}
// All of a game's copies within `room`: the oldest go first, never a world's newest.
async function makeRoom(game, v, room = WORLD_ROOM) {
  const all = await copies(game, v), newest = new Map();
  for (const c of all) if (!newest.has(c.world)) newest.set(c.world, c);
  let sum = all.reduce((n, c) => n + c.bytes, 0);
  for (const c of all.reverse()) if (sum > room && newest.get(c.world) !== c) { await v.remove(game, 'keep', c.key); sum -= c.bytes; }
}
export async function dayWorlds(game, v = V) {
  const pre = `w:${game}/world.`, metas = new Map((await v.sync.meta.all()).filter(([cid]) => cid.startsWith(pre)).map(([cid, m]) => [cid.slice(pre.length), m]));
  const out = [];
  for (const id of new Set([...await worldIds(game, v), ...metas.keys()])) {
    const m = metas.get(id);
    if (m?.archived || m?.deleted || m?.gone || (!m?.registered && !(await v.list(game, `world.${id}`)).length)) continue;
    out.push({ id, name: m?.name || (await v.read(game, `world.${id}`, 'meta'))?.name || 'A world', owner: m?.owner?.name || null, mine: m?.role !== 'member', online: !!m?.registered });
  }
  return out;
}
export async function localWorldDays(game, world, v = V) { return (await copies(game, v, world)).map(({ key, at, why }) => ({ id: key, at, why })); }
export async function restoreLocalWorld(game, world, key, v = V, c = cloud) {
  const cid = `w:${game}/world.${world}`, m = await v.sync.meta.get(cid), store = `world.${world}`;
  if (m?.role === 'member') throw new Error('Only its owner can take this world back');
  if (m?.registered) {
    const live = await c.sharedNow(game);
    if (!live) throw Object.assign(new Error('This needs the internet'), { offline: true });
    const here = live.get(m.uuid)?.here || [];
    if (here.length) throw Object.assign(new Error('playing'), { code: 'playing', body: { names: here.map((h) => h.name).filter(Boolean) } });
    await c.syncNow();                          // (what the others changed is part of how it is now)
  }
  const copy = await v.read(game, 'keep', key);
  if (!copy?.rows) throw new Error('That day isn’t on this device any more');
  await keepWorld(game, world, v, { why: 'back' });
  const theirs = (k) => k.startsWith('player.') || k === PICTURE_KEY, then = new Map(copy.rows.filter(([k]) => !theirs(k))), now = Date.now();
  for (const k of await v.list(game, store)) if (!theirs(k) && !then.has(k)) await v.remove(game, store, k);
  for (const [k, val] of then) if (k !== 'meta') await v.write(game, store, k, val);
  const meta = then.get('meta');                // (last: with it the world is that day's. And its newest save, whatever another copy says)
  await v.write(game, store, 'meta', typeof meta?.savedAt === 'number' ? { ...meta, savedAt: now } : meta);
  await v.idle();
}

// ---------------------------------------------------------------- by itself
export async function keepDays(game, v = V, { now = Date.now() } = {}) {
  if (isReadOnly(game)) return;
  try {
    const worlds = await worldIds(game, v);
    if (!worlds.length) { await keepGame(game, v, { now }); return; }
    let kept = false;
    for (const w of worlds) kept = await keepWorld(game, w, v, { now }) || kept;
    if (kept) await makeRoom(game, v);
  } catch (e) { console.warn(`${game}: no snapshot of the last day kept`, e); }
}
// A device with no room left for a save (vault.onFull): all but the newest copy of each world go.
export async function dropCopies(v = V) { for (const game of v.spaces()) await makeRoom(game, v, 0).catch(() => {}); }
