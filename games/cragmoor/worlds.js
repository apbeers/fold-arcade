// Cragmoor: Worlds on this phone: starting and stopping one, the list of worlds, shared worlds (copies on every phone, merged when they meet).
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { World } from './world.js';
import { SEA, HEIGHT } from './defs.js';
import { column } from './gen.js';
import { S, world, R, kk, T, quietDrops, newState, newPlayer, toast, setS, setWorld, setQuietDrops } from './state.js';
import { popDrop } from './actions.js';
import { noteChange } from './farm.js';
import { clearMonsters, worldModeOf, peacefulIn, homeAfter } from './title.js';
import { openScreen, closeScreen, savedBag } from './screens.js';
import { wire, game } from './game.js';
import { F, upgradeSave, saveProblem, prepareWorld, splitSave, WorldKept } from './formats.js';
import { rle, decodeChunk } from './world.js';
import { inEffect } from './quality.js';

// ---------------------------------------------------------------- world setup

export function findSpawn(seed) {
  for (let r = 0; r < 4000; r += 16) {
    for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * 0.785) * r), z = Math.round(Math.sin(a * 0.785) * r);
      const c = column(seed, x, z);
      if (c.h > SEA + 1 && c.h < SEA + 30 && (c.biome === 0 || c.biome === 1)) return [x + 0.5, c.h + 1, z + 0.5];
    }
  }
  return [0.5, 90, 0.5];
}
export function startWorld(k, { freshChanges = false } = {}) {   // freshChanges: a copy just merged
  if (world) stopWorld();
  S.name ||= worldName(S.seed);
  setWorld(new World({
    seed: S.seed, halls: !!S.halls, worldId: S.worldId, db: worldStore(S.worldId), freshChanges, radius: inEffect().view, workers: !!R,
    chests: S.chests, growers: S.growers,
    onMesh: R ? (c, data) => R.setChunk(c, data) : null,
    onUnload: (c) => R?.removeChunk(c),
    onPop: (x, y, z, id) => popDrop(x, y, z, id),
    onChange: (x, y, z, id, old) => noteChange(x, y, z, id, old),
    onBad: () => { if (!S.badNoted) { S.badNoted = true; toast('A piece of this world couldn’t be read: it’s kept safe, made fresh for now', '#ffd08a'); } },
  }));
  if (!S.spawn) S.spawn = findSpawn(S.seed);
  world.track = !!S.shared;
  T?.attach(world);
  if (S.phase !== 'title') listWorld();
}

