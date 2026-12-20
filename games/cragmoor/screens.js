// Cragmoor's 2D layer: the HUD (crosshair, hotbar, health, hunger, air) and the
// screens you open with Y: Bag (inventory and armor), Craft, Chest and Options. All of
// it is drawn on the kit's 320 x 225 canvas and driven by the controller: the d-pad or
// stick moves a cursor, A takes / puts / crafts, X takes or puts one, L / R change tab,
// B or Y closes.

import { ITEMS, BLOCKS, STATIONS, TAG_NAMES, itemName, stackSize, TIERS, I, iconCell, slotName } from './defs.js';
import { tradeRows, tradeTitle } from './villagers.js';
import { fxLine } from './brews.js';
import { addItem, countItem, recipeList, craft, durability, armorPoints, HOTBAR, sameKind } from './inventory.js';
import { drawBook, updateBook, touchBook, BOOK_BOX } from './book.js';
import { MOBS } from './mobs.js';
import { GUIDE as BASE_GUIDE, wrapGuide } from './guide.js';
import { goalsText, nextGoal } from './goals.js';
// the Guide's topics: Goals (live) first, then guide.js
let GUIDE = BASE_GUIDE;
const guideTopics = () => (GUIDE = [['Goals', goalsText()], ...BASE_GUIDE]);
const GUIDE_ROWS = 12;
const guideTop = (ui) => Math.max(0, Math.min(GUIDE.length - GUIDE_ROWS, ui.cursor - GUIDE_ROWS + 2));
import { cycleWeather } from './weather.js';
import { WEATHER_NAMES } from './climate.js';
import { seasonLabel } from './seasons.js';
import { VIEW_NAMES, kk } from './state.js';
import { FAR_NAMES } from './farland.js';
import { fireSpreads } from './fire.js';
import { PACKS, PACK_NAMES } from './textures.js';

const FONT = 'ui-rounded, system-ui, sans-serif';
const W = 320, H = 225;

export function text(ctx, s, x, y, { size = 8, color = '#e8ecf2', align = 'left', weight = 'bold', shadow = true } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (shadow) { ctx.fillStyle = '#000a'; ctx.fillText(s, x + 0.6, y + 0.6); }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// ---------------------------------------------------------------- icons
export function drawItem(ctx, icons, slot, x, y, size = 16) {
  if (!slot) return;
  if (icons) { const c = iconCell(slot); ctx.drawImage(icons, (c % 16) * 32, Math.floor(c / 16) * 32, 32, 32, x, y, size, size); }
  if (slot.ench) {
    // an enchanted thing shimmers: a violet glow and a glint sweeping across
    const t = ((typeof performance !== 'undefined' ? performance.now() : 0) / 900) % 1.6;
    ctx.fillStyle = '#b070ff30'; ctx.fillRect(x, y, size, size);
    if (t < 1) { ctx.fillStyle = '#f0d8ff90'; const gx = x + t * size; ctx.fillRect(gx, y + 1, Math.max(1, size / 10), size - 2); }
  }
  if (slot.n > 1) text(ctx, String(slot.n), x + size + 0.5, y + size - 2, { size: 6.5, align: 'right' });
  const d = durability(slot);
  if (d != null && d < 1) {
    ctx.fillStyle = '#000c'; ctx.fillRect(x + 1, y + size - 2, size - 2, 1.6);
    ctx.fillStyle = `hsl(${Math.round(d * 120)} 80% 50%)`; ctx.fillRect(x + 1, y + size - 2, (size - 2) * d, 1.6);
  }
}

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const DRUM = ['...##', '..###', '.####', '####.', '.#...', '#....'];
const SHIELD = ['#######', '#######', '#######', '.#####.', '..###..'];
const BUBBLE = ['.###.', '#..##', '#...#', '#...#', '.###.'];
function pix(ctx, rows, x, y, col, frac = 1, empty = '#00000088', s = 1) {
  const w = rows[0].length;
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    if (ch !== '#') return;
    ctx.fillStyle = i < w * frac ? col : empty;
    ctx.fillRect(x + i * s, y + j * s, s, s);
  }));
}

function bar(ctx, rows, x, y, value, col, rightToLeft = false) {
  for (let i = 0; i < 10; i++) {
    const v = Math.max(0, Math.min(1, value / 2 - i));
    const xx = rightToLeft ? x - (i + 1) * 8 : x + i * 8;
    pix(ctx, rows, xx + 0.6, y + 0.6, '#000a', 1, '#000a');
    pix(ctx, rows, xx, y, col, v <= 0 ? 0 : v < 1 ? 0.5 : 1, '#2a2226');
  }
}

