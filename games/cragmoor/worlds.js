// Cragmoor: Worlds on this phone: starting and stopping one, the list of worlds, shared worlds (copies on every phone, merged when they meet).
// Split out of game.js; see games/cragmoor/AGENTS.md for the map.

import { noteTownChange } from './towns/damage.js';   // towns remember what's broken in their buildings (towns/)
import { spawnPoint } from './libraries.js';
import './book.js';      // (declare the player's own saved fields: the book, quests)
import './quests.js';
import { SAVED, saved, saveFields, loadFields } from './saved.js';
import { World } from './world.js';
import { viewRadius, S, world, R, kk, T, quietDrops, newState, toast, setS, setWorld, setQuietDrops } from './state.js';
import { popDrop } from './actions.js';
import { noteChange } from './farm.js';
import { noteFire } from './fire.js';
import { clearMonsters, modeOf, MODES, MODE_NAMES } from './title.js';
import { wire, game } from './game.js';
import { F, upgradeSave, saveProblem, prepareWorld, WorldKept } from './formats.js';
import { rle, decodeChunk } from './world.js';
import { cleanGen, presetGen, landDefaults, newWorldGen } from './worldgen.js';
import { recipeField } from './recipe.js';
import { landLocalAt, watchWorld, cleanEdits } from './edit/history.js';

// The world's land settings (worldgen.js), fixed when it's made: its chunks were built with them. A save
// from before lands has none: land 1 (1 here, so it's written back as 1 and never becomes land 2). A new
// world gets the Create page's choice (title.js), else the defaults.
export const landField = (v) => (typeof v === 'number' && v >= 2 ? landDefaults(Math.floor(v)) : v == null || v === 1 || typeof v !== 'object' || Array.isArray(v) ? 1 : cleanGen(v));
saved('gen', { fresh: () => newWorldGen(), clean: (v) => landField(v) });

// ---------------------------------------------------------------- world setup

// Where a new world's player begins: the same spot every time for a seed (libraries.js, so world generation
// can build the story's cottage near it).
export function findSpawn(seed) { return spawnPoint(seed).slice(); }
export function startWorld(k, { freshChanges = false } = {}) {   // freshChanges: a copy just merged
  if (world) stopWorld();
  S.name ||= worldName(S.seed);
  if (S.gen === undefined) S.gen = newWorldGen();   // a world just made (the default recipe's land)
  setWorld(new World({
    seed: S.seed, gen: S.gen, worldId: S.worldId, db: k.db, freshChanges, radius: viewRadius(S.opts), workers: !!R,
    chests: S.chests, growers: S.growers,
    onMesh: (c, data) => R?.setChunk(c, data),
    onUnload: (c) => R?.removeChunk(c),
    onPop: (x, y, z, id, meta, held) => popDrop(x, y, z, id, meta, held),
    onChange: (x, y, z, id, old, oldMeta) => { noteChange(x, y, z, id, old); noteFire(x, y, z, id, old); noteTownChange(x, y, z, id, old, oldMeta); },
    onBad: () => { if (!S.badNoted) { S.badNoted = true; toast('A piece of this world couldn’t be read: it’s kept safe, made fresh for now', '#ffd08a'); } },
    localAt: landLocalAt,                        // each region's land as it was first made (edit/history.js)
  }));
  watchWorld(world);
  if (!S.spawn) S.spawn = findSpawn(S.seed);
  world.track = !!S.shared;
  T?.attach(world);
  if (S.phase !== 'title') listWorld();
  setTimeout(() => world?.prune?.(worldList().map((w) => w.id)), 4000);
}

