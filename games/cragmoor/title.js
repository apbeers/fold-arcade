// Cragmoor: World modes (Survival, Peaceful, Creative) and the main menu, drawn by Cragmoor itself over the
// slowly turning world behind it, in its own 320 x 225 look (never on the kit's menu frame):
//   main     Singleplayer, Multiplayer, Options, Guide, and a Continue line for the world played last (and whose it is)
//   single   Select World: your own worlds, shared or not, newest first; Play Selected World, Create New World, Edit,
//            Share, Delete, Back. H.host: pick one to host. A world nobody can tell the owner of is here
//   create   Create New World: name, game mode, seed, goals (or not)
//   edit     Edit World: rename, game mode, play it with friends
//   confirm  Are you sure? (deleting)
//   multi    Multiplayer: friends' worlds, each with its owner, who is playing and Join; Host a game (pick a world of
//            yours, show its code), Join a friend (the kit's scanner), Share, Leave. Opened with ?world= (k.launch): that world
// A world that can't be opened yet (made by a newer Cragmoor, or needing an update) stays in the list,
// marked, and is never deleted for it. Works by tapping the screen (drawn and read through k.ui.fitMenu /
// menuPoint) and with the controller: the d-pad moves (▲▼ in a list, then on to the buttons), ◀▶ change a
// setting, A picks, B goes back, X and Y are shortcuts shown on each page. The menu's state is `H`, not
// `S` (it lives through a new seed). Every label is cut to its box (`fit`), so nothing runs over.

import { MOBS, everyonePeaceful } from './mobs.js';
import { text, openScreen, openOptions } from './screens.js';
import { S, T, kk, toast } from './state.js';
import { dropGone, worldName, worldList, switchWorld, deleteWorld, editWorld, NAME_A, NAME_B } from './worlds.js';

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
let picks = 0;
let pendingHost = false;     // once the picked world is open: go online (true: and show its code; 'online': just go)
const fresh = () => ({ sel: 0, scroll: 0, focus: 0, drag: null, dragged: false, host: false, name: null, target: null, edit: null, confirm: null, back: null, from: null });
const H = { page: 'main', ...fresh() };
const LIST_PAGES = new Set(['single', 'multi']);
export function homePage(page = 'main', extra = {}) {
  pendingHost = false;
  Object.assign(H, fresh(), { page, focus: LIST_PAGES.has(page) ? -1 : 0 }, extra);
  if (page === 'multi' && !listRows().length) H.focus = 0;
  if (page === 'single' && !listRows().length) Object.assign(H, { page: 'create', focus: 0, back: { page: H.host ? 'multi' : 'main' } });   // nothing to pick yet
}
// Back from a world: the list that has it.
export function homeAfter(id) {
  homePage(info.get(id)?.role === 'member' ? 'multi' : 'single');
  H.from = id; infoAt = 0; look();         // (whose it is may come a moment later: look)
}
export function homeState() { return H; }
export function takePendingHost() { const p = pendingHost; pendingHost = false; return p; }

// game.js hands over a way to remake the world behind the menu from a new seed (create page).
let reseed = null;
export function setReseed(fn) { reseed = fn; }