// ---------------------------------------------------------------- worlds on this phone
// Each world is its own store (k.worlds, kept and synced by the kit): 'meta' (its save, game.save()'s
// JSON), 'format', 'changes' and one piece per edited chunk (world.js, formats.js). The world being played is
// also the kit's save slot. The list is k.store 'worlds'. A shared world has the same id on every phone.
export const NAME_A = ['Amber', 'Mossy', 'Frost', 'Hollow', 'Copper', 'Misty', 'Sunken', 'Bramble', 'Ember', 'Silver', 'Windy', 'Quiet'];
export const NAME_B = ['Moor', 'Vale', 'Reach', 'Fen', 'Crag', 'Glen', 'Downs', 'Barrow', 'Heath', 'Tor', 'Mere', 'Hollows'];
export function worldName(seed) { return `${NAME_A[seed % 12]} ${NAME_B[Math.floor(seed / 12) % 12]}`; }
// A world's store, or null without the kit's (bots: the world keeps its chunks in memory).
export const worldStore = (id) => (kk?.worlds ? kk.worlds.store(id) : null);
export const memSaves = new Map();          // no k.worlds (bots): world saves kept in memory
// A world's save ('meta' in its store), and kept copies of it ('meta.v<n>').
export const worldSave = {
  get: (id, o) => (worldStore(id) ? worldStore(id).get('meta', o) : Promise.resolve(memSaves.get(id))),
  set: (id, d, key = 'meta') => (worldStore(id) ? worldStore(id).set(key, d) : Promise.resolve(void memSaves.set(key === 'meta' ? id : `${id}.${key}`, structuredClone(d)))),
};
// A world's save goes in two parts: the world's own, shared with everyone in it ('meta'), and this player's
// (bag, position, health, goals…: formats.js MINE), which only they write (k.worlds.mine).
const memMine = new Map();                  // no k.worlds (bots)
const mineIn = (id) => kk?.worlds?.mine?.(id) || { get: async () => memMine.get(id), set: async (v) => { memMine.set(id, structuredClone(v)); }, wrote: async () => undefined };
export async function saveWorld(id, d) {
  const [w, me] = splitSave(d);
  await Promise.all([worldSave.set(id, w), mineIn(id).set(me)]);
}
// This player's part of a world whose save (`d`) was just read: their own record. A world from before there
// were such records (d has a player: whoever saved last) is this player's if nobody shares it; else it's
// looked for where only they wrote: the kit's save, the last version of the world they saved, what the host
// kept for them. Null: they're new to it.
export async function myPart(id, d) {
  const own = await mineIn(id).get();
  if (own) return upgradeSave(own);
  const part = (x) => { const me = splitSave(upgradeSave(x))[1]; return me.player && Array.isArray(me.player.inv) ? me : null; };
  if (!d.shared) return d.player ? part(d) : null;
  let slot = null;
  try { slot = kk?.save?.read?.()?.data; } catch { /* none */ }
  const wrote = await mineIn(id).wrote('meta');
  const found = [slot?.worldId === id ? slot : null, wrote].filter((x) => x?.player).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
  if (found) return part(found);
  const kept = d.guests?.[(kk?.deviceStore || kk?.store)?.get('playerId', null)];
  if (kept?.inv) { const { bed, ...player } = kept; return { player, bed }; }
  // (converted by another player's phone first, and theirs can't be looked up now: not guessed, or their bag would be lost)
  if (!d.player) { if (wrote === undefined) throw new NeedsNet(); return null; }
  const friends = (await kk?.worlds?.list?.({ online: false }).catch(() => []))?.find((w) => w.id === id)?.role === 'member';
  return friends && wrote === null ? null : part(d);
}
class NeedsNet extends Error { constructor() { super('connect to the internet once, to open it with your own things'); } }
// Where someone new to a world starts: with an empty bag where it begins.
function newcomer(d) {
  const P = newPlayer(), [x, y, z] = d.spawn || findSpawn(d.seed);
  return { player: { x, y, z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: P.inv, armor: P.armor, hand: P.hand } };
}
export function worldList() { return kk?.store.get('worlds', []) || []; }
// What the player is told about a world that can't be opened yet.
export function keptMessage(name, e) {
  return e?.newer ? `${name} was saved by a newer Cragmoor: update the game to open it. It’s kept safe.`
    : `${name} needs an update to open; it’s kept safe.`;
}
function markKept(id, why) {
  if (!why && !worldList().some((w) => w.id === id && w.kept)) return;
  kk.store.set('worlds', worldList().map((w) => (w.id !== id ? w : why ? { ...w, kept: why } : (({ kept, ...rest }) => rest)(w))));
}
// Look over the worlds on the phone once the menu is up: one saved by a newer Cragmoor (a bigger
// version this phone once had) is marked kept safe before anyone picks it, so the list says so and
// Continue passes it by. Only reads; never changes a save.
let checked = false;
export async function checkWorlds(again = false) {
  if ((checked && !again) || !kk) return;
  checked = true;
  for (const w of worldList()) {
    if (w.kept) continue;
    try {
      const d = await worldSave.get(w.id);
      const fmt = worldStore(w.id) ? await worldStore(w.id).get('format') : null;
      if ((Number.isInteger(d?.sv) && d.sv > F.save) || (fmt?.v > F.world)) markKept(w.id, keptMessage(w.name || d?.name || 'This world', { newer: true }));
    } catch (e) { console.warn('Cragmoor: world not checked', w.id, e); }
  }
}
export function listWorld() {
  if (!S || S.phase === 'title') return;
  const list = worldList().filter((w) => w.id !== S.worldId);
  list.unshift({ id: S.worldId, name: S.name || worldName(S.seed), seed: S.seed, shared: !!S.shared, online: S.online || null, mode: worldModeOf(), day: (S.day || 0) + 1, at: Date.now() });
  kk.store.set('worlds', list);
  kk.worlds?.name(S.worldId, list[0].name);
}
// The app has opened with the kit's save of the world played last: nothing is played yet, so it stays put
// away. Only if it's newer than the world's own save (the app was closed before that was written) is it
// copied there, as it is: written again with a new time, it would beat what was played since on another device.
let adopting = null;
export function adoptSave(d) {
  const at = d.savedAt || 0, id = d.worldId;
  if (!worldList().some((w) => w.id === id)) kk.store.set('worlds', [{ id, name: d.name || worldName(d.seed), seed: d.seed, shared: !!d.shared, online: d.online || null, mode: d.creative ? 'creative' : d.peaceful ? 'peaceful' : 'survival', day: (d.day || 0) + 1, at }, ...worldList()]);
  adopting = worldSave.get(id, { timeout: 10000 }).then(async (had) => {
    const [w, me] = splitSave(d), mine = await mineIn(id).get();
    // (not one from before its owner took the world back to an earlier day)
    const same = (d.basis || 0) === ((await kk.worlds?.basisOf?.(id)) || 0);
    if (!had || ((had.savedAt || 0) < at && same)) await worldSave.set(id, w);
    if (!mine || (mine.savedAt || 0) < at) await mineIn(id).set(me);
  })
    .catch((e) => console.warn('Cragmoor: the last save wasn’t copied to its world', e));
  return adopting;
}
// Worlds deleted or left on another device (or by their owner) go from the list here too.
export async function dropGone() {
  const gone = new Set((await kk?.worlds?.gone?.()) || []);
  if (!gone.size || !worldList().some((w) => gone.has(w.id))) return;
  for (const id of gone) forgetSlot(id);
  kk.store.set('worlds', worldList().filter((w) => !gone.has(w.id) || (w.id === S.worldId && S.phase !== 'title')));
}
// Put the world being played away (it stays in the list).
export function stashWorld() {
  if (!S || S.phase === 'title' || !world) return Promise.resolve();
  const d = game.save(kk);
  listWorld();
  return saveWorld(S.worldId, d);
}
// Open a world from the phone. Resolves true once it's open. Never fails silently: anything that
// stops it says why. From the main menu a game played together left over from before is ended first
// (you're on the menu, so it's over); while really playing together, leave first.
// Said where the player will see it: on the main menu as its notice, else a toast; and noted for
// Settings → Copy report.
function tell(text, color = '#ffd08a') {
  if (S?.phase === 'title') S.notice = { text, t: 8 };
  else toast(text, color);
  try { kk?.problem?.(`Cragmoor: ${text}`); } catch { /* no diagnostics (bots) */ }
}
export function switchWorld(id) {
  const name = worldList().find((w) => w.id === id)?.name || 'the world';
  return kk.going.to({
    title: `Opening ${name}`, what: 'world', words: 'One moment…', secs: 9, most: Infinity, run: (g) => openWorld(id, g),
    stopped: () => { if (loading === id) backToMenu(); },
    failed: (e) => {
      const why = noAnswer(e) ? 'This device’s storage isn’t answering, so the world didn’t open. Try again, or close Cragmoor and open it again: your world is safe.'
        : `Couldn’t open that world: ${e?.message || e}`;
      kk?.problem?.(`Cragmoor: ${why}`);
      return why;
    },
  }).then((ok) => !!ok);
}
const noAnswer = (e) => e?.code === 'late' || /StorageTimeout|AbortError/.test(e?.name);
let loading = null;                    // the world whose ground is being read: still a wait with a Cancel
function backToMenu() {
  const id = loading;
  loading = null;
  stopWorld();
  game.init(kk);
  homeAfter(id);
}
// g: the kit's wait (k.going). Once it's stopped (Cancel, another world picked) nothing more is opened.
// A newer copy of the world you're in came down (the kit asks: game.newer). Opened only a moment ago, with nothing
// done in it yet, it's simply opened again: a friend who has just left it, or your other phone, saved it as you came in.
export function reopenNewer(id) {
  if (!S || S.worldId !== id || S.phase !== 'play' || T?.s || (!S.player.frozen && ((S.playT || 0) > 5 || world?.pendingWrites.size))) return false;
  S.phase = 'title';                    // (not the world in progress any more: nothing of it is saved over the newer one)
  switchWorld(id);
  return true;
}
async function openWorld(id, g) {
  if (T && !T.clearStale()) { tell('Stop playing together first (Players tab)'); return false; }
  if (id === S.worldId && S.phase !== 'title') return true;         // it's the one you're in
  await adopting;
  await kk?.worlds?.fresh?.(id);       // played on another device? the newest of it, if it comes quickly
  g.say('Reading it…');
  let raw = await worldSave.get(id);
  if (!raw) g.say('Getting it from online…');
  if (!raw && g.on && await kk?.worlds?.fresh?.(id, 60000)) raw = await worldSave.get(id);   // a friend's world, here for the first time: it comes down now
  if (!g.on) return false;
  if (!raw) {
    // a friend's world (k.worlds.list) that hasn't come down to this phone yet, or one deleted here
    tell(worldList().some((w) => w.id === id) ? 'That world isn’t on this phone any more' : 'Nobody is playing that world now, and it hasn’t reached this phone yet. Try again when your friend is in it', '#ff9a8a');
    return false;
  }
  // convert its save first; if that can't be done yet it stays as it is, for a later update
  let d;
  try {
    d = upgradeSave(raw);
    if (!d || typeof d.seed !== 'number') throw new WorldKept('bad save');
    d = { ...d, ...(await myPart(id, d) || newcomer(d)), sv: d.sv, savedAt: d.savedAt };
    const bad = saveProblem(d);
    if (bad) throw new WorldKept(bad);
  } catch (e) {
    if (e instanceof NeedsNet) throw e;
    const entry = worldList().find((w) => w.id === id);
    const why = keptMessage(entry?.name || raw.name || 'This world', e);
    console.warn('Cragmoor: world save kept safe', id, e);
    markKept(id, why);
    tell(why);
    return false;
  }
  if (raw.sv !== d.sv) await kk?.worlds?.converting?.(id);
  if (raw.sv !== d.sv) await worldSave.set(id, raw, `meta.v${Number.isInteger(raw.sv) ? raw.sv : 1}`);   // the original, until it's played
  await stashWorld();
  if (!g.on) return false;
  // (a friend's world that came down to this phone is kept under its own id here, whatever the owner's is)
  if (d.worldId !== id) d = { ...d, worldId: id };
  try { game.load(d, kk); } catch (e) {
    // it didn't load after all: its save stays as it is on the phone; back to the menu
    console.warn('Cragmoor: world did not load, kept safe', id, e);
    const why = keptMessage(d.name || 'This world', e);
    stopWorld();
    game.init(kk);
    markKept(id, why);
    S.notice = { text: why, t: 12 };
    kk?.problem?.(`Cragmoor: ${why}`);
    return false;
  }
  loading = id;
  g.say('Reading the ground…');
  const mine = world;
  await mine.opened;
  if (!g.on || world !== mine) return false;
  if (noAnswer(mine.failed)) throw mine.failed;
  loading = null;
  if (mine.failed) { parkWorld(mine.failed); return false; }
  markKept(id, null);
  toast(S.name);
  return true;
}