// ---------------------------------------------------------------- worlds on this phone
// The world being played is the kit's save; the others wait in k.db ("save:<id>"), listed in
// k.store 'worlds'. A shared world has the same id on every phone that has a copy.
export const NAME_A = ['Amber', 'Mossy', 'Frost', 'Hollow', 'Copper', 'Misty', 'Sunken', 'Bramble', 'Ember', 'Silver', 'Windy', 'Quiet'];
export const NAME_B = ['Moor', 'Vale', 'Reach', 'Fen', 'Crag', 'Glen', 'Downs', 'Barrow', 'Heath', 'Tor', 'Mere', 'Hollows'];
export function worldName(seed) { return `${NAME_A[seed % 12]} ${NAME_B[Math.floor(seed / 12) % 12]}`; }
export const memVault = new Map();          // no IndexedDB (Node): kept in memory
export const vault = {
  get: (key) => (kk.db ? kk.db.get(key) : Promise.resolve(memVault.get(key))),
  set: (key, v) => (kk.db ? kk.db.set(key, v) : Promise.resolve(memVault.set(key, structuredClone(v)))),
  del: (key) => (kk.db ? kk.db.del(key) : Promise.resolve(memVault.delete(key))),
};
export function worldList() { return kk?.store.get('worlds', []) || []; }

// Where a world came from (saved with it, and in its list entry): null for your own worlds (also when
// you host them for others), { kind: 'nearby', host } for a copy of a nearby phone's world you joined,
// { kind: 'online', server, host } for an online server's. Own worlds are Singleplayer's; copies are
// Multiplayer's (title.js).
saved('from', { fresh: () => null, clean: (v) => (v && typeof v === 'object' && (v.kind === 'nearby' || v.kind === 'online')
  ? { kind: v.kind, ...(typeof v.host === 'string' ? { host: v.host.slice(0, 40) } : {}), ...(typeof v.server === 'string' ? { server: v.server } : {}) } : null) });
