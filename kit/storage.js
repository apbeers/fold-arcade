// What a game gets for keeping things (k.store, k.deviceStore, k.save, k.scores, k.db, k.worlds) and the
// arcade's settings, all on the vault (vault.js: where and how everything is stored, and synced online).
// This file owns the game-facing rules: save versions and conversions, kept copies, high-score tables.
//
// Names (vault.js): k.store '<id>/store/<key>', k.deviceStore '<id>/device/<key>' (this phone only),
// k.save '<id>/save/slot' (+ '<id>/stats/save', a small index for the home screen), kept copies
// '<id>/keep/save.kept.v<N>' and 'save.backup.v<N>' (this phone only), k.scores '<id>/scores/list', k.db
// '<id>/db/<key>', a world '<id>/world.<world id>/<key>', settings 'platform/settings/<name>', k.prefs
// '<id>/settings/<key>.phone' or '.computer' (prefs.js).

import { vault as V, PLATFORM, requestPersistence, worldUUID } from './vault.js';
import { cloud } from './vault-cloud.js';
import { isReadOnly } from './health.js';
import { makePrefs } from './prefs.js';

export { requestPersistence };

// ---------------------------------------------------------------- arcade-wide settings
const DEFAULTS = { sound: true, music: true, lefty: false, buttons: {}, stats: false, favorites: [] };   // buttons: input.remap
const BY_KIND = new Set(['stats']), prefs = makePrefs(PLATFORM);      // its own for phones and for computers (prefs.js)
export const settings = {
  get(name) { const d = DEFAULTS[name] ?? null; return BY_KIND.has(name) ? prefs.get(name, d) : V.get(PLATFORM, 'settings', name, d); },
  set(name, value) { if (BY_KIND.has(name)) prefs.set(name, value); else V.set(PLATFORM, 'settings', name, value); },
};

// ---------------------------------------------------------------- k.store, k.deviceStore
export function makeStore(id, v = V) {
  return {
    get: (key, fallback = null) => v.get(id, 'store', key, fallback),
    set: (key, value) => v.set(id, 'store', key, value),
    remove: (key) => v.del(id, 'store', key),
  };
}
// This device only, never synced: what tells it apart from the player's others. A choice of the player's is k.prefs.
export function makeDeviceStore(id, v = V) {
  return {
    get: (key, fallback = null) => v.get(id, 'device', key, fallback),
    set: (key, value) => v.set(id, 'device', key, value),
    remove: (key) => v.del(id, 'device', key),
  };
}