// Change a world on the phone that isn't open (Edit World): its name or mode. Only those top-level
// fields of its save change (they mean the same in every version), and its list entry.
export async function editWorld(id, change) {
  if (id === S.worldId && S.phase !== 'title') {
    const { peaceful, ...rest } = change;
    Object.assign(S, rest);
    if (peaceful !== undefined) { S.worldPeaceful = !!peaceful; S.peaceful = !S.creative && peacefulIn(peaceful); }   // (what the world is made with; you keep your own mode)
    listWorld(); return true;
  }
  const raw = await worldSave.get(id);
  if (!raw) { toast('That world isn’t on this phone any more', '#ff9a8a'); return false; }
  if (upgradeProblem(raw)) { toast('That world needs an update before it can be changed', '#ffd08a'); return false; }
  const d = { ...raw, ...change };
  await worldSave.set(id, d);
  forgetSlot(id);
  kk.store.set('worlds', worldList().map((w) => (w.id === id ? { ...w, ...(change.name ? { name: change.name } : {}), mode: d.creative ? 'creative' : d.peaceful ? 'peaceful' : 'survival' } : w)));
  return true;
}
function upgradeProblem(raw) { try { upgradeSave(raw); return null; } catch (e) { return e; } }
// The kit's resume slot still holding a world that was changed or deleted from the menu: let it go,
// or reopening the app would bring the old one back (the world itself is in its store).
function forgetSlot(id) {
  try { if (kk?.save?.read?.()?.data?.worldId === id) kk.save.clear(); } catch { /* nothing to forget */ }
}