// An online server's world id (server/world/cragmoor.mjs makes it from the server id).
export const onlineWorldId = (serverId) => 's' + String(serverId).replace(/[^a-z0-9]/gi, '').slice(0, 16).toLowerCase();
// A list entry's origin; copies from before origins were kept: an online server's by its id's shape
// (a nearby phone's copy can't be told from your own then, so it stays in Singleplayer).
export function originOf(w) {
  if (w?.from?.kind) return w.from;
  if (w?.shared && /^s[0-9a-f]{16}$/.test(w.id)) return { kind: 'online' };
  return null;
}
const newestFirst = (a, b) => (b.at || 0) - (a.at || 0);
export const ownWorlds = () => worldList().filter((w) => !originOf(w)).sort(newestFirst);
export const copiedWorlds = () => worldList().filter((w) => originOf(w)).sort(newestFirst);
// What the player is told about a world that can't be opened yet.
export function keptMessage(name, e) {
  return e?.newer ? `${name} was saved by a newer Cragmoor: update the game to open it. It’s kept safe.`
    : `${name} needs an update to open; it’s kept safe.`;
}
function markKept(id, why) {
  kk.store.set('worlds', worldList().map((w) => (w.id === id ? { ...w, kept: why } : w)));
}
// Worlds in k.db that the list doesn't have (brought back from the account's cloud saves by the
// kit, kit/online.js): add them, once a launch.
let adopted = false;
export async function adoptWorlds() {
  if (adopted || !kk?.db) return 0;
  adopted = true;
  let n = 0;
  try {
    const have = new Set(worldList().map((w) => w.id));
    for (const key of await kk.db.keys('save:')) {
      const id = key.slice(5);
      if (!/^[a-z0-9]+$/i.test(id) || have.has(id) || id === S?.worldId) continue;
      const d = await kk.db.get(key);
      if (!d || typeof d.seed !== 'number') continue;
      kk.store.set('worlds', [...worldList(), { id, name: d.name || worldName(d.seed), seed: d.seed, shared: !!d.shared }]);
      n++;
    }
  } catch (e) { console.warn('Cragmoor: worlds not checked', e); }
  return n;
}
export function listWorld() {
  if (!S || S.phase === 'title') return;
  const list = worldList().filter((w) => w.id !== S.worldId);
  if (!T?.dedicated) kk.store.set('lastMode', modeOf());      // a world you join next starts in the mode you last played
  list.unshift({ id: S.worldId, name: S.name || worldName(S.seed), seed: S.seed, shared: !!S.shared, mode: modeOf(), day: (S.day || 0) + 1, at: Date.now(), ...(S.from ? { from: S.from } : {}) });
  kk.store.set('worlds', list);
}
// Put the world being played away (it stays in the list).
export function stashWorld() {
  if (!S || S.phase === 'title' || !world) return Promise.resolve();
  const d = game.save(kk);
  listWorld();
  return vault.set(`save:${S.worldId}`, d);
}
// Open a world from the phone. Resolves true once it's open. Never fails silently: anything that
// stops it says why (a toast). From the main menu a session left over from before is ended first
// (you're on the menu, so it's over); while really playing together, leave first.
let switching = null;
export let openingName = null;      // a world being opened from the menu: the title shows "Opening …"
// Said where the player will see it: on the main menu as its notice (a toast isn't drawn there), else a
// toast; and noted for Settings → Copy report.
function tell(text, color = '#ffd08a') {
  if (S?.phase === 'title') S.notice = { text, t: 8 };
  else toast(text, color);
  try { kk?.problem?.(`Cragmoor: ${text}`); } catch { /* no diagnostics (bots) */ }
}
export function switchWorld(id) {
  if (switching) return switching;
  openingName = worldList().find((w) => w.id === id)?.name || 'the world';
  switching = openWorld(id).catch((e) => {
    console.warn('Cragmoor: world not opened', id, e);
    tell(e?.name === 'StorageTimeout' ? 'The phone’s storage isn’t answering, so the world didn’t open. Try again, or close Cragmoor and open it again: your world is safe.'
      : `Couldn’t open that world: ${e?.message || e}`, '#ff9a8a');
    return false;
  }).finally(() => { switching = null; openingName = null; });
  return switching;
}
async function openWorld(id) {
  if (T && !T.clearStale()) { tell('Stop playing together first (Players tab)'); return false; }
  if (id === S.worldId && S.phase !== 'title') return true;         // it's the one you're in
  // (a read iOS leaves hanging after the app was in the background is given up on and tried again: db.js)
  const raw = await (kk?.db ? kk.db.get(`save:${id}`, { timeout: 6000 }) : vault.get(`save:${id}`));
  if (!raw) { tell('That world isn’t on this phone any more', '#ff9a8a'); return false; }
  // convert its save first; if that can't be done yet it stays as it is, for a later update
  let d;
  try {
    d = upgradeSave(raw);
    const bad = saveProblem(d);
    if (bad) throw new WorldKept(bad);
  } catch (e) {
    const entry = worldList().find((w) => w.id === id);
    const why = keptMessage(entry?.name || raw.name || 'This world', e);
    console.warn('Cragmoor: world save kept safe', id, e);
    markKept(id, why);
    tell(why);
    return false;
  }
  if (d !== raw) await vault.set(`save:${id}.v${Number.isInteger(raw.sv) ? raw.sv : 1}`, raw);   // the original, until it's played
  await stashWorld();
  try { game.load(d, kk); } catch (e) {
    // it didn't load after all: its save stays as it is on the phone; back to a new world
    console.warn('Cragmoor: world did not load, kept safe', id, e);
    const why = keptMessage(d.name || 'This world', e);
    stopWorld();
    game.init(kk);
    markKept(id, why);
    S.notice = { text: why, t: 12 };
    kk?.problem?.(`Cragmoor: ${why}`);
    return false;
  }
  toast(S.name);
  return true;
}