// The worlds on this phone, newest first (the one behind the menu is a fresh one, not listed).
export function savedWorlds() {
  return worldList().filter((w) => w.id !== S.worldId || S.phase === 'title').sort((a, b) => (b.at || 0) - (a.at || 0));
}
// What the kit knows of each world (k.worlds.list(): whose it is, who is in it), looked up again every few seconds.
let info = new Map(), infoAt = 0, infoBusy = false;
function look() {
  if (infoBusy || Date.now() - infoAt < 8000 || !kk?.worlds?.list) return;
  infoBusy = true;
  dropGone().catch(() => {}).then(() => kk.worlds.list()).then((list) => {
    const on = LIST_PAGES.has(H.page), picked = on && listRows()[H.sel]?.id;
    info = new Map(list.map((w) => [w.id, w])); infoAt = Date.now(); H.known = true;       // (known: whose is whose; the tests wait for it)
    if (H.from && info.get(H.from)?.role === 'member' && H.page !== 'multi') homePage('multi');
    else if (picked) { const i = listRows().findIndex((w) => w.id === picked); if (i >= 0) H.sel = i; }      // (the same one stays picked)
  }, () => {}).finally(() => { infoBusy = false; });
}
const rowInfo = (w) => (w ? info.get(w.id) : null);
const isFriends = (w) => !!w && (w.fromCloud || rowInfo(w)?.role === 'member');
// Every world this phone knows of is in one list or the other: in friendRows only when it's known to be someone else's.
export function listRows() {
  look();
  if (H.page === 'multi') return friendRows();
  const saved = savedWorlds(), known = new Set(saved.map((w) => w.id)), own = saved.filter((w) => !isFriends(w));
  if (!H.host) for (const w of info.values()) if (!known.has(w.id) && w.role !== 'member' && w.local) own.push({ id: w.id, name: w.name || 'A world of yours', at: 0 });     // (made on another device of yours)
  return own;
}
// Friends' worlds: the ones someone is in first, then those played last, then those never opened here.
function friendRows() {
  const saved = savedWorlds(), known = new Set(saved.map((w) => w.id)), rows = saved.filter(isFriends);
  for (const w of info.values()) if (!known.has(w.id) && w.role === 'member') rows.push({ id: w.id, name: w.name || 'A friend’s world', fromCloud: true, local: !!w.local, at: 0 });
  const busy = (w) => (rowInfo(w)?.here?.length ? 1 : 0);
  return rows.sort((a, b) => busy(b) - busy(a) || (b.at || 0) - (a.at || 0));
}
const reach = () => !!kk?.online?.available && kk.together?.reach !== false;
// Offline, only a world with a copy on this phone opens.
const opens = (w) => !!w && (!w.fromCloud || w.local || reach());
// A world that can't be opened yet: why, in a few words for its row.
const keptLine = (w) => (/newer/i.test(String(w.kept)) ? 'Made by a newer Cragmoor · kept safe' : 'Needs an update to open · kept safe');

// ---------------------------------------------------------------- what the buttons do
function play(w, host = H.host) {
  if (!w) return;
  if (w.kept) { S.notice = { text: w.kept, t: 8 }; }         // says why; trying again is fine (after an update it opens)
  if (host) pendingHost = host;
  const mine = ++picks;
  switchWorld(w.id).then((ok) => { if (!ok && mine === picks) pendingHost = false; });      // (a later pick keeps its own)
}
// Playing a world from the list: a friend's world goes online (in with whoever is there, or this phone's copy
// hosted when nobody is); a world of yours that friends share opens and goes online; the rest just open.
function openRow(w) {
  if (!w) return;
  const inf = rowInfo(w), online = kk?.online?.available && !w.kept;
  if (w.fromCloud || (online && inf?.role === 'member' && inf.uuid)) { enterFriendWorld(inf?.uuid || w.id, w); return; }
  play(w, !H.host && online && (w.online || (inf?.members || 0) > 1) ? 'online' : H.host);
}
async function enterFriendWorld(uuid, row) {
  if (!opens(row)) { toast('Needs the internet: it isn’t on this phone yet', '#ffd08a'); return; }
  if (!T || !T.clearStale()) { toast('Leave this game first'); return; }
  const ok = await T.enterOnline(uuid, row.name);
  if (ok === false && (!row.fromCloud || row.local)) play(row, false);   // offline: your own copy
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
  homePage('single'); H.sel = Math.max(0, listRows().findIndex((w) => w.id === id));
}
// The question names who loses it and how to undo it: the kit's words (k.worlds.losing), once it knows who else is in it.
async function deleteOwn(w) {
  if (!w) return;
  const sel = H.sel, c = H.confirm = { title: w.name, verb: isFriends(w) ? 'Leave' : 'Delete', text: ['One moment…'], go: null };
  const page = isFriends(w) ? 'multi' : 'single';
  Object.assign(H, { page: 'confirm', focus: 1, back: { page, sel } });
  const ask = await kk?.worlds?.losing?.(w.id).catch(() => null) || { verb: c.verb, title: `${c.verb} ${w.name}?`, text: ['It goes for anyone else in it too.', 'You can bring it back at any time:', 'Settings on the home screen, Archived saves.'] };
  Object.assign(c, { title: ask.title, verb: ask.verb, text: ask.text, go: async () => {
    c.go = null;
    if (w.fromCloud) await kk?.worlds?.remove?.(w.id, { everyone: true }); else await deleteWorld(w.id);
    info.delete(w.id); infoAt = 0;
    toast(ask.verb === 'Leave' ? `Left ${w.name}` : `${w.name} is in Archived saves`);
    if (H.confirm === c) { homePage(page); H.sel = Math.max(0, Math.min(sel, listRows().length - 1)); }
  } });
}
const shareItem = (w) => (w && !w.kept && !H.host && kk?.share && kk.online?.available ? [{ label: 'Share', go: () => kk.share({ world: { id: w.id, name: w.name, picture: rowInfo(w)?.picture || null } }) }] : []);
const canPlayTogether = () => !!kk?.online?.available;

