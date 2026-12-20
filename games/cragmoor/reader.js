// Cragmoor: the reader, over the game: a book's pages, the Wayfarer's Journal, a sign or memorial stone,
// what someone says to you, and "Are you sure?" before a story choice. story.js opens it by setting
// S.reader; game.js calls updateReader and drawReader while it's open (like the map).
//
//   { mode: 'book', title, author, pages }          ◀▶, L/R, A or a tap on either half turns the page
//   { mode: 'journal', tab }                         L/R or the tabs: Now, Known, Lore, Choices; ▲▼ scroll
//   { mode: 'sign', title, lines, stone, write }     X writes on a sign you can write on
//   { mode: 'talk', title, sub, lines, options }     A next; on the last line, ▲▼ and A pick an option
//   { mode: 'confirm', title, lines, yes, go }       A or Yes does it, B or Not yet goes back
// B, the ✕ or a tap outside closes any of them.

import { S, kk } from './state.js';
import { text } from './screens.js';
import { readBook, journalNow, journalKnown, journalLore, journalChoices, inkedList, compass, writeSign, storyData, ST } from './story.js';

// Modes other files add (talk/convo.js's 'chat'): { update(r, k), draw(ctx, r, helpers), close?(r) }; and more lines for
// the journal's Now page (talk/clues.js: leads you've heard): () => [text]
export const readerModes = {};
export const readerHooks = { now: [] };

const X0 = 26, Y0 = 44, W = 268, H = 162, X1 = X0 + W, Y1 = Y0 + H;
const INK = '#3a2a14', FADED = '#7a6040', RED = '#8a2a1a', PAPER = '#e8dcbc', EDGE = '#5a4020';
const LORE = 9.5;              // the Lore page's row height
const TABS = [['now', 'Now'], ['known', 'Known'], ['lore', 'Lore'], ['choices', 'Choices']];
const inside = (p, x, y, w, h) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;

