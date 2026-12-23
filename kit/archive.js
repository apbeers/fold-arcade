// Archived saves: nothing a player saved is ever deleted, only taken out of use, and Settings → Archived saves puts it
// back, however long ago it was. Clear (a game), Erase all, and a world deleted here or elsewhere all end up here.
//
//   await archiveGame(id)             everything a game keeps (the save, scores, records) but its worlds, into one entry;
//                                     the id of the entry, or null when there was nothing. Works offline.
//   await clearGame(id)               the same, and its worlds, each an entry of its own. A world shared with anyone is
//                                     left alone (when the server can't be asked, so is any that has been online): it goes
//                                     only by its own Delete. { kept: [names], unsure }
//   await eraseAll(ids)               clearGame for every game, and the arcade's own settings. The sign-in stays.
//   await archivedSaves(ids)          [{ kind: 'game' | 'world', game, id, name, at, save, best, mine, owner, left, here, ready }], newest first
//   await restoreArchived(entry)      in use again, here and on the player's other devices; a world for everyone in it.
//                                     What it replaces is archived first; scores and play time are added together.
//
// A game's entry is a store of its own, '<game>/archive.<id>' (vault.js): the records under '<store>/<key>', and 'entry'
// = { at, n: how many, save: there was a game in progress, best: the best score }. It syncs, so it is on the player's
// other devices and survives a lost phone. The copies are written and checked before anything leaves its place, so an
// app closed half way loses nothing. A world isn't copied: it stays where it is, marked (vault-cloud.js dropWorld).

import { vault as V, PLATFORM, isWorldStore, isArchiveStore, splitName } from './vault.js';
import { cloud, mergers } from './vault-cloud.js';

const SMALL = ['settings', 'store', 'scores', 'stats'], BIG = ['save', 'db'];
// A game's records in use: [[store, key, value]]. Its graphics choice isn't one: Clear leaves it. (Of the copies kept aside, only the saves a new version couldn't
// convert: the game takes those up again by itself when it finds no save.)
async function inUse(id, v) {
  const out = [];
  for (const s of SMALL) if (s !== 'settings' || id === PLATFORM) for (const k of v.keys(id, s)) out.push([s, k, v.get(id, s, k)]);
  for (const s of BIG) for (const [k, val] of await v.entries(id, s)) out.push([s, k, val]);
  for (const [k, val] of await v.entries(id, 'keep', 'save.')) out.push(['keep', k, val]);
  return out;
}
export async function hasSaved(id, v = V) { return (await inUse(id, v)).length > 0; }

// copy: leave what's in use where it is. id: the entry's name (else a new one).
export async function archiveGame(game, { id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), copy = false } = {}, v = V) {
  const rows = await inUse(game, v);
  if (!rows.length) return null;
  const store = `archive.${id}`, best = rows.find(([s, k]) => s === 'scores' && k === 'list')?.[2]?.[0]?.score || 0;
  await Promise.all(rows.map(([s, k, val]) => v.write(game, store, `${s}/${k}`, val)));
  await v.write(game, store, 'entry', { at: Date.now(), n: rows.length, save: rows.some(([s, k]) => s === 'save' && k === 'slot'), best });
  if ((await v.list(game, store)).length !== rows.length + 1) throw new Error('It couldn’t be archived, so nothing was changed');
  if (!copy) for (const [s, k] of rows) await v.remove(game, s, k);
  return id;
}

async function worldsOf(game, v) {
  const ids = new Set((await v.storesOf(game)).filter(isWorldStore).map((s) => s.slice(6))), pre = `w:${game}/world.`;
  for (const [cid, m] of await v.sync.meta.all()) {
    if (!cid.startsWith(pre) || !m) continue;
    if (m.gone || m.deleted || m.archived) ids.delete(cid.slice(pre.length)); else ids.add(cid.slice(pre.length));
  }
  return [...ids];
}
const metaOf = (game, id, v) => v.sync.meta.get(`w:${game}/world.${id}`);
const nameOfWorld = async (game, id, m, v) => m?.name || (await v.read(game, `world.${id}`, 'meta').catch(() => null))?.name || 'A world';

export async function clearGame(game, v = V, c = cloud) {
  const kept = [], ids = await worldsOf(game, v);
  let unsure = false;
  const live = ids.length ? await c.sharedNow(game) : null;
  for (const id of ids) {
    const s = await c.sharing(game, id, { live, names: false });
    if (s.shared) { kept.push(await nameOfWorld(game, id, await metaOf(game, id, v), v)); unsure ||= s.unsure; } else await c.dropWorld(game, id, { alone: true });
  }
  await archiveGame(game, {}, v);
  return { kept, unsure };
}

