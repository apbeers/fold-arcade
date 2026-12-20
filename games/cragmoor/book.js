// Cragmoor: the collection book. Everything you find (fish, bugs, shells, fossils, flowers: collect.js SETS)
// goes in it the first time it's in your bag; a finished set wins a curio for your home (collect.js CURIOS).
// The Book tab (screens.js) shows each set's page: what you've found, "?" for what you haven't, and what
// you've given to a museum (museum.js).
//
// S.book (saved with the player, never shared: each player's own) = { got: { "id:dmg": 1 }, donated: { "id:dmg": 1 },
// rewards: { setKey: 1 } }. Old saves have none: it starts empty.

import { S, kk, toast, give } from './state.js';
import { SETS, ALL_SETS_REWARD, CURIO, CURIO_KINDS, entryKey, bookEntry, ENTRY_COUNT, BUGS, SHELLS, WONDERS, WONDER_ICON } from './collect.js';
import { slotName, kindOf, B } from './defs.js';
import { KINDS } from './land2.js';
import { text, drawItem } from './screens.js';
import { questText, questReady, questIcon, questCount, MAX_QUESTS } from './quests.js';
import { saved } from './saved.js';

// Saved with the player, and carried into shared worlds (saved.js)
saved('book', { fresh: () => cleanBook(), clean: (v) => cleanBook(v), scope: 'player' });

export const newBook = () => ({ got: {}, donated: {}, rewards: {} });
// A book from a save, keeping only what makes sense.
export function cleanBook(b) {
  const out = newBook();
  if (!b || typeof b !== 'object') return out;
  for (const part of ['got', 'donated', 'rewards']) {
    const v = b[part];
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const k in v) if (typeof k === 'string' && v[k]) out[part][k] = 1;
  }
  return out;
}
const book = () => (S.book ||= newBook());

// Has the player got (or, for Lands and Wonders, seen) this entry?
export const hasEntry = (set, e) => set.seen === 'lands' ? !!S.biomesSeen?.includes(e.land) : set.seen === 'wonders' ? !!S.wondersSeen?.includes(e.wonder) : !!book().got[entryKey(e.id, e.dmg)];
export const setCount = (set) => set.entries.filter((e) => hasEntry(set, e)).length;
export const foundCount = () => SETS.reduce((n, s) => n + (s.seen || s.optional ? 0 : setCount(s)), 0);    // things found (as ENTRY_COUNT)
export const donatedCount = () => Object.keys(book().donated).length;

let scanT = 0, lastSeen = -1;
// Twice a second: anything in the bag the book hasn't seen goes in it.
export function tickBook(dt) {
  if ((scanT -= dt) > 0) return;
  scanT = 0.5;
  for (const s of S.player.inv) if (s) noteFound(s);
  // lands walked into and wonders found (places.js, geysers.js): a finished set wins its curio too
  const seen = (S.biomesSeen?.length || 0) * 1000 + (S.wondersSeen?.length || 0);
  if (seen !== lastSeen) { if (lastSeen >= 0) checkSets(); lastSeen = seen; }
}

// A stack you have: into the book if it's new. Returns true if it was.
export function noteFound(slot) {
  const e = bookEntry(slot), b = book();
  if (!e) return false;
  const key = entryKey(slot.id, slot.dmg);
  if (b.got[key]) return false;
  b.got[key] = 1;
  toast(`New in your book: ${slotName(slot)}!`, '#ffe28a');
  if (kk) { kk.sound.tone({ freq: 880, to: 1320, dur: 0.12, type: 'sine', vol: 0.06 }); kk.sound.tone({ freq: 1320, dur: 0.18, type: 'sine', vol: 0.05, delay: 0.12 }); }
  const fam = kindOf(slot)?.family;
  const kinds = (f) => Object.keys(b.got).filter((k) => kindOfKey(k)?.family === f).length;
  if (fam === 'bug' && kinds('bug') >= 5) kk?.achieve?.('entomologist');
  if (fam === 'shell' && kinds('shell') >= 5) kk?.achieve?.('beachcomber');
  if (fam === 'fossil' && kinds('fossil') >= 5) kk?.achieve?.('paleontologist');
  checkSets();
  return true;
}
const kindOfKey = (key) => { const [id, dmg] = key.split(':').map(Number); return kindOf({ id, dmg }); };

// A finished set: its curio, once. Every set finished: the Collector's Cup.
export function checkSets() {
  const b = book();
  let all = true;
  for (const set of SETS) {
    if (setCount(set) < set.entries.length) { if (!set.optional) all = false; continue; }
    if (b.rewards[set.key]) continue;
    b.rewards[set.key] = 1;
    reward(`${set.name}: set complete!`, set.reward);
    kk?.achieve?.('collector');
  }
  if (all && !b.rewards.all) { b.rewards.all = 1; reward('Every set complete!', ALL_SETS_REWARD); }
}
function reward(title, curio) {
  give(CURIO, 1, curio);
  S.banner = { title, name: CURIO_KINDS[curio].name, kind: 'A reward for your home: it’s in your bag', t: 4.5 };
  kk?.sound.play('coin');
}

