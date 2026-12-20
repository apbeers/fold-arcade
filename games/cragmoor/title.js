// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, drawn over the slowly turning
// world behind it. Laid out like the classic block-game menus, in Cragmoor's own look:
//   main     Singleplayer, Multiplayer, Options, Guide (and a small Continue line for the newest world)
//   single   Select World: this phone's own worlds (not copies of other people's), newest first;
//            Play Selected World, Create New World, Edit, Delete, Back. H.host: pick one to host nearby
//   create   Create New World: name, game mode, seed, goal hints, story, Recipe (recipe.js: a built-in one,
//            or one loaded from a file with Load recipe…; "Custom" once its land is changed), Customise and
//            Describe… (a world written from your words)
//   making   Describe a world (maker.js): the helper's model writing a recipe from the player's words, with
//            its progress and Cancel
//   made     what it wrote (or, without the model, the closest ready-made world): name, intro, land, places,
//            life, story, what was fixed; Create, Tweak (the Customise pages), Try again, Save…, Online server
//   land     Customise land: sliders for the land settings (worldgen.js RANGE), and on to
//   biomes   each kind of land off, normal, more or lots, and
//   kinds    each kind of place and wonder of nature off, few, on or more. From Edit World all three are
//            read-only (H.view): a world's land never changes once it's made
//   edit     Edit World: rename, game mode, goal hints, Creative for guests, its Recipe (to look at), Host
//            for nearby phones, Save recipe… (a file to make another world like it)
//   server   Add Server: the recipe a new online server is made from, and whether its players may use Creative
//   confirm  Are you sure? (deleting)
//   multi    Play Multiplayer: online servers and copies of nearby phones' worlds; Join, Direct Connect,
//            Add Server, Host Nearby, Delete, Refresh, Back
//   direct   Direct Connect: an online server's code or id, or a nearby phone's code
//   nearby   Joining a nearby phone's world again: they host it, you scan (or play your copy alone)
// Works by tapping the screen (drawn and read through k.ui.fitMenu / menuPoint) and with the controller:
// the d-pad moves (▲▼ in a list, then on to the buttons), ◀▶ change a setting, A picks, B goes back,
// X and Y are shortcuts shown on each page. The menu's state is `H`, not `S` (it lives through a new seed).

import { openWorldChat } from './chatmaker.js';
import { MOBS, everyonePeaceful } from './mobs.js';
import { saved } from './saved.js';
import { text } from './screens.js';
import { S, T, kk, toast } from './state.js';
import { worldName, openingName, switchWorld, deleteWorld, editWorld, ownWorlds, copiedWorlds, originOf, onlineWorldId, vault, landField, NAME_A, NAME_B } from './worlds.js';
import { openScreen } from './screens.js';
import { createServer, joinServer } from './online.js';
import { freshStory, cleanStory, CUSTOM_STORY } from './story.js';
import { STORY_CHOICES, DEFAULT_STORY } from './stories/index.js';
import { PRESETS, presetGen, cleanGen, RANGE, BIOME_KEYS, DEFAULT_GEN, REALM_KINDS } from './worldgen.js';
import { ERAS } from './eras/index.js';
import { GIANT_KINDS, GIANT_NAMES } from './gen/giants.js';
import { KINDS as LAND_KINDS } from './land2.js';
import { KIND_NAMES } from './sites.js';
import { WONDER_NAMES, WONDER_ROLLS } from './wonders.js';
import { BUILTIN_RECIPES, DEFAULT_RECIPE, repairRecipe, recipeField, recipeGen, recipeFromGen, recipeStory, recipeSeed, recipeFile, builtinRecipe, PLACE_KINDS, BIG_PLACES } from './recipe.js';
import { shareFile, shareCode, importFile, importCode } from './share.js';   // Share… and Import… (share.js)
import { makeWorld, closestRecipe, wantsStory, summarize, storySteps, THEMED } from './maker.js';

// Your mode: Survival, Peaceful (no monsters or hunger) or Creative. It's each player's own: S.creative
// and S.peaceful are this phone's player's (in your own world, also the world's, as saved with it).
// Playing together each player keeps theirs (sent with where they are, together.js), and the host's
// creatures treat each by theirs (mobs.js playerMode, player.js harmPlayer). Creative in someone
// else's world only if its owner allows it (S.guestCreative, Edit World → Creative for guests).
export const MODES = ['survival', 'peaceful', 'creative'];
export const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
export const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
const modeFrom = (d) => (d?.creative ? 'creative' : d?.peaceful ? 'peaceful' : 'survival');
// Saved with the player (saved.js scope 'player'), so it goes with them into shared worlds: always
// written as the mode they play (out); older saves take the world's mode, as they played it.
saved('pmode', { fresh: () => 'survival', clean: (v, save) => (MODES.includes(v) ? v : modeFrom(save)), out: () => modeOf(), scope: 'player' });
// The world's owner lets guests play Creative here (off for new worlds; worlds from before it
// existed allow it if they were Creative, as everyone there was then).
saved('guestCreative', { fresh: () => false, clean: (v, save) => (typeof v === 'boolean' ? v : !!save?.creative) });
// Creative is allowed for you here: your own world, or the host allows it.
export const creativeAllowed = () => !T?.guest || !!T.rules?.guestCreative;
// Set your mode. A guest asking for Creative the host doesn't allow is refused (false).
export function setMode(mode) {
  if (!MODES.includes(mode)) return false;
  if (mode === 'creative' && !creativeAllowed()) { toast('The host hasn’t allowed Creative here', '#ffd08a'); return false; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (!S.creative) { S.player.flying = false; if (!T?.guest) S.timeLock = false; }
  if (S.peaceful && !T?.guest && everyonePeaceful(S, T?.dedicated)) clearMonsters();
  if (S.phase === 'play' && !T?.dedicated) kk?.store?.set('lastMode', mode);   // a world you join next starts in it
  return true;
}
export function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); S.spits = []; }

// ---------------------------------------------------------------- the menu's own state
let pendingHost = false;     // Host for nearby phones: invite once the picked world is open
// (land: the key of the recipe picked, recipeChoices(); custom: its land settings once changed, or null;
// sc: Add Server's Creative for everyone)
const fresh = () => ({ sel: 0, scroll: 0, focus: 0, drag: null, dragged: false, host: false, name: null, hints: false, story: DEFAULT_STORY, land: 'default', custom: null, sc: false, view: null, from: null, slide: null, pending: 0, target: null, edit: null, confirm: null, back: null, info: null, mk: null });
const H = { page: 'main', ...fresh() };
export function homePage(page = 'main', extra = {}) {
  pendingHost = false;
  Object.assign(H, fresh(), { page, focus: LIST_PAGES.has(page) ? -1 : 0 }, extra);
  if (page === 'single' && !H.host && !ownWorlds().length) Object.assign(H, { page: 'create', focus: 0, back: { page: 'main' } });   // nothing to pick yet
  if (page === 'multi') refreshServers();
}
export function homeState() { return H; }
export function takePendingHost() { const p = pendingHost; pendingHost = false; return p; }
const LIST_PAGES = new Set(['single', 'multi']);

// game.js hands over a way to remake the world behind the menu from a new seed (create page).
let reseed = null;
export function setReseed(fn) { reseed = fn; }

// This phone's own worlds, newest first (Select World). Copies of other people's are Multiplayer's.
export function savedWorlds() { return ownWorlds().filter((w) => w.id !== S.worldId || S.phase === 'title'); }

// ---------------------------------------------------------------- online servers (Multiplayer)
const NET = { list: [], at: 0, status: {}, busy: false };
const hiddenServers = () => new Set(kk?.store.get('hiddenServers', []) || []);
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
function rowStatus(r) {
  if (r.kind === 'nearby') return r.copy?.day ? `Your copy · day ${r.copy.day}` : 'Your copy';
  if (!kk?.online) return 'Online play isn’t available here';
  if (!r.id) return 'Saved copy';
  if (globalThis.navigator?.onLine === false) return 'No connection';
  askStatus(r.id);
  return NET.status[r.id] || 'Checking…';
}