// This device's own things that Erase leaves: who is signed in, what was already moved from older versions, the logs.
const STAYS = /^(cloud|server$|hello$|migrations$|id$|commit$|problems$|writer$|vault\.|unfinished\.)/;
export async function eraseAll(ids, v = V, c = cloud) {
  const kept = [];
  let unsure = false;
  for (const id of new Set([...ids, ...v.spaces()])) {
    const r = await clearGame(id, v, c);
    kept.push(...r.kept); unsure ||= r.unsure;
  }
  for (const k of v.keys(PLATFORM, 'device')) if (!STAYS.test(k)) v.del(PLATFORM, 'device', k);
  return { kept, unsure };
}

export async function archivedSaves(ids, v = V, c = cloud) {
  const out = [], seen = new Set(), games = new Set([...ids, PLATFORM]);
  for (const game of games) {
    for (const store of (await v.storesOf(game)).filter(isArchiveStore)) {
      const e = await v.read(game, store, 'entry');
      if (e) out.push({ kind: 'game', game, id: store.slice(8), at: e.at, save: !!e.save, best: e.best || 0, mine: true, ready: (await v.list(game, store)).length > e.n });
    }
  }
  for (const [cid, m] of await v.sync.meta.all()) {
    if (!cid.startsWith('w:') || !m?.archived) continue;
    const { space: game, store } = splitName(`${cid.slice(2)}/`), id = store.slice(6), here = (await v.list(game, store)).length > 0;
    seen.add(m.uuid);
    if (!here && !m.away) { if (m.role !== 'member') seen.delete(m.uuid); continue; }      // (nothing of it was ever here)
    out.push({ kind: 'world', game, id, uuid: m.uuid, at: m.archived, name: await nameOfWorld(game, id, m, v), mine: m.role !== 'member', owner: m.owner?.name || null, left: !!m.left, here, ready: true });
  }
  // the player's own deleted worlds that never were on this phone, or left it
  for (const w of (await c.archivedWorlds?.()) || []) {
    if (!seen.has(w.id) && games.has(w.game)) out.push({ kind: 'world', game: w.game, id: (await c.localWorld(w.id)) || w.id, uuid: w.id, at: Date.parse(w.archived) || 0, name: w.name, mine: true, owner: null, left: false, here: false, ready: true });
  }
  return out.sort((a, b) => b.at - a.at);
}

// Two devices' play stats as one: time added, unlocks joined.
const addStats = (a, b) => ({ ...a, ...b, plays: (a.plays || 0) + (b.plays || 0), seconds: (a.seconds || 0) + (b.seconds || 0), last: Math.max(a.last || 0, b.last || 0), got: { ...b.got, ...a.got } });
export async function restoreArchived(e, v = V, c = cloud) {
  if (e.kind === 'world') return c.restoreWorld(e.game, e.id, e.uuid);
  const store = `archive.${e.id}`, all = await v.entries(e.game, store), entry = all.find(([k]) => k === 'entry')?.[1], rows = all.filter(([k]) => k !== 'entry');
  if (!entry || all.length <= entry.n) throw new Error('It hasn’t all reached this device yet. Try again in a moment');
  if (!rows.some(([k]) => k === 'save/slot')) rows.splice(0, rows.length, ...rows.filter(([k]) => k !== 'stats/save'));      // (says only whether there's a game in progress: what is here now says it)
  const now = new Map((await inUse(e.game, v)).map(([s, k, val]) => [`${s}/${k}`, val]));
  if (rows.some(([k, val]) => /^(save|db|store|settings)\//.test(k) && now.has(k) && JSON.stringify(now.get(k)) !== JSON.stringify(val))) await archiveGame(e.game, { copy: true }, v);
  for (const [name, val] of rows) {
    const i = name.indexOf('/'), s = name.slice(0, i), k = name.slice(i + 1), had = now.get(name);
    const value = had == null ? val : s === 'scores' ? mergers.scores(had, val) : s === 'stats' && k.startsWith('dev.') ? addStats(val, had) : val;
    await v.write(e.game, s, k, value);
  }
  const back = new Set((await inUse(e.game, v)).map(([s, k]) => `${s}/${k}`));
  if (rows.some(([k]) => !back.has(k))) throw new Error('It couldn’t all be put back. It’s still in Archived saves: try again');
  for (const [k] of all) await v.remove(e.game, store, k);      // (in use again: it isn't in both places)
}