// ---------------------------------------------------------------- the Book tab
export const BOOK_BOX = { x: 10, y: 57, w: 300, h: 152 };
const SET_ROW = (i) => 66 + i * 13;                          // the sets down the left: x 12..96
// an entry's cell: six to a row, or eight smaller ones for the big sets (Lands, Wonders)
const CELL = (j, n = 0) => (n > 18 ? { x: 108 + (j % 8) * 25, y: 63 + Math.floor(j / 8) * 20, s: 18 } : { x: 108 + (j % 6) * 26, y: 64 + Math.floor(j / 6) * 26, s: 22 });
const cellsHigh = (n) => (n > 18 ? Math.ceil(n / 8) * 20 : Math.ceil(n / 6) * 26);

// Controller: up / down a set, left / right an entry (ui.cursor: the set, ui.pick: the entry).
// The row after the sets is the Quests page (quests.js).
const QUESTS = SETS.length;
export function updateBook(ui, dir) {
  if (!dir) return;
  if (dir[1]) { ui.cursor = (ui.cursor + dir[1] + SETS.length + 1) % (SETS.length + 1); ui.pick = 0; }
  if (dir[0] && ui.cursor < QUESTS) { const n = SETS[ui.cursor].entries.length; ui.pick = ((ui.pick || 0) + dir[0] + n) % n; }
}
// Touch: a set on the left, an entry on the right. Returns true if it hit something.
export function touchBook(ui, at) {
  const inBox = (b) => at.x >= b.x && at.x < b.x + b.w && at.y >= b.y && at.y < b.y + b.h;
  for (let i = 0; i <= SETS.length; i++) if (inBox({ x: 12, y: SET_ROW(i) - 6, w: 86, h: 13 })) { ui.cursor = i; ui.pick = 0; return true; }
  if (ui.cursor === QUESTS) return false;
  const set = SETS[ui.cursor];
  for (let j = 0; j < set.entries.length; j++) { const c = CELL(j, set.entries.length); if (inBox({ x: c.x, y: c.y, w: c.s, h: c.s })) { ui.pick = j; return true; } }
  return false;
}

export function drawBook(ctx, icons, panel) {
  const ui = S.ui, b = book(), B2 = BOOK_BOX;
  panel(ctx, B2.x, B2.y, B2.w, B2.h);
  ui.cursor = Math.min(ui.cursor || 0, QUESTS);
  SETS.forEach((set, i) => {
    const y = SET_ROW(i), on = i === ui.cursor, n = setCount(set), done = n === set.entries.length;
    if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(12, y - 6, 86, 13); }
    text(ctx, set.name, 16, y, { size: 7.5, color: on ? '#ffe28a' : '#b8c0d0' });
    text(ctx, done ? '✓' : `${n}/${set.entries.length}`, 94, y, { size: 6.5, align: 'right', color: done ? '#8ff0a0' : '#7d879a' });
  });
  {
    const y = SET_ROW(QUESTS), on = ui.cursor === QUESTS, n = questCount();
    if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(12, y - 6, 86, 13); }
    text(ctx, 'Quests', 16, y, { size: 7.5, color: on ? '#ffe28a' : '#c8b0ff' });
    text(ctx, n ? String(n) : '', 94, y, { size: 6.5, align: 'right', color: '#7d879a' });
  }
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(101, 60, 0.8, B2.h - 6);
  text(ctx, `${foundCount()} of ${ENTRY_COUNT} found`, 16, 170, { size: 6.5, color: '#9aa3b5' });
  text(ctx, `${donatedCount()} in a museum`, 16, 180, { size: 6.5, color: '#9aa3b5' });
  if (S.rating) text(ctx, `Home: ${'★'.repeat(S.rating.stars)}${'☆'.repeat(5 - S.rating.stars)}`, 16, 190, { size: 6.5, color: '#ffd860' });
  if (ui.cursor === QUESTS) { drawQuests(ctx, icons); return; }
  // the set's page
  const set = SETS[ui.cursor], pick = Math.min(ui.pick || 0, set.entries.length - 1);
  const n = set.entries.length;
  set.entries.forEach((e, j) => {
    const c = CELL(j, n), key = entryKey(e.id, e.dmg), have = hasEntry(set, e), on = j === pick;
    ctx.fillStyle = on ? '#ffffff30' : have ? '#ffffff16' : '#0006';
    ctx.fillRect(c.x, c.y, c.s, c.s);
    if (on) { ctx.strokeStyle = '#ffe28a'; ctx.lineWidth = 1.2; ctx.strokeRect(c.x + 0.6, c.y + 0.6, c.s - 1.2, c.s - 1.2); }
    if (have && set.seen === 'lands') { ctx.fillStyle = KINDS[e.land]?.map || '#888'; ctx.fillRect(c.x + 3, c.y + 3, c.s - 6, c.s - 6); }
    else if (have && set.seen === 'wonders') drawItem(ctx, icons, { id: B[WONDER_ICON[e.wonder]] || B.stone, n: 1 }, c.x + 2, c.y + 2, c.s - 4);
    else if (have) drawItem(ctx, icons, { id: e.id, n: 1, dmg: e.dmg }, c.x + 2, c.y + 2, c.s - 4);
    else text(ctx, '?', c.x + c.s / 2, c.y + c.s / 2 + 0.5, { size: n > 18 ? 8 : 10, align: 'center', color: '#5a6378' });
    if (b.donated[key] && !set.seen) { ctx.fillStyle = '#ffd23a'; ctx.fillRect(c.x + c.s - 5, c.y + 1, 4, 4); }
  });
  const e = set.entries[pick], key = entryKey(e.id, e.dmg), have = hasEntry(set, e);
  const y0 = 64 + cellsHigh(n) + 6;
  const name = set.seen === 'lands' ? KINDS[e.land]?.name : set.seen === 'wonders' ? WONDERS[e.wonder] : slotName({ id: e.id, dmg: e.dmg });
  text(ctx, have ? name : 'Not found yet', 108, y0, { size: 8, color: have ? '#ffe28a' : '#7d879a' });
  text(ctx, have ? (b.donated[key] ? 'On show in a museum ■' : hintFor(set, e, true)) : hintFor(set, e, false), 108, y0 + 11, { size: 6.5, color: '#9aa3b5' });
  const prize = CURIO_KINDS[set.reward].name;
  text(ctx, b.rewards[set.key] ? `Set complete: you won the ${prize}` : `Find them all for a ${prize}`, 108, 196, { size: 6.5, color: b.rewards[set.key] ? '#8ff0a0' : '#c8b0ff' });
  text(ctx, '▲▼ set · ◀ ▶ entry · ■ given to a museum', 160, 214, { size: 6, align: 'center', color: '#6a7388' });
}