// The world being opened couldn't be (its blocks need a conversion this version doesn't have,
// or one failed): keep everything as it is, say so, and go back to the title with a new world.
// Picking it again (after an update) tries again.
export function parkWorld(e) {
  if (loading === S.worldId) return;             // (still being opened: openWorld says it)
  const id = S.worldId, name = S.name || worldName(S.seed);
  const why = keptMessage(name, e);
  if (T?.active) T.end(why);
  // what was loaded (nothing has moved: the world never opened), kept unless the phone has it already
  const d = game.save(kk);
  if (d) worldSave.get(id).then((had) => (had == null ? saveWorld(id, d) : null)).catch(() => {});
  stopWorld();
  const old = worldList().find((w) => w.id === id) || {};
  game.init(kk);                  // the main menu, with a new world behind it (the kept one is stopped, so not stashed)
  kk.store.set('worlds', [{ ...old, id, name, seed: d?.seed ?? old.seed ?? 0, shared: !!d?.shared, kept: why }, ...worldList().filter((w) => w.id !== id)]);
  homeAfter(id);
  S.notice = { text: why, t: 12 };
  toast(why, '#ffd08a');
  try { kk?.problem?.(`Cragmoor: ${why}`); } catch { /* bots */ }
}
// Archived, not deleted (Settings → Archived saves).
export async function deleteWorld(id) {
  if (id === S.worldId && S.phase !== 'title') return;
  await adopting;
  forgetSlot(id);
  kk.store.set('worlds', worldList().filter((w) => w.id !== id));
  if (kk.worlds) await kk.worlds.remove(id, { everyone: true }); else memSaves.delete(id);      // (asked: title.js deleteOwn)
}

