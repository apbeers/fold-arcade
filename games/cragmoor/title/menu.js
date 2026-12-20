// The main menu's own state (H: which page, what's picked, the new world's settings; not S) and what its
// buttons do: going between pages, the worlds on this phone, online servers and nearby phones (Multiplayer),
// playing, creating, and the recipes a new world can be made from (built-in, loaded from a file, written).

import { S, kk, T, toast } from '../state.js';
import { ownWorlds, copiedWorlds, originOf, onlineWorldId, switchWorld, worldName, NAME_A, NAME_B } from '../worlds.js';
import { createServer } from '../online.js';
import { freshStory, CUSTOM_STORY } from '../story.js';
import { DEFAULT_STORY } from '../stories/index.js';
import { cleanGen, PRESETS, presetGen } from '../worldgen.js';
import { repairRecipe, BUILTIN_RECIPES, recipeField, recipeFromGen, recipeStory, recipeSeed, DEFAULT_RECIPE, recipeFile, recipeGen, builtinRecipe, DEFAULT_PRESET, presetKey } from '../recipe.js';
import { setMode, modeOf } from './modes.js';

// ---------------------------------------------------------------- the menu's own state
let pendingHost = false;     // Host for nearby phones: invite once the picked world is open
// (preset: the preset the new world starts from (recipes/presets/), picked on New World's first page (Plain is
// the one picked first); null: none, the base game (a world made straight from a recipe); land: the key of the
// recipe picked on top of it, recipeChoices(); custom: its land settings once changed, or null;
// sc: Add Server's Creative for everyone)
const fresh = () => ({ sel: 0, scroll: 0, focus: 0, drag: null, dragged: false, host: false, name: null, hints: false, story: DEFAULT_STORY, preset: null, land: 'default', custom: null, sc: false, view: null, from: null, slide: null, pending: 0, target: null, edit: null, confirm: null, back: null, info: null, mk: null });
export const H = { page: 'main', ...fresh() };
export function homePage(page = 'main', extra = {}) {
  pendingHost = false;
  Object.assign(H, fresh(), { page, focus: LIST_PAGES.has(page) ? -1 : 0 }, extra);
  if (page === 'single' && !H.host && !ownWorlds().length) Object.assign(H, { page: 'preset', focus: 0, back: { page: 'main' } });   // nothing to pick yet: a new world
  if (page === 'multi') refreshServers();
}
export function homeState() { return H; }
export function takePendingHost() { const p = pendingHost; pendingHost = false; return p; }
export const LIST_PAGES = new Set(['single', 'multi']);

// game.js hands over a way to remake the world behind the menu from a new seed (create page).
let reseed = null;
export function setReseed(fn) { reseed = fn; }

// This phone's own worlds, newest first (Select World). Copies of other people's are Multiplayer's.
export function savedWorlds() { return ownWorlds().filter((w) => w.id !== S.worldId || S.phase === 'title'); }