// ---------------------------------------------------------------- what the buttons do
const joining = () => !!T?.s && !T.welcomed;             // a join under way (or one left hanging)
function play(id, host = H.host) {
  if (host) pendingHost = true;
  switchWorld(id).then((ok) => { if (!ok) pendingHost = false; });
}
function startNew() { S.name = H.name || S.name || worldName(S.seed); if (H.host) pendingHost = true; S.startQueued = true; }
function create() {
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
function cycleName(cur, d) {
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
const recipeOfKey = (key) => (recipeChoices().find((c) => c.key === key) || BUILTIN_RECIPES[0]).recipe;
const nextRecipe = (key, d) => { const l = recipeChoices(), i = Math.max(0, l.findIndex((c) => c.key === key)); return l[(i + d + l.length * 2) % l.length].key; };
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
function pickRecipe(key) {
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
function loadRecipe() {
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
function saveRecipe(e) {
  if (!e?.loaded) return;
  const ui = kk?.online?.ui;
  if (!ui?.saveFile) { toast('Saving a recipe needs the app on a phone or computer', '#ffd08a'); return; }
  const r = recipeOfWorld(e), f = recipeFile(r);
  const old = !e.gen || typeof e.gen !== 'object' ? ' This world was made before lands: the recipe makes one like it on today’s land.' : '';
  ui.saveFile({ title: `Save the recipe of ${e.name}`, help: `Load it in Create New World (Load recipe…) to make a world like this one, on any phone.${old}`, name: f.name, text: f.text, type: 'application/json' })
    .then((how) => { if (how) toast('Recipe saved'); }).catch(() => {});
}
// Add Server: a new online server made from the recipe picked.
function makeServer() {
  const r = recipeOfKey(H.land);
  createServer({ seed: recipeSeed(r) ?? Math.floor(Math.random() * 2 ** 31), mode: H.sc ? 'creative' : 'survival', recipe: r });
  homePage('multi');
}

// ---------------------------------------------------------------- Describe a world (maker.js)
// The player says what they'd like; the helper's model on the phone (k.helper) writes the recipe. Without it,
// the ready-made world nearest their words. H.mk: { text, story, ctl, pass, of, phase, progress, tokens, tail,
// t0 } while writing; then { text, story, result: { recipe, notes, storyNote, source: 'model' | 'match', key, reason } }.
export const DESCRIBE_EXAMPLES = [
  'Frozen islands with fishing villages and a ghost story', 'A cozy farming valley with no monsters and long days',
  'Volcanic badlands full of ruins and buried treasure', 'A jungle of temples and wizard towers, with a mystery',
  'A tiny world with every kind of land close together', 'Endless empty plains: just me, the sky and some horses',
];
const helperOf = () => kk?.helper || null;
const helperState = () => helperOf()?.status?.() || { state: 'unavailable', reason: 'The game helper isn’t on this phone.' };
function describeWorld(prefill = '') {
  const ui = kk?.online?.ui;
  if (!ui?.askText) { toast('Describing a world needs the app on a phone or computer', '#ffd08a'); return; }
  const go = (st) => {
    const ready = st.state === 'ready';
    ui.askText({
      title: 'Describe a world', value: prefill, maxLength: 400, examples: DESCRIBE_EXAMPLES,
      help: ready ? 'The land, the places, the people, the mood: say what you’d like. The helper on your phone writes it, offline, in a minute or two.'
        : `${st.reason || 'The helper isn’t ready.'} You’ll get the closest ready-made world for now.`,
      placeholder: 'A misty coast of lighthouses and fishing villages…', button: ready ? 'Write it' : 'Find it',
      toggles: [{ id: 'story', label: 'With a story', on: false }],
    }).then((a) => { if (a?.text) startMaking(a.text, !!a.toggles?.story || wantsStory(a.text)); }).catch(() => {});
  };
  const h = helperOf();
  if (h?.refresh) h.refresh().then(go, () => go(helperState())); else go(helperState());
}
const tailOf = (t) => String(t || '').replace(/\s+/g, ' ').slice(-120);
function startMaking(text, story) {
  const helper = helperOf(), st = helperState();
  if (!helper?.generate || st.state !== 'ready') { showMatch(text, story, st.reason || 'The helper isn’t ready.'); return; }
  const ctl = new AbortController();
  const mk = { text, story, ctl, pass: 1, of: story ? 2 : 1, phase: 'loading', progress: 0, tokens: 0, tail: '', t0: Date.now() };
  Object.assign(H, { page: 'making', focus: 0, mk });
  makeWorld(helper, { text, story, signal: ctl.signal, onStep: (p) => {
    if (H.mk !== mk) return;
    Object.assign(mk, { pass: p.pass, of: p.of, phase: p.phase, progress: p.progress ?? mk.progress, tokens: p.tokens ?? mk.tokens, tail: p.text != null ? tailOf(p.text) : mk.tail });
  } }).then((out) => {
    if (H.mk !== mk) return;
    Object.assign(H, { page: 'made', focus: 0, mk: { text, story, result: { ...out, source: 'model' } } });
  }).catch((e) => {
    if (H.mk !== mk) return;
    if (e?.name === 'AbortError') { leaveMaker(); toast('Stopped writing'); return; }
    console.warn('world maker: falling back to a ready-made world', e);
    showMatch(text, story, e?.name === 'HelperJSONError' ? 'The helper’s answer came out garbled.' : e?.name === 'HelperUnavailable' ? e.reason : `The helper stopped (${e?.message || e}).`, true);
  });
}
function cancelMaking() { H.mk?.ctl?.abort(); }
// Without the model (or when it failed): the closest ready-made world, with plain wishes applied.
function showMatch(text, story, reason, retry = false) {
  const m = closestRecipe(text);
  Object.assign(H, { page: 'made', focus: 0, mk: { text, story, result: { recipe: m.recipe, notes: m.notes, storyNote: '', source: 'match', key: m.key, reason, retry } } });
}
function leaveMaker() { Object.assign(H, { page: 'create', focus: 0, mk: null }); }
// The made page's recipe into Create New World: picked (a built-in one as it is), or kept on this phone.
function takeMade() {
  const r = H.mk?.result;
  if (!r) return false;
  const back = H.back;
  homePage('create', { back });
  if (r.source === 'match' && !r.notes.length) pickRecipe(r.key);
  else addRecipe(r.recipe);
  return true;
}
function createMade() { if (takeMade()) create(); }
function tweakMade() { if (takeMade()) openLand(); }
function saveMade() {
  const r = H.mk?.result?.recipe, ui = kk?.online?.ui;
  if (!r) return;
  if (!ui?.saveFile) { toast('Saving a recipe needs the app on a phone or computer', '#ffd08a'); return; }
  const f = recipeFile(r);
  ui.saveFile({ title: `Save the recipe of ${r.name}`, help: 'Load it in Create New World (Load recipe…) to make this world on any phone, or share it.', name: f.name, text: f.text, type: 'application/json' })
    .then((how) => { if (how) toast('Recipe saved'); }).catch(() => {});
}
function serverMade() {
  const r = H.mk?.result?.recipe;
  if (!r || !kk?.online) return;
  createServer({ seed: recipeSeed(r) ?? Math.floor(Math.random() * 2 ** 31), mode: r.rules.mode === 'creative' ? 'creative' : 'survival', recipe: r }, r.world.name || r.name);
  homePage('multi');
}
function retryMade() {
  const mk = H.mk;
  if (!mk) return;
  if (mk.result?.source === 'match' && helperState().state !== 'ready') describeWorld(mk.text);
  else startMaking(mk.text, mk.story);
}
// The ready-made worlds to pick from without the model (◀▶ on the made page).
function nextMatch(d) {
  const r = H.mk?.result;
  if (!r) return;
  const i = Math.max(0, THEMED.indexOf(r.key));
  const key = THEMED[(i + d + THEMED.length * 2) % THEMED.length];
  Object.assign(r, { key, recipe: builtinRecipe(key), notes: [] });
}

// The world behind the menu is the one you'll play: a new seed or recipe remakes it.
// A land without the story's places (Empty, Wild) keeps them after all when a story is picked (recipeGen).
// H.land is the recipe picked; H.custom its land settings once changed on the Customise pages (null: the recipe's).
const currentGen = (land = H.land, custom = H.custom) => (custom ? cleanGen(custom) : genFor(land, H.story, null));
function genFor(land, story, custom = land === H.land ? H.custom : null) { return recipeGen(worldRecipe(land, story, custom)); }

function setSeed(seed, land = H.land, story = H.story, custom = land === H.land ? H.custom : null) {
  const mode = modeOf(), name = H.name, hints = H.hints;
  reseed?.(seed, genFor(land, story, custom));
  setMode(mode);
  Object.assign(H, { name, hints, story, land, custom, pending: 0 });
}
const remake = () => setSeed(S.seed);
// The preset these settings are (whatever the story's places), or 'Custom'; 'Classic' for land 1.
export function landLabel(g) {
  if (!g || typeof g !== 'object') return 'Classic';
  const p = PRESETS.find((q) => { const pg = presetGen(q.key); return JSON.stringify(cleanGen({ ...g, story: pg.story, v: pg.v })) === JSON.stringify(pg); });   // (any land version)
  return p ? p.name : 'Custom';
}

// ---------------------------------------------------------------- Customise land: the sliders
// Each setting in plain words: what it is, and its value as a word (1 is as designed).
const amount = (none) => (v) => (v === 0 ? none : v < 0.45 ? 'Very few' : v < 0.85 ? 'Fewer' : v <= 1.15 ? 'Normal' : v < 1.6 ? 'More' : v < 2.3 ? 'Lots' : 'Loads');
export const SLIDERS = [
  { key: 'size', label: 'Land size', word: (v) => (v < 0.6 ? 'Tiny' : v < 0.85 ? 'Small' : v <= 1.15 ? 'Normal' : v < 1.7 ? 'Big' : 'Vast'), step: 0.05 },
  { key: 'variety', label: 'Variety', word: (v) => (v < 0.5 ? 'Wide lands' : v < 0.85 ? 'Less' : v <= 1.15 ? 'Normal' : v < 2 ? 'More' : 'Very varied'), step: 0.05 },
  { key: 'ocean', label: 'Sea', word: (v) => (v === 0 ? 'Almost none' : v < 0.5 ? 'Little' : v < 0.85 ? 'Less' : v <= 1.15 ? 'Normal' : v < 1.6 ? 'More' : 'Islands') },
  { key: 'mountains', label: 'Mountains', word: amount('Flat') },
  { key: 'rivers', label: 'Rivers', word: amount('None') },
  { key: 'lakes', label: 'Lakes', word: amount('None') },
  { key: 'caves', label: 'Caves', word: amount('Solid') },
  { key: 'underground', label: 'Kinds of cave', word: amount('Plain') },
  { key: 'trees', label: 'Trees', word: amount('None') },
  { key: 'plants', label: 'Grass and flowers', word: amount('None') },
  { key: 'ores', label: 'Ores', word: amount('None') },
  { key: 'places', label: 'Places to find', word: amount('None') },
  { key: 'villages', label: 'Villages and people', word: amount('None') },
  { key: 'structures', label: 'Old ruins', word: amount('None') },
  { key: 'volcanic', label: 'Volcanoes, geysers', word: amount('None') },
  { key: 'wonders', label: 'Wonders of nature', word: amount('None') },
];
const PER_COL = 8;                   // sliders down each of the two columns
const BIOME_WORDS = ['Off', 'Normal', 'More', 'Lots'];
export const BIOME_LIST = BIOME_KEYS.map((key, i) => key && { key, name: LAND_KINDS[i].name }).filter(Boolean);
const snap = (v, step, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(Math.round(v / step) * step * 100) / 100));
// The settings shown on the Customise pages: a world's own (Edit World, read-only) or the new world's.
const shownGen = () => (H.view ? H.view.gen : currentGen());
function changeGen(fn) {
  if (H.view) { toast('A world’s land is set when it’s made: it can’t change', '#ffd08a'); return; }
  const g = currentGen();
  fn(g);
  H.custom = cleanGen(g);
  H.pending = 45;                    // the world behind remade after a moment's pause (or on leaving the page)
}
function setSlider(key, v) {
  const sl = SLIDERS.find((q) => q.key === key);
  changeGen((g) => { g[key] = snap(v, sl.step || 0.1, RANGE[key]); });
}
function setBiome(key, w) { changeGen((g) => { g.biomes = { ...(g.biomes || {}) }; if (w === 1) delete g.biomes[key]; else g.biomes[key] = w; }); }
const biomeW = (g, key) => Math.round(g?.biomes?.[key] ?? 1);
// Kinds of place (gen.kinds) and wonders of nature (gen.wkinds): Off, Few, On (as designed), More.
const KIND_WORDS = ['Off', 'Few', 'On', 'More'];
const kindLevels = (wonder, key) => (wonder ? [0, 0.4, 1, 2.5] : BIG_PLACES.has(key) ? [0, 0.4, 1] : [0, 0.4, 1, 2]);
const levelOf = (levels, v) => levels.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(levels[best] - v) ? i : best), 0);
export const KIND_LIST = [
  ...PLACE_KINDS.map((key) => ({ key, field: 'kinds', name: KIND_NAMES[key] || key })),
  ...WONDER_ROLLS.map((key) => ({ key, field: 'wkinds', name: WONDER_NAMES[key] || key })),
];
// Land 4's towns and eras (worldgen.js eras, towns, cities, ...): each era Off, Few, On, More; the numbers by level.
export const ERA_LIST = [
  ...ERAS.map((e) => ({ key: e.key, name: e.name, era: true, levels: [0, 0.4, 1, 2], words: ['Off', 'Few', 'On', 'More'], norm: 2 })),
  { key: 'towns', name: 'Towns', levels: [0, 0.5, 1, 2], words: ['None', 'Few', 'Some', 'Lots'], norm: 0 },
  { key: 'cities', name: 'Cities', levels: [0, 0.5, 1, 2], words: ['None', 'Few', 'Some', 'Lots'], norm: 0 },
  { key: 'citySize', name: 'Town size', levels: [0.6, 1, 1.5, 2, 3, 4], words: ['Small', 'Normal', 'Big', 'Vast', 'Huge', 'Colossal'], norm: 1 },
  { key: 'walls', name: 'Town walls', levels: [0, 0.5, 1, 2], words: ['None', 'Few', 'Some', 'All'], norm: 2 },
  { key: 'ports', name: 'Harbours, ships', levels: [0, 1, 2], words: ['None', 'Some', 'Lots'], norm: 1 },
  { key: 'detail', name: 'Detail', levels: [0, 1, 2], words: ['Plain', 'Normal', 'Rich'], norm: 1 },
  { key: 'crews', name: 'Pirate crews', levels: ['friendly', 'hostile'], words: ['Friendly', 'Hostile'], norm: 0 },
];
const eraWeights = (g) => (Object.keys(g?.eras || {}).length ? g.eras : { frontier: 1 });
function eraValue(g, e) { return e.era ? eraWeights(g)[e.key] ?? 0 : g?.[e.key] ?? DEFAULT_GEN[e.key]; }
function setEra(e, v) {
  changeGen((g) => {
    g.v = Math.max(g.v || 0, 4);
    if (!e.era) { g[e.key] = v; return; }
    const w = { ...eraWeights(g) };
    if (v > 0) w[e.key] = v; else delete w[e.key];
    g.eras = Object.keys(w).length ? w : { frontier: 1 };
  });
}
// Land 5's deep realms (worldgen.js realms, realmSize, ...; gen/realms.js): how many, how big and deep, who
// builds them, how many are hidden, and each kind Off, Few, On, More.
const REALM_NAMES = { miners: 'Miners’ towns', mushroom: 'Mushroom villages', crystal: 'Crystal cities', forge: 'Forge holds', ruined: 'Ruined cities' };
export const REALM_LIST = [
  { key: 'realms', name: 'Deep realms', levels: [0, 0.5, 1, 2, 3], words: ['None', 'Few', 'Some', 'More', 'Lots'], norm: 2 },
  { key: 'realmSize', name: 'Cavern size', levels: [0.5, 1, 1.5, 2], words: ['Small', 'Normal', 'Big', 'Vast'], norm: 1 },
  { key: 'realmDepth', name: 'How deep', levels: [0.5, 1, 1.5, 2], words: ['Shallow', 'Deep', 'Deeper', 'Lava'], norm: 1 },
  { key: 'realmHidden', name: 'Hidden ones', levels: [0, 0.25, 0.5, 1], words: ['None', 'Some', 'Half', 'All'], norm: 1 },
  { key: 'realmFolk', name: 'Built by', levels: ['deep', 'eras', 'mixed'], words: ['Deep folk', 'Eras', 'Mixed'], norm: 0 },
  ...REALM_KINDS.map((k) => ({ key: k, name: REALM_NAMES[k] || k, kind: true, levels: [0, 0.4, 1, 2], words: ['Off', 'Few', 'On', 'More'], norm: 2 })),
];
function realmValue(g, e) { return e.kind ? g?.realmKinds?.[e.key] ?? 1 : g?.[e.key] ?? DEFAULT_GEN[e.key]; }
function setRealm(e, v) {
  changeGen((g) => {
    g.v = Math.max(g.v || 0, 5);
    if (!e.kind) { g[e.key] = v; return; }
    const w = { ...(g.realmKinds || {}) };
    if (v === 1) delete w[e.key]; else w[e.key] = v;
    g.realmKinds = w;
  });
}
// The giants (gen/giants.js, worldgen.js giants { k, n, s }): how many, how big, which. Changing the size or a
// kind turns them on.
export const GIANT_LIST = [
  { key: 'n', name: 'Giant builds', levels: [0, 0.5, 1, 2, 3], words: ['None', 'Few', 'Some', 'Lots', 'Loads'], norm: 0 },
  { key: 's', name: 'How big', levels: [1, 2, 3], words: ['Large', 'Huge', 'Colossal'], norm: 1 },
  ...GIANT_KINDS.map((k) => ({ key: k, kind: true, name: GIANT_NAMES[k][0].toUpperCase() + GIANT_NAMES[k].slice(1), levels: [0, 1, 2, 3], words: ['Off', 'On', 'More', 'Lots'], norm: 1 })),
];
const giantValue = (g, e) => { const gi = g?.giants; return e.kind ? (gi ? gi.k[e.key] ?? 0 : 1) : e.key === 'n' ? gi?.n ?? 0 : gi?.s ?? 2; };
function setGiant(e, v) {
  changeGen((g) => {
    g.v = Math.max(g.v || 0, 4);
    const gi = g.giants ? { ...g.giants, k: { ...g.giants.k } } : { k: Object.fromEntries(GIANT_KINDS.map((k) => [k, 1])), n: 0, s: 2 };
    if (e.kind) { if (v > 0) gi.k[e.key] = v; else delete gi.k[e.key]; } else gi[e.key] = v;
    if (e.key !== 'n' && !gi.n) gi.n = 1;
    if (!gi.n || !Object.values(gi.k).some((w) => w > 0)) delete g.giants; else g.giants = gi;
  });
}
function setKind(field, key, v) { changeGen((g) => { g[field] = { ...(g[field] || {}) }; if (v === 1) delete g[field][key]; else g[field][key] = v; }); }
// Opening and leaving the pages: back where you came from, the world remade if anything changed.
function openLand(view = null) { Object.assign(H, { from: { page: H.page, focus: H.focus }, page: 'land', focus: 0, view }); }
function leaveLand() {
  if (H.pending) remake();
  const f = H.from || { page: 'create', focus: 0 };
  Object.assign(H, { page: f.page, focus: f.focus, from: null, view: f.page === 'edit' ? null : H.view, slide: null });
}
const SL = { x: [14, 164], w: 142, y: 57, h: 16.5 };
// Typing (a name or a seed): the kit's text box over the game, where there is one.
const canType = () => !!kk?.online?.ui?.askName;
function typeText({ title, value, help, placeholder, inputMode }, done) {
  if (!canType()) return false;
  kk.online.ui.askName({ title, value, help, button: 'OK', placeholder, inputMode }).then((v) => { if (v != null && String(v).trim()) done(String(v).trim().slice(0, 32)); }).catch(() => {});
  return true;
}
function seedOf(v) {
  if (/^-?\d+$/.test(v)) return Math.abs(Number(v)) % 2 ** 31;
  let h = 7;
  for (const c of v) h = (h * 31 + c.codePointAt(0)) % 2 ** 31;
  return h;
}

function openEdit(w) {
  if (!w) return;
  if (w.kept) { toast('That world needs an update before it can be changed', '#ffd08a'); return; }
  homePage('edit', { target: w.id, edit: { name: w.name, mode: w.mode || 'survival', hints: false, gc: false, loaded: false } });
  const e = H.edit;
  vault.get(`save:${w.id}`).then((d) => { if (H.edit === e) { e.recipe = recipeField(d?.recipe); e.seed = d?.seed; e.story = cleanStory(d?.story); e.storyId = e.story.id === 'none' ? DEFAULT_STORY : e.story.id; e.storyOn = e.story.id !== 'none' && !e.story.off; e.hints = d?.goalHints === true; e.mode = modeFrom(d); e.gc = typeof d?.guestCreative === 'boolean' ? d.guestCreative : !!d?.creative; e.gen = landField(d?.gen); e.loaded = true; } })
    .catch(() => { if (H.edit === e) e.loaded = true; });
}
// Edit World → Land: the world's own settings, read-only (a land 1 world has none to show).
function viewLand(e) {
  if (!e.loaded) return;
  if (!e.gen || typeof e.gen !== 'object') { toast('Made before lands: the original Cragmoor land, kept as it was'); return; }
  openLand({ gen: e.gen, name: e.name });
}
async function saveEdit() {
  const e = H.edit, id = H.target;
  if (!e?.loaded) return;
  const ok = await editWorld(id, editChange(e));
  if (ok) { toast(`${e.name} saved`); homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === id)); }
}
function askDelete(title, what, go, back) {
  H.confirm = { title, text: what, go };
  Object.assign(H, { page: 'confirm', focus: 1, back });
}
function deleteOwn(w) {
  if (!w) return;
  const page = { page: 'single', sel: H.sel };
  askDelete(`Delete ${w.name}?`, ['It will be gone from this phone for good:', 'its land, its chests and everything you built.'], () => {
    deleteWorld(w.id);
    toast(`${w.name} deleted from this phone`);
    homePage('single'); H.sel = Math.max(0, Math.min(page.sel, savedWorlds().length - 1));
  }, page);
}
function deleteMulti(r) {
  if (!r) return;
  const what = r.kind === 'online'
    ? [`Takes ${r.name} off this list${r.copy ? ' and deletes your copy of it' : ''}.`, 'The server stays on: join it again with its code.']
    : [`Deletes your copy of ${r.name} from this phone.`, `${r.host || 'The host'} keeps theirs.`];
  const sel = H.sel;
  askDelete(r.kind === 'online' ? `Remove ${r.name}?` : `Delete your copy of ${r.name}?`, what, () => {
    if (r.kind === 'online' && r.id) {
      kk.store.set('hiddenServers', [...hiddenServers(), r.id]);
      kk.online?.forget?.(r.id);
    }
    if (r.copy) deleteWorld(r.copy.id);
    toast(`${r.name} removed`);
    homePage('multi'); H.sel = Math.max(0, Math.min(sel, multiRows().length - 1));
  }, { page: 'multi', sel });
}
function joinRow(r) {
  if (!r) return;
  if (r.kind === 'nearby') { Object.assign(H, { page: 'nearby', info: r, focus: 0, back: { page: 'multi', sel: H.sel } }); return; }
  if (!kk?.online) { toast('Online play isn’t available here'); return; }
  if (!r.id) { toast('This copy doesn’t know its server: join with the server’s code (Direct Connect)'); return; }
  unhide(r.id);
  joinServer(r.id);
}
function unhide(id) { const h = hiddenServers(); if (h.delete(id)) kk.store.set('hiddenServers', [...h]); }
function directOnline() {
  if (!kk?.online) { toast('Online play isn’t available here'); return; }
  joinServer();
}
function cancelJoin() { if (T?.s) { T.end(T.online ? `Stopped joining ${T.online.name}` : 'Stopped joining'); } }

