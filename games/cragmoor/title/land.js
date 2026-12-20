// Customise land (the sliders for worldgen.js RANGE, a page each of biome weights, kinds of place and wonders,
// eras, deep realms and giants), typing names and seeds, and the Edit World, delete and join actions.

import { toast, kk, T } from '../state.js';
import { vault, landField, editWorld, deleteWorld } from '../worlds.js';
import { joinServer } from '../online.js';
import { cleanStory } from '../story.js';
import { DEFAULT_STORY } from '../stories/index.js';
import { BIOME_KEYS, cleanGen, RANGE, DEFAULT_GEN, REALM_KINDS } from '../worldgen.js';
import { ERAS } from '../eras/index.js';
import { GIANT_KINDS, GIANT_NAMES } from '../gen/giants.js';
import { KINDS as LAND_KINDS } from '../land2.js';
import { KIND_NAMES } from '../sites.js';
import { WONDER_NAMES, WONDER_ROLLS } from '../wonders.js';
import { BIG_PLACES, PLACE_KINDS, recipeField } from '../recipe.js';
import { H, currentGen, remake, homePage, savedWorlds, hiddenServers, multiRows } from './menu.js';
import { modeFrom } from './modes.js';
import { editChange } from './pages.js';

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
export const BIOME_WORDS = ['Off', 'Normal', 'More', 'Lots'];
export const BIOME_LIST = BIOME_KEYS.map((key, i) => key && { key, name: LAND_KINDS[i].name }).filter(Boolean);
export const snap = (v, step, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(Math.round(v / step) * step * 100) / 100));
// The settings shown on the Customise pages: a world's own (Edit World, read-only) or the new world's.
export const shownGen = () => (H.view ? H.view.gen : currentGen());
export function changeGen(fn) {
  if (H.view) { toast('A world’s land is set when it’s made: it can’t change', '#ffd08a'); return; }
  const g = currentGen();
  fn(g);
  H.custom = cleanGen(g);
  H.pending = 45;                    // the world behind remade after a moment's pause (or on leaving the page)
}
export function setSlider(key, v) {
  const sl = SLIDERS.find((q) => q.key === key);
  changeGen((g) => { g[key] = snap(v, sl.step || 0.1, RANGE[key]); });
}
export function setBiome(key, w) { changeGen((g) => { g.biomes = { ...(g.biomes || {}) }; if (w === 1) delete g.biomes[key]; else g.biomes[key] = w; }); }
export const biomeW = (g, key) => Math.round(g?.biomes?.[key] ?? 1);
// Kinds of place (gen.kinds) and wonders of nature (gen.wkinds): Off, Few, On (as designed), More.
export const KIND_WORDS = ['Off', 'Few', 'On', 'More'];
export const kindLevels = (wonder, key) => (wonder ? [0, 0.4, 1, 2.5] : BIG_PLACES.has(key) ? [0, 0.4, 1] : [0, 0.4, 1, 2]);
export const levelOf = (levels, v) => levels.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(levels[best] - v) ? i : best), 0);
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
export function eraValue(g, e) { return e.era ? eraWeights(g)[e.key] ?? 0 : g?.[e.key] ?? DEFAULT_GEN[e.key]; }
export function setEra(e, v) {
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
export function realmValue(g, e) { return e.kind ? g?.realmKinds?.[e.key] ?? 1 : g?.[e.key] ?? DEFAULT_GEN[e.key]; }
export function setRealm(e, v) {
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
export const giantValue = (g, e) => { const gi = g?.giants; return e.kind ? (gi ? gi.k[e.key] ?? 0 : 1) : e.key === 'n' ? gi?.n ?? 0 : gi?.s ?? 2; };
export function setGiant(e, v) {
  changeGen((g) => {
    g.v = Math.max(g.v || 0, 4);
    const gi = g.giants ? { ...g.giants, k: { ...g.giants.k } } : { k: Object.fromEntries(GIANT_KINDS.map((k) => [k, 1])), n: 0, s: 2 };
    if (e.kind) { if (v > 0) gi.k[e.key] = v; else delete gi.k[e.key]; } else gi[e.key] = v;
    if (e.key !== 'n' && !gi.n) gi.n = 1;
    if (!gi.n || !Object.values(gi.k).some((w) => w > 0)) delete g.giants; else g.giants = gi;
  });
}
export function setKind(field, key, v) { changeGen((g) => { g[field] = { ...(g[field] || {}) }; if (v === 1) delete g[field][key]; else g[field][key] = v; }); }
// Opening and leaving the pages: back where you came from, the world remade if anything changed.
export function openLand(view = null) { Object.assign(H, { from: { page: H.page, focus: H.focus }, page: 'land', focus: 0, view }); }
export function leaveLand() {
  if (H.pending) remake();
  const f = H.from || { page: 'create', focus: 0 };
  Object.assign(H, { page: f.page, focus: f.focus, from: null, view: f.page === 'edit' ? null : H.view, slide: null });
}
// Typing (a name or a seed): the kit's text box over the game, where there is one.
export const canType = () => !!kk?.online?.ui?.askName;
export function typeText({ title, value, help, placeholder, inputMode }, done) {
  if (!canType()) return false;
  kk.online.ui.askName({ title, value, help, button: 'OK', placeholder, inputMode }).then((v) => { if (v != null && String(v).trim()) done(String(v).trim().slice(0, 32)); }).catch(() => {});
  return true;
}
export function seedOf(v) {
  if (/^-?\d+$/.test(v)) return Math.abs(Number(v)) % 2 ** 31;
  let h = 7;
  for (const c of v) h = (h * 31 + c.codePointAt(0)) % 2 ** 31;
  return h;
}

export function openEdit(w) {
  if (!w) return;
  if (w.kept) { toast('That world needs an update before it can be changed', '#ffd08a'); return; }
  homePage('edit', { target: w.id, edit: { name: w.name, mode: w.mode || 'survival', hints: false, gc: false, loaded: false } });
  const e = H.edit;
  vault.get(`save:${w.id}`).then((d) => { if (H.edit === e) { e.recipe = recipeField(d?.recipe); e.seed = d?.seed; e.story = cleanStory(d?.story); e.storyId = e.story.id === 'none' ? DEFAULT_STORY : e.story.id; e.storyOn = e.story.id !== 'none' && !e.story.off; e.hints = d?.goalHints === true; e.mode = modeFrom(d); e.gc = typeof d?.guestCreative === 'boolean' ? d.guestCreative : !!d?.creative; e.gen = landField(d?.gen); e.loaded = true; } })
    .catch(() => { if (H.edit === e) e.loaded = true; });
}
// Edit World → Land: the world's own settings, read-only (a land 1 world has none to show).
export function viewLand(e) {
  if (!e.loaded) return;
  if (!e.gen || typeof e.gen !== 'object') { toast('Made before lands: the original Cragmoor land, kept as it was'); return; }
  openLand({ gen: e.gen, name: e.name });
}
export async function saveEdit() {
  const e = H.edit, id = H.target;
  if (!e?.loaded) return;
  const ok = await editWorld(id, editChange(e));
  if (ok) { toast(`${e.name} saved`); homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === id)); }
}
function askDelete(title, what, go, back) {
  H.confirm = { title, text: what, go };
  Object.assign(H, { page: 'confirm', focus: 1, back });
}
export function deleteOwn(w) {
  if (!w) return;
  const page = { page: 'single', sel: H.sel };
  askDelete(`Delete ${w.name}?`, ['It will be gone from this phone for good:', 'its land, its chests and everything you built.'], () => {
    deleteWorld(w.id);
    toast(`${w.name} deleted from this phone`);
    homePage('single'); H.sel = Math.max(0, Math.min(page.sel, savedWorlds().length - 1));
  }, page);
}
export function deleteMulti(r) {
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
export function joinRow(r) {
  if (!r) return;
  if (r.kind === 'nearby') { Object.assign(H, { page: 'nearby', info: r, focus: 0, back: { page: 'multi', sel: H.sel } }); return; }
  if (!kk?.online) { toast('Online play isn’t available here'); return; }
  if (!r.id) { toast('This copy doesn’t know its server: join with the server’s code (Direct Connect)'); return; }
  unhide(r.id);
  joinServer(r.id);
}
function unhide(id) { const h = hiddenServers(); if (h.delete(id)) kk.store.set('hiddenServers', [...h]); }
export function directOnline() {
  if (!kk?.online) { toast('Online play isn’t available here'); return; }
  joinServer();
}
export function cancelJoin() { if (T?.s) { T.end(T.online ? `Stopped joining ${T.online.name}` : 'Stopped joining'); } }
