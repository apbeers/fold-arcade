// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, drawn over the slowly turning
// world behind it. Laid out like the classic block-game menus, in Cragmoor's own look:
//   main     Singleplayer, Multiplayer, Options, Guide (and a small Continue line for the newest world)
//   single   Select World: this phone's own worlds (not copies of other people's), newest first;
//            Play Selected World, Create New World, Edit, Delete, Back. H.host: pick one to host nearby
//   create   Create New World: name, game mode, seed, goal hints
//   edit     Edit World: rename, game mode, goal hints, Creative for guests, Host for nearby phones
//   confirm  Are you sure? (deleting)
//   multi    Play Multiplayer: online servers and copies of nearby phones' worlds; Join, Direct Connect,
//            Add Server, Host Nearby, Delete, Refresh, Back
//   direct   Direct Connect: an online server's code or id, or a nearby phone's code
//   nearby   Joining a nearby phone's world again: they host it, you scan (or play your copy alone)
// Works by tapping the screen (drawn and read through k.ui.fitMenu / menuPoint) and with the controller:
// the d-pad moves (▲▼ in a list, then on to the buttons), ◀▶ change a setting, A picks, B goes back,
// X and Y are shortcuts shown on each page. The menu's state is `H`, not `S` (it lives through a new seed).

import { MOBS, everyonePeaceful } from './mobs.js';
import { saved } from './saved.js';
import { text } from './screens.js';
import { S, T, kk, toast } from './state.js';
import { worldName, switchWorld, deleteWorld, editWorld, ownWorlds, copiedWorlds, originOf, onlineWorldId, vault, NAME_A, NAME_B } from './worlds.js';
import { openScreen } from './screens.js';
import { createServer, joinServer } from './online.js';
import { freshStory, cleanStory } from './story.js';
import { STORY_CHOICES, DEFAULT_STORY } from './stories/index.js';
import { PRESETS, presetGen } from './worldgen.js';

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
const fresh = () => ({ sel: 0, scroll: 0, focus: 0, drag: null, dragged: false, host: false, name: null, hints: false, story: DEFAULT_STORY, land: 'default', target: null, edit: null, confirm: null, back: null, info: null });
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
  S.name = H.name || worldName(S.seed);
  S.goalHints = !!H.hints; S.from = null;
  S.story = freshStory(H.story || DEFAULT_STORY);      // the story this world tells, or 'none' (story.js)
  startNew();
}
const allNames = () => { const all = []; for (const b of NAME_B) for (const a of NAME_A) all.push(`${a} ${b}`); return all; };
function cycleName(cur, d) {
  const all = allNames(), i = all.indexOf(cur);
  return i < 0 ? all[Math.floor(Math.random() * all.length)] : all[(i + d * (1 + Math.floor(Math.random() * 20)) + all.length * 40) % all.length];
}
// The world behind the menu is the one you'll play: a new seed or land remakes it.
// A land without the story's places (Empty, Wild) keeps them after all when a story is picked.
function genFor(land, story) { const g = presetGen(land); if (story !== 'none') g.story = true; return g; }
function setSeed(seed, land = H.land, story = H.story) {
  const mode = modeOf(), name = H.name, hints = H.hints;
  reseed?.(seed, genFor(land, story));
  setMode(mode);
  Object.assign(H, { name, hints, story, land });
}
const nextLand = (key, d) => { const i = PRESETS.findIndex((p) => p.key === key); return PRESETS[(i + d + PRESETS.length) % PRESETS.length].key; };
const landOfKey = (key) => PRESETS.find((p) => p.key === key) || PRESETS[0];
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
  vault.get(`save:${w.id}`).then((d) => { if (H.edit === e) { e.story = cleanStory(d?.story); e.storyId = e.story.id === 'none' ? DEFAULT_STORY : e.story.id; e.storyOn = e.story.id !== 'none' && !e.story.off; e.hints = d?.goalHints === true; e.mode = modeFrom(d); e.gc = typeof d?.guestCreative === 'boolean' ? d.guestCreative : !!d?.creative; e.loaded = true; } })
    .catch(() => { if (H.edit === e) e.loaded = true; });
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
const storyName = (id) => STORY_CHOICES.find(([s]) => s === id)?.[1] || 'None';
const nextStory = (id, d) => { const i = STORY_CHOICES.findIndex(([s]) => s === id); return STORY_CHOICES[(i + (d || 1) + STORY_CHOICES.length) % STORY_CHOICES.length][0]; };
const settingRow = (y, label, value, change, more = {}) => ({ label, value, change, b: box(50, y, 220, 17), row: true, ...more });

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
        ...rowOf(ROW2, [{ label: 'Edit', off: !has || w.kept, go: () => openEdit(w) }, { label: 'Delete', off: !has, danger: true, go: () => deleteOwn(w) }, { label: 'Back', go: () => homePage(H.host ? 'multi' : 'main') }]),
      ],
      keys: { y: () => homePage('create', { host: H.host, back: { page: 'single', host: H.host } }), x: () => has && !w.kept && openEdit(w), b: () => homePage(H.host ? 'multi' : 'main') },
      hint: H.host ? 'A host it · others scan its code · B back' : '▲▼ choose · A play · Y create · X edit · B back',
      empty: ['No worlds of your own yet.', 'Create New World (Y) makes one.'],
    };
  }
  if (p === 'create') {
    const mode = modeOf(), back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
    return {
      title: 'Create New World',
      items: [
        settingRow(60, 'Name', H.name || worldName(S.seed), (d) => { H.name = cycleName(H.name || worldName(S.seed), d); },
          { type: () => typeText({ title: 'World name', value: H.name || worldName(S.seed), help: 'What this world is called on your phone.', placeholder: 'World name' }, (v) => { H.name = v; }) }),
        settingRow(79, 'Game mode', MODE_NAMES[mode], (d) => { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length]); }, { color: MODE_COLOR[mode] }),
        settingRow(104, 'Seed', String(S.seed), () => setSeed(Math.floor(Math.random() * 2 ** 31)),
          { type: () => typeText({ title: 'Seed', value: String(S.seed), help: 'The same seed makes the same land. A number, or any word.', placeholder: 'Seed', inputMode: 'text' }, (v) => setSeed(seedOf(v))) }),
        settingRow(122, 'Goal hints', H.hints ? 'On' : 'Off', () => { H.hints = !H.hints; }),
        settingRow(140, 'Story', storyName(H.story), (d) => { const st = nextStory(H.story, d); if (!presetGen(H.land).story) setSeed(S.seed, H.land, st); else H.story = st; }),
        settingRow(158, 'Land', landOfKey(H.land).name, (d) => { const l = nextLand(H.land, d || 1); setSeed(S.seed, l, presetGen(l).story ? H.story : 'none'); }),
        ...rowOf(ROW1 + 14, [{ label: 'Create New World', go: create, main: true }, { label: 'Cancel', go: back }], 46, 228),
      ],
      notes: [[MODE_HELP[mode], 99.5], [landOfKey(H.land).about, 182.5]],
      keys: { a: create, b: back },
      hint: canType() ? 'A create · B cancel · ◀▶ change · X type a name or seed' : 'A create · B cancel · ◀▶ change · a new seed or land: look behind',
      panel: box(36, 44, 248, 162),
    };
  }
  if (p === 'edit') {
    const e = H.edit || {}, back = () => { homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === H.target)); };
    const id = H.target;
    return {
      title: 'Edit World',
      items: [
        settingRow(58, 'Name', e.name, (d) => { e.name = cycleName(e.name, d); },
          { type: () => typeText({ title: 'Rename world', value: e.name, help: 'A new name for this world.', placeholder: 'World name' }, (v) => { e.name = v; }) }),
        settingRow(77, 'Game mode', MODE_NAMES[e.mode] || 'Survival', (d) => { const i = MODES.indexOf(e.mode); e.mode = MODES[(i + d + MODES.length * 2) % MODES.length]; }, { color: MODE_COLOR[e.mode] }),
        settingRow(101, 'Goal hints', !e.loaded ? '…' : e.hints ? 'On' : 'Off', () => { if (e.loaded) e.hints = !e.hints; }),
        settingRow(119, 'Creative for guests', !e.loaded ? '…' : e.gc ? 'Allowed' : 'Off', () => { if (e.loaded) e.gc = !e.gc; }),
        settingRow(137, 'Story', !e.loaded ? '…' : e.storyOn ? storyName(e.storyId) : 'Off', () => { if (e.loaded) e.storyOn = !e.storyOn; }),
        { label: 'Host for nearby phones', go: () => { if (e.loaded) saveEditQuiet().then(() => play(id, true)); }, b: box(50, 156, 220, 17), off: !e.loaded },
        ...rowOf(ROW1 + 6, [{ label: 'Save', go: saveEdit, main: true, off: !e.loaded }, { label: 'Cancel', go: back }], 46, 228),
      ],
      notes: [[MODE_HELP[e.mode] || '', 96]],
      keys: { a: saveEdit, b: back },
      hint: 'A save · B cancel',
      panel: box(36, 44, 248, 162),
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
          { label: 'Add Server', off: !on, go: () => createServer() },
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
  const inp = k.input, raw = k.input.pointer(), ptr = k.ui?.menuPoint ? k.ui.menuPoint(raw) : raw;
  if (ptr.pressed) { H.drag = { y: ptr.y, scroll: H.scroll }; H.dragged = false; }
  const tap = ptr.released && !H.dragged ? ptr : null;
  if (!ptr.down && !ptr.released) H.drag = null;
  const click = () => k.sound.play('select');
  const pg = pageOf(), items = pg.items, list = pg.list;
  const run = (fn) => { click(); fn?.(); };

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
      if (it.row) {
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
  text(ctx, '‹', b.x + 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });
  text(ctx, '›', b.x + b.w - 6, b.y + b.h / 2, { size: 9, align: 'center', color: '#ffffff80' });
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

function drawPage(ctx) {
  const pg = pageOf();
  if (H.page === 'main') {
    logo(ctx, 70, 34);
    text(ctx, 'Dig deep. Build a home. Live through the night.', 160, 91, { size: 7.5, align: 'center', color: '#e8ecf2' });
  } else if (pg.panel) panel(ctx, pg.panel.x, pg.panel.y, pg.panel.w, pg.panel.h);
  else panel(ctx, 8, 43, 304, 180);
  if (pg.title) text(ctx, fit(ctx, pg.title, 250, 9.5), 160, pg.panel ? pg.panel.y + 9 : 50.5, { size: 9.5, align: 'center', color: '#ffe28a' });
  if (pg.list) drawList(ctx, pg);
  for (const [t, y] of pg.notes || []) text(ctx, fit(ctx, t, 236, 6.5, 'normal'), 160, y, { size: 6.5, align: 'center', color: '#9aa3b5' });
  pg.items.forEach((o, i) => (o.row ? settingButton(ctx, o, i === H.focus) : button(ctx, o, i === H.focus, { size: o.main ? 8.5 : o.small ? 7 : 7.5, color: o.small && i !== H.focus ? '#e8d090' : undefined })));
  // the line at the bottom: keys, or a join under way (with Cancel)
  if (joining()) {
    ctx.fillStyle = '#1c2a3ae8'; ctx.fillRect(20, 208, 280, 15);
    const who = T.online?.name || 'a nearby phone';
    text(ctx, fit(ctx, `${T.role ? 'Joining' : 'Connecting to'} ${who}…`, 190, 7), 28, 215.5, { size: 7, color: '#c8e0ff' });
    button(ctx, { label: 'Cancel (B)', b: CANCEL }, false, { size: 6.5 });
  } else if (pg.hint) text(ctx, fit(ctx, pg.hint, 296, 6.5), 160, H.page === 'main' ? 200 : 215, { size: 6.5, align: 'center', color: '#8a93a8' });
}

export function drawTitle(ctx, k, covered = false) {   // covered: Options or Guide is open over it
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18e0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 225);
  if (covered) return;
  if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawPage(ctx)); else drawPage(ctx);

  // a world that couldn't be opened (worlds.js parkWorld): say so, and that it's kept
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