// ---------------------------------------------------------------- shared worlds
// A chest's contents changed (since the copies last met).
export function markChest(key) { if (world?.track) (S.chestChanged ||= {})[key] = 1; }

// What this phone's copy of a shared world has changed since it last met the others: { save,
// changes: [x, y, z, id, meta, ...], chests: { key: slots | null } }, or null if there's no copy.
export async function copyOf(id) {
  let save, changes;
  await kk?.worlds?.fresh?.(id);
  if (S.worldId === id && world && S.phase !== 'title') { save = game.save(kk); changes = world.changeList(); }
  else {
    if (!worldList().some((w) => w.id === id)) return null;
    save = await worldSave.get(id);
    if (!save) return null;
    // our copy in this version's formats first; one that can't be converted yet isn't shared
    try {
      save = upgradeSave(save);
      const { sv, savedAt } = save;
      save = { ...splitSave(save)[0], ...await myPart(id, save).catch(() => null), sv, savedAt };
      if (worldStore(id)) await prepareWorld(worldStore(id), id, { rle, decode: decodeChunk });
    } catch (e) {
      console.warn('Cragmoor: shared world copy kept safe', id, e);
      return { kept: keptMessage(save.name || 'Your copy of this world', e) };
    }
    changes = (worldStore(id) ? await worldStore(id).get('changes') : null) || [];
  }
  const chests = {};
  for (const key of Object.keys(save.chestChanged || {})) chests[key] = save.chests?.[key] || null;
  return { save, changes: Array.from(changes), chests };
}

// This player's own record in a world this phone has no copy of (it's on their other devices), in this version's
// format, or null; { kept } if it can't be converted yet (as copyOf).
export async function ownRecord(id) {
  const own = await mineIn(id).get();
  if (!own) return null;
  try { return upgradeSave(own); } catch (e) { return { kept: keptMessage('Your bag in this world', e) }; }
}

// The host: another copy's changes come in. Where both changed the same block or chest, ours stays.
export async function applyMerge(m) {
  const keep = [];
  const list = m.changes || [];
  for (let i = 0; i < list.length; i += 5) if (!world.changes.has(`${list[i]},${list[i + 1]},${list[i + 2]}`)) keep.push(...list.slice(i, i + 5));
  setQuietDrops(true);
  try { await world.editAnywhere(keep); } finally { setQuietDrops(false); }
  let chests = 0;
  for (const [key, slots] of Object.entries(m.chests || {})) {
    if (S.chestChanged?.[key]) continue;
    if (slots) S.chests[key] = slots; else delete S.chests[key];
    markChest(key); chests++;
  }
  return { blocks: keep.length / 5, conflicts: (list.length - keep.length) / 5, chests };
}

