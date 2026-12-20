// The menu's pages, by H.page (pageOf): each returns its title, items with their boxes and actions, list,
// keys and hint; the shared row layout (box, rowOf, settingRow).

import { openWorldChat } from '../chatmaker.js';
import { openScreen } from '../screens.js';
import { S, kk } from '../state.js';
import { worldName, editWorld } from '../worlds.js';
import { editSaved } from '../edit/index.js';
import { CUSTOM_STORY } from '../story.js';
import { STORY_CHOICES } from '../stories/index.js';
import { DEFAULT_RECIPE, PRESETS, presetInfo, DEFAULT_PRESET } from '../recipe.js';
import { shareFile, shareCode, importFile, importCode } from '../share.js';
import { box, ROW1, ROW2, MODE_COLOR } from './layout.js';
import { H, recipeOfKey, homePage, savedWorlds, play, create, cycleName, nextRecipe, pickRecipe, loadRecipe, genFor, setSeed, saveRecipe, landLabel, createFromRecipe, choosePreset } from './menu.js';
import { openEdit, deleteOwn, openLand, canType, typeText, seedOf, viewLand, saveEdit } from './land.js';
import { MODES, MODE_NAMES, MODE_HELP, modeOf, setMode } from './modes.js';
import { describeWorld, cancelMaking, leaveMaker, createMade, tweakMade, saveMade, serverMade, retryMade, nextMatch } from './describe.js';
import { drawMaking, drawMade } from './draw.js';
import { landPage, serverPage, confirmPage, multiPage, directPage, nearbyPage } from './pages-more.js';

// a row of buttons across the page (or across a panel from x0, `width` wide)
export function rowOf(y, items, x0 = 16, width = 288) {
  const gap = 4, w = (width - gap * (items.length - 1)) / items.length;
  return items.map((o, i) => ({ ...o, b: box(x0 + i * (w + gap), y, w, 16) }));
}
// The stories a new world can tell (stories/index.js), and 'none'.
// (and the picked recipe's own story, when it has one)
const storyChoices = () => { const r = recipeOfKey(H.land); return typeof r.story === 'object' ? [[CUSTOM_STORY, r.story.title], ...STORY_CHOICES] : STORY_CHOICES; };
const storyName = (id) => storyChoices().find(([s]) => s === id)?.[1] || 'None';
const nextStory = (id, d) => { const l = storyChoices(), i = Math.max(0, l.findIndex(([s]) => s === id)); return l[(i + (d || 1) + l.length * 2) % l.length][0]; };
export const settingRow = (y, label, value, change, more = {}) => ({ label, value, change, b: box(50, y, 220, 17), row: true, ...more });