// ---------------------------------------------------------------- the pages
const box = (x, y, w, h) => ({ x, y, w, h });
const inside = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const LIST = { x: 14, y: 58, w: 292, rowH: 22, rows: 5 };
const ROW1 = 172, ROW2 = 191;
// a row of buttons across the page (or across a panel from x0, `width` wide)
function rowOf(y, items, x0 = 16, width = 288) {
  const gap = 4, w = (width - gap * (items.length - 1)) / items.length;
  return items.map((o, i) => ({ ...o, b: box(x0 + i * (w + gap), y, w, 16) }));
}
// The stories a new world can tell (stories/index.js), and 'none'.
// (and the picked recipe's own story, when it has one)
const storyChoices = () => { const r = recipeOfKey(H.land); return typeof r.story === 'object' ? [[CUSTOM_STORY, r.story.title], ...STORY_CHOICES] : STORY_CHOICES; };
const storyName = (id) => storyChoices().find(([s]) => s === id)?.[1] || 'None';
const nextStory = (id, d) => { const l = storyChoices(), i = Math.max(0, l.findIndex(([s]) => s === id)); return l[(i + (d || 1) + l.length * 2) % l.length][0]; };
const settingRow = (y, label, value, change, more = {}) => ({ label, value, change, b: box(50, y, 220, 17), row: true, ...more });