// ---------------------------------------------------------------- the pages
const box = (x, y, w, h) => ({ x, y, w, h });
const inside = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
const PILL = { x: 266, w: 36, h: 14 };         // Join on a friend's world's row
const LIST = { x: 14, y: 58, w: 292, rowH: 22, rows: 5 };
const ROW1 = 172, ROW2 = 191;
// a row of buttons across the page (or across a panel from x0, `width` wide)
function rowOf(y, items, x0 = 16, width = 288) {
  const gap = 4, w = (width - gap * (items.length - 1)) / items.length;
  return items.map((o, i) => ({ ...o, b: box(x0 + i * (w + gap), y, w, 16) }));
}
const settingRow = (y, label, value, change, more = {}) => ({ label, value, change, b: box(50, y, 220, 17), row: true, ...more });

// (tests: the page's items and their boxes)
const multiOn = () => !!(kk?.scan || kk?.online);      // shown offline too: it says it needs the internet
export const titlePage = () => pageOf();
function pageOf() {
  const p = H.page;
  if (p === 'main') {
    look();
    const last = savedWorlds().find((w) => !w.kept), multi = multiOn(), theirs = isFriends(last) && (rowInfo(last)?.owner?.name || 'a friend');
    return {
      items: [
        { label: 'Singleplayer', go: () => homePage('single'), b: box(85, 104, 150, 19), main: true },
        ...(multi ? [{ label: 'Multiplayer', go: () => homePage('multi'), b: box(85, 127, 150, 19), main: true }] : []),
        { label: 'Options', go: () => openOptions(kk, { inPlay: false }), b: box(85, multi ? 150 : 127, 73, 17) },
        { label: 'Guide', go: () => openScreen(S, 'guide', { only: true }), b: box(162, multi ? 150 : 127, 73, 17) },
        ...(last ? [{ label: `▶ Continue: ${last.name}${theirs ? ` (${theirs}’s)` : ''}`, go: () => play(last, false), b: theirs ? box(45, 172, 230, 14) : box(85, 172, 150, 14), small: true }] : []),
      ],
      keys: multi ? { y: () => homePage('multi') } : {},
      hint: multi ? '▲▼ choose · A select · Y multiplayer' : '▲▼ choose · A select',
    };
  }
  if (p === 'single') {
    const list = listRows(), w = list[H.sel], has = !!w, back = () => homePage(H.host ? 'multi' : 'main');
    const toCreate = () => homePage('create', { host: H.host, back: { page: 'single', host: H.host } });
    return {
      title: H.host ? 'Host which world?' : 'Select World',
      list: { rows: list, open: (i) => openRow(list[i]) },
      items: [
        ...rowOf(ROW1, [{ label: H.host ? 'Host Selected World' : 'Play Selected World', off: !has, go: () => has && openRow(w) }, { label: 'Create New World', go: toCreate }]),
        ...rowOf(ROW2, [
          { label: 'Edit', off: !has || !!w.kept, go: () => openEdit(w) },
          ...shareItem(w),
          { label: 'Delete', off: !has, danger: true, go: () => deleteOwn(w) },
          { label: 'Back', go: back },
        ]),
      ],
      keys: { y: toCreate, x: () => has && openEdit(w), b: back },
      hint: H.host ? 'A host it · friends scan its code · B back' : '▲▼ choose · A play · Y create · X edit · B back',
      empty: ['No worlds of yours on this phone yet.', 'Create New World (Y) makes one.'],
    };
  }
  if (p === 'create') {
    const mode = modeOf(), back = () => (H.back ? homePage(H.back.page, H.back) : homePage('main'));
    return {
      title: H.host ? 'Create a world to host' : 'Create New World',
      items: [
        settingRow(62, 'Name', H.name || worldName(S.seed), (d) => { H.name = cycleName(H.name || worldName(S.seed), d); }),
        settingRow(82, 'Game mode', MODE_NAMES[mode], (d) => { const i = MODES.indexOf(modeOf()); setMode(MODES[(i + d + MODES.length) % MODES.length], true); }, { color: MODE_COLOR[mode] }),
        settingRow(114, 'Seed', String(S.seed), () => setSeed(Math.floor(Math.random() * 2 ** 31))),
        ...(mode === 'creative' ? [] : [settingRow(146, 'Goals', S.opts.goalHints ? 'On' : 'Off', () => { S.opts.goalHints = !S.opts.goalHints; })]),   // (the same choice as Options → Goals)
        ...rowOf(172, [{ label: 'Create New World', go: create, main: true }, { label: 'Cancel', go: back }], 46, 228),
      ],
      notes: [[MODE_HELP[mode], 105], ['◀▶ a new seed: its land is the one behind this menu', 137]],
      keys: { a: create, b: back },
      hint: 'A create · B cancel · ◀▶ change',
      panel: box(36, 44, 248, 152),
    };
  }
  if (p === 'edit') {
    const e = H.edit || {}, id = H.target;
    const back = () => { homePage('single'); H.sel = Math.max(0, listRows().findIndex((w) => w.id === id)); };
    return {
      title: 'Edit World',
      items: [
        settingRow(68, 'Name', e.name, (d) => { e.name = cycleName(e.name, d); }),
        settingRow(90, 'Game mode', MODE_NAMES[e.mode] || 'Survival', (d) => { const i = MODES.indexOf(e.mode); e.mode = MODES[(i + d + MODES.length * 2) % MODES.length]; }, { color: MODE_COLOR[e.mode] }),
        ...(canPlayTogether() ? [{ label: 'Play it with friends', go: () => saveEdit(() => play({ id }, true)), b: box(70, 132, 180, 15) }] : []),
        ...rowOf(172, [{ label: 'Save', go: () => saveEdit(), main: true }, { label: 'Cancel', go: back }], 46, 228),
      ],
      notes: [[MODE_HELP[e.mode] || '', 112]],
      keys: { a: () => saveEdit(), b: back },
      hint: 'A save · B cancel · ◀▶ change',
      panel: box(36, 44, 248, 152),
    };
  }
  if (p === 'confirm') {
    const c = H.confirm || {}, back = () => { const b = H.back || { page: 'main' }; homePage(b.page, b); };
    return {
      title: c.title,
      items: rowOf(ROW1 - 30, [{ label: c.verb || 'Delete', danger: true, off: !c.go, go: () => c.go?.() }, { label: 'Cancel', go: back }]).map((o) => ({ ...o, b: box(o.b.x + 40, o.b.y, o.b.w - 80, 18) })),
      notes: (c.text || []).map((t, i) => [t, 96 + i * 11]),
      keys: { b: back, x: () => c.go?.() },
      hint: `X ${(c.verb || 'delete').toLowerCase()} · B cancel`,
      panel: box(26, 60, 268, 110),
    };
  }
  if (p === 'multi') {
    const list = friendRows(), w = list[H.sel], has = !!w, back = () => homePage('main'), net = reach();
    look();
    return {
      title: 'Friends’ worlds',
      list: { rows: list, open: (i) => openRow(list[i]), pill: (row) => ({ label: net ? 'Join' : opens(row) ? 'Play' : 'Offline', off: !opens(row) }) },
      items: [
        ...rowOf(ROW1, [{ label: 'Host a game', go: () => homePage('single', { host: true }), main: true }, { label: 'Join a friend', go: () => kk.scan(), main: true }]),
        ...rowOf(ROW2, [...shareItem(w), { label: 'Leave', off: !has, danger: true, go: () => deleteOwn(w) }, { label: 'Back', go: back }]),
      ],
      keys: { b: back, y: () => kk.scan() },
      hint: net ? '▲▼ choose · A join · Y scan a friend’s code · B back' : 'No internet: you can play the ones on this phone alone',
      empty: ['No friends’ worlds yet.', 'Join a friend: scan their invite, or type its words.', 'Host a game: pick a world of yours, and friends scan its code.'],
    };
  }
  homePage('main');
  return pageOf();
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

// Opened from Join on a friend, a scanned invite (play.html?world=<its id online>) or Continue on the home screen
// (k.launch.continue: its id here): straight into that world
let launched = false;
async function openLaunched(k) {
  const uuid = k?.launch?.world;
  if (!uuid && typeof k?.launch?.continue === 'string') { goOnWith(k, k.launch.continue); return; }
  if (!uuid || !k.worlds?.list) return;
  const rows = await k.worlds.list().catch(() => []);
  const row = rows.find((w) => w.uuid === uuid || w.id === uuid);
  if (S.phase !== 'title') return;
  if (row?.role === 'member' || (!row && k.online?.available)) { enterFriendWorld(uuid, { id: row?.id || uuid, name: row?.name, fromCloud: !row?.local }); return; }
  if (row) openRow(worldList().find((w) => w.id === row.id) || { id: row.id, name: row.name });
}

async function goOnWith(k, id) {
  // (what this phone knows of it, never waiting for the network)
  const row = (await k.worlds?.list?.({ online: false }).catch(() => []))?.find((w) => w.id === id), mine = worldList().find((w) => w.id === id);
  if (S.phase !== 'title') return;
  if (row?.role === 'member' && k.online?.available) enterFriendWorld(row.uuid || id, { ...mine, ...row });
  else if (mine || row?.local) openRow(mine || row);
}

// ◀ ▶ / ▲ ▼ / A / B / X / Y and taps. Returns 'start' (a new world) or null; playing a saved world
// happens here (switchWorld).
export function titleInput(k) {
  if (!launched) { launched = true; openLaunched(k); }
  // a keyboard's Enter picks like A (a computer)
  const base = k.input, enter = base.keyPressed?.('Enter') || base.keyPressed?.('NumpadEnter');
  const inp = enter ? Object.assign(Object.create(base), { pressed: (b) => b === 'a' || base.pressed(b) }) : base;
  const raw = k.input.pointer(), ptr = k.ui?.menuPoint ? k.ui.menuPoint(raw) : raw;
  if (ptr.pressed) { H.drag = { y: ptr.y, scroll: H.scroll }; H.dragged = false; }
  const tap = ptr.released && !H.dragged ? ptr : null;
  if (!ptr.down && !ptr.released) H.drag = null;
  const click = () => { H.from = null; k.sound.play('select'); };
  const pg = pageOf(), items = pg.items, list = pg.list;
  const run = (fn) => { click(); const was = H.page; fn?.(); if (H.page !== was && S.notice) S.notice = null; };   // a notice belongs to the page it was said on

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
  if (wheel && list) { H.sel = Math.max(0, Math.min(list.rows.length - 1, H.sel + wheel)); H.focus = -1; if (H.sel < H.scroll) H.scroll = H.sel; if (H.sel >= H.scroll + LIST.rows) H.scroll = H.sel - LIST.rows + 1; }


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
      if (i < n) { if ((i === H.sel && H.focus === -1) || (list.pill && tap.x >= PILL.x - 4)) { H.sel = i; run(() => list.open(i)); } else { H.sel = i; H.focus = -1; click(); } }
      return S.startQueued ? 'start' : null;
    }
  }
  if (tap) {
    const it = items.find((o) => inside(tap, o.b));
    if (it) {
      H.focus = items.indexOf(it);
      if (it.off) return null;
      if (it.row) run(() => it.change(tap.x < it.b.x + it.b.w / 2 ? -1 : 1));
      else run(it.go);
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
      }
    } else H.focus = list ? -1 : 0;
    if (!inp.pressed('a')) for (const key of ['b', 'x', 'y']) {
      if (inp.pressed(key) && pg.keys?.[key]) { run(pg.keys[key]); break; }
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
const MODE_COLOR = { survival: '#c89a5a', peaceful: '#6ac27a', creative: '#6a9ae0' };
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
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// When a world was last played: "Dec 19, 21:05" (with the year if it isn't this year).
export function playedAt(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${hm}`;
}
// A world's picture (k.worlds.list(): a data URL taken as it saved), loaded once
const pictures = new Map();
function pictureOf(w) {
  const src = rowInfo(w)?.picture;
  if (!src || typeof Image === 'undefined') return null;
  let img = pictures.get(src);
  if (!img) { img = new Image(); img.src = src; pictures.set(src, img); }
  return img.complete && img.naturalWidth ? img : null;
}
const LIVE = '#4cd47f';                        // someone is in the world now; also "synced"
const dot = (ctx, x, y, color) => { ctx.fillStyle = color; ctx.beginPath?.(); ctx.arc?.(x, y, 2.5, 0, Math.PI * 2); ctx.fill?.(); };
// A little grass block for each row, tinted by the world's mode (a kept world's is grey).
function rowIcon(ctx, x, y, mode, kept) {
  ctx.fillStyle = kept ? '#4a4a50' : '#6b4a2b'; ctx.fillRect(x, y, 14, 14);
  ctx.fillStyle = kept ? '#8a8a90' : MODE_COLOR[mode] || '#8a7a5a'; ctx.fillRect(x, y, 14, 5);
  ctx.fillStyle = '#00000030'; ctx.fillRect(x, y + 5, 14, 1);
}
function drawList(ctx, pg) {
  const rows = pg.list.rows;
  ctx.fillStyle = '#05080cb0'; ctx.fillRect(LIST.x - 2, LIST.y - 2, LIST.w + 4, LIST.rowH * LIST.rows + 2);
  if (!rows.length) (pg.empty || []).forEach((t, i) => text(ctx, t, 160, 100 + i * 13, { size: i ? 7 : 8.5, align: 'center', color: i ? '#9aa3b5' : '#e8ecf2' }));
  for (let r = 0; r < LIST.rows; r++) {
    const i = H.scroll + r, w = rows[i];
    if (!w) break;
    const y = LIST.y + r * LIST.rowH, on = i === H.sel;
    ctx.fillStyle = on ? '#34405ae0' : '#ffffff0c'; ctx.fillRect(LIST.x, y, LIST.w, LIST.rowH - 2);
    if (on) { ctx.strokeStyle = H.focus === -1 ? '#ffe28a' : '#ffe28a70'; ctx.lineWidth = 1; ctx.strokeRect(LIST.x + 0.5, y + 0.5, LIST.w - 1, LIST.rowH - 3); }
    const pic = pictureOf(w), inf = rowInfo(w), here = inf?.here;
    if (pic) ctx.drawImage(pic, LIST.x + 2, y + 2, 26, 16);
    else rowIcon(ctx, LIST.x + 8, y + 3, w.mode, !!w.kept);
    const pill = pg.list.pill?.(w), right = pill ? '' : playedAt(w.at), end = pill ? PILL.x - LIST.x : LIST.w;
    const rw = right ? Math.min(110, (ctx.font = 'bold 6.5px system-ui, sans-serif', ctx.measureText(right).width) + 4) : 0;
    if (here?.length) dot(ctx, LIST.x + end - rw - 6, y + 6.5, LIVE);
    text(ctx, fit(ctx, w.name, end - 48 - rw, 8.5), LIST.x + 32, y + 6.5, { size: 8.5, color: w.kept ? '#c8b89a' : on ? '#ffe28a' : '#e8ecf2' });
    if (right) text(ctx, right, LIST.x + LIST.w - 5, y + 6.5, { size: 6.5, align: 'right', color: '#9aa3b5' });
    const owner = inf?.owner?.name;
    const playing = here?.length ? `${here[0].name}${here.length > 1 ? ` +${here.length - 1}` : ''} ${here.length > 1 ? 'are' : 'is'} playing` : '';
    const sub = w.kept ? keptLine(w)
      : (isFriends(w) ? [`👥 ${owner ? `${owner}’s world` : 'A friend’s world'}`, opens(w) ? playing : 'Needs the internet to open', pill && !here?.length ? playedAt(w.at) : '']
        : [MODE_NAMES[w.mode] || 'Saved world', w.day ? `Day ${w.day}` : '', w.shared || inf?.shared ? '👥 Shared' : '', playing]).filter(Boolean).join(' · ');
    text(ctx, fit(ctx, sub, end - 38, 6.5), LIST.x + 32, y + 15.5, { size: 6.5, color: w.kept ? '#ffd08a' : MODE_COLOR[w.mode] || '#9aa3b5' });
    if (pill) button(ctx, { label: pill.label, off: pill.off, main: true, b: box(PILL.x, y + 3, PILL.w, PILL.h) }, on && H.focus === -1, { size: 7 });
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
  if (pg.list) {
    drawList(ctx, pg);
    const sync = kk?.syncState?.();          // as the pause menu's dots: are the worlds on your other devices too?
    if (sync) { dot(ctx, 17, 50.5, sync.ok ? LIVE : '#ff6a5a'); text(ctx, sync.ok ? 'Synced' : 'Not synced', 23, 50.5, { size: 6.5, color: '#9aa3b5' }); }
  }
  for (const [t, y] of pg.notes || []) text(ctx, fit(ctx, t, 236, 6.5, 'normal'), 160, y, { size: 6.5, align: 'center', color: '#9aa3b5' });
  pg.items.forEach((o, i) => (o.row ? settingButton(ctx, o, i === H.focus)
    : button(ctx, o, i === H.focus, { size: o.main ? 8.5 : o.small ? 7 : 7.5, color: o.small && i !== H.focus ? '#e8d090' : undefined })));
  if (pg.hint) text(ctx, fit(ctx, pg.hint, 296, 6.5), 160, H.page === 'main' ? 200 : 215, { size: 6.5, align: 'center', color: '#8a93a8' });
}

export function drawTitle(ctx, k, covered = false) {   // covered: Options or Guide is open over it
  const g = ctx.createLinearGradient(0, 40, 0, 225);
  g.addColorStop(0, '#0b0f1800'); g.addColorStop(0.5, '#0b0f1850'); g.addColorStop(1, '#0b0f18e0');
  ctx.fillStyle = g; ctx.fillRect(-320, -225, 960, 675);
  if (covered) return;
  if (k?.ui?.fitMenu) k.ui.fitMenu(ctx, () => drawPage(ctx)); else drawPage(ctx);
}