// (tests: the page's items and their boxes)
export const titlePage = () => pageOf();
// The pages of the menu, by H.page: each returns { title, items, list, keys, hint, ... } (pageOf).
function mainPage() {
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
function singlePage() {
  const list = savedWorlds(), w = list[H.sel], has = !!w;
  return {
    title: H.host ? 'Host which world?' : 'Select World',
    list: { rows: list, open: (i) => play(list[i].id) },
    items: [
      ...rowOf(ROW1, [{ label: H.host ? 'Host Selected World' : 'Play Selected World', off: !has, go: () => has && play(w.id) }, { label: 'Create New World', go: () => homePage('preset', { host: H.host, back: { page: 'single', host: H.host } }) }]),
      ...rowOf(ROW2, [{ label: 'Edit', off: !has || w.kept, go: () => openEdit(w) }, { label: 'Delete', off: !has, danger: true, go: () => deleteOwn(w) }, ...(H.host ? [] : [{ label: 'Import…', go: () => homePage('import') }]), { label: 'Back', go: () => homePage(H.host ? 'multi' : 'main') }]),
    ],
    keys: { y: () => homePage('preset', { host: H.host, back: { page: 'single', host: H.host } }), x: () => has && !w.kept && openEdit(w), b: () => homePage(H.host ? 'multi' : 'main') },
    hint: H.host ? 'A host it · others scan its code · B back' : '▲▼ choose · A play · Y create · X edit · B back',
    empty: ['No worlds of your own yet.', 'Create New World (Y) makes one.'],
  };
}
// New World's first page: how much the world has, Plain (highlighted, first) to Everything, a card each with
// what it adds (recipes/presets/: a preset file added there shows up here). A picks it: Create New World.
function presetPage() {
  const back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
  const n = PRESETS.length, h = Math.min(24, Math.floor(134 / n) - 3);
  const items = PRESETS.map((p, i) => ({ label: p.recipe.name, sub: p.adds, card: true, best: p.key === DEFAULT_PRESET, key: p.key, go: () => choosePreset(p.key), b: box(26, 57 + i * (h + 3), 268, h) }));
  items.push({ label: 'Cancel', go: back, b: box(120, 194, 80, 14) });
  return {
    title: 'New world: how much is in it?',
    items,
    keys: { b: back },
    hint: 'A pick · B back · Plain is a calm, regular game; you can add more later',
    panel: box(20, 41, 280, 172),
  };
}
function createPage() {
  const mode = modeOf(), back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
  const preset = presetInfo(H.preset);
  const items = [
      settingRow(60, 'Name', H.name || worldName(S.seed), (d) => { H.name = cycleName(H.name || worldName(S.seed), d); },
        { type: () => typeText({ title: 'World name', value: H.name || worldName(S.seed), help: 'What this world is called on your phone.', placeholder: 'World name' }, (v) => { H.name = v; }) }),
      settingRow(79, 'Game mode', MODE_NAMES[mode], (d) => { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length]); }, { color: MODE_COLOR[mode] }),
      settingRow(104, 'Seed', String(S.seed), () => setSeed(Math.floor(Math.random() * 2 ** 31)),
        { type: () => typeText({ title: 'Seed', value: String(S.seed), help: 'The same seed makes the same land. A number, or any word.', placeholder: 'Seed', inputMode: 'text' }, (v) => setSeed(seedOf(v))) }),
      settingRow(122, 'Goal hints', H.hints ? 'On' : 'Off', () => { H.hints = !H.hints; }),
      settingRow(140, 'Story', storyName(H.story), (d) => { const st = nextStory(H.story, d); if (JSON.stringify(genFor(H.land, st)) !== JSON.stringify(genFor(H.land, H.story))) setSeed(S.seed, H.land, st); else H.story = st; }),
      settingRow(158, 'Theme', H.custom ? 'Custom' : H.land === 'default' && H.preset ? 'None' : recipeOfKey(H.land).name, (d) => pickRecipe(nextRecipe(H.land, d || 1)), { land: true }),
      { label: 'Customise…', go: () => openLand(), b: box(48, 177, 57, 13), small: true },
      { label: 'Load recipe…', go: loadRecipe, b: box(211, 177, 61, 13), small: true },
      { label: 'Describe…', go: () => describeWorld(), b: box(108, 177, 54, 13), small: true, accent: true },
      { label: 'Chat…', go: () => { if (!openWorldChat()) describeWorld(); }, b: box(165, 177, 43, 13), small: true, accent: true },
      { label: `${preset ? preset.recipe.name : 'Preset'} ›`, go: () => homePage('preset', { host: H.host, back: H.back?.page === 'preset' ? H.back.back : H.back }), b: box(222, 45, 56, 11), small: true, preset: true },
      { label: 'Create New World', go: create, main: true, b: box(46, 193, 116, 16) }, { label: 'Import…', go: () => homePage('import', { back: { page: 'create', back: H.back, preset: H.preset, host: H.host } }), b: box(166, 193, 52, 16) }, { label: 'Cancel', go: back, b: box(222, 193, 52, 16) },
  ];
  return {
    title: 'Create New World',
    items,
    notes: [[MODE_HELP[mode], 99.5]],
    keys: { a: create, b: back, y: () => openLand() },
    // on the Land row, what the land is like
    hint: items[H.focus]?.preset ? (preset ? `${preset.recipe.name}: ${preset.adds} (A: another)` : 'A: pick how much the world has in it') : items[H.focus]?.land ? (H.custom ? `Your own settings, from ${recipeOfKey(H.land).name}: Customise (Y) to see or change them` : H.land === 'default' && preset ? `No theme: ${preset.recipe.name} as it is. ◀▶ a theme on top of it` : `${recipeOfKey(H.land).about || recipeOfKey(H.land).name}${preset ? ` (on ${preset.recipe.name})` : ''}`)
      : canType() ? 'A create · B cancel · ◀▶ change · X type a name or seed · Y land' : 'A create · B cancel · ◀▶ change · Y customise land',
    panel: box(36, 44, 248, 168),
  };
}
function makingPage() {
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
function madePage() {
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
function editPage() {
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
      // its recipe and land, to look at; Change… what can change in a world already made, and what can't (edit/screen.js)
      { label: 'Recipe', value: !e.loaded ? '…' : e.recipe ? e.recipe.name : landLabel(e.gen), view: true, go: () => viewLand(e), b: box(50, 151, 150, 17) },
      { label: 'Change…', go: () => { if (e.loaded) editSaved(id, (t) => { if (H.edit === e && t?.W) { e.recipe = t.W.recipe || e.recipe; e.name = t.W.name || e.name; e.hints = t.W.goalHints === true; e.gc = !!t.W.guestCreative; } }); }, b: box(204, 151, 66, 17), off: !e.loaded },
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
function sharePage() {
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
function importPage() {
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
const PAGES = { main: mainPage, single: singlePage, preset: presetPage, create: createPage, making: makingPage, made: madePage, edit: editPage, share: sharePage, import: importPage, land: landPage, biomes: landPage, kinds: landPage, eras: landPage, giants: landPage, realms: landPage, server: serverPage, confirm: confirmPage, multi: multiPage, direct: directPage, nearby: nearbyPage };
export function pageOf() {
  const f = PAGES[H.page];
  if (f) return f();
  homePage('main');
  return pageOf();
}
async function saveEditQuiet() {
  const e = H.edit;
  if (e?.loaded) await editWorld(H.target, editChange(e));
}
// What Edit World changes in a world's save (its mode is also your mode there: pmode)
export function editChange(e) {
  const story = e.story ? { ...e.story, id: e.storyOn && e.story.id === 'none' ? e.storyId : e.story.id, off: !e.storyOn } : undefined;
  return { name: e.name, creative: e.mode === 'creative', peaceful: e.mode === 'peaceful', pmode: e.mode, goalHints: !!e.hints, guestCreative: !!e.gc, ...(story ? { story } : {}) };
}