// A guest: into the shared world, as the host has it. Our copy (if any) gives our bag; the
// world it held is now merged and comes over from the host.
// stay: we were already playing in it, and only fetch it again: as we are, where we are.
export function enterShared(w, m, copy, who = 'the host', own = null, { stay = false } = {}) {
  if (stay) { closeScreen(S); copy = { save: game.save(kk) }; }
  if (S.worldId !== w.worldId) stashWorld();
  stopWorld();
  const opts = S.opts;
  setS(newState(w.seed));
  wire();
  S.opts = opts;
  Object.assign(S, { halls: !!w.halls, worldId: w.worldId, name: w.name, shared: true, time: m.time, day: m.day, spawn: m.spawn, chests: m.chests || {}, growers: m.growers || {}, chestChanged: {} });
  applyMode(m.mode, { join: true });
  const P = S.player;
  const me = copy?.save?.player ? copy.save : own?.player ? own : null;
  const mine = me?.player || m.you;
  if (mine) { const { bed, ...rest } = mine; Object.assign(P, rest); }
  // where you could start: next to a player already here (the host's spot), or where this copy last had you
  S.joining = { who, near: [...w.at], left: usableSpot(mine) ? [mine.x, mine.y, mine.z] : null, never: !mine };
  S.bed = (me || m.you)?.bed || null;
  for (const k of ['stats', 'goals', 'seen', 'placedKinds']) if (me?.[k]) S[k] = structuredClone(me[k]);
  [P.x, P.y, P.z] = w.at;
  Object.assign(P, { frozen: true, vx: 0, vy: 0, vz: 0, flying: false });
  if (!(P.hp > 0)) Object.assign(P, { hp: 20, food: 20, air: 10 });       // (left while down: up again)
  S.phase = 'play';
  startWorld(kk, { freshChanges: true });
  const scanned = kk?.launch?.scanned;       // a friend's code: straight in beside them, nothing asked
  if (scanned) kk.launch.scanned = false;
  if (stay && S.joining.left) chooseJoin('left', { remember: false });
  else if (scanned) chooseJoin('near', { remember: false });
  else askJoinSpot();
}

// ---------------------------------------------------------------- where you appear when you join
// A spot a player could stand at: real numbers, inside the world's height. (Whether it is inside blocks or
// over a drop is settled when its ground has loaded: the frozen step in game.js update.)
export function usableSpot(p) {
  return !!p && [p.x, p.y, p.z].every(Number.isFinite) && p.y > 0 && p.y < HEIGHT - 2 && Math.abs(p.x) < 1e7 && Math.abs(p.z) < 1e7;
}
const JOIN_KEY = 'joinAt';       // k.store: the player's last choice, 'near' | 'left'
function placeAt([x, y, z]) { Object.assign(S.player, { x, y, z, vx: 0, vy: 0, vz: 0, frozen: true, flying: false }); }
// The player picked (or the step was closed: next to a player). Returns where they now are.
export function chooseJoin(how, { remember = true } = {}) {
  const j = S.joining;
  if (!j) return null;
  S.joining = null;
  let at = j.near, said = null;
  if (how === 'left') {
    if (j.left) at = j.left;
    else said = j.never ? `You haven’t been in this world before: you’re next to ${j.who}` : `Where you left off isn’t available: you’re next to ${j.who}`;
  }
  if (remember) kk?.store?.set(JOIN_KEY, how === 'left' ? 'left' : 'near');
  placeAt(at);
  if (said) toast(said, '#ffd08a');
  return { at, fellBack: !!said };
}
// The two-choice step, Cragmoor's own screen over the world as it loads (screens.js 'joinspot').
export function askJoinSpot() {
  const j = S.joining;
  if (!j) return;
  const last = kk?.store?.get(JOIN_KEY, 'near') === 'left' ? 'left' : 'near';
  const done = (how) => { chooseJoin(how); closeScreen(S); };
  openScreen(S, 'joinspot', {
    only: true, cursor: last === 'left' ? 1 : 0, text: `You’re joining ${S.name}`,
    choices: [
      { label: `Next to ${j.who}`, main: last === 'near', go: () => done('near') },
      { label: 'Where I left off', sub: j.left ? null : (j.never ? 'You haven’t been here yet' : 'Not available'), main: last === 'left', go: () => done('left') },
    ],
    onClose: () => chooseJoin('near', { remember: false }),   // ✕, B or a tap outside: next to a player, not remembered
  });
}

// ---------------------------------------------------------------- playing together
// What a guest's host keeps for them.
export function playerState() {
  const P = S.player;
  return { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: savedBag(S), armor: P.armor, hand: P.hand, bed: S.bed || null };
}

// The host's setting for this world (Creative, the time lock, the mode it was made with). Your own Survival
// or Peaceful is yours and goes with you into every world (title.js peacefulIn); the host's choice never
// replaces it, joining or later.
export function applyMode(m, { join = false } = {}) {
  S.creative = !!m.creative; S.timeLock = !!m.timeLock;
  if (join || m.peaceful !== undefined) S.worldPeaceful = !!m.peaceful;
  S.peaceful = !S.creative && peacefulIn(S.worldPeaceful);
  if (!S.creative) S.player.flying = false;
}

export function stopWorld() {
  if (!world) return;
  world.flush();
  for (const c of world.chunks.values()) R?.removeChunk(c);
  world.stop();
  setWorld(null);
}
