// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, on the kit's menu frame (k.menu:
// big, centred, by touch, mouse, keys and controller) over the slowly turning world behind it:
//   main     Singleplayer, Multiplayer, Options | Guide, and Continue for the world played last
//   single   Select World: the kit's worlds screen (k.worldsScreen): this phone's worlds and friends' shared
//            ones, newest first (tap to play, ⋯ or X: Play, Share, Edit, Delete or Leave), Create New World,
//            Back. H.host: pick one to host for a second phone
//   create   Create New World: name (type it, or 🎲 for another), game mode, seed
//   edit     Edit World: name, game mode, host it for a second phone, Delete (asks first), Save
//   multi    Multiplayer: host a two-phone game (pick a world) or join one (scan the other phone's code);
//            Join a friend (the kit's scanner: a friend's invite). Opened with ?world= (k.launch): that world
// A world that can't be opened yet (made by a newer Cragmoor, or needing an update) stays in the list,
// marked, and is never deleted for it. The menu's state is `H`, not `S` (it lives through a new seed);
// titleMenu(k) keeps k.menu showing the page H says.

import { MOBS, everyonePeaceful } from './mobs.js';
import { openOptions } from './screens.js';
import { S, T, kk, toast } from './state.js';
import { worldName, worldList, openingName, switchWorld, deleteWorld, editWorld, NAME_A, NAME_B } from './worlds.js';