// (tests: the page's items and their boxes)
export const titlePage = () => pageOf();
function pageOf() {
  const p = H.page;
  if (p === 'main') {
    const last = savedWorlds().find((w) => !w.kept);
    return {
      items: [
        { label: 'Singleplayer', go: () => homePage('single'), b: box(85, 104, 150, 19), main: true },
        { label: 'Multiplayer', go: () => homePage('multi'), b: box(85, 127, 150, 19), main: true },
        { label: 'Options', go: () => openScreen(S, 'options', { only: true }), b: box(85, 150, 73, 17) },
        { label: 'Guide', go: () => openScreen(S, 'guide', { only: true }), b: box(162, 150, 73, 17) },
        ...(last ? [{ label: `▶ Continue: ${last.name}`, go: () => play(last.id, false), b: box(85, 172, 150, 14), small: true }] : []),
      ],
      keys: { y: () => homePage('multi') },
      hint: `▲▼ choose · A select · Y multiplayer`,
    };
  }
  if (p === 'single') {
    const list = savedWorlds(), w = list[H.sel], has = !!w;
    return {
      title: H.host ? 'Host which world?' : 'Select World',
      list: { rows: list, open: (i) => play(list[i].id) },
      items: [
        ...rowOf(ROW1, [{ label: H.host ? 'Host Selected World' : 'Play Selected World', off: !has, go: () => has && play(w.id) }, { label: 'Create New World', go: () => homePage('create', { host: H.host, back: { page: 'single', host: H.host } }) }]),
        ...rowOf(ROW2, [{ label: 'Edit', off: !has || w.kept, go: () => openEdit(w) }, { label: 'Delete', off: !has, danger: true, go: () => deleteOwn(w) }, ...(H.host ? [] : [{ label: 'Import…', go: () => homePage('import') }]), { label: 'Back', go: () => homePage(H.host ? 'multi' : 'main') }]),
      ],
      keys: { y: () => homePage('create', { host: H.host, back: { page: 'single', host: H.host } }), x: () => has && !w.kept && openEdit(w), b: () => homePage(H.host ? 'multi' : 'main') },
      hint: H.host ? 'A host it · others scan its code · B back' : '▲▼ choose · A play · Y create · X edit · B back',
      empty: ['No worlds of your own yet.', 'Create New World (Y) makes one.'],
    };
  }
  if (p === 'create') {
    const mode = modeOf(), back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
    const items = [
        settingRow(60, 'Name', H.name || worldName(S.seed), (d) => { H.name = cycleName(H.name || worldName(S.seed), d); },
          { type: () => typeText({ title: 'World name', value: H.name || worldName(S.seed), help: 'What this world is called on your phone.', placeholder: 'World name' }, (v) => { H.name = v; }) }),
        settingRow(79, 'Game mode', MODE_NAMES[mode], (d) => { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length]); }, { color: MODE_COLOR[mode] }),
        settingRow(104, 'Seed', String(S.seed), () => setSeed(Math.floor(Math.random() * 2 ** 31)),
          { type: () => typeText({ title: 'Seed', value: String(S.seed), help: 'The same seed makes the same land. A number, or any word.', placeholder: 'Seed', inputMode: 'text' }, (v) => setSeed(seedOf(v))) }),
        settingRow(122, 'Goal hints', H.hints ? 'On' : 'Off', () => { H.hints = !H.hints; }),
        settingRow(140, 'Story', storyName(H.story), (d) => { const st = nextStory(H.story, d); if (JSON.stringify(genFor(H.land, st)) !== JSON.stringify(genFor(H.land, H.story))) setSeed(S.seed, H.land, st); else H.story = st; }),
        settingRow(158, 'Recipe', H.custom ? 'Custom' : recipeOfKey(H.land).name, (d) => pickRecipe(nextRecipe(H.land, d || 1)), { land: true }),
        { label: 'Customise…', go: () => openLand(), b: box(48, 177, 57, 13), small: true },
        { label: 'Load recipe…', go: loadRecipe, b: box(211, 177, 61, 13), small: true },
        { label: 'Describe…', go: () => describeWorld(), b: box(108, 177, 54, 13), small: true, accent: true },
        { label: 'Chat…', go: () => { if (!openWorldChat()) describeWorld(); }, b: box(165, 177, 43, 13), small: true, accent: true },
        { label: 'Create New World', go: create, main: true, b: box(46, 193, 116, 16) }, { label: 'Import…', go: () => homePage('import', { back: { page: 'create', back: H.back } }), b: box(166, 193, 52, 16) }, { label: 'Cancel', go: back, b: box(222, 193, 52, 16) },
    ];
    return {
      title: 'Create New World',
      items,
      notes: [[MODE_HELP[mode], 99.5]],
      keys: { a: create, b: back, y: () => openLand() },
      // on the Land row, what the land is like
      hint: items[H.focus]?.land ? (H.custom ? `Your own settings, from ${recipeOfKey(H.land).name}: Customise (Y) to see or change them` : recipeOfKey(H.land).about || recipeOfKey(H.land).name)
        : canType() ? 'A create · B cancel · ◀▶ change · X type a name or seed · Y land' : 'A create · B cancel · ◀▶ change · Y customise land',
      panel: box(36, 44, 248, 168),
    };
  }
  if (p === 'making') {
    const mk = H.mk || {};
    return {
      title: 'Writing your world…',
      items: [{ label: 'Cancel', go: cancelMaking, b: box(120, 160, 80, 16) }],
      keys: { b: cancelMaking },
      hint: 'B cancel · the helper writes on your phone, offline',
      panel: box(26, 56, 268, 128),
      draw: (ctx) => drawMaking(ctx, mk),
    };
  }
  if (p === 'made') {
    const mk = H.mk || {}, r = mk.result;
    if (!r) { leaveMaker(); return pageOf(); }
    const match = r.source === 'match', on = !!kk?.online;
    const items = [
      ...(match ? [settingRow(71, 'Ready-made', r.recipe.name, (d) => nextMatch(d || 1), { land: true })] : []),
      ...rowOf(172, [{ label: 'Create', go: createMade, main: true }, { label: 'Tweak…', go: tweakMade }, { label: match && !r.retry ? 'Describe again' : 'Try again', go: retryMade }, { label: 'Save…', go: saveMade }], 14, 292),
      ...rowOf(191, [{ label: 'Create online server', off: !on, go: serverMade }, { label: 'Back', go: leaveMaker }], 14, 292),
    ];
    return {
      title: r.recipe.name,
      items,
      keys: { a: createMade, b: leaveMaker, y: tweakMade, x: retryMade },
      hint: match ? (items[H.focus]?.land ? r.recipe.about || '◀▶ another ready-made world' : 'A create · Y tweak · X describe again · ◀▶ another · B back') : 'A create · Y tweak · X try again · B back',
      panel: box(8, 42, 304, 168),
      draw: (ctx) => drawMade(ctx, r, match),
    };
  }
  if (p === 'edit') {
    const e = H.edit || {}, back = () => { homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === H.target)); };
    const id = H.target;
    return {
      title: 'Edit World',
      items: [
        settingRow(57, 'Name', e.name, (d) => { e.name = cycleName(e.name, d); },
          { type: () => typeText({ title: 'Rename world', value: e.name, help: 'A new name for this world.', placeholder: 'World name' }, (v) => { e.name = v; }) }),
        settingRow(75, 'Game mode', MODE_NAMES[e.mode] || 'Survival', (d) => { const i = MODES.indexOf(e.mode); e.mode = MODES[(i + d + MODES.length * 2) % MODES.length]; }, { color: MODE_COLOR[e.mode] }),
        settingRow(100, 'Goal hints', !e.loaded ? '…' : e.hints ? 'On' : 'Off', () => { if (e.loaded) e.hints = !e.hints; }),
        settingRow(117, 'Creative for guests', !e.loaded ? '…' : e.gc ? 'Allowed' : 'Off', () => { if (e.loaded) e.gc = !e.gc; }),
        settingRow(134, 'Story', !e.loaded ? '…' : !e.storyOn ? 'Off' : e.storyId === CUSTOM_STORY ? e.recipe?.story?.title || 'Its own' : storyName(e.storyId), () => { if (e.loaded) e.storyOn = !e.storyOn; }),
        // its recipe and land, to look at: they never change once a world is made
        { label: 'Recipe', value: !e.loaded ? '…' : e.recipe ? e.recipe.name : landLabel(e.gen), view: true, go: () => viewLand(e), b: box(50, 151, 220, 17) },
        { label: 'Host nearby', go: () => { if (e.loaded) saveEditQuiet().then(() => play(id, true)); }, b: box(50, 171, 72, 14), off: !e.loaded },
        { label: 'Save recipe…', go: () => saveRecipe(e), b: box(124, 171, 72, 14), off: !e.loaded },
        { label: 'Share…', go: () => { if (e.loaded) saveEditQuiet().then(() => homePage('share', { target: id, edit: e, fresh: false })); }, b: box(198, 171, 72, 14), off: !e.loaded },
        ...rowOf(189, [{ label: 'Save', go: saveEdit, main: true, off: !e.loaded }, { label: 'Cancel', go: back }], 46, 228),
      ],
      notes: [[MODE_HELP[e.mode] || '', 96]],
      keys: { a: saveEdit, b: back },
      hint: 'A save · B cancel',
      panel: box(36, 41, 248, 168),
    };
  }
  if (p === 'share') {
    // Edit World → Share…: the whole world as a file, or a world code (share.js)
    const id = H.target, e = H.edit || {}, back = () => openEdit(savedWorlds().find((w) => w.id === id));
    return {
      title: `Share ${e.name || 'world'}`,
      items: [
        settingRow(62, 'Your things', H.fresh ? 'Fresh start' : 'Keep them', () => { H.fresh = !H.fresh; }),
        { label: 'Share as a file…', go: () => shareFile(id, { fresh: H.fresh }), b: box(50, 104, 220, 17), main: true },
        { label: 'World code…', go: () => shareCode(id), b: box(50, 148, 220, 17) },
        ...rowOf(189, [{ label: 'Back', go: back }], 120, 80),
      ],
      notes: [[H.fresh ? 'Your friend starts with an empty bag at the start.' : 'Your friend starts with your things, where you were.', 87], ['Everything: the land, your builds, chests and animals.', 128], ['The seed and recipe only: the same land, none of your builds.', 172]],
      keys: { b: back },
      hint: 'A choose · ◀▶ change · B back',
      panel: box(36, 41, 248, 168),
    };
  }
  if (p === 'import') {
    const back = () => (H.back ? homePage(H.back.page, H.back) : homePage('single'));
    const made = (c) => createFromRecipe(c.recipe || DEFAULT_RECIPE, { seed: c.seed, name: c.name ? `${c.name} (shared)` : null });
    return {
      title: 'Import a world',
      items: [
        { label: 'From a file…', go: () => importFile(() => homePage('single')), b: box(50, 80, 220, 17), main: true },
        { label: 'From a world code…', go: () => importCode(made), b: box(50, 124, 220, 17) },
        ...rowOf(189, [{ label: 'Back', go: back }], 120, 80),
      ],
      notes: [['A world a friend shared, with everything they built.', 104], ['The same land from a friend’s code: scan it or type it.', 148]],
      keys: { b: back },
      hint: 'A choose · B back',
      panel: box(36, 41, 248, 168),
    };
  }
  if (p === 'land' || p === 'biomes' || p === 'kinds' || p === 'eras' || p === 'giants' || p === 'realms') {
    const g = shownGen(), ro = !!H.view, done = () => (p === 'land' ? leaveLand()
      : p === 'kinds' ? Object.assign(H, { page: 'biomes', focus: BIOME_LIST.length + (H.view ? 0 : 1) })
        : Object.assign(H, { page: 'land', focus: SLIDERS.length + (H.view ? 0 : 1) }));
    const title = ro ? `The land of ${H.view.name}` : `Customise land: ${landLabel(g)}`;
    if (p === 'land') {
      // two columns of sliders, read down the first then the second (▲▼ go through them in that order)
      const items = SLIDERS.map((sl, i) => ({ slider: sl, label: sl.label, b: box(SL.x[i >= PER_COL ? 1 : 0], SL.y + (i % PER_COL) * SL.h, SL.w, SL.h - 1) }));
      const kinds = { label: 'Kinds of land…', go: () => Object.assign(H, { page: 'biomes', focus: 0 }) };
      items.push(...rowOf(ROW2, ro ? [kinds, { label: 'Back', go: done }] : [{ label: 'Reset', go: () => { H.custom = null; H.pending = 1; } }, kinds, { label: 'Done', go: done, main: true }], 30, 260));
      return {
        title, items, linear: true, sliders: true, ro,
        keys: { b: done, y: () => Object.assign(H, { page: 'biomes', focus: 0 }) },
        hint: ro ? 'A world’s land is set when it’s made · B back' : 'Drag a slider · ▲▼ pick · ◀▶ change · Y kinds of land · B done',
      };
    }
    if (p === 'giants') {
      // really big builds: how many, how big, which (gen/giants.js)
      const items = GIANT_LIST.map((e, i) => {
        const wOf = (q) => levelOf(e.levels, giantValue(q, e)), set = (w) => setGiant(e, e.levels[w]);
        return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
          b: box(14 + Math.floor(i / 5) * 148, 60 + (i % 5) * 17, 146, 16), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
      });
      const back = () => Object.assign(H, { page: 'eras', focus: ERA_LIST.length + (H.view ? 0 : 1) });
      items.push(...rowOf(ROW2 + 3, ro ? [{ label: 'Back', go: back }] : [{ label: 'None', go: () => changeGen((q) => { delete q.giants; }) }, { label: 'Done', go: back, main: true }], 60, 200));
      return {
        title: ro ? title : 'Giant builds', items, linear: true, ro,
        notes: [['Huge castles, pyramids, temples, statues, walls, bridges, ships and ruins', 150]],
        keys: { b: back },
        hint: ro ? 'A world’s land is set when it’s made · B back' : '▲▼ pick · ◀▶ or tap to change · B done',
      };
    }
    if (p === 'eras') {
      // the eras the settlements are built in, and how many towns and cities (land 4: eras/, gen/)
      const items = ERA_LIST.map((e, i) => {
        const wOf = (q) => (e.key === 'crews' ? e.levels.indexOf(eraValue(q, e)) : levelOf(e.levels, eraValue(q, e))), set = (w) => setEra(e, e.levels[w]);
        return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
          b: box(14 + Math.floor(i / 8) * 148, 57 + (i % 8) * 16, 146, 15), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
      });
      const back = () => Object.assign(H, { page: 'kinds', focus: KIND_LIST.length + (H.view ? 0 : 1) });
      const giants = { label: 'Giants…', go: () => Object.assign(H, { page: 'giants', focus: 0 }) };
      const realms = { label: 'Deep realms…', go: () => Object.assign(H, { page: 'realms', focus: 0 }) };
      items.push(...rowOf(ROW2 + 3, ro ? [giants, realms, { label: 'Back', go: back }] : [{ label: 'Frontier only', go: () => changeGen((q) => { q.eras = {}; q.towns = 0; q.cities = 0; }) }, giants, realms, { label: 'Done', go: back, main: true }], 16, 288));
      return {
        title: ro ? title : 'Towns and eras', items, linear: true, ro,
        keys: { b: back, y: () => Object.assign(H, { page: 'giants', focus: 0 }), x: () => Object.assign(H, { page: 'realms', focus: 0 }) },
        hint: ro ? 'A world’s land is set when it’s made · Y giants · X deep realms · B back' : '▲▼ pick · ◀▶ or tap to change · Y giants · X deep realms · B done',
      };
    }
    if (p === 'realms') {
      // the deep realms: towns in caverns far under ground (land 5: gen/realms.js)
      const items = REALM_LIST.map((e, i) => {
        const wOf = (q) => (typeof e.levels[0] === 'string' ? Math.max(0, e.levels.indexOf(realmValue(q, e))) : levelOf(e.levels, realmValue(q, e))), set = (w) => setRealm(e, e.levels[w]);
        return { biome: e, label: e.name, words: e.words, norm: e.norm, wOf, set, size: 5.5,
          b: box(14 + Math.floor(i / 5) * 148, 57 + (i % 5) * 18, 146, 16), change: (d) => set(Math.max(0, Math.min(e.levels.length - 1, wOf(g) + d))) };
      });
      const back = () => Object.assign(H, { page: 'eras', focus: ERA_LIST.length + (H.view ? 0 : 1) + 1 });
      items.push(...rowOf(ROW2 + 3, ro ? [{ label: 'Back', go: back }] : [{ label: 'None', go: () => changeGen((q) => { q.v = Math.max(q.v || 0, 5); q.realms = 0; }) }, { label: 'Done', go: back, main: true }], 60, 200));
      return {
        title: ro ? title : 'Deep realms', items, linear: true, ro,
        notes: g.v < 5 ? [['This world’s land is older than the deep realms', 154]] : undefined,
        keys: { b: back },
        hint: ro ? 'A world’s land is set when it’s made · B back' : '▲▼ pick · ◀▶ or tap to change · B done',
      };
    }
    if (p === 'kinds') {
      // each kind of place and wonder of nature: Off, Few, On, More (worldgen.js kinds, wkinds)
      const items = KIND_LIST.map((kd, i) => {
        const levels = kindLevels(kd.field === 'wkinds', kd.key), wOf = (q) => levelOf(levels, q?.[kd.field]?.[kd.key] ?? 1), set = (w) => setKind(kd.field, kd.key, levels[w]);
        return { biome: kd, label: kd.name, words: KIND_WORDS.slice(0, levels.length), norm: 2, wOf, set, size: 5.5,
          b: box(10 + Math.floor(i / 10) * 75.5, 57 + (i % 10) * 13, 74, 12), change: (d) => set(Math.max(0, Math.min(levels.length - 1, wOf(g) + d))) };
      });
      const eras = { label: 'Towns and eras…', go: () => Object.assign(H, { page: 'eras', focus: 0 }) };
      items.push(...rowOf(ROW2 + 3, ro ? [eras, { label: 'Back', go: done }] : [{ label: 'All on', go: () => changeGen((q) => { delete q.kinds; delete q.wkinds; }) }, eras, { label: 'Done', go: done, main: true }], 30, 260));
      return {
        title: ro ? title : 'Kinds of place', items, linear: true, ro,
        keys: { b: done, y: () => Object.assign(H, { page: 'eras', focus: 0 }) },
        hint: ro ? 'A world’s land is set when it’s made · Y towns and eras · B back' : '▲▼ pick · ◀▶ or tap: off, few, on, more · Y towns and eras · B done',
      };
    }
    // each kind of land: Off, Normal, More, Lots (its weight, worldgen.js biomes)
    const items = BIOME_LIST.map((bm, i) => ({ biome: bm, label: bm.name, words: BIOME_WORDS, norm: 1, wOf: (q) => biomeW(q, bm.key), set: (w) => setBiome(bm.key, w),
      b: box(14 + Math.floor(i / 9) * 98, 58 + (i % 9) * 14.5, 96, 13.5),
      change: (d) => setBiome(bm.key, Math.max(0, Math.min(3, biomeW(g, bm.key) + d))) }));
    // and on to the kinds of place (Y)
    const places = { label: 'Places…', go: () => Object.assign(H, { page: 'kinds', focus: 0 }) };
    items.push(...rowOf(ROW2, ro ? [places, { label: 'Back', go: done }] : [{ label: 'All normal', go: () => changeGen((q) => { q.biomes = {}; }) }, places, { label: 'Done', go: done, main: true }], 40, 240));
    return {
      title: ro ? title : 'Kinds of land', items, linear: true, ro,
      keys: { b: done, y: () => Object.assign(H, { page: 'kinds', focus: 0 }) },
      hint: ro ? 'A world’s land is set when it’s made · Y places · B back' : '▲▼ pick · ◀▶ or tap: off, normal, more, lots · Y places · B done',
    };
  }
  if (p === 'server') {
    const r = recipeOfKey(H.land), back = () => homePage('multi', { sel: H.back?.sel || 0 });
    const items = [
      settingRow(80, 'Recipe', r.name, (d) => { H.land = nextRecipe(H.land, d || 1); H.sc = recipeOfKey(H.land).rules.mode === 'creative'; }, { land: true }),
      settingRow(100, 'Creative for everyone', H.sc ? 'On' : 'Off', () => { H.sc = !H.sc; }),
      { label: 'Load recipe…', go: loadRecipe, b: box(110, 122, 100, 13), small: true },
      ...rowOf(146, [{ label: 'Create Server', go: makeServer, main: true }, { label: 'Cancel', go: back }], 46, 228),
    ];
    return {
      title: 'Add Server', items,
      notes: [['An online world that’s always there, for anyone with its code', 64]],
      keys: { a: makeServer, b: back },
      hint: items[H.focus]?.land ? r.about || r.name : 'A create · B cancel · ◀▶ change',
      panel: box(36, 44, 248, 126),
    };
  }
  if (p === 'confirm') {
    const c = H.confirm || {}, back = () => { const b = H.back || { page: 'main' }; homePage(b.page, b); };
    return {
      title: c.title,
      items: rowOf(ROW1 - 30, [{ label: 'Delete', danger: true, go: () => c.go?.() }, { label: 'Cancel', go: back }]).map((o) => ({ ...o, b: box(o.b.x + 40, o.b.y, o.b.w - 80, 18) })),
      notes: (c.text || []).map((t, i) => [t, 96 + i * 11]),
      keys: { b: back },
      hint: 'B cancel',
      panel: box(26, 60, 268, 110),
    };
  }
  if (p === 'multi') {
    if (kk?.online && Date.now() - NET.at > 20000) refreshServers();    // now and then while it's open
    const rows = multiRows(), r = rows[H.sel], has = !!r, on = !!kk?.online;
    return {
      title: 'Play Multiplayer',
      list: { rows, open: (i) => joinRow(rows[i]), multi: true },
      items: [
        ...rowOf(ROW1, [
          { label: 'Join', off: !has || (r.kind === 'online' && (!on || !r.id)), go: () => joinRow(r) },
          { label: 'Direct Connect', go: () => Object.assign(H, { page: 'direct', focus: 0, back: { page: 'multi', sel: H.sel } }) },
          { label: 'Add Server', off: !on, go: () => homePage('server', { back: { page: 'multi', sel: H.sel } }) },
          { label: 'Host Nearby', go: () => homePage('single', { host: true }) },
        ]),
        ...rowOf(ROW2, [{ label: 'Delete', off: !has, danger: true, go: () => deleteMulti(r) }, { label: 'Refresh', off: !on, go: () => { refreshServers(); toast('Checking the servers…'); } }, { label: 'Back', go: () => homePage('main') }]),
      ],
      keys: { y: () => Object.assign(H, { page: 'direct', focus: 0, back: { page: 'multi', sel: H.sel } }), x: () => on && refreshServers(), b: () => homePage('main') },
      hint: on ? `${kk.online.name ? `Online as ${kk.online.name} · ` : ''}A join · Y direct · X refresh · B back` : 'Online servers aren’t available here · A join · B back',
      empty: ['No servers or shared worlds yet.', on ? 'Add Server makes one; Direct Connect joins by its code.' : 'Direct Connect joins a nearby phone by its code.'],
    };
  }
  if (p === 'direct') {
    const on = !!kk?.online, back = () => homePage('multi', { sel: H.back?.sel || 0 });
    return {
      title: 'Direct Connect',
      items: [
        { label: 'An online server: scan its code or type its id', off: !on, go: directOnline, b: box(40, 76, 240, 19) },
        { label: 'A nearby phone: scan the code it shows', go: () => T?.join(), b: box(40, 114, 240, 19) },
        ...rowOf(ROW1 + 6, [{ label: 'Back', go: back }]).map((o) => ({ ...o, b: box(110, o.b.y, 100, 16) })),
      ],
      notes: [[on ? 'Anywhere, over the internet' : 'Online play isn’t available here', 101.5], ['Same Wi-Fi or hotspot; the host picks Host Nearby', 139.5]],
      keys: { b: back },
      hint: 'A pick · B back',
      panel: box(26, 44, 268, 162),
    };
  }
  if (p === 'nearby') {
    const r = H.info || {}, back = () => homePage('multi', { sel: H.back?.sel || 0 });
    return {
      title: `Join ${r.name || 'a shared world'}`,
      items: [
        { label: 'Scan their code', go: () => T?.join(), b: box(60, 120, 200, 19), main: true },
        { label: 'Play my copy alone', go: () => r.copy && play(r.copy.id, false), b: box(60, 143, 200, 17), off: !r.copy },
        ...rowOf(ROW1 + 6, [{ label: 'Back', go: back }]).map((o) => ({ ...o, b: box(110, o.b.y, 100, 16) })),
      ],
      notes: [[`${r.host || 'The host'}’s phone hosts this world: ask them to pick`, 66], ['Multiplayer → Host Nearby (or Edit World → Host for', 77], ['nearby phones), then scan the code their phone shows.', 88], ['Your copy merges with theirs when you meet.', 104]],
      keys: { b: back },
      hint: 'A pick · B back',
      panel: box(26, 44, 268, 162),
    };
  }
  homePage('main');
  return pageOf();
}
async function saveEditQuiet() {
  const e = H.edit;
  if (e?.loaded) await editWorld(H.target, editChange(e));
}
// What Edit World changes in a world's save (its mode is also your mode there: pmode)
function editChange(e) {
  const story = e.story ? { ...e.story, id: e.storyOn && e.story.id === 'none' ? e.storyId : e.story.id, off: !e.storyOn } : undefined;
  return { name: e.name, creative: e.mode === 'creative', peaceful: e.mode === 'peaceful', pmode: e.mode, goalHints: !!e.hints, guestCreative: !!e.gc, ...(story ? { story } : {}) };
}