// The Quests page: the tasks villagers gave you, and whether each is ready to hand in.
function drawQuests(ctx, icons) {
  const q = S.quests || { list: [], done: 0 };
  text(ctx, `Tasks from villagers (${q.list.length} of ${MAX_QUESTS})`, 108, 68, { size: 7.5, color: '#ffe28a' });
  if (!q.list.length) {
    text(ctx, 'None yet. Talk to villagers: some days', 108, 86, { size: 6.5, color: '#9aa3b5' });
    text(ctx, 'they have a task for you (Ask for a task).', 108, 96, { size: 6.5, color: '#9aa3b5' });
  }
  q.list.forEach((t, i) => {
    const y = 78 + i * 22, ready = questReady(t);
    ctx.fillStyle = '#ffffff10'; ctx.fillRect(106, y, 200, 20);
    const [id, dmg] = questIcon(t);
    drawItem(ctx, icons, { id, n: 1, dmg }, 109, y + 2, 16);
    text(ctx, questText(t).slice(0, 40), 129, y + 8, { size: 6.5, color: '#e8ecf2' });
    const where = t.kind === 'find' ? `${t.place}, near ${t.x}, ${t.z}` : '';
    text(ctx, ready ? `Ready: talk to ${t.who}` : where || `For ${t.who}`, 129, y + 17, { size: 6, color: ready ? '#8ff0a0' : '#9aa3b5' });
  });
  text(ctx, `${q.done || 0} finished · five earn Helping Hand`, 108, 196, { size: 6.5, color: '#c8b0ff' });
  text(ctx, '▲▼ page · rewards: Moorcoins, curios, furniture', 160, 214, { size: 6, align: 'center', color: '#6a7388' });
}

const CAVE_HINT = { lush: 'Go down into the caves', drip: 'Go down into the caves', crystal: 'Deep caves, low down', tube: 'Underground, near the middle depths',
  cavelake: 'Deep under the land', lavapool: 'At the very bottom of the world', volcano: 'In the volcanic lands', crater: 'A rare crater out in the wilds' };
// A hint for an entry: where to look, or what to do with it.
function hintFor(set, e, have) {
  if (set.seen === 'lands') return have ? KINDS[e.land]?.about || '' : 'Explore: walk into every kind of land';
  if (set.seen === 'wonders') return have ? 'Found on your travels' : e.wonder in CAVE_HINT ? CAVE_HINT[e.wonder] : 'Explore the land and the coasts to find it';
  if (have) return set.key === 'fossils' || set.key === 'bugs' || set.key === 'shells' ? 'A museum would love it' : 'Yours to keep, or give to a museum';
  if (set.key === 'fish') return 'Fish with a rod: lakes, rivers, the sea, by night too';
  if (set.key === 'flowers') return 'Pick plants as you explore every land';
  if (set.key === 'shells') return SHELLS[e.dmg - 16]?.w < 10 ? 'Rare: walk the beaches each morning' : 'Walk the beaches each morning';
  if (set.key === 'fossils') return 'Dig up cracked earth, then ask the curator';
  const bug = BUGS[e.dmg];
  const when = { day: 'by day', night: 'at night', dawn: 'at dawn', dusk: 'at dusk', rain: 'in the rain' }[bug.when];
  const where = { flowers: 'near flowers', grass: 'over grass', trunk: 'on tree trunks', water: 'by water', sand: 'on sand', any: 'anywhere' }[bug.home];
  return `Swing a net ${when}, ${where}`;
}