// Lines of text that fit `width`, at the font `text` draws (size 7 unless given).
let measure = null;
function wrap(ctx, body, width, size = 7) {
  ctx.font = `bold ${size}px ui-rounded, system-ui, sans-serif`;
  const out = [];
  for (const para of String(body).split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > width && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}

// ---------------------------------------------------------------- input
export function updateReader(k) {
  const r = S.reader, inp = k.input, tap = inp.pointer();
  if (!r) return;
  const close = () => { S.reader = null; readerModes[r.mode]?.close?.(r); };   // a mode's own close: stop its work
  if (inp.pressed('b')) { if (r.mode === 'confirm' && r.back) S.reader = r.back; else close(); return; }
  if (tap.pressed && (!inside(tap, X0, Y0, W, H) || inside(tap, X1 - 18, Y0, 18, 16))) { close(); return; }
  if (readerModes[r.mode]) { readerModes[r.mode].update(r, k); return; }
  const n = r.screens || 1;
  if (r.mode === 'book') {
    const turn = (d) => { const p = Math.max(0, Math.min(n - 1, (r.page || 0) + d)); if (p !== r.page) { r.page = p; k.sound.play('select'); } };
    if (inp.pressed('right') || inp.pressed('r')) turn(1);
    if (inp.pressed('left') || inp.pressed('l')) turn(-1);
    if (inp.pressed('a')) { if ((r.page || 0) >= n - 1) close(); else turn(1); }
    if (tap.pressed) turn(tap.x < 160 ? -1 : 1);
    return;
  }
  if (r.mode === 'journal') {
    const i = TABS.findIndex(([t]) => t === r.tab);
    const go = (t) => { r.tab = t; r.top = 0; r.sel = 0; k.sound.play('select'); };
    if (inp.pressed('r') || inp.pressed('right')) go(TABS[(i + 1) % TABS.length][0]);
    if (inp.pressed('l') || inp.pressed('left')) go(TABS[(i + TABS.length - 1) % TABS.length][0]);
    const lore = r.tab === 'lore' ? journalLore() : null;
    if (inp.pressed('down')) { if (lore) r.sel = Math.min(lore.length - 1, (r.sel || 0) + 1); else r.top = Math.min(Math.max(0, (r.lines || 0) - (r.rows || 0)), (r.top || 0) + 3); }
    if (inp.pressed('up')) { if (lore) r.sel = Math.max(0, (r.sel || 0) - 1); else r.top = Math.max(0, (r.top || 0) - 3); }
    if (lore && inp.pressed('a') && lore[r.sel || 0]?.read) { readBook(lore[r.sel || 0].n); S.reader.back = { mode: 'journal', tab: 'lore', sel: r.sel }; return; }
    if (tap.pressed) {
      TABS.forEach(([t], j) => { if (inside(tap, X0 + 8 + j * 62, Y0 + 6, 60, 13)) go(t); });
      if (lore) lore.forEach((b, j) => { if (b.read && inside(tap, X0 + 10, Y0 + 30 + j * LORE - 5, W - 20, LORE)) { readBook(b.n); S.reader.back = { mode: 'journal', tab: 'lore', sel: j }; } });
      else if (inside(tap, X0, Y0 + 24, W, H - 24)) r.top = (r.top || 0) + 3 > Math.max(0, (r.lines || 0) - (r.rows || 0)) ? 0 : (r.top || 0) + 3;
    }
    return;
  }
  if (r.mode === 'sign') {
    if (r.write && (inp.pressed('x') || (tap.pressed && tap.y > 180))) { const [x, y, z] = r.key.split(',').map(Number); close(); writeSign(x, y, z); return; }
    if (inp.pressed('a') || tap.pressed) close();
    return;
  }
  if (r.mode === 'talk') {
    const last = (r.i || 0) >= r.lines.length - 1, opts = last && r.options?.length ? r.options : null;
    if (opts) {
      if (inp.pressed('down')) r.sel = Math.min(opts.length, (r.sel || 0) + 1);
      if (inp.pressed('up')) r.sel = Math.max(0, (r.sel || 0) - 1);
      const pick = (j) => { if (j >= opts.length) { close(); return; } const o = opts[j]; if (o.off) { r.why = o.why; return; } o.go(); };
      if (inp.pressed('a')) { pick(r.sel || 0); return; }
      if (tap.pressed) opts.concat([{}]).forEach((o, j) => { if (inside(tap, X0 + 24, optY(j, opts.length + 1, r), W - 48, 14)) pick(j); });
      return;
    }
    if (inp.pressed('a') || tap.pressed) { if (last) close(); else { r.i++; k.sound.play('select'); } }
    return;
  }
  if (r.mode === 'confirm') {
    if (inp.pressed('a') || (tap.pressed && inside(tap, X0 + 20, Y1 - 52, 110, 18))) { r.go(); return; }
    if (tap.pressed && inside(tap, X1 - 130, Y1 - 52, 110, 18)) S.reader = r.back || null;
  }
}
// Options sit just under the text (r.optTop, set when drawn), never lower than the bottom of the page.
const optY = (j, n, r) => (r?.optTop ?? Y1 - 14 - n * 16) + j * 16;

// ---------------------------------------------------------------- drawing
function paper(ctx, x = X0, y = Y0, w = W, h = H, fill = PAPER) {
  ctx.fillStyle = '#000000a0'; ctx.fillRect(-320, -225, 960, 675);
  ctx.fillStyle = EDGE; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#00000014'; for (let i = 0; i < h; i += 4) ctx.fillRect(x, y + i, w, 1);   // the grain of the paper
}
function closeBox(ctx) { text(ctx, '✕', X1 - 9, Y0 + 9, { size: 9, align: 'center', color: INK, shadow: false }); }
const ink = (ctx, s, x, y, o = {}) => text(ctx, s, x, y, { size: 7, color: INK, shadow: false, ...o });

export function drawReader(ctx) {
  const r = S.reader;
  if (!r) return;
  measure = ctx;
  if (r.mode === 'book') drawBook(ctx, r);
  else if (r.mode === 'journal') drawJournal(ctx, r);
  else if (r.mode === 'sign') drawSign(ctx, r);
  else if (r.mode === 'talk') drawTalk(ctx, r);
  else if (r.mode === 'confirm') drawConfirm(ctx, r);
  else if (readerModes[r.mode]) readerModes[r.mode].draw(ctx, r, { paper, closeBox, ink, wrap, box: { X0, Y0, W, H }, INK, FADED, RED });
}

// A book: its pages broken into screens that fit (a long page runs onto the next screen).
const ROWS = 13, LH = 9.2;
function drawBook(ctx, r) {
  if (!r.split) {
    r.split = [];
    r.pages.forEach((pg, i) => {
      const lines = wrap(ctx, pg, W - 36);
      const first = i === 0 ? ROWS - 3 : ROWS;
      for (let at = 0, k = 0; at < lines.length; k++) { const n = k === 0 ? first : ROWS; r.split.push({ lines: lines.slice(at, at + n), head: i === 0 && k === 0 }); at += n; }
    });
    r.screens = r.split.length;
  }
  paper(ctx);
  closeBox(ctx);
  const s = r.split[Math.min(r.page || 0, r.split.length - 1)];
  let y = Y0 + 14;
  if (s.head) {
    for (const l of wrap(ctx, r.title, W - 50, 8.5).slice(0, 2)) { ink(ctx, l, 160, y, { size: 8.5, align: 'center', color: RED }); y += 10; }
    if (r.author) ink(ctx, r.author, 160, y, { size: 6.5, align: 'center', color: FADED, weight: 'normal' });
    ctx.fillStyle = FADED; ctx.fillRect(120, y + 6, 80, 0.6);
    y += 14;
  } else y += 2;
  for (const l of s.lines) { ink(ctx, l, X0 + 18, y); y += LH; }
  const n = r.split.length, p = (r.page || 0) + 1;
  ink(ctx, `${p > 1 ? '◀' : ' '}   ${p} / ${n}   ${p < n ? '▶' : ' '}`, 160, Y1 - 8, { size: 7, align: 'center', color: FADED });
  if (p === 1 && n > 1) ink(ctx, 'tap or ◀▶ to turn', X1 - 8, Y1 - 8, { size: 5.5, align: 'right', color: FADED, weight: 'normal' });
}

function drawJournal(ctx, r) {
  paper(ctx, X0, Y0, W, H, '#efe4c6');
  closeBox(ctx);
  TABS.forEach(([t, name], j) => {
    const on = r.tab === t, x = X0 + 8 + j * 62;
    ctx.fillStyle = on ? '#d8c49a' : '#e8dcbc'; ctx.fillRect(x, Y0 + 6, 58, 13);
    if (on) { ctx.fillStyle = RED; ctx.fillRect(x, Y0 + 18, 58, 1); }
    ink(ctx, name, x + 29, Y0 + 12.5, { size: 7, align: 'center', color: on ? RED : FADED });
  });
  const top = Y0 + 32, rows = 14;
  if (r.tab === 'lore') {
    const lore = journalLore();
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
    if (!lore.length) ink(ctx, 'No chronicle to piece together yet.', 160, top + 40, { align: 'center', color: FADED });
    lore.forEach((b, j) => {
      const y = Y0 + 30 + j * LORE, sel = (r.sel || 0) === j;
      if (sel) { ctx.fillStyle = '#d8c49a'; ctx.fillRect(X0 + 8, y - 4.75, W - 16, LORE); }
      ink(ctx, `${roman[j] || j + 1}.`, X0 + 14, y, { color: FADED });
      ink(ctx, b.read ? b.title : '· · ·  a gap: a book I haven’t found  · · ·', X0 + 34, y, { color: b.read ? INK : '#a89070', weight: b.read ? 'bold' : 'normal' });
    });
    ink(ctx, 'The history, in order. A: read again · L/R: pages', 160, Y1 - 7, { size: 6, align: 'center', color: FADED, weight: 'normal' });
    return;
  }
  let lines = [];
  const W2 = W - 32;
  if (r.tab === 'now') {
    const now = journalNow(), data = storyData();
    if (data && !ST().off && now.chapter != null) lines.push({ t: `${data.chapters[now.chapter].label || `Chapter ${now.chapter}`}: ${now.title}`, c: RED });
    else lines.push({ t: now.title, c: RED });
    for (const p of now.lines) for (const l of wrap(ctx, p, W2)) lines.push({ t: l });
    const marks = inkedList().filter((m) => m.d > 30).sort((a, b) => a.d - b.d).slice(0, 4);
    if (marks.length) {
      lines.push({ t: '' }, { t: 'Inked on my map:', c: FADED });
      for (const m of marks) lines.push({ t: `  ${m.n}: ${Math.round(m.d)} blocks ${compass(m.x - S.player.x, m.z - S.player.z)}`, c: FADED });
    }
    const more = readerHooks.now.flatMap((f) => f() || []);
    if (more.length) { lines.push({ t: '' }); for (const p of more) for (const l of wrap(ctx, p.t ?? p, W2)) lines.push({ t: l, c: p.c === 'faded' ? FADED : p.c === 'red' ? RED : INK }); }
  } else if (r.tab === 'known') {
    const known = journalKnown();
    if (!known.length) lines.push({ t: 'Nothing yet. I should keep my eyes open.', c: FADED });
    for (const k of known) { for (const l of wrap(ctx, '• ' + k, W2)) lines.push({ t: l }); lines.push({ t: '' }); }
  } else {
    const ch = journalChoices();
    if (!ch.length) lines.push({ t: 'No choices to make yet.', c: FADED });
    for (const c of ch) { lines.push({ t: c.title, c: RED }); for (const l of wrap(ctx, c.text, W2)) lines.push({ t: l, c: c.made ? INK : FADED }); lines.push({ t: '' }); }
  }
  r.lines = lines.length; r.rows = rows;
  const from = Math.min(r.top || 0, Math.max(0, lines.length - rows));
  lines.slice(from, from + rows).forEach((l, j) => ink(ctx, l.t, X0 + 16, top + j * 9.2, { color: l.c || INK }));
  if (lines.length > rows) ink(ctx, `▲▼ ${from + 1}–${Math.min(lines.length, from + rows)} of ${lines.length}`, 160, Y1 - 7, { size: 6, align: 'center', color: FADED, weight: 'normal' });
}

function drawSign(ctx, r) {
  const x = 50, y = 64, w = 220, h = 112;
  ctx.fillStyle = '#000000a0'; ctx.fillRect(-320, -225, 960, 675);
  ctx.fillStyle = r.stone ? '#3a3d44' : '#4a2e14'; ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = r.stone ? '#8a8e96' : '#b4834a'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = r.stone ? '#00000018' : '#5a381830'; for (let i = 0; i < h; i += r.stone ? 7 : 5) ctx.fillRect(x, y + i, w, 1);
  const col = r.stone ? '#24262c' : '#2a1808';
  text(ctx, r.title, 160, y + 11, { size: 6.5, align: 'center', color: r.stone ? '#d8dce4' : '#f0d8a8', shadow: false });
  const lines = r.lines.flatMap((l) => (l ? wrap(ctx, l, w - 24, 8) : ['']));
  const y0 = y + h / 2 - (lines.length - 1) * 5.5 + 4;
  lines.forEach((l, j) => text(ctx, l, 160, y0 + j * 11, { size: 8, align: 'center', color: col, shadow: false }));
  text(ctx, r.write ? 'X: write on it · B: done' : 'A or B: done', 160, y + h + 14, { size: 6.5, align: 'center', color: '#c8d0dc' });
  r.screens = 1;
}

function drawTalk(ctx, r) {
  paper(ctx);
  closeBox(ctx);
  ink(ctx, r.title, X0 + 14, Y0 + 13, { size: 9, color: RED });
  if (r.sub) { ctx.font = 'bold 9px ui-rounded, system-ui, sans-serif'; ink(ctx, r.sub, X0 + 20 + ctx.measureText(r.title).width, Y0 + 14, { size: 6.5, color: FADED, weight: 'normal' }); }
  const i = Math.min(r.i || 0, r.lines.length - 1), last = i >= r.lines.length - 1;
  const opts = last && r.options?.length ? r.options : null;
  const lines = wrap(ctx, r.lines[i] || '', W - 36, 7.5);
  const shown = lines.slice(0, opts ? 8 : 14);
  shown.forEach((l, j) => ink(ctx, l, X0 + 18, Y0 + 32 + j * 9.8, { size: 7.5 }));
  if (opts) {
    const all = [...opts, { label: 'Not yet' }];
    r.optTop = Math.round(Math.min(Y0 + 32 + shown.length * 9.8 + 8, Y1 - 14 - all.length * 16));
    all.forEach((o, j) => {
      const y = optY(j, all.length, r), sel = (r.sel || 0) === j;
      ctx.fillStyle = sel ? '#c8a86a' : '#d8c49a'; ctx.fillRect(X0 + 24, y, W - 48, 14);
      ink(ctx, o.label, 160, y + 7, { align: 'center', color: o.off ? '#a89070' : INK });
    });
    if (r.why) ink(ctx, r.why, 160, Y1 - 6, { size: 6, align: 'center', color: RED, weight: 'normal' });
  } else ink(ctx, `${r.lines.length > 1 ? `${i + 1} / ${r.lines.length}   ` : ''}${last ? 'A: done' : 'A: go on'}`, X1 - 12, Y1 - 8, { size: 6.5, align: 'right', color: FADED });
}

function drawConfirm(ctx, r) {
  paper(ctx, X0, Y0 + 20, W, H - 40);
  ink(ctx, r.title, 160, Y0 + 36, { size: 10, align: 'center', color: RED });
  let y = Y0 + 56;
  for (const p of r.lines) for (const l of wrap(ctx, p, W - 40)) { ink(ctx, l, 160, y, { align: 'center' }); y += 10; }
  ctx.fillStyle = '#c8a86a'; ctx.fillRect(X0 + 20, Y1 - 52, 110, 18);
  ctx.fillStyle = '#d8c49a'; ctx.fillRect(X1 - 130, Y1 - 52, 110, 18);
  const yes = wrap(ctx, r.yes || 'Yes', 104, 6.5);
  yes.slice(0, 2).forEach((l, j) => ink(ctx, l, X0 + 75, Y1 - 43 - (yes.length > 1 ? 4 : 0) + j * 8, { size: 6.5, align: 'center' }));
  ink(ctx, 'Not yet', X1 - 75, Y1 - 43, { size: 7, align: 'center' });
  ink(ctx, 'A: yes · B: not yet', 160, Y1 - 27, { size: 6, align: 'center', color: FADED, weight: 'normal' });
}

void kk; void measure;