// Change a world on the phone that isn't open (Edit World): its name, mode or goal hints. Only those
// top-level fields of its save change (they mean the same in every version), and its list entry.
export async function editWorld(id, change) {
  if (id === S.worldId && S.phase !== 'title') { Object.assign(S, change); listWorld(); return true; }
  const raw = await vault.get(`save:${id}`);
  if (!raw) { toast('That world isn’t on this phone any more', '#ff9a8a'); return false; }
  const d = { ...raw, ...change };
  await vault.set(`save:${id}`, d);
  forgetSlot(id);
  kk.store.set('worlds', worldList().map((w) => (w.id === id ? { ...w, ...(change.name ? { name: change.name } : {}), mode: d.creative ? 'creative' : d.peaceful ? 'peaceful' : 'survival' } : w)));
  return true;
}
// Change a world on the phone that isn't open, whole (Change this world, edit/): its save brought up to this
// version first (the original kept, as when it's opened), fn(save) changes it, then it's written back.
// Resolves to the changed save, or null.
export async function changeSaved(id, fn) {
  const raw = await vault.get(`save:${id}`);
  if (!raw) { toast('That world isn’t on this phone any more', '#ff9a8a'); return null; }
  const d = upgradeSave(raw);
  if (d !== raw) await vault.set(`save:${id}.v${Number.isInteger(raw.sv) ? raw.sv : 1}`, raw);
  fn(d);
  await vault.set(`save:${id}`, d);
  forgetSlot(id);
  kk.store.set('worlds', worldList().map((w) => (w.id === id ? { ...w, name: d.name || w.name } : w)));
  return d;
}
// The kit's resume slot still holding a world that was changed or deleted from the menu: let it go,
// or reopening the app would bring the old one back (the world itself is in k.db).
function forgetSlot(id) {
  try { if (kk?.save?.read?.()?.data?.worldId === id) kk.save.clear(); } catch { /* nothing to forget */ }
}

// The world being opened couldn't be (its blocks need a conversion this version doesn't have,
// or one failed): keep everything as it is, say so, and go back to the title with a new world.
// Picking it again (after an update) tries again.
export function parkWorld(e) {
  const id = S.worldId, name = S.name || worldName(S.seed);
  const why = keptMessage(name, e);
  if (T?.active) T.end(why);
  // what was loaded (nothing has moved: the world never opened), kept unless the phone has it already
  const d = game.save(kk);
  if (d) vault.get(`save:${id}`).then((had) => (had == null ? vault.set(`save:${id}`, d) : null)).catch(() => {});
  stopWorld();
  game.init(kk);                  // a new world on the title (the kept one is stopped, so not stashed)
  kk.store.set('worlds', [{ id, name, seed: d?.seed ?? 0, shared: !!d?.shared, kept: why }, ...worldList().filter((w) => w.id !== id)]);
  S.notice = { text: why, t: 12 };
  toast(why, '#ffd08a');
}
export async function deleteWorld(id) {
  if (id === S.worldId && S.phase !== 'title') return;
  forgetSlot(id);
  kk.store.set('worlds', worldList().filter((w) => w.id !== id));
  await vault.del(`save:${id}`);
  world?.prune(worldList().map((w) => w.id));
}

// ---------------------------------------------------------------- shared worlds
// A chest's contents changed (since the copies last met).
export function markChest(key) { if (world?.track) (S.chestChanged ||= {})[key] = 1; }