// A world's mode: Survival, Peaceful (no monsters or hunger) or Creative.
export const MODES = ['survival', 'peaceful', 'creative'];
export const MODE_NAMES = { survival: 'Survival', peaceful: 'Peaceful', creative: 'Creative' };
export const MODE_HELP = { survival: 'Health, hunger and monsters at night', peaceful: 'Build and explore: no monsters, no hunger', creative: 'Any item, flying, no harm, set the time' };
export function modeOf() { return S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'; }
// The mode this world was made with (what its save says), as the worlds list shows it.
export function worldModeOf() { return S.creative ? 'creative' : S.worldPeaceful ? 'peaceful' : 'survival'; }

// Survival or Peaceful sticks to the PLAYER (k.store 'playerMode': synced to their other devices): they
// play every world in it, whatever the world was made with. The world's own setting is only for a
// player who never chose. Creative stays the world's.
const MODE_KEY = 'playerMode';
export function chosenMode() {
  const m = kk?.store?.get(MODE_KEY, null);
  return m === 'survival' || m === 'peaceful' ? m : null;
}
export const peacefulIn = (worldPeaceful) => { const c = chosenMode(); return c ? c === 'peaceful' : !!worldPeaceful; };
// Your own mode (a guest can pick Survival or Peaceful for themselves; Creative is the host's).
// remember: you picked it, so it's yours from now on. Before a world starts it is also the one it's made with.
export function setMode(mode, remember = false) {
  if (T?.guest && (mode === 'creative' || S.creative)) { toast('The host picks Creative'); return; }
  S.creative = mode === 'creative'; S.peaceful = mode === 'peaceful';
  if (S.phase === 'title') S.worldPeaceful = S.peaceful;
  if (remember && mode !== 'creative') kk?.store?.set(MODE_KEY, mode);
  if (!S.creative) { S.player.flying = false; if (!T?.guest) S.timeLock = false; }
  if (S.peaceful && !T?.guest && everyonePeaceful(S)) clearMonsters();
}
export function clearMonsters() { S.mobs = S.mobs.filter((m) => !MOBS[m.type].hostile); S.spits = []; }

// ---------------------------------------------------------------- the menu's own state
let pendingHost = false;     // Host (true: for a second phone, 'online': online): once the picked world is open
const fresh = () => ({ sel: 0, scroll: 0, focus: 0, drag: null, dragged: false, host: false, name: null, target: null, edit: null, confirm: null, back: null });
const H = { page: 'main', ...fresh() };
const LIST_PAGES = new Set(['single']);
export function homePage(page = 'main', extra = {}) {
  pendingHost = false;
  Object.assign(H, fresh(), { page, focus: LIST_PAGES.has(page) ? -1 : 0 }, extra);
  if (page === 'single' && !savedWorlds().length) Object.assign(H, { page: 'create', focus: 0, back: { page: H.host ? 'multi' : 'main' } });   // nothing to pick yet
  // the menu on screen follows (a new page starts at its first button)
  if (kk?.menu?.page()?.cragmoor) kk.menu.show(menuPage, { focus: pageFocus() });
}
// Where a page's highlight starts: the picked world on the list (A plays it), else the page's main button
const listAt = () => (joining() ? 1 : 0);   // where the worlds start among the page's items (after Stop joining)
const pageFocus = () => (H.page === 'single' && !openingName && savedWorlds().length ? listAt() + Math.min(H.sel, savedWorlds().length - 1) : undefined);
export function homeState() { return H; }
export function takePendingHost() { const p = pendingHost; pendingHost = false; return p; }

// game.js hands over a way to remake the world behind the menu from a new seed (create page).
let reseed = null;
export function setReseed(fn) { reseed = fn; }

// The worlds on this phone, newest first (the one behind the menu is a fresh one, not listed).
export function savedWorlds() {
  return worldList().filter((w) => w.id !== S.worldId || S.phase === 'title').sort((a, b) => (b.at || 0) - (a.at || 0));
}
// A world that can't be opened yet: why, in a few words for its row.
const keptLine = (w) => (/newer/i.test(String(w.kept)) ? 'Made by a newer Cragmoor · kept safe' : 'Needs an update to open · kept safe');

// ---------------------------------------------------------------- what the buttons do
const joining = () => !!T?.s && !T.welcomed && !T.host;      // a join under way (or one left hanging)
function play(w, host = H.host) {
  if (!w) return;
  if (w.kept) { S.notice = { text: w.kept, t: 8 }; }         // says why; trying again is fine (after an update it opens)
  if (host) pendingHost = host;
  switchWorld(w.id).then((ok) => { if (!ok) pendingHost = false; });
}
function create() {
  T?.clearStale?.();
  S.name = H.name || worldName(S.seed);
  if (H.host) pendingHost = H.host;
  S.startQueued = true;
}
const allNames = () => { const all = []; for (const b of NAME_B) for (const a of NAME_A) all.push(`${a} ${b}`); return all; };
function cycleName(cur, d) {
  const all = allNames(), i = all.indexOf(cur);
  return i < 0 ? all[Math.floor(Math.random() * all.length)] : all[(i + d * (1 + Math.floor(Math.random() * 20)) + all.length * 40) % all.length];
}
// The world behind the menu is the one you'll play: a new seed remakes it (mode and name stay).
function setSeed(seed) {
  const mode = modeOf(), name = H.name;
  reseed?.(seed);
  setMode(mode);
  H.name = name;
}
function openEdit(w) {
  if (!w) return;
  if (w.kept) { toast('That world needs an update before it can be changed', '#ffd08a'); S.notice = { text: w.kept, t: 8 }; return; }
  homePage('edit', { target: w.id, edit: { name: w.name, mode: w.mode || 'survival' } });
}
async function saveEdit(then = null) {
  if (!H.edit?.name?.trim()) H.edit.name = worldName(S.seed);
  const e = H.edit, id = H.target;
  const ok = await editWorld(id, { name: e.name, creative: e.mode === 'creative', peaceful: e.mode === 'peaceful' });
  if (!ok) return;
  if (then) { then(); return; }
  toast(`${e.name} saved`);
  homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === id));
}
function deleteOwn(w) {
  if (!w) return;
  const sel = H.sel;
  H.confirm = { id: w.id };
  kk?.menu?.confirm({
    title: `Delete ${w.name}?`,
    text: ['It will be gone from this phone for good: its land, its chests and everything you built.'],
    yes: 'Delete', danger: true,
    go: () => {
      H.confirm = null;
      deleteWorld(w.id);
      toast(`${w.name} deleted from this phone`);
      homePage('single'); H.sel = Math.max(0, Math.min(sel, savedWorlds().length - 1));
    },
  });
}
function joinPhone() { T?.join(); }
function cancelJoin() { if (T?.s) T.end('Stopped joining'); }