// ---------------------------------------------------------------- online servers (Multiplayer)
export const NET = { list: [], at: 0, status: {}, busy: false };
export const hiddenServers = () => new Set(kk?.store.get('hiddenServers', []) || []);
export function refreshServers() {
  const o = kk?.online;
  if (!o) return;
  NET.at = Date.now();
  NET.asked = new Set();
  o.myServers().then((l) => {
    NET.list = Array.isArray(l) ? l : [];
    for (const s of NET.list.slice(0, 8)) askStatus(s.id);
  }).catch(() => {});
  // no account yet (the first time online): make it, then ask again for the servers it joined
  if (!o.account?.() && globalThis.navigator?.onLine !== false) o.ensureAccount?.().then((a) => { if (a) refreshServers(); }).catch(() => {});
}
// How a server is doing (once a refresh): online and how many are playing, closed, or out of reach.
function askStatus(id) {
  const o = kk?.online;
  if (!o || !id || NET.asked?.has(id)) return;
  (NET.asked ||= new Set()).add(id);
  NET.status[id] ??= 'Checking…';
  o.serverInfo(id).then((info) => {
    const n = Array.isArray(info?.online) ? info.online.length : 0;
    NET.status[id] = n ? `Online · ${n} playing` : 'Online · no one on';
  }).catch((e) => { NET.status[id] = /closed|No server/i.test(e?.message || '') ? 'Closed' : 'Can’t reach it'; });
}
// Multiplayer's rows: online servers (joined or made here) and copies of nearby phones' worlds.
export function multiRows() {
  const hidden = hiddenServers(), copies = copiedWorlds(), used = new Set(), rows = [];
  if (kk?.online) for (const s of NET.list) {
    if (!s?.id || hidden.has(s.id)) continue;
    const copy = copies.find((w) => w.id === onlineWorldId(s.id) || originOf(w).server === s.id);
    if (copy) used.add(copy.id);
    rows.push({ kind: 'online', id: s.id, server: s, name: s.name || copy?.name || 'Server', host: s.owner_name || copy?.from?.host || '', copy, at: Math.max(s.last || 0, copy?.at || 0) });
  }
  for (const w of copies) {
    if (used.has(w.id)) continue;
    const o = originOf(w);
    if (o.kind === 'online') {
      if (o.server && hidden.has(o.server)) continue;
      rows.push({ kind: 'online', id: o.server || null, server: o.server ? { id: o.server, name: w.name } : null, name: w.name, host: o.host || '', copy: w, at: w.at || 0 });
    } else rows.push({ kind: 'nearby', id: w.id, name: w.name, host: o.host || '', copy: w, at: w.at || 0 });
  }
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function rowStatus(r) {
  if (r.kind === 'nearby') return r.copy?.day ? `Your copy · day ${r.copy.day}` : 'Your copy';
  if (!kk?.online) return 'Online play isn’t available here';
  if (!r.id) return 'Saved copy';
  if (globalThis.navigator?.onLine === false) return 'No connection';
  askStatus(r.id);
  return NET.status[r.id] || 'Checking…';
}

// ---------------------------------------------------------------- what the buttons do
export const joining = () => !!T?.s && !T.welcomed;             // a join under way (or one left hanging)
export function play(id, host = H.host) {
  if (host) pendingHost = true;
  switchWorld(id).then((ok) => { if (!ok) pendingHost = false; });
}
function startNew() { S.name = H.name || S.name || worldName(S.seed); if (H.host) pendingHost = true; S.startQueued = true; }
export function create() {
  if (T) T.clearStale();
  if (H.pending) remake();                             // sliders just moved: the world to play is made with them
  S.name = H.name || worldName(S.seed);
  S.goalHints = !!H.hints; S.from = null;
  S.recipe = repairRecipe(worldRecipe()).recipe;       // what it's made of, kept with it (recipe.js)
  S.guestCreative = !!S.recipe.rules.guestCreative;
  S.story = freshStory(H.story || DEFAULT_STORY);      // the story this world tells, or 'none' (story.js)
  startNew();
}
const allNames = () => { const all = []; for (const b of NAME_B) for (const a of NAME_A) all.push(`${a} ${b}`); return all; };
export function cycleName(cur, d) {
  const all = allNames(), i = all.indexOf(cur);
  return i < 0 ? all[Math.floor(Math.random() * all.length)] : all[(i + d * (1 + Math.floor(Math.random() * 20)) + all.length * 40) % all.length];
}
// ---------------------------------------------------------------- recipes (recipe.js)
// The recipes a new world can be made from: the built-in ones, then ones loaded from files (kept on this
// phone in k.store 'recipes', newest first, up to 12).
const LOADED = 'recipes';
function recipeChoices() {
  const mine = (kk?.store?.get(LOADED, []) || []).map((r, i) => ({ key: `file:${i}`, recipe: recipeField(r) })).filter((c) => c.recipe);
  return [...BUILTIN_RECIPES, ...mine];
}
// A built-in recipe is built on the preset picked (a theme on Plain, on Living World...); one from a file is
// whole already (it says its own preset, or none).
export function recipeOfKey(key, preset = H.preset) {
  const c = recipeChoices().find((x) => x.key === key) || BUILTIN_RECIPES[0];
  return (presetKey(preset) && BUILTIN_RECIPES.some((b) => b.key === c.key) && builtinRecipe(c.key, preset)) || c.recipe;
}
// New World's first page: the preset picked, then Create New World with its settings (the world behind remade).
export function choosePreset(key) {
  const host = H.host, back = H.back, mode = modeOf();
  homePage('create', { host, preset: presetKey(key) || DEFAULT_PRESET, back: { page: 'preset', host, back } });
  pickRecipe(H.land);
  setMode(mode);                                       // (the mode already picked: Menu → New game → Creative)
}
// The preset New World starts from (the world maker and the chat start from it too).
export const chosenPreset = () => presetKey(H.preset) || DEFAULT_PRESET;
export const nextRecipe = (key, d) => { const l = recipeChoices(), i = Math.max(0, l.findIndex((c) => c.key === key)); return l[(i + d + l.length * 2) % l.length].key; };
// The recipe the new world is made from: the one picked, its land as changed on the Customise pages, and the
// story picked (a built-in one, none, or the recipe's own).
function worldRecipe(land = H.land, story = H.story, custom = land === H.land ? H.custom : null) {
  const base = recipeOfKey(land);
  const r = custom ? recipeFromGen(custom, base) : JSON.parse(JSON.stringify(base));
  if (custom) { r.name = 'Custom'; r.about = `Your own settings, from ${base.name}`; }
  r.story = story === CUSTOM_STORY ? (typeof base.story === 'object' ? base.story : 'none') : story || 'none';
  return r;
}
// Pick a recipe: the world behind is remade with it, and the page takes its story, game mode, goal hints,
// name and seed (when it has them).
export function pickRecipe(key) {
  const r = recipeOfKey(key);
  setSeed(recipeSeed(r) ?? S.seed, key, recipeStory(r), null);
  setMode(r.rules.mode);
  H.hints = !!r.rules.goalHints;
  H.name = r.world.name || null;
}
// A recipe from a file or anywhere else (phase 2: one written for you): repaired, kept on this phone, and
// picked on Create New World. Returns { recipe, notes } (notes: what had to be fixed, in plain words).
export function addRecipe(input, { pick = true } = {}) {
  const { recipe, notes } = repairRecipe(input);
  const same = JSON.stringify(recipe);
  const list = (kk?.store?.get(LOADED, []) || []).filter((x) => JSON.stringify(recipeField(x)) !== same);
  list.unshift(recipe);
  kk?.store?.set(LOADED, list.slice(0, 12));
  if (pick && H.page === 'create') pickRecipe('file:0'); else if (pick) { H.land = 'file:0'; H.sc = recipe.rules.mode === 'creative'; }
  return { recipe, notes };
}
export function loadRecipe() {
  const ui = kk?.online?.ui;
  if (!ui?.openFile) { toast('Loading a recipe needs the app on a phone or computer', '#ffd08a'); return; }
  ui.openFile({ title: 'Load a world recipe', help: 'A .cragmoor-recipe.json file: a world someone made, or one you saved from Edit World.', accept: '.json,application/json,text/plain', button: 'Choose file' })
    .then((f) => {
      if (!f) return;
      const { recipe, notes } = addRecipe(f.text);
      toast(notes.length ? `${recipe.name} loaded: ${notes.length} thing${notes.length > 1 ? 's' : ''} fixed to fit` : `${recipe.name} loaded`, notes.length ? '#ffd08a' : '#c8f0a0');
    }).catch(() => {});
}
// Make a new world from a recipe straight away and play it (phase 2's "Describe a world", and the tests):
// name, seed and mode override the recipe's. Returns { recipe, notes }.
export function createFromRecipe(input, { name = null, seed = null, mode = null } = {}) {
  homePage('create');
  const out = addRecipe(input);
  if (Number.isFinite(seed)) setSeed(seed);
  if (mode) setMode(mode);
  if (name) H.name = String(name).slice(0, 32);
  create();
  return out;
}
// The recipe of a world on this phone (Edit World → Save recipe…): the one it was made from, or one made
// from its land and story (a world from before recipes), with its name and seed, to make another like it.
function recipeOfWorld(e) {
  const r = e.recipe ? JSON.parse(JSON.stringify(e.recipe)) : recipeFromGen(e.gen && typeof e.gen === 'object' ? e.gen : {}, DEFAULT_RECIPE);
  if (!e.recipe) { r.name = e.name; r.about = `Made from the world ${e.name}`; r.story = e.story?.id && e.story.id !== CUSTOM_STORY ? e.story.id : 'none'; }
  r.world = { ...r.world, name: e.name, seed: Number.isFinite(e.seed) ? String(e.seed) : r.world.seed };
  return repairRecipe(r).recipe;
}
export function saveRecipe(e) {
  if (!e?.loaded) return;
  const ui = kk?.online?.ui;
  if (!ui?.saveFile) { toast('Saving a recipe needs the app on a phone or computer', '#ffd08a'); return; }
  const r = recipeOfWorld(e), f = recipeFile(r);
  const old = !e.gen || typeof e.gen !== 'object' ? ' This world was made before lands: the recipe makes one like it on today’s land.' : '';
  ui.saveFile({ title: `Save the recipe of ${e.name}`, help: `Load it in Create New World (Load recipe…) to make a world like this one, on any phone.${old}`, name: f.name, text: f.text, type: 'application/json' })
    .then((how) => { if (how) toast('Recipe saved'); }).catch(() => {});
}
// Add Server: a new online server made from the recipe picked.
export function makeServer() {
  const r = recipeOfKey(H.land);
  createServer({ seed: recipeSeed(r) ?? Math.floor(Math.random() * 2 ** 31), mode: H.sc ? 'creative' : 'survival', recipe: r });
  homePage('multi');
}

// The world behind the menu is the one you'll play: a new seed or recipe remakes it.
// A land without the story's places (Empty, Wild) keeps them after all when a story is picked (recipeGen).
// H.land is the recipe picked; H.custom its land settings once changed on the Customise pages (null: the recipe's).
export const currentGen = (land = H.land, custom = H.custom) => (custom ? cleanGen(custom) : genFor(land, H.story, null));
export function genFor(land, story, custom = land === H.land ? H.custom : null) { return recipeGen(worldRecipe(land, story, custom)); }

export function setSeed(seed, land = H.land, story = H.story, custom = land === H.land ? H.custom : null) {
  const mode = modeOf(), name = H.name, hints = H.hints;
  reseed?.(seed, genFor(land, story, custom));
  setMode(mode);
  Object.assign(H, { name, hints, story, land, custom, pending: 0 });
}
export const remake = () => setSeed(S.seed);
// The preset these settings are (whatever the story's places), or 'Custom'; 'Classic' for land 1.
export function landLabel(g) {
  if (!g || typeof g !== 'object') return 'Classic';
  const p = PRESETS.find((q) => { const pg = presetGen(q.key); return JSON.stringify(cleanGen({ ...g, story: pg.story, v: pg.v })) === JSON.stringify(pg); });   // (any land version)
  return p ? p.name : 'Custom';
}