// What this phone's copy of a shared world has changed since it last met the others: { save,
// changes: [x, y, z, id, meta, ...], chests: { key: slots | null } }, or null if there's no copy.
export async function copyOf(id) {
  let save, changes;
  if (S.worldId === id && world && S.phase !== 'title') { save = game.save(kk); changes = world.changeList(); }
  else {
    if (!worldList().some((w) => w.id === id)) return null;
    save = await vault.get(`save:${id}`);
    if (!save) return null;
    // our copy in this version's formats first; one that can't be converted yet isn't shared
    try {
      save = upgradeSave(save);
      if (kk.db) await prepareWorld(kk.db, id, { rle, decode: decodeChunk });
    } catch (e) {
      console.warn('Cragmoor: shared world copy kept safe', id, e);
      return { kept: keptMessage(save.name || 'Your copy of this world', e) };
    }
    changes = (kk.db ? await kk.db.get(`${id}:changes`) : null) || [];
  }
  const chests = {};
  for (const key of Object.keys(save.chestChanged || {})) chests[key] = save.chests?.[key] || null;
  return { save, changes: Array.from(changes), chests };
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
export function enterShared(w, m, copy, from = null) {
  if (S.worldId !== w.worldId) stashWorld();
  stopWorld();
  const opts = S.opts;
  setS(newState(w.seed));
  wire();
  S.opts = opts;
  Object.assign(S, { worldId: w.worldId, name: w.name, shared: true, time: m.time, day: m.day, spawn: m.spawn, chests: m.chests || {}, growers: m.growers || {}, chestChanged: {} });
  S.from = from;
  S.gen = landField(w.gen);                          // the host's land (an older host sends none: land 1)
  S.recipe = recipeField(w.recipe);                  // and its recipe (none: a world from before recipes, today's rules)
  S.edits = cleanEdits(w.edits);                     // and how it was changed since (edit/history.js; none: never)
  S.goalHints = copy?.save?.goalHints === true;     // this phone's choice for this world
  applyMode(m.mode, { joining: true });
  const P = S.player;
  const mine = copy?.save?.player || m.you;
  if (mine) { const { bed, ...rest } = mine; Object.assign(P, rest); }
  S.bed = copy?.save ? copy.save.bed || null : m.you?.bed || null;
  if (copy?.save?.stats) S.stats = copy.save.stats;
  // the player's own saved fields (saved.js scope 'player': the collection book, villagers' tasks, ...) come with you
  // (each from our copy, or else from what the host kept for us)
  const own = {};
  for (const f of SAVED.values()) if (f.scope === 'player') own[f.key] = copy?.save?.[f.key] || m.you?.[f.key];
  loadFields(S, own, 'player');
  if (m.mode?.pp) guestMode(copy?.save, m.you);
  [P.x, P.y, P.z] = w.at;
  Object.assign(P, { frozen: true, vx: 0, vy: 0, vz: 0, flying: false });
  S.phase = 'play';
  startWorld(kk, { freshChanges: true });
}

// A guest's own mode in a shared world (a host that has each player's own mode, together.js): the one
// they played there last (our copy, or what the host kept for us), else the one they last played on
// this phone. Creative only if the host allows it (else Peaceful). S.modeNote: what to tell them.
function guestMode(save, you) {
  const pick = (d) => (d ? SAVED.get('pmode').clean(d.pmode, d) : null);
  let mode = (save && pick(save)) || (you && MODES.includes(you.pmode) && you.pmode) || kk.store.get('lastMode', 'survival');
  if (!MODES.includes(mode)) mode = 'survival';
  const refused = mode === 'creative' && !T?.rules?.guestCreative;
  if (refused) mode = 'peaceful';
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) S.player.flying = false;
  S.modeNote = refused ? 'The host hasn’t allowed Creative: you’re playing Peaceful' : `You’re playing ${MODE_NAMES[mode]}`;
}

// ---------------------------------------------------------------- playing together
// What a guest's host keeps for them.
export function playerState() {
  const P = S.player;
  return { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, hp: P.hp, food: P.food, exhaust: P.exhaust, air: P.air, inv: P.inv, armor: P.armor, hand: P.hand, bed: S.bed || null, fx: P.fx || {}, ...saveFields(S, 'player') };
}

// A guest: the host's mode message. A host with each player's own mode (pp) sends only its world's
// rules: the clock, and whether guests may play Creative (a guest in Creative it no longer allows
// plays Peaceful). An older host's mode is everyone's, as it always was.
export function applyMode(m, { joining = false } = {}) {
  if (!m) return;
  if (!m.pp) {
    if (T) T.rules = { guestCreative: !!m.creative };
    S.creative = !!m.creative; S.peaceful = !!m.peaceful; S.timeLock = !!m.timeLock;
    if (!S.creative) S.player.flying = false;
    if (S.peaceful) clearMonsters();
    return;
  }
  if (T) T.rules = { guestCreative: !!m.gc };
  S.timeLock = !!m.timeLock;
  if (S.creative && !m.gc && !joining) {
    S.creative = false; S.peaceful = true; S.player.flying = false;
    toast('The host turned Creative off: you’re playing Peaceful', '#ffd08a');
  }
}

export function stopWorld() {
  if (!world) return;
  world.flush();
  for (const c of world.chunks.values()) R?.removeChunk(c);
  world.stop();
  setWorld(null);
}