// ---------------------------------------------------------------- the pages (kit/menu.js pages)
const MODE_COLOR = { survival: '#c89a5a', peaceful: '#6ac27a', creative: '#6a9ae0' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// When a world was last played: "Dec 19, 21:05" (with the year if it isn't this year).
export function playedAt(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${hm}`;
}
const goPage = (page, extra) => () => homePage(page, extra);
// Select World is the kit's worlds screen (k.worldsScreen: pictures, friends' worlds and who's in them,
// synced, Share, Delete or Leave), with Cragmoor's own line for each world (mode, day) and its Edit World.
let screen = null, screenFor = null;
const listActs = { create() {}, back() {} };
function worldsPage({ back, toCreate }) {
  if (!kk?.worldsScreen) return () => fallbackWorlds({ back, toCreate });
  if (screenFor !== kk) {
    screenFor = kk;
    screen = kk.worldsScreen({
      title: 'Select World',
      rows: () => savedWorlds().map((w) => ({
        id: w.id, name: w.name, at: w.at, kept: !!w.kept, w,
        sub: w.kept ? keptLine(w) : [MODE_NAMES[w.mode] || 'Saved world', w.day ? `Day ${w.day}` : ''].filter(Boolean).join(' · '),
        icon: MODE_COLOR[w.mode],
      })),
      play: (row) => { H.sel = Math.max(0, savedWorlds().findIndex((w) => w.id === row.id)); playRow(row, screen.info().get(row.id)); },
      edit: (row) => openEdit(row.w),
      remove: async (row) => { await deleteWorld(row.id); toast(`${row.name} deleted`); },
      create: () => listActs.create(),
      back: () => listActs.back(),
      empty: 'No worlds on this phone yet.',
      hint: '↑↓ choose · A play · X more · Y create · B back',
    });
  }
  listActs.create = toCreate; listActs.back = back;
  return screen;
}
// Playing a world from the list: a friend's world goes online (in with whoever is there, or this phone's copy
// hosted when nobody is); a world of yours that friends share opens and goes online; the rest just open.
function playRow(row, info) {
  const online = kk?.online?.available && !row.kept;
  if (online && info?.role === 'member' && info.uuid) { enterFriendWorld(info.uuid, row); return; }
  const shared = online && (row.w?.online || (info?.members || 0) > 1);
  play(row.w || { id: row.id, name: row.name }, shared ? 'online' : false);
}
async function enterFriendWorld(uuid, row) {
  if (!T || !T.clearStale()) { toast('Leave this game first'); return; }
  const ok = await T.enterOnline(uuid);
  if (!ok && !row.fromCloud) play(row.w || { id: row.id, name: row.name }, false);   // offline: your own copy
}
// (a kit without the worlds screen: the bots' stand-in kit) the same list, plainly
function fallbackWorlds({ back, toCreate }) {
  const list = savedWorlds();
  return {
    title: 'Select World',
    items: [
      ...list.map((w, i) => ({
        label: w.name,
        sub: w.kept ? keptLine(w) : [MODE_NAMES[w.mode] || 'Saved world', w.day ? `Day ${w.day}` : '', playedAt(w.at)].filter(Boolean).join(' · '),
        subColor: w.kept ? '#ffd08a' : null,
        icon: w.kept ? '#8a8a90' : MODE_COLOR[w.mode] || '#8a7a5a',
        pick: () => { H.sel = i; play(w); },
        more: w.kept ? null : { label: '✎', name: `Edit ${w.name}`, pick: () => { H.sel = i; openEdit(w); } },
      })),
      ...(list.length ? [] : [{ label: 'No worlds on this phone yet.', kind: 'note' }]),
      { label: 'Create New World', main: true, row: 'act', pick: toCreate },
      { label: 'Back', row: 'act', pick: back },
    ],
    back, keys: { y: toCreate },
    hint: '↑↓ choose · A play · X edit · Y create · B back',
  };
}
const modeStep = (cur, d) => MODES[(MODES.indexOf(cur) + d + MODES.length * 2) % MODES.length];

// (tests: the page shown, as the kit's menu has it: { page, title, items })
export const titlePage = () => ({ page: H.page, ...menuPage() });
export function menuPage() {
  const page = pageOf();
  return { ...page, cragmoor: true, look: H.page === 'main' ? 'clear' : '' };
}
function pageOf() {
  // a world being opened (worlds.js switchWorld): say so, so Play never looks like it did nothing
  if (openingName) return { title: `Opening ${openingName}…`, text: ['Getting the land ready'], items: [], back: null };
  // a join under way: said at the top, with Stop joining; B stops it too (picking a world ends it as well)
  if (joining()) {
    const pg = pageBody();
    return { ...pg, text: [T.role ? 'Joining the other phone’s world…' : 'Connecting to the other phone…', ...[].concat(pg.text || [])],
      items: [{ label: 'Stop joining', danger: true, pick: cancelJoin }, ...pg.items], back: cancelJoin };
  }
  return pageBody();
}
function pageBody() {
  const p = H.page;
  if (p === 'main') {
    const last = savedWorlds().find((w) => !w.kept);
    return {
      logo: 'CRAGMOOR',
      text: ['Dig deep. Build a home. Live through the night.'],
      items: [
        ...(last ? [{ label: 'Continue', sub: last.name, main: true, pick: () => play(last, false) }] : []),
        { label: 'Singleplayer', main: !last, pick: goPage('single') },
        ...(kk?.localPlay || (kk?.scan && kk.share?.available) ? [{ label: 'Multiplayer', pick: goPage('multi') }] : []),
        { label: 'Options', row: 'more', pick: () => openOptions(kk, { inPlay: false }) },
        { label: 'Guide', row: 'more', pick: () => kk?.openHelp?.('manual') },
      ],
      back: null,
      keys: kk?.localPlay ? { y: goPage('multi') } : {},
      hint: kk?.localPlay ? '↑↓ choose · A select · Y multiplayer' : '↑↓ choose · A select',
    };
  }
  if (p === 'single') {
    const back = () => homePage(H.host ? 'multi' : 'main');
    const toCreate = () => homePage('create', { host: H.host, back: { page: 'single', host: H.host } });
    const page = worldsPage({ back, toCreate })();
    if (!H.host) return page;
    // Host which world: only this phone's own worlds, no ⋯
    return { ...page, title: 'Host which world?', text: ['The other phone scans its code once it’s open'],
      items: page.items.filter((it) => !it.fromCloud).map((it) => ({ ...it, more: null })), hint: 'A host it · B back' };
  }
  if (p === 'create') {
    const mode = modeOf(), back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
    return {
      title: H.host ? 'Create a world to host' : 'Create New World',
      items: [
        { label: 'Name', kind: 'text', value: H.name ?? worldName(S.seed), placeholder: worldName(S.seed), max: 28, input: (v) => { H.name = v; },
          more: { label: '🎲', name: 'Another name', pick: () => { H.name = cycleName(H.name || worldName(S.seed), 1); } } },
        { label: 'Game mode', value: MODE_NAMES[mode], color: MODE_COLOR[mode], change: (d) => setMode(modeStep(modeOf(), d), true) },
        { label: MODE_HELP[mode], kind: 'note' },
        { label: 'Seed', value: String(S.seed), change: () => setSeed(Math.floor(Math.random() * 2 ** 31)) },
        { label: 'A new seed is new land: the land behind this menu', kind: 'note' },
        { label: 'Create New World', main: true, row: 'act', pick: create },
        { label: 'Cancel', row: 'act', pick: back },
      ],
      back,
      hint: '◀▶ change · A pick · B cancel',
    };
  }
  if (p === 'edit') {
    const e = H.edit || {}, id = H.target, w = savedWorlds().find((x) => x.id === id);
    const back = () => { homePage('single'); H.sel = Math.max(0, savedWorlds().findIndex((x) => x.id === id)); };
    return {
      title: 'Edit World',
      items: [
        { label: 'Name', kind: 'text', value: e.name, placeholder: 'World name', max: 28, input: (v) => { e.name = v; },
          more: { label: '🎲', name: 'Another name', pick: () => { e.name = cycleName(e.name, 1); } } },
        { label: 'Game mode', value: MODE_NAMES[e.mode] || 'Survival', color: MODE_COLOR[e.mode], change: (d) => { e.mode = modeStep(e.mode || 'survival', d); } },
        { label: MODE_HELP[e.mode] || '', kind: 'note' },
        { label: 'Host it for a second phone', pick: () => saveEdit(() => play({ id }, true)) },
        { label: 'Delete world', danger: true, pick: () => deleteOwn(w) },
        { label: 'Save', main: true, row: 'act', pick: () => saveEdit() },
        { label: 'Cancel', row: 'act', pick: back },
      ],
      back,
      hint: '◀▶ change · A pick · B cancel',
    };
  }
  if (p === 'multi') {
    const back = () => homePage('main');
    return {
      title: 'Multiplayer',
      text: kk?.localPlay ? ['Two phones on one Wi-Fi (or one phone’s hotspot)'] : [],
      items: [
        ...(kk?.localPlay ? [
          { label: 'Host a game', sub: 'Pick one of your worlds: the other phone scans its code', main: true, pick: () => homePage('single', { host: true }) },
          { label: 'Join a game', sub: 'Scan the code the other phone shows', pick: joinPhone },
        ] : []),
        ...(kk?.scan && kk.share?.available ? [{ label: 'Join a friend', sub: 'Scan a friend’s invite, or type its words', pick: () => kk.scan() }] : []),
        { label: 'Back', pick: back },
      ],
      back,
      keys: kk?.localPlay ? { y: joinPhone } : {},
      hint: kk?.localPlay ? 'A pick · Y join · B back' : 'A pick · B back',
    };
  }
  homePage('main');
  return pageBody();
}

// Keep the kit's menu showing the main menu while on the title (the game calls this every step there).
// Returns 'start' once Create New World was picked (game.js starts the world).
let lastSel = -1, launched = false;
export function titleMenu(k) {
  if (!launched) { launched = true; openLaunched(k); }
  const m = k?.menu;
  if (m && !m.open && !S.ui) m.show(menuPage, { focus: pageFocus() });
  // the highlighted world is H.sel (and a test or tool setting H.sel moves the highlight)
  if (m?.open && H.page === 'single' && m.page()?.cragmoor && m.depth === 1 && !openingName) {
    const at = listAt(), n = savedWorlds().length;
    if (H.sel !== lastSel && H.sel < n) m.focus = at + H.sel;
    else if (m.focus >= at && m.focus < at + n) H.sel = m.focus - at;
    lastSel = H.sel;
  }
  return S.startQueued ? 'start' : null;
}
// Opened from Join on a friend, or a scanned invite (play.html?world=<its id online>): straight into that world
async function openLaunched(k) {
  const uuid = k?.launch?.world;
  if (!uuid || !k.worlds?.list) return;
  const rows = await k.worlds.list().catch(() => []);
  const row = rows.find((w) => w.uuid === uuid || w.id === uuid);
  if (S.phase !== 'title') return;
  if (row?.role === 'member' || (!row && k.online?.available)) { enterFriendWorld(uuid, { id: row?.id || uuid, name: row?.name, fromCloud: !row?.local }); return; }
  if (row) playRow({ id: row.id, name: row.name, w: worldList().find((w) => w.id === row.id) }, row);
}
// Leaving the title (playing): its menu goes
export function closeTitleMenu(k) {
  const m = k?.menu;
  if (m?.open && m.page()?.cragmoor) m.close();
}
// (kept for older callers: the menu's input is the kit's now)
export const titleInput = titleMenu;

// Behind the menu: the world turning, shaded towards the bottom
export function drawTitle(ctx) {
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18c0');
  ctx.fillStyle = g; ctx.fillRect(-320, -225, 960, 675);
}