// The nearest item from `cur` in a direction (by the boxes' centres).
function nearest(items, cur, dx, dy) {
  const c = (o) => [o.b.x + o.b.w / 2, o.b.y + o.b.h / 2];
  const [ax, ay] = c(items[cur]);
  let best = -1, bestD = Infinity;
  items.forEach((o, i) => {
    if (i === cur) return;
    const [x, y] = c(o), vx = x - ax, vy = y - ay;
    const along = vx * dx + vy * dy;
    if (along <= 2) return;
    const d = along + Math.abs(vx * dy - vy * dx) * 6;     // the same row (or column) first
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

// ◀ ▶ / ▲ ▼ / A / B / X / Y and taps. Returns 'start' (a new world) or null; playing a saved world
// happens here (switchWorld).
export function titleInput(k) {
  if (S.startQueued) return 'start';            // a world on its way: no second press
  // a keyboard's Enter picks like A (a computer)
  const base = k.input, enter = base.keyPressed?.('Enter') || base.keyPressed?.('NumpadEnter');
  const inp = enter ? Object.assign(Object.create(base), { pressed: (b) => b === 'a' || base.pressed(b) }) : base;
  const raw = k.input.pointer(), ptr = k.ui?.menuPoint ? k.ui.menuPoint(raw) : raw;
  if (ptr.pressed) { H.drag = { y: ptr.y, scroll: H.scroll }; H.dragged = false; }
  const tap = ptr.released && !H.dragged ? ptr : null;
  if (!ptr.down && !ptr.released) H.drag = null;
  const click = () => k.sound.play('select');
  const pg = pageOf(), items = pg.items, list = pg.list;
  const run = (fn) => { click(); fn?.(); };
  // the world behind the menu follows the sliders after a moment's pause (not on every step of a drag)
  if (H.pending > 0 && H.slide == null && --H.pending === 0 && !H.view) remake();

  // sliders: press on one and drag along it (read-only from Edit World: a tap says why)
  if (pg.sliders) {
    if (ptr.pressed) {
      const i = items.findIndex((o) => o.slider && inside(ptr, o.b));
      if (i >= 0) { H.focus = i; if (!pg.ro) { H.slide = i; H.dragged = true; click(); } }
    }
    if (H.slide != null) {
      const o = items[H.slide];
      if (o?.slider && (ptr.down || ptr.released)) slideTo(o, ptr.x);
      if (!ptr.down) H.slide = null;
      return null;
    }
  }

  // a mouse (a computer): what it's over is picked, the wheel scrolls a list
  const hv = base.hover?.(), hp = hv?.over && k.ui?.menuPoint ? k.ui.menuPoint(hv) : hv;
  if (hp?.over && !ptr.down && (hp.x !== H.hoverX || hp.y !== H.hoverY)) {
    H.hoverX = hp.x; H.hoverY = hp.y;
    const i = items.findIndex((o) => !o.off && o.b && inside(hp, o.b));
    if (i >= 0 && i !== H.focus) H.focus = i;
    else if (i < 0 && list) {
      const area = box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows), r = H.scroll + Math.floor((hp.y - LIST.y) / LIST.rowH);
      if (inside(hp, area) && r < list.rows.length && (r !== H.sel || H.focus !== -1)) { H.sel = r; H.focus = -1; }
    }
  }
  const wheel = base.wheel?.() || 0;
  if (wheel && list) { H.sel = Math.max(0, Math.min(list.rows.length - 1, H.sel + wheel)); H.focus = -1; }

  // a join under way: B or its Cancel stops it
  if (joining() && (inp.pressed('b') || (tap && inside(tap, CANCEL)))) { run(cancelJoin); return null; }

  if (list) {
    const n = list.rows.length;
    H.sel = Math.max(0, Math.min(H.sel, n - 1));
    // drag the list to scroll it
    const area = box(LIST.x, LIST.y, LIST.w, LIST.rowH * LIST.rows);
    if (H.drag && ptr.down && inside({ x: ptr.x, y: H.drag.y }, area)) {
      const dy = ptr.y - H.drag.y;
      if (Math.abs(dy) > 4) H.dragged = true;
      if (H.dragged) H.scroll = Math.max(0, Math.min(Math.max(0, n - LIST.rows), Math.round(H.drag.scroll - dy / LIST.rowH)));
    }
    if (tap && inside(tap, area)) {
      const i = H.scroll + Math.floor((tap.y - LIST.y) / LIST.rowH);
      if (i < n) { if (i === H.sel && H.focus === -1) run(() => list.open(i)); else { H.sel = i; H.focus = -1; click(); } }
      return S.startQueued ? 'start' : null;
    }
  }
  if (tap) {
    const it = items.find((o) => inside(tap, o.b));
    if (it) {
      H.focus = items.indexOf(it);
      if (it.off) return null;
      if (it.slider) changeGen(() => {});           // (read-only: says why)
      else if (it.biome) run(() => it.set((it.wOf(shownGen()) + 1) % it.words.length));
      else if (it.row) {
        const third = it.b.w / 3, x = tap.x - it.b.x;
        if (x < third) run(() => it.change(-1));
        else if (x > third * 2 || !it.type || !canType()) run(() => it.change(1));
        else run(it.type);
      } else run(it.go);
    }
  } else {
    const f = items[H.focus];
    if (list && H.focus === -1) {
      if (inp.pressed('down')) { if (H.sel < list.rows.length - 1) H.sel++; else H.focus = 0; click(); }
      else if (inp.pressed('up') && H.sel > 0) { H.sel--; click(); }
      else if (inp.pressed('right') || inp.pressed('left')) { H.focus = 0; click(); }
      else if (inp.pressed('a') && list.rows.length) run(() => list.open(H.sel));
    } else if (pg.linear && f) {
      // the Customise pages: ▲▼ go through the rows in order, ◀▶ change the one picked
      const lr = inp.pressed('left') ? -1 : inp.pressed('right') ? 1 : 0;
      if (inp.pressed('up') && H.focus > 0) { H.focus--; click(); }
      else if (inp.pressed('down') && H.focus < items.length - 1) { H.focus++; click(); }
      else if (lr && f.slider) { if (pg.ro) changeGen(() => {}); else { setSlider(f.slider.key, shownGen()[f.slider.key] + lr * 0.1); click(); } }
      else if (lr && f.biome) run(() => f.change(lr));
      else if (lr) { const i = nearest(items, H.focus, lr, 0); if (i >= 0) { H.focus = i; click(); } }
      else if (inp.pressed('a') || inp.pressed('zl')) {
        if (f.biome) run(() => f.set((f.wOf(shownGen()) + 1) % f.words.length));
        else if (f.go && !f.off) run(f.go);
      }
    } else if (f) {
      const dir = inp.pressed('up') ? [0, -1] : inp.pressed('down') ? [0, 1] : inp.pressed('left') ? [-1, 0] : inp.pressed('right') ? [1, 0] : null;
      if (dir && f.row && dir[0]) run(() => f.change(dir[0]));
      else if (dir) {
        const i = nearest(items, H.focus, dir[0], dir[1]);
        if (i >= 0) { H.focus = i; click(); } else if (list && dir[1] < 0) { H.focus = -1; click(); }
      } else if (inp.pressed('a') || inp.pressed('zl')) {
        if (f.row && pg.keys?.a) run(pg.keys.a);
        else if (f.row) run(() => f.change(1));
        else if (!f.off) run(f.go);
      } else if (inp.pressed('x') && f.row && f.type && canType()) run(f.type);
    } else H.focus = list ? -1 : 0;
    if (!inp.pressed('a')) for (const key of ['b', 'x', 'y']) {
      if (inp.pressed(key) && pg.keys?.[key] && !(key === 'x' && f?.row && f.type && canType())) { run(pg.keys[key]); break; }
    }
  }
  // keep the picked row in view (unless the list is being dragged)
  if (LIST_PAGES.has(H.page) && !H.dragged) {
    if (H.sel < H.scroll) H.scroll = H.sel;
    if (H.sel >= H.scroll + LIST.rows) H.scroll = H.sel - LIST.rows + 1;
  }
  return S.startQueued ? 'start' : null;
}

// A slider set from where along its bar the finger is.
function slideTo(o, x) {
  const key = o.slider.key, [lo, hi] = RANGE[key], t = Math.max(0, Math.min(1, (x - o.b.x - 6) / (o.b.w - 12)));
  const v = snap(lo + t * (hi - lo), o.slider.step || 0.1, RANGE[key]);
  if (v !== shownGen()[key]) setSlider(key, v);
}

// ---------------------------------------------------------------- drawing
const CANCEL = box(222, 209, 70, 13);
function button(ctx, o, on, { size = 8, color } = {}) {
  const b = o.b;
  ctx.fillStyle = o.off ? '#1a1e28b0' : on ? '#3a4560e8' : o.main ? '#2d3a28e0' : o.small ? '#141a24c0' : '#1c2230d8';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = on ? '#ffe28a' : '#ffffff38'; ctx.lineWidth = on ? 1.2 : 1;
  ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  // a block-like bevel
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, 1.5);
  ctx.fillStyle = '#00000040'; ctx.fillRect(b.x + 1, b.y + b.h - 2.5, b.w - 2, 1.5);
  const label = fit(ctx, o.label, b.w - 8, size);
  text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 0.5, { size, align: 'center', color: o.off ? '#6a7385' : color || (o.danger ? '#ffb0a0' : on ? '#ffe28a' : '#e8ecf2') });
}
function settingButton(ctx, o, on) {
  const b = o.b;
  button(ctx, { ...o, label: '' }, on);
  text(ctx, o.label, b.x + 16, b.y + b.h / 2 + 0.5, { size: 7.5, color: '#9aa3b5' });
  text(ctx, fit(ctx, o.value, b.w - 104, 8), b.x + b.w - 70, b.y + b.h / 2 + 0.5, { size: 8, align: 'center', color: o.color || (on ? '#ffe28a' : '#e8ecf2') });
  if (!o.view) text(ctx, '‹', b.x + 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });    // (a row to look at only opens)
  text(ctx, '›', b.x + b.w - 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });
}
// A slider: its name and its value in words, the bar with a mark where the land is as designed.
function sliderButton(ctx, o, on, g, ro) {
  const b = o.b, sl = o.slider, [lo, hi] = RANGE[sl.key], v = g[sl.key] ?? DEFAULT_GEN[sl.key];
  button(ctx, { ...o, label: '' }, on);
  text(ctx, fit(ctx, sl.label, b.w - 60, 6.5), b.x + 5, b.y + 5.5, { size: 6.5, color: '#c8cede' });
  const word = sl.word(v);
  text(ctx, word, b.x + b.w - 5, b.y + 5.5, { size: 6.5, align: 'right', color: word === 'Normal' ? '#9aa3b5' : on ? '#ffe28a' : '#e8d090' });
  const x0 = b.x + 6, w = b.w - 12, y = b.y + b.h - 4.5, t = (v - lo) / (hi - lo), t1 = (1 - lo) / (hi - lo);
  ctx.fillStyle = '#00000070'; ctx.fillRect(x0, y, w, 2.5);
  ctx.fillStyle = ro ? '#6a7385' : '#7fb0e8'; ctx.fillRect(x0, y, w * t, 2.5);
  ctx.fillStyle = '#ffffff60'; ctx.fillRect(x0 + w * t1 - 0.5, y - 1.5, 1, 5.5);       // as designed
  ctx.fillStyle = ro ? '#9aa3b5' : on ? '#ffe28a' : '#e8ecf2'; ctx.fillRect(x0 + w * t - 2, y - 2.5, 4, 7.5);
}
// A kind of land or place: its name, and how much of it (Off, Normal, More, Lots; Off, Few, On, More).
function biomeButton(ctx, o, on, g) {
  const b = o.b, w = o.wOf(g), size = o.size || 6.5;
  button(ctx, { ...o, label: '' }, on);
  text(ctx, fit(ctx, o.label, b.w - 26, size), b.x + 3, b.y + b.h / 2 + 0.5, { size, color: w ? '#e8ecf2' : '#6a7385' });
  text(ctx, o.words[w], b.x + b.w - 3, b.y + b.h / 2 + 0.5, { size, align: 'right', color: w === 0 ? '#ff9a8a' : w === o.norm ? '#9aa3b5' : w < o.norm ? '#e8d090' : '#ffd070' });
}
function fit(ctx, s, w, size, weight = 'bold') {
  s = String(s ?? '');
  ctx.font = `${weight} ${size}px ui-rounded, system-ui, sans-serif`;
  if (ctx.measureText(s).width <= w) return s;
  while (s.length > 2 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1);
  return s + '…';
}
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = '#0d1118dc'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffffff24'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function logo(ctx, y, size) {
  ctx.save();
  ctx.font = `900 ${size}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a1d12'; ctx.fillText('CRAGMOOR', 162, y + 2);
  const lg = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  lg.addColorStop(0, '#ffe7a6'); lg.addColorStop(0.55, '#e0a050'); lg.addColorStop(1, '#8a5a2a');
  ctx.fillStyle = lg; ctx.fillText('CRAGMOOR', 160, y);
  ctx.restore();
}
const MODE_COLOR = { survival: '#c89a5a', peaceful: '#6ac27a', creative: '#6a9ae0' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// When a world was last played: "Dec 19, 21:05" (with the year if it isn't this year).
export function playedAt(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${hm}`;
}
// A little block for each row: grass tinted by the world's mode, or a server / a phone.
function rowIcon(ctx, x, y, kind, mode) {
  if (kind === 'online') {
    ctx.fillStyle = '#3a4a6a'; ctx.fillRect(x, y, 14, 14);
    ctx.fillStyle = '#9ac0ff'; for (let i = 0; i < 3; i++) ctx.fillRect(x + 2, y + 2 + i * 4, 10, 2);
    ctx.fillStyle = '#8ff0a0'; ctx.fillRect(x + 10, y + 2, 2, 2);
    return;
  }
  if (kind === 'nearby') {
    ctx.fillStyle = '#2a2f3a'; ctx.fillRect(x + 3, y, 8, 14);
    ctx.fillStyle = '#7ac0e0'; ctx.fillRect(x + 4, y + 1, 6, 10);
    ctx.fillStyle = '#e8ecf2'; ctx.fillRect(x + 6, y + 12, 2, 1);
    return;
  }
  ctx.fillStyle = '#6b4a2b'; ctx.fillRect(x, y, 14, 14);
  ctx.fillStyle = MODE_COLOR[mode] || '#8a7a5a'; ctx.fillRect(x, y, 14, 5);
  ctx.fillStyle = '#00000030'; ctx.fillRect(x, y + 5, 14, 1);
}
function drawList(ctx, pg) {
  const list = pg.list, rows = list.rows;
  ctx.fillStyle = '#05080cb0'; ctx.fillRect(LIST.x - 2, LIST.y - 2, LIST.w + 4, LIST.rowH * LIST.rows + 2);
  if (!rows.length) (pg.empty || []).forEach((t, i) => text(ctx, t, 160, 100 + i * 13, { size: i ? 7 : 8.5, align: 'center', color: i ? '#9aa3b5' : '#e8ecf2' }));
  for (let r = 0; r < LIST.rows; r++) {
    const i = H.scroll + r, w = rows[i];
    if (!w) break;
    const y = LIST.y + r * LIST.rowH, on = i === H.sel;
    ctx.fillStyle = on ? '#34405ae0' : '#ffffff0c'; ctx.fillRect(LIST.x, y, LIST.w, LIST.rowH - 2);
    if (on) { ctx.strokeStyle = H.focus === -1 ? '#ffe28a' : '#ffe28a70'; ctx.lineWidth = 1; ctx.strokeRect(LIST.x + 0.5, y + 0.5, LIST.w - 1, LIST.rowH - 3); }
    const multi = list.multi;
    rowIcon(ctx, LIST.x + 4, y + 3, multi ? w.kind : 'world', w.mode);
    const right = multi ? rowStatus(w) : playedAt(w.at);
    const rw = right ? Math.min(110, (ctx.font = 'bold 6.5px system-ui, sans-serif', ctx.measureText(right).width) + 4) : 0;
    text(ctx, fit(ctx, w.name, LIST.w - 34 - rw, 8.5), LIST.x + 24, y + 6.5, { size: 8.5, color: on ? '#ffe28a' : '#e8ecf2' });
    if (right) text(ctx, fit(ctx, right, 110, 6.5), LIST.x + LIST.w - 5, y + 6.5, { size: 6.5, align: 'right', color: multi && /^Online ·/.test(right) ? '#8ff0a0' : '#9aa3b5' });
    const sub = multi
      ? [w.kind === 'online' ? 'Online server' : 'Nearby phone', w.host ? `hosted by ${w.host}` : '', w.kind === 'nearby' && w.at ? playedAt(w.at) : ''].filter(Boolean).join(' · ')
      : w.kept ? 'Needs an update to open · kept safe'
        : [MODE_NAMES[w.mode] || 'Saved world', w.day ? `Day ${w.day}` : '', w.shared ? 'shared with others' : ''].filter(Boolean).join(' · ');
    text(ctx, fit(ctx, sub, LIST.w - 30, 6.5), LIST.x + 24, y + 15.5, { size: 6.5, color: w.kept ? '#ffd08a' : multi ? '#9aa3b5' : MODE_COLOR[w.mode] || '#9aa3b5' });
  }
  if (rows.length > LIST.rows) {
    const frac = LIST.rows / rows.length, th = Math.max(10, LIST.rowH * LIST.rows * frac);
    const ty = LIST.y + (LIST.rowH * LIST.rows - th) * (H.scroll / Math.max(1, rows.length - LIST.rows));
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(LIST.x + LIST.w + 1, ty, 2, th);
  }
}