// ---------------------------------------------------------------- HUD
export function drawHUD(ctx, S, icons, k) {
  const P = S.player;
  // crosshair (the 3D view's centre is a little below the canvas centre)
  ctx.fillStyle = '#0008';
  ctx.fillRect(159.1, 127.6, 2.4, 10.4); ctx.fillRect(155.1, 131.6, 10.4, 2.4);
  ctx.fillStyle = '#fffc';
  ctx.fillRect(159.5, 128, 1.6, 9.6); ctx.fillRect(155.5, 132, 9.6, 1.6);
  // a drawn bow: how far, under the crosshair; a raised shield: a little shield
  if (P.draw > 0) {
    const f = Math.min(1, P.draw / 0.9);
    ctx.fillStyle = '#0008'; ctx.fillRect(148, 141, 25, 3.5);
    ctx.fillStyle = f >= 1 ? '#ffe28a' : '#d8dce4'; ctx.fillRect(148.5, 141.5, 24 * f, 2.5);
  }
  if (P.blocking) { ctx.fillStyle = '#8a6038d0'; ctx.fillRect(167, 138, 7, 8); ctx.fillStyle = '#c8ccd4'; ctx.fillRect(169.5, 138, 2, 8); }
  // what you're looking at, when there's something to know: an animal's food, a crop's state
  const tm = S.targetMob, tb = S.target;
  let look = null;
  if (tm && MOBS[tm.type]?.boat) look = S.player.riding ? null : 'Boat · X to get in';
  else if (tm && MOBS[tm.type] && !MOBS[tm.type].hostile && MOBS[tm.type].eats != null) {
    const t = MOBS[tm.type], name = tm.baby > 0 ? 'Baby ' + t.name.toLowerCase() : t.name;
    const foods = (ids) => ids.map(itemName).join(' or ');
    if (t.tames && !tm.tame) look = `${name} · tame with ${foods(t.tames)}${tm.angry > 0 ? ' · angry!' : ''}`;
    else if (t.rideable && tm.tame) look = `${name} · yours · ${tm.saddled ? 'X to ride' : 'needs a saddle'}`;
    else look = `${name}${tm.tame ? ' · yours' : ''} · eats ${foods(t.eats)}${tm.love > 0 ? ' · ♥' : ''}`;
  } else if (tb && BLOCKS[tb.id]?.crop) look = BLOCKS[tb.id].crop.next == null ? `${BLOCKS[tb.id].name} · tap X to pick` : `${BLOCKS[tb.id].name} · growing`;
  else if (tb && tb.id === BLOCKS.findIndex((b) => b.key === 'farmland')) look = 'Tilled Soil · plant seeds or sweetroot';
  if (look) text(ctx, look, 160, 146, { size: 7, align: 'center', color: '#f4f6fa' });

  // a boss nearby: its name and health across the top
  const boss = S.boss;
  if (boss) {
    const bw = 150, bx = 160 - bw / 2, by = 52;
    text(ctx, boss.name, 160, by - 3, { size: 8, align: 'center', color: '#ffb47a' });
    ctx.fillStyle = '#000a'; ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
    ctx.fillStyle = '#4a1a14'; ctx.fillRect(bx, by, bw, 4);
    ctx.fillStyle = '#e8573a'; ctx.fillRect(bx, by, bw * Math.max(0, boss.hp / boss.max), 4);
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(bx, by, bw * Math.max(0, boss.hp / boss.max), 1);
  }

  // hotbar
  const x0 = 160 - 9 * 10, y0 = H - 21;
  ctx.fillStyle = '#0c0f16b8';
  ctx.fillRect(x0 - 1, y0 - 1, 182, 21);
  for (let i = 0; i < HOTBAR; i++) {
    const x = x0 + i * 20;
    ctx.fillStyle = '#ffffff14';
    ctx.fillRect(x + 1, y0 + 1, 18, 18);
    drawItem(ctx, icons, P.inv[i], x + 2, y0 + 2);
  }
  const sx = x0 + P.hand * 20;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  ctx.strokeRect(sx + 0.25, y0 + 0.25, 19.5, 19.5);

  // health, hunger, armor, air
  if (!S.creative) {
    bar(ctx, HEART, x0, y0 - 9, P.hp, P.hurtT > 0 && Math.floor(k.time * 12) % 2 ? '#ffffff' : '#e8384f');
    bar(ctx, DRUM, x0 + 180, y0 - 9, P.food, '#c98a4a', true);
  }
  const ap = armorPoints(P.armor);
  if (ap) bar(ctx, SHIELD, x0, y0 - 17, ap, '#b8c4d4');
  if (P.air < 10 || P.headWater) for (let i = 0; i < 10; i++) if (i < Math.ceil(P.air)) pix(ctx, BUBBLE, x0 + 180 - (i + 1) * 8 + 1, y0 - 17, '#8fd0ff', 1);

  // item name when you switch
  if (S.toast && S.toast.t > 0) {
    ctx.globalAlpha = Math.min(1, S.toast.t * 2);
    text(ctx, S.toast.text, 160, y0 - (ap ? 26 : 18), { size: 8, align: 'center', color: S.toast.color || '#f4f6fa' });
    ctx.globalAlpha = 1;
  }
  const goal = !S.creative && S.goalHints === true && !S.ui && nextGoal();
  if (goal) text(ctx, `Goal: ${goal[1]}`, 6, S.opts.debug ? 88 : 48, { size: 7, color: '#c8f0a0' });
  if (S.creative) text(ctx, P.flying ? 'Creative · flying' : 'Creative', k.hudRight - 6, S.opts.debug ? 58 : 48, { size: 7, align: 'right', color: '#9fc3ff' });
  const fx = fxLine();
  if (fx) text(ctx, fx, k.hudRight - 6, (S.opts.debug ? 58 : 48) + (S.creative ? 10 : 0) + (S.fast > 1 ? 10 : 0), { size: 7, align: 'right', color: '#d8b8ff' });
  if (S.fast > 1) text(ctx, `▶▶ ${S.fast}×`, k.hudRight - 6, (S.opts.debug ? 58 : 48) + (S.creative ? 10 : 0), { size: 7, align: 'right', color: '#ffe28a' });
  if (S.opts.debug) {
    let ty = 48;
    const line = (s, color = '#dfe6f0') => { text(ctx, s, 6, ty, { size: 7, color }); ty += 9; };
    if (S.fps) { const f = S.fps.fps; line(`${Math.round(f)} FPS  ${S.fps.worst.toFixed(0)} ms max`, f >= 55 ? '#8ff0a0' : f >= 30 ? '#ffd860' : '#ff7070'); }
    line(`${P.x.toFixed(1)} ${P.y.toFixed(1)} ${P.z.toFixed(1)}`);
    const yaw = ((P.yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    line(`Facing ${DEBUG_DIR[Math.round(yaw / (Math.PI / 2)) % 4]}  ${S.biomeName || S.biome || ''}`);
    if (S.debugInfo) line(S.debugInfo);
    text(ctx, `Day ${S.day + 1}${seasonLabel() ? `, ${seasonLabel()}` : ''}  ${clock(S.time)}${S.creative && S.timeLock ? ' (stopped)' : ''}`, k.hudRight - 6, 48, { size: 7, align: 'right', color: '#dfe6f0' });
  }
}

export function clock(t) {
  const mins = Math.floor(((t + 0.25) % 1) * 24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- screens

const TABS = { bag: 'Bag', craft: 'Craft', chest: 'Chest', options: 'Options', items: 'Items', together: 'Players', guide: 'Guide', book: 'Book', online: 'Online servers', trade: 'Trade' };

// Creative's Items tab: every item in the game, 9 to a row.
const ALL_ITEMS = () => ITEMS.filter(Boolean).map((it) => it.id);
const IT_COLS = 9, IT_ROWS = 6;
const IT_CELL = (j) => ({ x: 75 + (j % IT_COLS) * 19, y: 62 + Math.floor(j / IT_COLS) * 19, s: 18 });
const DEBUG_DIR = ['north (-z)', 'west (-x)', 'south (+z)', 'east (+x)'];

export function openScreen(S, screen, extra = {}) {
  S.ui = { screen, cursor: 0, held: null, drag: null, scroll: 0, repeat: 0, ...extra };
}

function tabsFor(ui, S) {
  if (ui.only || ui.screen === 'online') return [ui.screen];     // a screen of its own (Online servers)
  // worlds, servers and other phones live in the main menu; while playing together, a Players tab
  const t = ui.chest ? ['chest', 'bag', 'craft', 'book', 'options', 'guide'] : ['bag', 'craft', 'book', 'options', 'guide'];
  if (S?.playingTogether?.() || ui.screen === 'together') t.splice(t.indexOf('guide'), 0, 'together');
  if (S?.creative) t.splice(t.indexOf('bag') + 1, 0, 'items');
  return t;
}

// Where things are on screen, shared by drawing and touch.
const CLOSE = { x: 284, y: 40, w: 32, h: 17 };
const TAB_W = (n) => (n === 1 ? 84 : n > 6 ? 32 : n > 5 ? 36 : n > 4 ? 40 : 46);
const tabX = (n, i) => 160 - n * (TAB_W(n) + 2) / 2 + i * (TAB_W(n) + 2);   // tab i of n, rows 42..55
const CRAFT_ROW = (r) => 60 + r * 17.5;                // craft list rows: x 16..172, 17 high
const CRAFT_BTN = { x: 192, y: 170, w: 100, h: 15 };
// options rows (centre): x 62..258; closer together when there are many
const OPT_STEP = (n = 0) => (n > 15 ? 8.4 : n > 11 ? 10.2 : 11.5);
// Options: the Main menu button, left of the panel
const QUIT = { x: 4, y: 60, w: 52, h: 40 };
const OPT_ROW = (i, n = 0) => 64 + i * OPT_STEP(n);
// What counts as the screen: tapping anywhere else on the game closes it.
function panelsFor(ui, tabs) {
  const tabsBox = { x: tabX(tabs.length, 0) - 30, y: 40, w: CLOSE.x + CLOSE.w - tabX(tabs.length, 0) + 30, h: 17 };
  const main = ui.screen === 'bag' ? { x: 44, y: 57, w: 232, h: 128 }
    : ui.screen === 'chest' ? { x: 44, y: 57, w: 232, h: 157 }
    : ui.screen === 'craft' ? { x: 14, y: 57, w: 292, h: 128 }
    : ui.screen === 'items' ? { x: 44, y: 57, w: 232, h: 150 }
    : ui.screen === 'guide' ? GUIDE_BOX
    : ui.screen === 'book' ? BOOK_BOX
    : { x: 60, y: 57, w: 200, h: 150 };
  return ui.screen === 'options' && !ui.only ? [tabsBox, main, QUIT] : [tabsBox, main];
}
// the Guide: topics down the left, the text on the right
const GUIDE_BOX = { x: 10, y: 57, w: 300, h: 152 };
const GUIDE_ROW = (i) => 62 + i * 12;                 // topic rows: x 12..94, 12 high
const GUIDE_TEXT = { x: 100, y: 62, w: 204, lines: 15, step: 9.4 };
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

// Close, putting back anything held.
export function closeScreen(S) {
  const ui = S.ui;
  if (ui?.held) { const left = addItem(S.player.inv, ui.held.id, ui.held.n, ui.held.dmg, ui.held.ench); if (left) S.toast = { text: 'Bag full: dropped', t: 1.5 }; }
  S.ui = null;
}

// Slots shown on the current tab, with screen positions (exported for the tests).
export function cellsFor(S) {
  const ui = S.ui, P = S.player, cells = [];
  if (ui.screen === 'bag') {
    for (let i = 0; i < 4; i++) cells.push({ kind: 'armor', i, x: 52, y: 62 + i * 19, s: 18 });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cells.push({ kind: 'bag', i: 9 + r * 9 + c, x: 82 + c * 19, y: 62 + r * 19, s: 18 });
    for (let c = 0; c < 9; c++) cells.push({ kind: 'bag', i: c, x: 82 + c * 19, y: 123 + 1, s: 18 });
  } else if (ui.screen === 'chest') {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cells.push({ kind: 'chest', i: r * 9 + c, x: 75 + c * 19, y: 70 + r * 19, s: 18 });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cells.push({ kind: 'bag', i: 9 + r * 9 + c, x: 75 + c * 19, y: 136 + r * 18, s: 17 });
    for (let c = 0; c < 9; c++) cells.push({ kind: 'bag', i: c, x: 75 + c * 19, y: 193, s: 17 });
  }
  return cells.map((c) => ({ ...c, slots: c.kind === 'armor' ? P.armor : c.kind === 'chest' ? ui.chest.slots : P.inv }));
}

// Pick the nearest cell in a direction.
function moveCursor(cells, cur, dx, dy) {
  const a = cells[cur];
  let best = cur, bestD = Infinity;
  cells.forEach((c, i) => {
    const vx = c.x - a.x, vy = c.y - a.y;
    const along = vx * dx + vy * dy;
    if (along <= 2) return;
    const side = Math.abs(vx * dy - vy * dx);
    const d = along + side * 2.5;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

function slotAccepts(cell, item) {
  if (!item) return true;
  if (cell.kind === 'armor') return ITEMS[item.id]?.armor?.slot === cell.i;
  return true;
}

// Controller input for an open screen. Returns true while it stays open.
export function updateScreen(S, k, dt, ctx) {
  const ui = S.ui, inp = k.input;
  const tabs = tabsFor(ui, S);
  if (!tabs.includes(ui.screen)) ui.screen = 'bag';
  if (!touchScreen(S, k, dt, tabs)) return false;
  // tabs
  if (inp.pressed('l') || inp.pressed('r')) {
    const i = tabs.indexOf(ui.screen);
    const n = tabs[(i + (inp.pressed('r') ? 1 : tabs.length - 1)) % tabs.length];
    if (ui.held && n !== 'bag' && n !== 'chest') closeHeld(S);
    ui.screen = n; ui.cursor = 0; ui.scroll = 0;
    k.sound.play('select');
  }
  if (inp.pressed('b') || inp.pressed('y')) { closeScreen(S); return false; }
  if (ui.screen === 'options' && !ui.only && inp.pressed('x')) { closeScreen(S); S.toTitle?.(); return false; }
  // auto-repeating d-pad
  const dir = dirPressed(ui, inp, dt);

  if (ui.screen === 'bag' || ui.screen === 'chest') {
    const cells = cellsFor(S);
    if (ui.cursor >= cells.length) ui.cursor = 0;
    if (dir) ui.cursor = moveCursor(cells, ui.cursor, dir[0], dir[1]);
    const c = cells[ui.cursor];
    const cur = c.slots[c.i];
    if (inp.pressed('a')) {
      takePut(ui, c);
      k.sound.play('select');
    } else if (inp.pressed('x')) {
      splitOne(ui, c);
      k.sound.play('select');
    } else if (inp.pressed('select') && cur && !ui.held) {
      quickMove(S, c);
      k.sound.play('select');
    }
  } else if (ui.screen === 'craft') {
    const list = sortedRecipes(S);
    if (dir && dir[1]) ui.cursor = Math.max(0, Math.min(list.length - 1, ui.cursor + dir[1]));
    if (dir && dir[0]) ui.cursor = Math.max(0, Math.min(list.length - 1, ui.cursor + dir[0] * 8));
    if (ui.cursor < ui.scroll) ui.scroll = ui.cursor;
    if (ui.cursor >= ui.scroll + 7) ui.scroll = ui.cursor - 6;
    const sel = list[ui.cursor];
    ui.repeat = Math.max(0, ui.repeat - dt);
    const want = inp.pressed('a') || (inp.held('a') && ui.repeat <= 0 && ui.crafting);
    if (!inp.held('a') && !ui.touch) ui.crafting = false;
    if (sel && want) {
      tryCraft(S, k, sel, inp.pressed('a'));
    }
  } else if (ui.screen === 'items') {
    const all = ALL_ITEMS();
    if (dir) ui.cursor = Math.max(0, Math.min(all.length - 1, ui.cursor + dir[0] + dir[1] * IT_COLS));
    const row = Math.floor(ui.cursor / IT_COLS);
    if (row < ui.scroll) ui.scroll = row;
    if (row >= ui.scroll + IT_ROWS) ui.scroll = row - IT_ROWS + 1;
    if (inp.pressed('a')) giveItem(S, k, all[ui.cursor], true);
    else if (inp.pressed('x')) giveItem(S, k, all[ui.cursor], false);
  } else if (ui.screen === 'guide') {
    guideTopics();
    if (dir && dir[1]) { ui.cursor = (ui.cursor + dir[1] + GUIDE.length) % GUIDE.length; ui.scroll = 0; }
    if (dir && dir[0]) ui.scroll = Math.max(0, Math.min(ui.guideMax || 0, ui.scroll + dir[0] * (GUIDE_TEXT.lines - 2)));
    if (inp.pressed('a')) ui.scroll = ui.scroll >= (ui.guideMax || 0) ? 0 : Math.min(ui.guideMax || 0, ui.scroll + GUIDE_TEXT.lines - 2);
  } else if (ui.screen === 'book') {
    updateBook(ui, dir);
  } else if (ui.screen === 'options' || ui.screen === 'together' || ui.screen === 'online' || ui.screen === 'trade') {
    const rows = rowsOf(S, ui.screen);
    if (dir && dir[1]) ui.cursor = (ui.cursor + dir[1] + rows.length) % rows.length;
    const row = rows[ui.cursor];
    if (row?.change && (inp.pressed('a') || (dir && dir[0] && !row.action))) { row.change(dir && dir[0] ? dir[0] : 1); S.optsChanged = true; k.sound.play('select'); }
  }
  return true;
}

// X (or a right click) on a slot: take half of what's there, or put one of what you hold.
function splitOne(ui, c) {
  const cur = c.slots[c.i];
  if (!ui.held && cur) {
    const half = Math.ceil(cur.n / 2);
    ui.held = { ...cur, n: half }; cur.n -= half;
    if (!cur.n) c.slots[c.i] = null;
  } else if (ui.held && slotAccepts(c, ui.held) && (!cur || (sameKind(cur, ui.held) && cur.n < stackSize(cur.id)))) {
    if (cur) cur.n++; else c.slots[c.i] = { ...ui.held, n: 1 };
    ui.held.n--;
    if (!ui.held.n) ui.held = null;
  }
}

// SELECT (or a shift-click) on a slot: move the stack between chest and bag (or bag and hotbar), or
// wear armor (and take it off again).
function quickMove(S, c) {
  const ui = S.ui, cur = c.slots[c.i], P = S.player;
  if (!cur) return;
  if (c.kind === 'chest') { const left = addItem(P.inv, cur.id, cur.n, cur.dmg, cur.ench); if (left) cur.n = left; else c.slots[c.i] = null; }
  else if (ui.screen === 'chest') { const left = addItem(ui.chest.slots, cur.id, cur.n, cur.dmg, cur.ench); if (left) cur.n = left; else c.slots[c.i] = null; }
  else if (ITEMS[cur.id]?.armor && c.kind === 'bag') {
    const s = ITEMS[cur.id].armor.slot;
    const old = P.armor[s];
    P.armor[s] = cur; c.slots[c.i] = old;
  } else if (c.kind === 'armor') {
    for (let i = 9; i < 36; i++) if (!P.inv[i]) { P.inv[i] = cur; c.slots[c.i] = null; return; }
  } else if (c.kind === 'bag') {
    // hotbar <-> the rest of the bag: onto stacks of the same, then the first empty slot
    const [a, b] = c.i < 9 ? [9, 36] : [0, 9];
    for (let i = a; i < b && cur.n; i++) {
      const o = P.inv[i];
      if (o && sameKind(o, cur) && o.n < stackSize(o.id)) { const n = Math.min(cur.n, stackSize(o.id) - o.n); o.n += n; cur.n -= n; }
    }
    for (let i = a; i < b && cur.n; i++) if (!P.inv[i]) { P.inv[i] = { ...cur }; cur.n = 0; }
    if (!cur.n) c.slots[c.i] = null;
  }
}

// A on a slot: pick up what's there, or put down / swap / stack what you hold.
function takePut(ui, c) {
  const cur = c.slots[c.i];
  if (!ui.held) { if (cur) { ui.held = cur; c.slots[c.i] = null; } }
  else if (slotAccepts(c, ui.held)) {
    if (cur && sameKind(cur, ui.held) && stackSize(cur.id) > 1) {
      const k2 = Math.min(ui.held.n, stackSize(cur.id) - cur.n);
      cur.n += k2; ui.held.n -= k2;
      if (!ui.held.n) ui.held = null;
    } else { c.slots[c.i] = ui.held; ui.held = cur; }
  }
}

// Creative: a full stack of any item, into the hand's hotbar slot (A, tap) or the bag (X).
export function giveItem(S, k, id, toHand) {
  const P = S.player, n = stackSize(id);
  if (toHand) P.inv[P.hand] = { id, n };
  else if (addItem(P.inv, id, n)) { S.toast = { text: 'Bag full', t: 1.2 }; k.sound.play('select'); return; }
  S.toast = { text: `${itemName(id)} ×${n}${toHand ? '' : ' to the bag'}`, t: 1.4 };
  k.sound.play('coin');
}

function tryCraft(S, k, sel, first) {
  const ui = S.ui;
  if (sel.here && craft(S.player.inv, sel.r)) {
    ui.crafting = true; ui.repeat = first ? 0.45 : 0.12;
    k.sound.tone({ freq: 220, to: 180, dur: 0.05, type: 'triangle', vol: 0.08 }); k.sound.tone({ freq: 660, to: 990, dur: 0.08, type: 'sine', vol: 0.07, delay: 0.06 });
    S.stats.crafted = (S.stats.crafted || 0) + 1;
    return true;
  }
  if (first) k.sound.tone({ freq: 160, dur: 0.08, type: 'square', vol: 0.06 });
  return false;
}

// A mouse (computers): the slot under it is the one picked (its name below), what you hold follows
// it, a right click takes half or puts one, a shift-click moves the stack across, the wheel scrolls.
function mouseScreen(S, k, p) {
  const ui = S.ui, inp = k.input, hv = inp.hover ? k.ui.menuPoint(inp.hover()) : null;
  ui.mouseAt = hv?.over ? { x: hv.x, y: hv.y } : null;
  const wheel = inp.wheel?.() || 0;
  if (wheel) {
    if (ui.screen === 'craft') { const n = sortedRecipes(S).length; ui.cursor = Math.max(0, Math.min(n - 1, ui.cursor + wheel)); if (ui.cursor < ui.scroll) ui.scroll = ui.cursor; if (ui.cursor >= ui.scroll + 7) ui.scroll = ui.cursor - 6; }
    else if (ui.screen === 'items') ui.scroll = Math.max(0, Math.min(Math.max(0, Math.ceil(ALL_ITEMS().length / IT_COLS) - IT_ROWS), ui.scroll + wheel));
    else if (ui.screen === 'guide') ui.scroll = Math.max(0, Math.min(ui.guideMax || 0, ui.scroll + wheel * 3));
    else if (ui.screen === 'options' || ui.screen === 'together' || ui.screen === 'trade') { const n = rowsOf(S, ui.screen).length; if (n) ui.cursor = (ui.cursor + wheel + n) % n; }
  }
  if (ui.screen !== 'bag' && ui.screen !== 'chest') return;
  const cells = cellsFor(S);
  const at = (q) => cells.findIndex((c) => inBox(q, { x: c.x - 0.5, y: c.y - 0.5, w: c.s + 1, h: c.s + 1 }));
  if (ui.mouseAt && !ui.drag) { const i = at(ui.mouseAt); if (i >= 0 && i !== ui.cursor) ui.cursor = i; }
  if (!p.pressed || !p.mouse) return;
  const i = at(p);
  if (i < 0) return;
  if (p.button === 2) { ui.cursor = i; splitOne(ui, cells[i]); ui.mouseDone = true; k.sound.play('select'); }
  else if (p.button === 0 && p.shift && !ui.held) { ui.cursor = i; quickMove(S, cells[i]); ui.mouseDone = true; k.sound.play('select'); }
}

// Touching the game screen: tabs, the close button, slots, recipes (drag to scroll, tap to
// pick, tap again or hold Craft to make), and option rows. Returns false once closed.
function touchScreen(S, k, dt, tabs) {
  const ui = S.ui, p = k.ui.menuPoint(k.input.pointer());
  mouseScreen(S, k, p);
  if (p.pressed) ui.touch = { x0: p.x, y0: p.y, scroll0: ui.scroll, moved: false, t: 0, done: ui.mouseDone };
  ui.mouseDone = false;
  const t = ui.touch;
  if (!t) return true;
  if (t.done) { if (!p.down || p.released) ui.touch = null; return true; }   // (a right or shift click, done when pressed)
  t.t += dt;
  if (Math.hypot(p.x - t.x0, p.y - t.y0) > 6) t.moved = true;

  // drag an item to another slot in the bag or chest: it swaps with what's there (or stacks onto it)
  if ((ui.screen === 'bag' || ui.screen === 'chest') && !ui.held) {
    const cells = cellsFor(S);
    const cellAt = (q) => cells.findIndex((c) => inBox(q, { x: c.x, y: c.y, w: c.s, h: c.s }));
    if (t.moved && !ui.drag && p.down) {
      const from = cellAt({ x: t.x0, y: t.y0 });
      if (from >= 0 && cells[from].slots[cells[from].i]) ui.drag = { from };
    }
    if (ui.drag) {
      ui.dragAt = { x: p.x, y: p.y };
      if (p.released) {
        dropDrag(cells, ui.drag.from, cellAt(p));
        ui.drag = null; ui.touch = null; k.sound.play('select');
        return true;
      }
      if (!p.down) ui.drag = null;
      return true;
    }
  }

  // drag the recipe list
  if (ui.screen === 'craft' && t.x0 < 174 && t.moved && p.down) {
    const n = sortedRecipes(S).length;
    ui.scroll = Math.max(0, Math.min(Math.max(0, n - 7), Math.round(t.scroll0 - (p.y - t.y0) / 17.5)));
    ui.cursor = Math.max(ui.scroll, Math.min(ui.scroll + 6, ui.cursor));
  }
  // drag the item grid
  if (ui.screen === 'items' && t.moved && p.down) {
    const rows = Math.ceil(ALL_ITEMS().length / IT_COLS);
    ui.scroll = Math.max(0, Math.min(Math.max(0, rows - IT_ROWS), Math.round(t.scroll0 - (p.y - t.y0) / 19)));
  }
  // drag the guide's text
  if (ui.screen === 'guide' && t.moved && p.down && t.x0 >= GUIDE_TEXT.x - 4) {
    ui.scroll = Math.max(0, Math.min(ui.guideMax || 0, Math.round(t.scroll0 - (p.y - t.y0) / GUIDE_TEXT.step)));
  }
  // hold the Craft button to keep crafting
  if (ui.screen === 'craft' && p.down && inBox({ x: t.x0, y: t.y0 }, CRAFT_BTN) && inBox(p, CRAFT_BTN)) {
    const sel = sortedRecipes(S)[ui.cursor];
    if (sel && (p.pressed || (ui.crafting && ui.repeat <= 0))) tryCraft(S, k, sel, p.pressed);
  }
  if (!p.released) return true;
  ui.touch = null; ui.crafting = false;
  if (t.moved) return true;
  const at = { x: p.x, y: p.y };

  if (inBox(at, CLOSE) || !panelsFor(ui, tabs).some((b) => inBox(at, b))) { closeScreen(S); k.sound.play('select'); return false; }
  if (ui.screen === 'options' && !ui.only && inBox(at, QUIT)) { k.sound.play('select'); closeScreen(S); S.toTitle?.(); return false; }
  for (let i = 0; i < tabs.length; i++) {
    if (inBox(at, { x: tabX(tabs.length, i), y: 42, w: TAB_W(tabs.length), h: 13 }) && tabs[i] !== ui.screen) {
      if (ui.held && tabs[i] !== 'bag' && tabs[i] !== 'chest') closeHeld(S);
      ui.screen = tabs[i]; ui.cursor = 0; ui.scroll = 0;
      k.sound.play('select');
      return true;
    }
  }
  if (ui.screen === 'bag' || ui.screen === 'chest') {
    const cells = cellsFor(S);
    const i = cells.findIndex((c) => inBox(at, { x: c.x, y: c.y, w: c.s, h: c.s }));
    if (i >= 0) { ui.cursor = i; takePut(ui, cells[i]); k.sound.play('select'); }
  } else if (ui.screen === 'craft') {
    const list = sortedRecipes(S);
    for (let r = 0; r < 7; r++) {
      const idx = ui.scroll + r;
      if (idx < list.length && inBox(at, { x: 16, y: CRAFT_ROW(r), w: 156, h: 17 })) {
        if (idx === ui.cursor) tryCraft(S, k, list[idx], true);
        else { ui.cursor = idx; k.sound.play('select'); }
      }
    }
  } else if (ui.screen === 'items') {
    const all = ALL_ITEMS();
    for (let j = 0; j < IT_COLS * IT_ROWS; j++) {
      const idx = ui.scroll * IT_COLS + j, c = IT_CELL(j);
      if (idx < all.length && inBox(at, { x: c.x, y: c.y, w: c.s, h: c.s })) { ui.cursor = idx; giveItem(S, k, all[idx], true); }
    }
  } else if (ui.screen === 'guide') {
    const top = guideTop(ui);
    GUIDE.forEach((g, i) => { if (i - top >= 0 && i - top < GUIDE_ROWS && inBox(at, { x: 12, y: GUIDE_ROW(i - top) - 1, w: 84, h: 12 }) && ui.cursor !== i) { ui.cursor = i; ui.scroll = 0; k.sound.play('select'); } });
  } else if (ui.screen === 'book') {
    if (touchBook(ui, at)) k.sound.play('select');
  } else if (ui.screen === 'options' || ui.screen === 'together' || ui.screen === 'online' || ui.screen === 'trade') {
    const rows = rowsOf(S, ui.screen), n = ui.screen === 'options' ? rows.length : 0, half = OPT_STEP(n) / 2;
    rows.forEach((row, i) => {
      const y = OPT_ROW(i, n) + (ui.screen === 'trade' ? 10 : 0);
      if (at.y >= y - half && at.y < y + half && at.x >= 62 && at.x < 258) {
        if (!row.change) return;
        ui.cursor = i;
        row.change(at.x >= 196 && at.x < 222 ? -1 : 1);   // the ‹ side steps back
        S.optsChanged = true; k.sound.play('select');
      }
    });
  }
  return true;
}

// Finish a drag from cell a to cell b (-1: nowhere, so nothing moves).
export function dropDrag(cells, a, b) {
  if (b < 0 || a === b) return false;
  const A = cells[a], Bc = cells[b], x = A.slots[A.i], y = Bc.slots[Bc.i];
  if (!x) return false;
  if (y && sameKind(x, y) && stackSize(x.id) > 1) {           // same thing: stack it up
    const n = Math.min(x.n, stackSize(x.id) - y.n);
    y.n += n; x.n -= n;
    if (!x.n) A.slots[A.i] = null;
    return true;
  }
  if (!slotAccepts(Bc, x) || !slotAccepts(A, y)) return false;
  A.slots[A.i] = y; Bc.slots[Bc.i] = x;
  return true;
}

function closeHeld(S) {
  const h = S.ui.held;
  if (h) addItem(S.player.inv, h.id, h.n, h.dmg, h.ench);
  S.ui.held = null;
}

function dirPressed(ui, inp, dt) {
  const d = inp.dir();
  const x = Math.abs(d.x) > 0.5 ? Math.sign(d.x) : 0, y = Math.abs(d.y) > 0.5 ? Math.sign(d.y) : 0;
  if (!x && !y) { ui.hold = 0; ui.holdKey = null; return null; }
  const key = `${x},${y}`;
  if (key !== ui.holdKey) { ui.holdKey = key; ui.hold = 0; return [x, y]; }
  ui.hold += dt;
  if (ui.hold > 0.32) { ui.hold -= 0.09; return [x, y]; }
  return null;
}

function sortedRecipes(S) {
  const list = recipeList(S.player.inv, S.stations || new Set());
  const rank = (e) => (e.here && e.have ? 0 : e.here ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b) || a.i - b.i);
}

// The Together tab's rows come from the game (S.togetherRows): { label, value, change?, action? }.
// Online servers' rows likewise (S.onlineRows, online.js).
function rowsOf(S, screen) { return screen === 'together' ? (S.togetherRows?.() || []) : screen === 'online' ? (S.onlineRows?.() || []) : screen === 'trade' ? tradeRows() : optionRows(S); }

// The y of an Options row by the start of its label (for tests and tools).
export function optionY(S, label) {
  const rows = optionRows(S), i = rows.findIndex((r) => r.label.startsWith(label));
  return i < 0 ? null : OPT_ROW(i, rows.length);
}

function optionRows(S) {
  const o = S.opts;
  return [
    // this world's setting (goals.js), not the phone's: not on the main menu, where no world is open
    ...(S.phase === 'title' ? [] : [{ label: 'Goal hints (Goal: …)', value: S.goalHints ? 'On' : 'Off', change: () => { S.goalHints = !S.goalHints; } }]),
    // this world's setting (fire.js; unset: as its recipe says), the host's to change
    ...(S.phase === 'title' || S.isGuest?.() ? [] : [{ label: 'Fire spreads', value: fireSpreads() ? 'On' : 'Off', change: () => { S.fireSpread = !fireSpreads(); } }]),
    { label: 'Shaders', value: o.shaders ? 'On' : 'Off', change: () => { o.shaders = !o.shaders; } },
    { label: 'Textures', value: PACK_NAMES[o.textures] || 'Classic', change: (d) => { const i = Math.max(0, PACKS.indexOf(o.textures)), n = PACKS.length; o.textures = PACKS[(i + (d < 0 ? n - 1 : 1)) % n]; } },
    // the phone's: how much rain, snow, fog and sky the weather draws (the weather itself is the same)
    { label: 'Weather effects', value: { full: 'Full', light: 'Light', off: 'Off' }[o.weatherFx] || 'Full', change: (d) => { const f = ['full', 'light', 'off'], i = Math.max(0, f.indexOf(o.weatherFx)); o.weatherFx = f[(i + (d < 0 ? 2 : 1)) % 3]; } },
    { label: 'Shadows', value: o.shadows ? 'On' : 'Off', change: () => { o.shadows = !o.shadows; } },
    { label: 'View distance', value: VIEW_NAMES[o.view] || 'Normal', change: (d) => { const n = VIEW_NAMES.length; o.view = ((o.view || 0) + (d > 0 ? 1 : n - 1)) % n; } },
    // the land past the view distance, drawn simply (farland.js)
    { label: 'Distant land', value: FAR_NAMES[o.farLand ?? 2] || 'Far', change: (d) => { const n = FAR_NAMES.length; o.farLand = ((o.farLand ?? 2) + (d > 0 ? 1 : n - 1)) % n; } },
    { label: 'Look speed', value: String(o.sens), change: (d) => { o.sens = ((o.sens - 1 + (d < 0 ? 9 : 1)) % 10) + 1; } },
    { label: 'Invert look', value: o.invert ? 'Yes' : 'No', change: () => { o.invert = !o.invert; } },
    { label: 'Auto jump', value: o.autoJump ? 'On' : 'Off', change: () => { o.autoJump = !o.autoJump; } },
    { label: 'Face what you hit', value: o.track ? 'On' : 'Off', change: () => { o.track = !o.track; } },
    // a computer: the 3D view's sharpness (the kit's renderScale; lower is faster on a big screen) in place of
    // Debug info, which F3 turns on and off there (the list is full)
    kk?.desktop ? { label: 'Resolution', value: `${Math.round((o.render || 1) * 100)}%`, change: (d) => { const f = [1, 0.75, 0.5], i = Math.max(0, f.indexOf(o.render || 1)); o.render = f[(i + (d < 0 ? 2 : 1)) % 3]; } }
      : { label: 'Debug info', value: o.debug ? 'On' : 'Off', change: () => { o.debug = !o.debug; } },
    { label: 'Grow while away', value: o.growAway ? 'On' : 'Off', change: () => { o.growAway = !o.growAway; } },
    { label: 'Fast forward', value: S.isGuest?.() ? 'Host only' : S.fast > 1 ? `${S.fast}×` : 'Off', change: (d) => {
      if (S.isGuest?.()) return;
      const f = [1, 4, 16], i = f.indexOf(S.fast || 1);
      S.fast = f[(i + (d < 0 ? 2 : 1)) % 3];
    } },
    // your own mode (each player has theirs: title.js); Creative in someone else's world only if they allow it
    { label: 'Your mode', value: S.creative ? 'Creative' : S.peaceful ? 'Peaceful' : 'Survival', change: (d) => {
      const modes = S.creativeAllowed?.() === false ? ['survival', 'peaceful'] : ['survival', 'peaceful', 'creative'];
      const i = Math.max(0, modes.indexOf(S.creative ? 'creative' : S.peaceful ? 'peaceful' : 'survival'));
      S.setMode(modes[(i + (d < 0 ? modes.length - 1 : 1)) % modes.length]);
    } },
    // the host: whether guests may play Creative here (a world's setting, saved with it; also Edit World)
    ...(!S.isHosting?.() ? [] : [{ label: 'Creative for guests', value: S.guestCreative ? 'Allowed' : 'Off', change: () => { S.guestCreative = !S.guestCreative; } }]),
    ...(S.creative && !S.isGuest?.() ? [
      { label: 'Time', value: clock(S.time), change: (d) => { S.time = ((S.time + d / 24) % 1 + 1) % 1; } },
      { label: 'Day cycle', value: S.timeLock ? 'Stopped' : 'Runs', change: () => { S.timeLock = !S.timeLock; } },
      { label: 'Weather', value: WEATHER_NAMES[S.weather?.kind || 'clear'] || 'Clear skies', change: (d) => cycleWeather(d) },
    ] : []),
  ];
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = '#10141ce8';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function slotBox(ctx, x, y, s, on) {
  ctx.fillStyle = on ? '#ffffff30' : '#ffffff12';
  ctx.fillRect(x, y, s, s);
  if (on) { ctx.strokeStyle = '#ffe28a'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 0.6, y + 0.6, s - 1.2, s - 1.2); }
}

function describe(slot) {
  if (!slot) return '';
  const it = ITEMS[slot.id];
  const bits = [slotName(slot)];
  if (it.food) bits.push(`food +${it.food}`);
  if (it.tool) bits.push(it.tool.kind === 'sword' ? `damage ${it.tool.dmg}` : `tier ${it.tool.tier}`);
  if (it.armor) bits.push(`armor ${it.armor.points}`);
  const d = durability(slot);
  if (d != null) bits.push(`${Math.round(d * 100)}%`);
  return bits.join(' · ');
}

export function drawScreen(ctx, S, icons) {
  const ui = S.ui, tabs = tabsFor(ui, S), tw = TAB_W(tabs.length);
  ctx.fillStyle = '#000000a0';
  ctx.fillRect(-W, -H, W * 3, H * 3);   // the whole screen, even when drawn scaled (k.ui.fitMenu)
  // tabs
  tabs.forEach((t, i) => {
    const on = t === ui.screen, tx = tabX(tabs.length, i);
    ctx.fillStyle = on ? '#2b3550' : '#161b26';
    ctx.fillRect(tx, 42, tw, 13);
    text(ctx, t === 'trade' && ui.trader?.table ? 'Enchant' : TABS[t], tx + tw / 2, 48.5, { size: 7.5, align: 'center', color: on ? '#ffe28a' : '#9aa3b5' });
  });
  ctx.fillStyle = '#3a2228'; ctx.fillRect(CLOSE.x, CLOSE.y + 1, CLOSE.w, CLOSE.h - 2);
  text(ctx, '✕ B', CLOSE.x + CLOSE.w / 2, CLOSE.y + 7.5, { size: 7, align: 'center', color: '#ffb0b0' });
  if (tabs.length > 1) text(ctx, 'L / R', tabX(tabs.length, 0) - 4, 48.5, { size: 6, align: 'right', color: '#6a7388' });

  if (ui.screen === 'book') drawBook(ctx, icons, panel);
  else if (ui.screen === 'guide') {
    const B2 = GUIDE_BOX, G = GUIDE_TEXT;
    panel(ctx, B2.x, B2.y, B2.w, B2.h);
    guideTopics();
    const top = guideTop(ui);
    GUIDE.forEach(([title], i) => {
      const r = i - top;
      if (r < 0 || r >= GUIDE_ROWS) return;
      const on = i === ui.cursor;
      if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(12, GUIDE_ROW(r) - 1, 84, 11); }
      text(ctx, title, 15, GUIDE_ROW(r) + 4.5, { size: 7, color: on ? '#ffe28a' : '#b8c0d0' });
    });
    if (top > 0) text(ctx, '▲', 90, 62, { size: 6, color: '#6a7388' });
    if (top + GUIDE_ROWS < GUIDE.length) text(ctx, '▼', 90, 208, { size: 6, color: '#6a7388' });
    ctx.fillStyle = '#ffffff14'; ctx.fillRect(97, 60, 0.8, B2.h - 6);
    const [title, body] = GUIDE[ui.cursor] || GUIDE[0];
    ctx.font = `normal 7px ${FONT}`;
    if (ui.guideKey !== title + body.length) { ui.guideKey = title + body.length; ui.guideLines = wrapGuide(ctx, body, G.w); }
    const lines = ui.guideLines;
    ui.guideMax = Math.max(0, lines.length - G.lines);
    for (let i = 0; i < G.lines; i++) {
      const l = lines[ui.scroll + i];
      if (l) text(ctx, l, G.x, G.y + 4 + i * G.step, { size: 7, weight: 'normal', color: '#dfe4ee' });
    }
    if (ui.guideMax > 0) {                                      // a scroll bar
      const h = (B2.h - 10) * G.lines / lines.length, y = 62 + (B2.h - 10 - h) * ui.scroll / ui.guideMax;
      ctx.fillStyle = '#ffffff30'; ctx.fillRect(306, y, 2, h);
    }
    text(ctx, ui.guideMax > 0 ? '▲▼ topic · ◀ ▶ or drag: scroll' : '▲▼ or tap: topic', 160, 214, { size: 6, align: 'center', color: '#6a7388' });
  } else if (ui.screen === 'bag' || ui.screen === 'chest') {
    const cells = cellsFor(S);
    panel(ctx, 44, 57, 232, ui.screen === 'chest' ? 157 : 128);
    if (ui.screen === 'chest') { text(ctx, ui.chest.title || 'Chest', 75, 63.5, { size: 7, color: '#9aa3b5' }); text(ctx, 'Bag', 75, 130, { size: 7, color: '#9aa3b5' }); }
    else {
      ctx.fillStyle = '#ffffff10'; ctx.fillRect(82, 121.5, 171, 0.8);
    }
    cells.forEach((c, i) => {
      slotBox(ctx, c.x, c.y, c.s, i === ui.cursor);
      if (c.kind === 'armor' && !c.slots[c.i]) text(ctx, ['Cap', 'Coat', 'Legs', 'Feet'][c.i], c.x + c.s / 2, c.y + c.s / 2, { size: 5, align: 'center', color: '#ffffff40', shadow: false });
      if (ui.drag?.from === i) ctx.globalAlpha = 0.3;
      drawItem(ctx, icons, c.slots[c.i], c.x + (c.s - 15) / 2, c.y + (c.s - 15) / 2, 15);
      ctx.globalAlpha = 1;
    });
    if (ui.drag && ui.dragAt) {                       // the dragged item under the finger
      const it = cells[ui.drag.from].slots[cells[ui.drag.from].i];
      drawItem(ctx, icons, it, ui.dragAt.x - 9, ui.dragAt.y - 9, 18);
    }
    const c = cells[ui.cursor];
    if (ui.held && ui.mouseAt) drawItem(ctx, icons, ui.held, ui.mouseAt.x - 7, ui.mouseAt.y - 7, 15);   // a mouse: it follows the pointer
    else if (ui.held) drawItem(ctx, icons, ui.held, c.x + 8, c.y + 7, 15);
    const info = describe(ui.held || c.slots[c.i]);
    const by = ui.screen === 'chest' ? 219 : 157;
    if (ui.screen === 'bag') {
      text(ctx, info, 160, by - 1, { size: 7.5, align: 'center' });
      text(ctx, kk?.desktop ? 'Click: take / put   Right click: half / one   Shift-click: move or wear' : 'Tap or A: take / put   X: one   SELECT: equip', 160, by + 11, { size: 6.5, align: 'center', color: '#6a7388' });
      const P = S.player;
      text(ctx, `Health ${Math.ceil(P.hp)}/20   Food ${Math.ceil(P.food)}/20   Armor ${armorPoints(P.armor)}`, 160, by + 23, { size: 6.5, align: 'center', color: '#9aa3b5' });
    } else text(ctx, info || (kk?.desktop ? 'Shift-click moves a stack across' : 'SELECT moves a stack across'), 160, 64, { size: 6.5, align: 'center', color: '#9aa3b5' });
  } else if (ui.screen === 'craft') {
    const list = sortedRecipes(S);
    panel(ctx, 14, 57, 160, 128);
    panel(ctx, 178, 57, 128, 128);
    for (let r = 0; r < 7 && ui.scroll + r < list.length; r++) {
      const e = list[ui.scroll + r];
      const y = CRAFT_ROW(r);
      const on = ui.scroll + r === ui.cursor;
      if (on) { ctx.fillStyle = '#ffffff20'; ctx.fillRect(16, y, 156, 17); }
      ctx.globalAlpha = e.here && e.have ? 1 : e.here ? 0.6 : 0.35;
      drawItem(ctx, icons, { id: e.r.out, n: 1, dmg: e.r.dmg || 0 }, 19, y + 1, 15);
      text(ctx, `${slotName({ id: e.r.out, dmg: e.r.dmg || 0 })}${e.r.n > 1 ? ` ×${e.r.n}` : ''}`, 38, y + 8.5, { size: 7.5, color: on ? '#ffe28a' : '#e8ecf2' });
      ctx.globalAlpha = 1;
    }
    if (list.length > 7) {
      const h = 124 * 7 / list.length;
      ctx.fillStyle = '#ffffff30'; ctx.fillRect(170, 59 + (124 - h) * ui.scroll / Math.max(1, list.length - 7), 2, h);
    }
    const sel = list[ui.cursor];
    if (sel) {
      const r = sel.r;
      drawItem(ctx, icons, { id: r.out, n: r.n, dmg: r.dmg || 0 }, 184, 62, 20);
      text(ctx, slotName({ id: r.out, dmg: r.dmg || 0 }), 210, 72, { size: 8, color: '#ffe28a' });
      text(ctx, r.at ? `at a ${STATIONS[r.at]}${sel.here ? '' : ' (none near)'}` : 'by hand', 184, 92, { size: 6.5, color: sel.here ? '#8fd18f' : '#e88a7a' });
      r.ins.forEach(([w, n], i) => {
        const y = 104 + i * 18;
        const have = countItem(S.player.inv, w);
        const id = typeof w === 'number' ? w : ({ log: 8, planks: 12, fuel: 129, meat: 133 })[w];
        drawItem(ctx, icons, { id, n: 1 }, 184, y, 14);
        text(ctx, typeof w === 'number' ? itemName(w) : TAG_NAMES[w] || w, 202, y + 5, { size: 6.5 });
        text(ctx, `${Math.min(have, 999)}/${n}`, 300, y + 11, { size: 6.5, align: 'right', color: have >= n ? '#8fd18f' : '#e88a7a' });
      });
      const can = sel.here && sel.have;
      ctx.fillStyle = can ? '#2f5a36' : '#22262f'; ctx.fillRect(CRAFT_BTN.x, CRAFT_BTN.y, CRAFT_BTN.w, CRAFT_BTN.h);
      text(ctx, can ? 'Craft  (A, hold for more)' : 'Missing parts', CRAFT_BTN.x + CRAFT_BTN.w / 2, CRAFT_BTN.y + 7.5, { size: 6.5, align: 'center', color: can ? '#c8f5c8' : '#6a7388' });
    }
    text(ctx, S.stations?.size ? `Near: ${[...S.stations].map((s) => STATIONS[s]).join(', ')}` : 'Build a Workbench and a Forge for more recipes', 160, 194, { size: 6.5, align: 'center', color: '#6a7388' });
  } else if (ui.screen === 'items') {
    const all = ALL_ITEMS(), rows = Math.ceil(all.length / IT_COLS);
    panel(ctx, 44, 57, 232, 150);
    for (let j = 0; j < IT_COLS * IT_ROWS; j++) {
      const idx = ui.scroll * IT_COLS + j;
      if (idx >= all.length) break;
      const c = IT_CELL(j);
      slotBox(ctx, c.x, c.y, c.s, idx === ui.cursor);
      drawItem(ctx, icons, { id: all[idx], n: 1 }, c.x + 1.5, c.y + 1.5, 15);
    }
    if (rows > IT_ROWS) {
      const h = 112 * IT_ROWS / rows;
      ctx.fillStyle = '#ffffff30'; ctx.fillRect(250, 62 + (112 - h) * ui.scroll / (rows - IT_ROWS), 2, h);
    }
    const sel = all[ui.cursor];
    text(ctx, sel != null ? itemName(sel) : '', 160, 182, { size: 7.5, align: 'center', color: '#ffe28a' });
    text(ctx, 'Tap or A: a stack in your hand   X: to the bag   drag: scroll', 160, 195, { size: 6.5, align: 'center', color: '#6a7388' });
  } else if (ui.screen === 'trade') {
    panel(ctx, 60, 57, 200, 150);
    text(ctx, tradeTitle(), 160, 66, { size: 7.5, align: 'center', color: '#ffe28a' });
    const rows = rowsOf(S, ui.screen);
    rows.forEach((row, i) => {
      const y = OPT_ROW(i) + 10, on = i === ui.cursor;
      if (on) { ctx.fillStyle = '#ffffff20'; ctx.fillRect(62, y - 5.5, 196, 11); }
      ctx.globalAlpha = row.dim ? 0.5 : 1;
      // a row is an offer (give → get, each [id, n, dmg]), or a line of its own (row.text) with an icon
      if (row.text) {
        if (row.icon) drawItem(ctx, icons, { id: row.icon[0], n: 1, dmg: row.icon[1] }, 72, y - 5, 10);
        text(ctx, row.text, row.icon ? 86 : 70, y + 2, { size: 6.5, color: '#e8ecf2' });
      } else {
        const gv = { id: row.give[0], n: row.give[1], dmg: row.give[2] || 0 }, gt = { id: row.get[0], n: row.get[1], dmg: row.get[2] || 0, ...(row.get[3] ? { ench: row.get[3] } : {}) };
        drawItem(ctx, icons, gv, 72, y - 5, 10);
        text(ctx, `${row.give[1]} ${slotName(gv)}`.slice(0, 15), 86, y + 2, { size: 6.5, color: '#e8ecf2' });
        text(ctx, '→', 150, y + 2, { size: 7, align: 'center', color: '#9aa3b5' });
        drawItem(ctx, icons, gt, 158, y - 5, 10);
        text(ctx, `${row.get[1]} ${slotName(gt)}`.slice(0, 15), 172, y + 2, { size: 6.5, color: '#e8ecf2' });
      }
      ctx.globalAlpha = 1;
      text(ctx, row.value, 254, y + 2, { size: 6.5, align: 'right', color: row.dim ? '#7d879a' : on ? '#ffe28a' : '#9fc3ff' });
    });
    text(ctx, S.ui.trader?.table ? `You have ${countItem(S.player.inv, I.coin)} Moorcoins, ${countItem(S.player.inv, I.shard)} Crystal Shards  ·  A or tap` : `You have ${countItem(S.player.inv, I.coin)} Moorcoins  ·  A or tap: trade`, 160, 203, { size: 6.5, align: 'center', color: '#7d879a' });
  } else if (ui.screen === 'together' || ui.screen === 'online') {
    panel(ctx, 60, 57, 200, 150);
    const rows = rowsOf(S, ui.screen);
    rows.forEach((row, i) => {
      const y = OPT_ROW(i);
      const on = i === ui.cursor && row.change;
      if (on) { ctx.fillStyle = '#ffffff20'; ctx.fillRect(62, y - 5.5, 196, 11); }
      text(ctx, row.label, 70, y, { size: 7.5, color: !row.change ? '#9aa3b5' : on ? '#ffe28a' : '#e8ecf2' });
      if (row.value) text(ctx, row.change && !row.action ? `‹ ${row.value} ›` : row.value, 250, y, { size: 7.5, align: 'right', color: row.change ? '#9fc3ff' : '#c8d0dc' });
    });
    const y0 = Math.max(160, OPT_ROW(rows.length - 1) + 12);
    ((ui.screen === 'online' ? S.onlineHelp?.() : S.togetherHelp?.()) || []).forEach((h, i) => { if (y0 + i * 9 < 206) text(ctx, h, 160, y0 + i * 9, { size: 6.5, align: 'center', color: '#7d879a' }); });
  } else if (ui.screen === 'options') {
    if (!ui.only) {
      // the way out: save and go to the main menu (worlds, multiplayer)
      ctx.fillStyle = '#5a2a30'; ctx.fillRect(QUIT.x, QUIT.y, QUIT.w, QUIT.h);
      ctx.fillStyle = '#ff9a8a'; ctx.fillRect(QUIT.x, QUIT.y, QUIT.w, 1); ctx.fillRect(QUIT.x, QUIT.y + QUIT.h - 1, QUIT.w, 1);
      text(ctx, 'Main', QUIT.x + QUIT.w / 2, QUIT.y + 12, { size: 8, align: 'center', color: '#ffe0dc' });
      text(ctx, 'menu', QUIT.x + QUIT.w / 2, QUIT.y + 21, { size: 8, align: 'center', color: '#ffe0dc' });
      text(ctx, 'X · saves', QUIT.x + QUIT.w / 2, QUIT.y + 33, { size: 6, align: 'center', color: '#c89a94' });
    }
    panel(ctx, 60, 57, 200, 150);
    const rows = optionRows(S), n = rows.length;
    rows.forEach((row, i) => {
      const y = OPT_ROW(i, n);
      const on = i === ui.cursor;
      if (on) { ctx.fillStyle = '#ffffff20'; ctx.fillRect(62, y - OPT_STEP(n) / 2 + 0.25, 196, OPT_STEP(n) - 0.5); }
      text(ctx, row.label, 70, y, { size: 7.5, color: on ? '#ffe28a' : '#e8ecf2' });
      text(ctx, row.action ? `${row.value} ›` : `‹ ${row.value} ›`, 250, y, { size: 7.5, align: 'right', color: '#9fc3ff' });
    });
    const help = ['Tap a setting (or A, stick ◀ ▶) to change it · ✕ or B closes', 'Stick: move · drag the pad: look · hold still: mine · tap: use', 'A jump · B mine · X use · Y bag · SELECT craft · L / R item'];
    if (S.creative) text(ctx, 'Creative: double-tap A to fly · A up · SELECT down', 160, 201, { size: 6.5, align: 'center', color: '#7d879a' });
    else if (n > 9) text(ctx, help[0], 160, 201, { size: 6.5, align: 'center', color: '#7d879a' });
    else help.forEach((h, i) => text(ctx, h, 160, 170 + i * 10, { size: 6.5, align: 'center', color: '#7d879a' }));
  }
}

export { TIERS, BLOCKS };