// ---------------------------------------------------------------- k.save
// Read before the game starts (kit.js boot), so k.save.read() stays synchronous: the slot and its kept
// copies. A game never starts over a save that couldn't be read: while the phone's storage doesn't answer this
// keeps asking, for as long as it takes (the page says so and offers Try again: opening.js), and storage that
// answers with an error every time rejects, name 'StorageUnread'.
export async function openSaves(id, v = V) {
  const slot = { id, mem: new Map(), unread: false };
  for (let refused = 0; ;) {
    try {
      const s = await v.read(id, 'save', 'slot'), kept = await v.entries(id, 'keep', 'save.');
      if (s) slot.mem.set('slot', s);
      for (const [k, val] of kept) slot.mem.set(k, val);
      break;
    } catch (e) {
      console.warn(`${id}: saves not read`, e);
      if (!/StorageTimeout|AbortError/.test(e?.name) && ++refused >= 3) throw Object.assign(new Error('The save couldn’t be read'), { name: 'StorageUnread', cause: e });
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  slot.json = JSON.stringify(slot.mem.get('slot')?.data);
  // A newer save from another device (the cloud) while the game is open is never written over: it waits in
  // slot.newer, and the kit offers it (kit.js). If the game saves over it after all, it's put aside first.
  slot.off = v.onChange((c) => {
    if (c.space !== id || c.store !== 'save' || c.key !== 'slot') return;
    v.read(id, 'save', 'slot').then((s) => {
      if (c.from === 'cloud' && s && JSON.stringify(s.data) !== slot.json) { slot.newer = s; slot.onNewer?.(s); } else if (c.from !== 'cloud') { slot.newer = null; if (s) slot.mem.set('slot', s); else slot.mem.delete('slot'); slot.json = JSON.stringify(s?.data); }
    }, () => {});
  });
  return slot;
}

// k.save: one save slot holding the game in progress. The game supplies the data through its save(k) hook;
// the kit writes it (kit.js), and on the next launch hands it back to load(data, k).
//   version: game.saveVersion; migrations: game.saveMigrations = { 2: (data) => newData, ... }, each from the
//   version before; a save several versions old runs them one after another.
// A save is never lost to an update: before converting, the original is copied to keep 'save.backup.v<N>';
// if a conversion (or the game's load) fails, it's moved to 'save.kept.v<N>' and the game starts fresh. Every
// launch with an empty slot tries the kept saves again, so a fixed conversion brings them back.
export function makeSave(id, version = 1, migrations = {}, slot = null, v = V) {
  slot ||= { id, mem: new Map(), unread: true };
  const mem = slot.mem;
  const put = (k, s) => {
    mem.set(k, s);
    if (k === 'slot') {
      slot.json = JSON.stringify(s.data);
      const newer = slot.newer;
      if (newer) { slot.newer = null; v.keepCopy(id, 'save', 'slot', newer); }
      v.set(id, 'stats', 'save', { at: s.at || Date.now(), v: s.v });
      if (slot.unread) { slot.writing = setAside(s).catch(() => {}); return true; }
      slot.writing = v.write(id, 'save', 'slot', s).catch(() => {});
    } else v.write(id, 'keep', k, s).catch(() => {});
    return true;
  };
  const drop = (k) => {
    mem.delete(k);
    if (k === 'slot') slot.json = undefined;
    if (k === 'slot' && slot.newer) return;        // (what's stored is another device's newer save: not ours to clear)
    if (k === 'slot') { v.set(id, 'stats', 'save', { cleared: true, at: Date.now() }); slot.writing = v.remove(id, 'save', 'slot').catch(() => {}); } else v.remove(id, 'keep', k).catch(() => {});
  };
  // (never read: what's there is put aside first, and as long as it can't be, nothing is written over it)
  async function setAside(s) {
    const old = await v.read(id, 'save', 'slot');
    if (old) await v.write(id, 'keep', `save.unread.${old.at || Date.now()}`, old);
    slot.unread = false;
    await v.write(id, 'save', 'slot', mem.get('slot') || s);
  }
  const keptKeys = () => [...mem.keys()].filter((k) => k.startsWith('save.kept.v')).sort().reverse();
  function upgrade(s) {
    if (!s || typeof s !== 'object' || typeof s.v !== 'number' || s.v > version) return null;
    if (s.v === version) return s;
    let data = JSON.parse(JSON.stringify(s.data));
    for (let n = s.v + 1; n <= version; n++) {
      if (typeof migrations[n] !== 'function') throw new Error(`no conversion to save version ${n}`);
      data = migrations[n](data);
      if (data == null) throw new Error(`conversion to version ${n} returned nothing`);
    }
    return { v: version, at: s.at, data, from: s.v };
  }
  return {
    read() {
      const s = mem.get('slot');
      if (s) {
        if (s.v === version) return s;
        try {
          const up = upgrade(s);
          if (up) { if (!isReadOnly(id)) { put(`save.backup.v${s.v}`, s); put('slot', up); } return up; }
        } catch (e) { console.warn(`${id}: save conversion failed, kept for a later update`, e); }
        this.keep(s);
        return null;
      }
      // nothing in the slot: try saves an earlier update couldn't convert
      for (const k of keptKeys()) {
        try {
          const up = upgrade(mem.get(k));
          if (up && up.v === version) { if (!isReadOnly(id)) { put('slot', up); drop(k); } return up; }
        } catch { /* still can't: leave it kept */ }
      }
      return null;
    },
    // Put a save aside (its conversion or load failed) without losing it.
    keep(s = mem.get('slot')) {
      if (!s || isReadOnly(id)) return;
      put(`save.kept.v${s.v ?? 0}`, s);
      drop('slot');
    },
    // Out of the way for good (the game breaks with it every time): listed in Settings → Saved games, and not tried
    // again by itself. False: it couldn't be kept, and is still the save.
    async putAside() {
      const s = mem.get('slot');
      if (!s || isReadOnly(id) || !await v.keepCopy(id, 'save', 'slot', s)) return false;
      drop('slot');
      await slot.writing;
      return true;
    },
    // Nothing played since it was read or last written: not written again (a new time would beat real progress
    // made on another device).
    write(data) { return isReadOnly(id) ? false : mem.has('slot') && !slot.unread && slot.json === JSON.stringify(data) ? true : put('slot', { v: version, at: Date.now(), data }); },
    // The player chose to go on with the game that's open: the next write counts, with nothing new in it too.
    chosen() { slot.json = undefined; },
    clear() { if (!isReadOnly(id) && mem.has('slot')) drop('slot'); },
    exists() { return !!mem.get('slot'); },
    // Another device's newer save, here since the game opened (or null), and being told of one.
    newer: () => slot.newer || null,
    onNewer(fn) { slot.onNewer = fn; },
    // Resolves once what's been written has landed.
    flushed() { return Promise.resolve(slot.writing).then(() => v.idle()); },
  };
}

// Is there a game in progress for this id? (The home screen asks without loading the game.)
export function hasSave(id, v = V) {
  const s = v.get(id, 'stats', 'save', null);
  return !!s && !s.cleared;
}
// What's saved for a game, as JSON text (Settings, tests), or null.
export async function peekSave(id, v = V) {
  const s = await v.read(id, 'save', 'slot');
  return s ? JSON.stringify(s) : null;
}

// ---------------------------------------------------------------- k.scores
// A top-10 high-score table, synced (two devices' tables merge: vault-cloud.js mergers.scores).
//   k.scores.submit(score, { level: 3 })  -> { rank, best } rank is 0-based, -1 if it didn't place
//   k.scores.best / k.scores.list
export function makeScores(id, size = 10, v = V) {
  const read = () => { const l = v.get(id, 'scores', 'list', []); return Array.isArray(l) ? l : []; };
  return {
    get list() { return read().slice(); },
    get best() { return read()[0]?.score ?? 0; },
    submit(score, extra = {}) {
      if (!(score > 0)) return { rank: -1, best: false };
      let list = read();
      const best = score > (list[0]?.score ?? 0);
      const entry = { score, at: Date.now(), ...extra };
      list.push(entry);
      list.sort((a, b) => b.score - a.score || a.at - b.at);
      list = list.slice(0, size);
      if (!isReadOnly(id)) v.set(id, 'scores', 'list', list);
      return { rank: list.indexOf(entry), best };
    },
    reset() { if (!isReadOnly(id)) v.set(id, 'scores', 'list', []); },
  };
}
export const bestScore = (id, v = V) => { const l = v.get(id, 'scores', 'list', []); return (Array.isArray(l) && l[0]?.score) || 0; };

// ---------------------------------------------------------------- k.db
// A game's big data (levels, recordings), async, synced: get/set/del/keys(prefix)/clear. Values can be
// anything structured-clonable (typed arrays too). get(key, { timeout }) gives up on a read the phone's
// storage never answers (after trying a fresh connection) with name 'StorageTimeout'. A write the phone
// keeps refusing is reported and rejects: the game keeps the data and tries again.
export function makeDB(id, v = V) {
  const s = v.store(id, 'db');
  return { get: s.get, set: s.set, del: s.del, keys: s.keys, entries: s.entries, clear: async () => { for (const k of await s.keys('')) await s.del(k); } };
}

// ---------------------------------------------------------------- k.worlds
// A game's worlds, each its own store, saved in pieces (the game's keys: 'meta', one per changed chunk, ...)
// and synced to that world's store on the server (shared with its members).
//   k.worlds.store(id)        { get(key, { timeout }), set, del, keys(prefix), entries(prefix) }
//   k.worlds.name(id, name)   the name it's registered under online
//   await k.worlds.losing(id) before a Delete: who loses the world, and the words to ask with. { role: 'owner' |
//                             'member', shared, unsure (it can't be known now: taken for shared), names, verb:
//                             'Delete' | 'Leave', title, text: [short lines] }. Always show them: they say who and how to undo it
//   await k.worlds.remove(id, { everyone })   archived (never deleted: Settings → Archived saves brings it back) and
//                             gone from the player's lists, on all their devices and for everyone in it; a friend's is
//                             only left. everyone: the player was asked with losing()'s words; without it a world
//                             others are in is not touched. false: it wasn't removed
//   await k.worlds.ids()      worlds with anything stored on this phone
//   await k.worlds.fresh(id)  get what other devices saved of it, for at most 1.5 s: call it before opening a world.
//                             A world's own save is its 'meta' piece: if a newer one arrives while it's being
//                             played, the kit asks the player which to go on with
//   k.worlds.mine(id)         this player's own record in a world: { get(), set(value) }, whatever is theirs and not
//                             the world's (bag, position, health, progress). Each player of a shared world has
//                             their own, on all their devices, and nobody else can write it. wrote(key): the last
//                             version of a piece this player wrote (null: never; undefined: can't tell now), for
//                             converting a shared piece that used to hold it
//   await k.worlds.gone()     worlds that were here and were deleted or left elsewhere (take them off your own list)
//   k.worlds.newId()          a new world's id (a UUID: the same id online)
//   k.worlds.playing(id, { name })   the world being played now (null: none): the pause menu's Invite,
//                             what friends see ("Cragmoor · Misty Heath"), and its picture (taken by the kit)
//   k.worlds.current          { id, name } or null
//   await k.worlds.converting(id)   its saves are about to be rewritten by a new version: online, how it was is kept
//   k.worlds.basis()          the world being played was opened after its owner took it back to an earlier day (a number, 0: never).
//   await k.worlds.basisOf(id)      …and as it is now. A copy of the world the game keeps elsewhere, saved with another basis,
//                             is from before that: it must not go over the world
//   await k.worlds.list()     every world of this game this device knows, its own and friends' shared ones:
//                             [{ id, uuid, name, role: 'owner' | 'member', owner, shared, here: [players in it
//                             now], picture, local (stored here) }] (online facts when there's a connection)
//   k.worlds.uuid(id)         its id online (k.online.create({ id }))
//   await k.worlds.picture(id)   its picture (a small JPEG data URL) or null
export const PICTURE_KEY = 'kit.picture';
export function makeWorlds(id, v = V, c = cloud) {
  const ok = (wid) => typeof wid === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(wid);
  const handles = new Map();
  const fns = new Set();
  const api = {
    current: null,
    playing(wid, { name = null } = {}) {
      api.current = wid && ok(wid) ? { id: wid, name: name || null } : null;
      c?.playing?.(id, api.current?.id || null);
      for (const fn of fns) { try { fn(api.current); } catch (e) { console.warn(e); } }
    },
    uuid: (wid) => worldUUID(id, wid),
    onPlaying: (fn) => { fns.add(fn); return () => fns.delete(fn); },
    async picture(wid) { try { return ok(wid) ? (await api.store(wid).get(PICTURE_KEY, { timeout: 3000 })) || null : null; } catch { return null; } },
    async list({ online = true } = {}) {
      const out = new Map();
      for (const wid of await api.ids()) out.set(wid, { id: wid, local: true });
      for (const [cid, m] of (await v.sync?.meta.all().catch(() => [])) || []) {
        const pre = `w:${id}/world.`;
        if (!cid.startsWith(pre) || !m || m.deleted || m.gone || m.archived || m.blocked) continue;
        const wid = cid.slice(pre.length);
        out.set(wid, { ...(out.get(wid) || { id: wid }), uuid: m.uuid, name: m.name, role: m.role || 'owner', owner: m.owner || null });
      }
      let live = null;
      if (online && c?.player?.()) {
        try { live = (await Promise.race([c.request('GET', `/api/worlds?game=${encodeURIComponent(id)}`), new Promise((r) => setTimeout(() => r(null), 4000))]))?.worlds || null; } catch { live = null; }
      }
      const me = c?.player?.()?.id;
      for (const w of live || []) {
        if (!w.persistent) continue;
        const wid = (await c.localWorld(w.id)) || w.id;
        const was = out.get(wid) || { id: wid };
        out.set(wid, { ...was, uuid: w.id, name: w.name, role: w.role, owner: w.owner, members: w.members, here: (w.here || []).filter((h) => h.player !== me) });
      }
      const rows = [...out.values()];
      for (const r of rows) {
        r.role ||= 'owner';
        r.shared = r.role === 'member' || (r.members || 0) > 1;
        r.here ||= [];
        r.picture = r.local ? await api.picture(r.id) : null;
      }
      return rows;
    },
    store(wid) {
      if (!ok(wid)) throw new TypeError(`not a world id: ${wid}`);
      if (!handles.has(wid)) handles.set(wid, v.store(id, `world.${wid}`));
      return handles.get(wid);
    },
    mine(wid) {
      const store = api.store(wid), own = () => { const p = v.get('platform', 'device', 'cloud.last', null); return p ? `player.${p}` : null; };
      return {
        async get() { const key = own(); return (key && await store.get(key)) ?? await store.get('player.me'); },
        async set(value) {
          const key = own();
          await store.set(key || 'player.me', value);
          if (key && await store.get('player.me') != null) await v.sync.applyCloud(`${id}/world.${wid}/player.me`, null, false, true);   // (now under their id)
        },
        wrote: (key) => (c?.wroteLast ? c.wroteLast(id, wid, key) : Promise.resolve(undefined)),
      };
    },
    // The newest of this world from the other devices, if it comes quickly: before opening it. Never fails.
    fresh(wid, ms = 1500) { return ok(wid) && c?.fresh ? c.fresh([`w:${id}/world.${wid}`], ms) : Promise.resolve(false); },
    name(wid, name) { if (ok(wid)) c?.worldName(id, wid, name).catch(() => {}); },
    async losing(wid) {
      const s = await c.sharing(id, wid), name = (await v.sync.meta.get(`w:${id}/world.${wid}`))?.name || (await api.store(wid).get('meta', { timeout: 3000 }).catch(() => null))?.name || 'this world';
      const who = s.names.length > 3 ? `${s.names.slice(0, 2).join(', ')} and ${s.names.length - 2} others` : s.names.join(' and ').replace(/ and (?=.* and )/g, ', ');
      if (s.role === 'member') return { ...s, verb: 'Leave', title: `Leave ${name}?`, text: [`It leaves your worlds. ${who || 'Its owner'} keeps it as it is.`, `To come back, ask ${who || 'its owner'} for a new invite.`] };
      return { ...s, verb: 'Delete', title: `Delete ${name}?`, text: [
        s.unsure ? 'It goes for anyone else in it too.' : s.shared ? `It goes for everyone: ${who || 'the others in it'} too.` : 'It goes from all your devices.',
        'You can bring it back at any time:', 'Settings on the home screen, Archived saves.'] };
    },
    async remove(wid, { everyone = false } = {}) {
      if (!ok(wid)) return false;
      if (!everyone) { const s = await c.sharing(id, wid, { names: false }); if (s.shared && s.role !== 'member') return false; }
      await c.dropWorld(id, wid);
      return true;
    },
    // worlds this device had that were deleted or left (on another device, or by their owner): off the game's list too
    async gone() { const pre = `w:${id}/world.`; return (await v.sync.meta.all().catch(() => [])).filter(([cid, m]) => (m?.gone || m?.archived) && cid.startsWith(pre)).map(([cid]) => cid.slice(pre.length)); },
    converting: (wid) => c?.converting?.(id, wid)?.catch(() => {}),
    basis: () => c?.basis?.() || 0,
    basisOf: async (wid) => (await c?.rewoundOf?.(id, wid).catch(() => 0)) || 0,
    async ids() { const gone = new Set(await api.gone()); return (await v.storesOf(id)).filter((s) => s.startsWith('world.')).map((s) => s.slice(6)).filter((w) => !gone.has(w)); },
    newId() {
      const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
      return `${h()}${h()}-${h()}-4${h().slice(1)}-${'89ab'[Math.floor(Math.random() * 4)]}${h().slice(1)}-${h()}${h()}${h()}`;
    },
  };
  return api;
}

// ---------------------------------------------------------------- Settings → Saved games
// (clearing a game, erasing everything and bringing it back: archive.js)
// Saves put aside when two devices had different ones (vault.js keepCopy), newest first: [{ key, at, world }].
export async function savesAside(id, v = V) {
  const out = [];
  for (const [key, value] of await v.entries(id, 'keep', 'sync.')) {
    const m = /^sync\.(save\/slot|world\.[^/]+\/meta)\.(\d+)$/.exec(key);
    if (m) out.push({ key, at: +m[2], world: m[1] === 'save/slot' ? null : value?.name || 'A world' });
  }
  return out.sort((a, b) => b.at - a.at);
}
// Use one again; the save it replaces is put aside in its place.
export async function putBack(id, key, v = V) {
  const [, store, k] = /^sync\.(save|world\.[^/]+)\/(.+)\.\d+$/.exec(key), value = await v.read(id, 'keep', key), now = await v.read(id, store, k);
  if (now) await v.keepCopy(id, store, k, now);
  await v.write(id, store, k, store === 'save' ? { ...value, at: Date.now() } : { ...value, savedAt: Date.now() });
  if (store === 'save') v.set(id, 'stats', 'save', { at: Date.now(), v: value.v });
  await v.remove(id, 'keep', key);
}
export const gameBytes = (id, v = V) => v.bytes(id);