// Text in lines that fit a width (at most max lines, the last cut with …).
function wrap(ctx, s, w, size, max = 3, weight = 'normal') {
  ctx.font = `${weight} ${size}px ui-rounded, system-ui, sans-serif`;
  const lines = [''];
  for (const word of String(s || '').split(/\s+/).filter(Boolean)) {
    const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (ctx.measureText(t).width > w && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
  }
  if (lines.length > max) { lines.length = max; lines[max - 1] = fit(ctx, `${lines[max - 1]}…`, w, size, weight); }
  return lines.filter(Boolean);
}
// The making page: which pass, a spinner, the helper starting (a bar) or writing (the words so far).
function drawMaking(ctx, mk) {
  const t = (Date.now() - (mk.t0 || Date.now())) / 1000;
  const what = mk.of > 1 ? `Part ${mk.pass} of ${mk.of}: ${mk.pass === 1 ? 'the land, its places and people' : 'the story'}` : 'The land, its places and people';
  text(ctx, what, 160, 82, { size: 7.5, align: 'center', color: '#e8ecf2' });
  // a ring of dots turning
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 3;
    ctx.fillStyle = `rgba(255,226,138,${(0.15 + 0.85 * (i + 1) / 8).toFixed(2)})`;
    ctx.fillRect(160 + Math.cos(a) * 9 - 1.5, 104 + Math.sin(a) * 9 - 1.5, 3, 3);
  }
  if (mk.phase === 'loading') {
    text(ctx, `Starting the helper… ${Math.floor((mk.progress || 0) * 100)}%`, 160, 126, { size: 7, align: 'center', color: '#9aa3b5' });
    ctx.fillStyle = '#00000070'; ctx.fillRect(70, 133, 180, 3);
    ctx.fillStyle = '#7fb0e8'; ctx.fillRect(70, 133, 180 * Math.min(1, mk.progress || 0), 3);
  } else {
    text(ctx, `${mk.tokens || 0} pieces written · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 160, 126, { size: 7, align: 'center', color: '#9aa3b5' });
    // the end of what it's writing, so you can see it work
    ctx.font = 'normal 6px ui-monospace, Menlo, monospace';
    let tail = mk.tail || '';
    while (tail.length > 1 && ctx.measureText(tail).width > 236) tail = tail.slice(1);
    text(ctx, tail, 160, 140, { size: 6, align: 'center', color: '#7f8aa0', weight: 'normal' });
  }
}
// The made page: what the world is, in plain lines, and what was fixed.
function drawMade(ctx, r, match) {
  const rec = r.recipe, sum = summarize(rec);
  let y = 61;
  if (match) {
    // why (wrapped, never cut off), then the ready-made row under it
    wrap(ctx, r.reason ? `${r.reason} The closest ready-made world:` : 'The closest ready-made world to your words:', 290, 6, 2)
      .forEach((l, i) => text(ctx, l, 160, 59 + i * 7, { size: 6, align: 'center', color: '#ffd08a', weight: 'normal' }));
    y = 96;
  }
  for (const l of wrap(ctx, rec.world.intro || rec.about, 284, 6.5, match ? 2 : 3)) { text(ctx, l, 160, y, { size: 6.5, align: 'center', color: '#c8cede' }); y += 8; }
  y += 3;
  for (const [label, v] of [['Land', sum.land], ['Places', sum.places], ['Life', sum.life], ['Story', sum.story]]) {
    text(ctx, label, 16, y, { size: 6.5, color: '#ffe28a' });
    text(ctx, fit(ctx, v, 250, 6.5, 'normal'), 48, y, { size: 6.5, color: '#e8ecf2', weight: 'normal' });
    y += 9;
  }
  const fixed = [r.storyNote, ...(r.notes || [])].filter(Boolean);
  if (fixed.length && y < 166) {
    const first = r.storyNote || (match ? r.notes.join(' ') : `Fixed to fit: ${r.notes.slice(0, 2).join('; ')}${r.notes.length > 2 ? ` (and ${r.notes.length - 2} more)` : ''}`);
    for (const l of wrap(ctx, first, 288, 6, Math.max(1, Math.min(2, Math.floor((168 - y) / 7.5))))) { text(ctx, l, 160, y, { size: 6, align: 'center', color: '#e8c890', weight: 'normal' }); y += 7.5; }
  }
}

function drawPage(ctx) {
  const pg = pageOf();
  if (H.page === 'main') {
    logo(ctx, 70, 34);
    text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 91, { size: 7.5, align: 'center', color: '#e8ecf2' });
  } else if (pg.panel) panel(ctx, pg.panel.x, pg.panel.y, pg.panel.w, pg.panel.h);
  else panel(ctx, 8, 43, 304, 180);
  if (pg.title) text(ctx, fit(ctx, pg.title, 250, 9.5), 160, pg.panel ? pg.panel.y + 9 : 50.5, { size: 9.5, align: 'center', color: '#ffe28a' });
  if (pg.list) drawList(ctx, pg);
  pg.draw?.(ctx);
  for (const [t, y] of pg.notes || []) text(ctx, fit(ctx, t, 236, 6.5, 'normal'), 160, y, { size: 6.5, align: 'center', color: '#9aa3b5' });
  const g = pg.linear ? shownGen() : null;
  pg.items.forEach((o, i) => (o.slider ? sliderButton(ctx, o, i === H.focus, g, pg.ro) : o.biome ? biomeButton(ctx, o, i === H.focus, g)
    : o.row || o.view ? settingButton(ctx, o, i === H.focus)
      : button(ctx, o, i === H.focus, { size: o.main ? 8.5 : o.small ? 7 : 7.5, color: o.small && i !== H.focus ? (o.accent ? '#a8e4ff' : '#e8d090') : undefined })));
  // the line at the bottom: keys, or a join under way (with Cancel)
  if (joining()) {
    ctx.fillStyle = '#1c2a3ae8'; ctx.fillRect(20, 208, 280, 15);
    const who = T.online?.name || 'a nearby phone';
    text(ctx, fit(ctx, `${T.role ? 'Joining' : 'Connecting to'} ${who}…`, 190, 7), 28, 215.5, { size: 7, color: '#c8e0ff' });
    button(ctx, { label: 'Cancel (B)', b: CANCEL }, false, { size: 6.5 });
  } else if (pg.hint) text(ctx, fit(ctx, pg.hint, 296, 6.5), 160, H.page === 'main' ? 200 : 215, { size: 6.5, align: 'center', color: '#8a93a8' });
}

// Starting a world: what's being made, by the ground made round where you begin (S.making, game.js).
export const startingStep = (p) => (p < 0.45 ? 'Making the land…' : p < 0.85 ? 'Building the places…' : 'Almost ready…');
function drawStarting(ctx) {
  const p = Math.max(0, Math.min(1, S.making?.p || 0));
  ctx.fillStyle = '#0b0f18e8'; ctx.fillRect(60, 92, 200, 62);
  ctx.strokeStyle = '#3a4560'; ctx.lineWidth = 1; ctx.strokeRect(60.5, 92.5, 199, 61);
  text(ctx, S.name || 'Your world', 160, 106, { size: 9, align: 'center', color: '#ffd34d' });
  text(ctx, startingStep(p), 160, 120, { size: 7, align: 'center', color: '#dfe4ec' });
  ctx.fillStyle = '#1a2232'; ctx.fillRect(80, 130, 160, 7);
  ctx.fillStyle = '#7fdc95'; ctx.fillRect(80, 130, Math.round(160 * Math.max(0.04, p)), 7);
  text(ctx, `${Math.floor(p * 100)}%`, 160, 148, { size: 6, align: 'center', color: '#9aa3b5' });
}
export function drawTitle(ctx, k, covered = false) {   // covered: Options or Guide is open over it
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18e0');
  ctx.fillStyle = g; ctx.fillRect(-320, -225, 960, 675);
  if (covered) return;
  // a new world on its way (Create, Make world): its progress, in place of the menu
  if (S.startQueued) { if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawStarting(ctx)); else drawStarting(ctx); return; }
  if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawPage(ctx)); else drawPage(ctx);

  // a world being opened (worlds.js switchWorld): say so, so Play never looks like it did nothing
  if (openingName) {
    ctx.fillStyle = '#0b0f18e8'; ctx.fillRect(60, 96, 200, 30);
    text(ctx, fit(ctx, `Opening ${openingName}…`, 186, 9), 160, 107, { size: 9, align: 'center', color: '#f4f6fa' });
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(110 + Math.abs(((performance.now() / 8) % 160) - 80), 117, 20, 2);
  }
  // a short message (Recipe saved, …) as in play
  if (S.toast && S.toast.t > 0 && !S.notice) {
    ctx.globalAlpha = Math.min(1, S.toast.t * 2);
    ctx.fillStyle = '#0b0f18d0'; ctx.fillRect(20, 44, 280, 13);
    text(ctx, fit(ctx, S.toast.text, 272, 7), 160, 51, { size: 7, align: 'center', color: S.toast.color || '#f4f6fa' });
    ctx.globalAlpha = 1;
  }
  // a world that couldn't be opened (worlds.js parkWorld, switchWorld): say so, and that it's kept
  if (S.notice) {
    ctx.font = 'bold 7px system-ui, sans-serif';
    const lines = [''];
    for (const word of S.notice.text.split(' ')) {
      const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(t).width > 280 && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = t;
    }
    ctx.fillStyle = '#3a2a10e8'; ctx.fillRect(10, 44, 300, 8 + lines.length * 9);
    lines.forEach((l, i) => text(ctx, l, 160, 52.5 + i * 9, { size: 7, align: 'center', color: '#ffd08a' }));
  }
}
