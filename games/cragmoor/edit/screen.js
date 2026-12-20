// The Change this world screen (screens.js ownScreen 'world'): from the pause menu (the world being played)
// or the main menu's Edit World (a world on the phone). Every part of the world's recipe is a row, made from
// the sections' own schema (recipe.js RECIPE_SCHEMA), so a section added later shows up by itself; each says
// what changing it means: Changes now, New land only, or Fixed (A on a fixed row says why). Groups (how often
// each weather, which creatures) open a page of their own. Review shows the change before it's made (what
// changes now, what only new land follows, what can't change), Apply makes it; History goes back to an earlier
// revision the same way; Chat… says it in words instead (edit/chat.js). By touch (rows, ◀ ▶, buttons, drag to
// scroll, ✕ or a tap outside closes) and controller (▲▼ pick, ◀▶ change, A, B back, X review, Y chat).

import { S, kk, toast } from '../state.js';
import { ownScreen, openScreen, text } from '../screens.js';
import { RECIPE_SCHEMA, SECTIONS, DEFAULT_RECIPE, PRESET_KEYS, movePreset } from '../recipe.js';
import { recipeOf, proposeChange, classOf, whyLocked, labelOf, fieldName, sectionName, valueWords, CLASS_WORDS, changeCount, revisionLine, presetName } from './change.js';
import { revisionRecipe } from './history.js';
import { whyNot, applyTo } from './target.js';
import { openChangeChat, forgetChatTarget } from './chat.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => JSON.parse(JSON.stringify(v));
const PANEL = { x: 8, y: 57, w: 304, h: 150 };
const CLOSE = { x: 284, y: 40, w: 32, h: 17 };
const ROW_H = 12, ROW_Y = 62, ROWS = 9;              // list rows: y 62 .. 170
const BTN_Y = 176, BTN_H = 15;
const VAL = { l: 170, r: 262 };                        // the ◀ value ▶ part of a row
const CLS_COLOR = { live: '#9ee08a', 'new-land': '#ffd08a', locked: '#8a93a6' };
const FOGS = ['', '#e8b98a', '#c8d8f0', '#f2d4e6', '#b0c8a0', '#9aa0b8', '#ffd0a0', '#a0d8d0'];
const inBox = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;

// ---------------------------------------------------------------- the rows, from the schema
function levelsOf(sc) {
  const lo = sc.minimum ?? 0, hi = sc.maximum ?? 3;
  const base = sc.type === 'integer' ? [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 21, 24, 28, 30, 42, 56] : [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
  const l = base.filter((v) => v >= lo && v <= hi);
  if (!l.includes(lo)) l.unshift(lo);
  if (!l.includes(hi)) l.push(hi);
  return l;
}
function kindOf(sc, path) {
  if (!sc) return 'chat';
  if (sc.enum) return 'enum';
  if (sc.type === 'boolean') return 'bool';
  if (sc.type === 'number' || sc.type === 'integer') return 'num';
  if (sc.type === 'string') return sc.pattern ? 'fog' : path === 'world.name' ? 'text' : 'chat';
  if (sc.type === 'object' && sc.properties) return 'group';
  return 'chat';
}
const dig = (o, path) => path.reduce((v, k) => (v == null ? undefined : v[k]), o);
function put(o, path, v) {
  let x = o;
  for (const k of path.slice(0, -1)) { if (!isObj(x[k])) x[k] = {}; x = x[k]; }
  if (v === undefined) delete x[path[path.length - 1]]; else x[path[path.length - 1]] = v;
}
// A row for the part at `path` ([section, field, key?]) with schema sc. dflt: what an absent value means.
function rowFor(path, sc, label, cls, dflt) {
  const kind = kindOf(sc, path.join('.'));
  const opts = kind === 'enum' ? (dflt === undefined && path.length > 2 ? [undefined, ...sc.enum] : sc.enum) : kind === 'bool' ? [false, true] : kind === 'num' ? levelsOf(sc) : kind === 'fog' ? FOGS : null;
  return { path, sc, label, cls, kind, opts, dflt };
}
function mainRows(W) {
  // first, the preset: moving it up or down turns its systems on or off at once (what was built stays)
  const rows = [{ path: ['preset'], label: 'Preset', cls: 'live', kind: 'preset', opts: PRESET_KEYS }];
  for (const sec of SECTIONS) {
    const sc = RECIPE_SCHEMA.properties[sec.key];
    if (sec.key === 'story' || !sc?.properties) { rows.push({ path: [sec.key], label: sectionName(sec.key), cls: classOf(sec.key, null, W), kind: 'locked' }); continue; }
    const locked = [];
    for (const [f, fsc] of Object.entries(sc.properties)) {
      const cls = classOf(sec.key, f, W);
      if (cls === 'locked') { locked.push(f); continue; }
      rows.push(rowFor([sec.key, f], fsc, labelOf(sec.key, f), cls, DEFAULT_RECIPE[sec.key]?.[f]));
    }
    if (locked.length) rows.push({ path: [sec.key, locked[0]], label: locked.length === Object.keys(sc.properties).length ? sectionName(sec.key) : `${sectionName(sec.key)}: ${locked.map((f) => fieldName(sec.key, f).toLowerCase()).slice(0, 2).join(', ')}${locked.length > 2 ? '…' : ''}`, cls: 'locked', kind: 'locked' });
  }
  return rows;
}
function groupRows(row) {
  const sc = row.sc, out = [];
  for (const [k, ksc] of Object.entries(sc.properties)) {
    const weight = ksc.type === 'number' && ksc.minimum === 0 && sc.additionalProperties === false && row.dflt && isObj(row.dflt) && !Object.keys(row.dflt).length;
    out.push(rowFor([...row.path, k], ksc, fieldName(row.path[0], k), row.cls, weight ? 1 : row.dflt?.[k]));
  }
  return out;
}
const valueOf = (ui, row) => { const v = dig(ui.draft, row.path); return v === undefined ? row.dflt : v; };
function shown(ui, row) {
  if (row.kind === 'locked') return 'fixed';
  if (row.kind === 'preset') return presetName(ui.draft.preset);
  if (row.kind === 'group') { const v = dig(ui.draft, row.path); const n = isObj(v) ? Object.keys(v).length : 0; return n ? `${n} changed ›` : 'as designed ›'; }
  if (row.kind === 'fog') return valueOf(ui, row) || 'the land’s own';
  if (row.kind === 'text' && row.path.join('.') === 'world.name' && !valueOf(ui, row)) return ui.t.W.name || 'none';
  const v = valueOf(ui, row);
  return v === undefined && row.kind === 'enum' ? 'as the world' : valueWords(v, row.sc);
}
function step(ui, row, d) {
  if (!row.opts) return false;
  if (row.kind === 'preset') {                         // a preset up or down: its settings, keeping your own
    const i = row.opts.indexOf(ui.draft.preset), n = row.opts[i < 0 ? (d > 0 ? row.opts.length - 1 : 0) : Math.max(0, Math.min(row.opts.length - 1, i + d))];
    if (!n || n === ui.draft.preset) return false;
    ui.draft = movePreset(ui.draft, n);
    return true;
  }
  const v = valueOf(ui, row), o = row.opts;
  let i = o.findIndex((x) => x === v);
  if (i < 0 && typeof v === 'number') i = o.reduce((b, x, j) => (Math.abs(x - v) < Math.abs(o[b] - v) ? j : b), 0);
  const n = o[Math.max(0, Math.min(o.length - 1, (i < 0 ? 0 : i) + d))];
  if (row.kind === 'bool' || row.kind === 'fog' || row.kind === 'enum') { if (i === o.length - 1 && d > 0) { put(ui.draft, row.path, o[0]); return true; } if (i <= 0 && d < 0) { put(ui.draft, row.path, o[o.length - 1]); return true; } }
  if (n === v) return false;
  put(ui.draft, row.path, row.path.length > 2 && n === row.dflt && typeof n === 'number' ? undefined : n);
  return true;
}

// ---------------------------------------------------------------- opening and closing
// Opens the screen for target t (edit/target.js). opts: { proposal, how }: straight to its review (the chat's).
export function openWorldScreen(t, { proposal = null, how = 'screen', onClose = null } = {}) {
  const why = whyNot(t);
  if (why) { toast(why, '#ffd08a'); return false; }
  const base = recipeOf(t.W);
  openScreen(S, 'world', { only: true, t, page: proposal ? 'review' : 'main', cursor: 0, scroll: 0, base, draft: copy(base), p: proposal, how, revs: t.W.edits?.revs?.length || 0, onClose, msg: null, from: 'main' });
  return true;
}
function close(ui) {
  S.ui = null;
  forgetChatTarget();
  ui.onClose?.(ui.t);
}
const fresh = (ui) => { ui.base = recipeOf(ui.t.W); ui.draft = copy(ui.base); ui.revs = ui.t.W.edits?.revs?.length || 0; ui.countKey = null; };
const say = (ui, m) => { ui.msg = { text: m, t: 4 }; };
function review(ui, wanted, how) {
  ui.p = proposeChange(ui.t.W, wanted);
  ui.how = how;
  ui.from = ui.page === 'review' ? ui.from : ui.page;
  Object.assign(ui, { page: 'review', cursor: 0, scroll: 0 });
}
async function apply(ui) {
  const p = ui.p;
  if (!changeCount(p) || ui.busy) return;
  ui.busy = true;
  const n = await applyTo(ui.t, p, ui.how);
  ui.busy = false;
  if (S.ui !== ui) return;
  fresh(ui);
  Object.assign(ui, { page: 'main', cursor: 0, scroll: 0, p: null, sub: null });
  say(ui, n == null ? 'That didn’t work: nothing was changed' : p.newLand.length ? 'Changed. New land follows it as you explore.' : 'Changed.');
}

// ---------------------------------------------------------------- what each page holds
function pageItems(ui) {
  const W = ui.t.W;
  if (ui.page === 'main' || ui.page === 'sub') {
    const rows = ui.page === 'sub' ? groupRows(ui.sub) : mainRows(W);
    const key = JSON.stringify(ui.draft);
    if (ui.countKey !== key) { ui.countKey = key; ui.count = changeCount(proposeChange(W, ui.draft)); }
    const n = ui.count;
    const buttons = ui.page === 'sub' ? [{ label: 'Done', go: () => Object.assign(ui, { page: 'main', cursor: ui.subAt || 0, sub: null }) }]
      : [{ label: 'Chat…', go: () => { if (!openChangeChat(ui.t)) say(ui, 'The chat isn’t on this phone'); } },
        { label: 'History…', go: () => Object.assign(ui, { page: 'history', cursor: 0, scroll: 0 }) },
        { label: n ? `Review (${n})` : 'Review', main: true, off: !n, go: () => n && review(ui, ui.draft, 'screen') }];
    return { rows, buttons };
  }
  if (ui.page === 'history') {
    const revs = W.edits?.revs || [];
    const rows = revs.map((r, i) => ({ kind: 'rev', rev: r, label: `${i ? `Day ${Math.floor(r.at) + 1}` : 'Made'} · ${revisionLine(revs[i - 1], r, W)}`, now: i === revs.length - 1 })).reverse();
    return { rows, buttons: [{ label: 'Back', go: () => Object.assign(ui, { page: 'main', cursor: 0, scroll: 0 }) }] };
  }
  // review: the change, before it's made
  const p = ui.p, lines = [];
  const group = (title, color, es, extra) => { if (!es.length) return; lines.push({ head: title, color }); for (const e of es) lines.push({ t: `${e.label}: ${e.words}${e.note ? ` (${e.note})` : ''}`, color }); if (extra) lines.push({ t: extra, dim: true }); };
  group('Changes now', CLS_COLOR.live, p.now);
  group('Only land not made yet', CLS_COLOR['new-land'], p.newLand, 'Land already made keeps what it has; land made from now on follows these.');
  group('Can’t change', CLS_COLOR.locked, p.refused, null);
  for (const e of p.refused) lines.push({ t: `${e.label}: ${e.why}`, dim: true });
  if (!lines.length) lines.push({ t: 'Nothing would change.', dim: true });
  const back = () => Object.assign(ui, { page: ui.from === 'history' ? 'history' : 'main', cursor: 0, scroll: 0, p: null });
  return { lines, buttons: [{ label: 'Apply', main: true, off: !changeCount(p), go: () => apply(ui) }, { label: 'Back', go: back }] };
}
function buttonBoxes(buttons) {
  const w = 86, gap = 6, x0 = 160 - (buttons.length * w + (buttons.length - 1) * gap) / 2;
  return buttons.map((b, i) => ({ ...b, b: { x: x0 + i * (w + gap), y: BTN_Y + 13, w, h: BTN_H } }));
}
const listLen = (it) => (it.rows ? it.rows.length : it.lines.length);

// ---------------------------------------------------------------- input
function press(ui, it, i, k, d = 0) {
  const W = ui.t.W;
  const row = it.rows?.[i];
  if (!row) return;
  if (row.kind === 'rev') {
    if (row.now) { say(ui, 'That’s how the world is now'); return; }
    const r = revisionRecipe(W, row.rev.n);
    if (r) review(ui, r, 'undo');
    return;
  }
  if (row.kind === 'locked') { say(ui, whyLocked(row.path[0], row.path[1] ?? null, W)); return; }
  if (row.kind === 'group') { Object.assign(ui, { page: 'sub', sub: row, subAt: i, cursor: 0, scroll: 0 }); return; }
  if (row.kind === 'chat') { say(ui, `${row.label}: say it in the chat (Chat…, Y)`); return; }
  if (row.kind === 'text') {
    const ask = kk?.online?.ui?.askName;
    if (!ask) { say(ui, 'Say the new name in the chat (Chat…, Y)'); return; }
    ask({ title: 'World name', value: dig(ui.draft, row.path) || W.name || '', help: 'A new name for this world.', button: 'OK', placeholder: 'World name' })
      .then((v) => { if (v != null && String(v).trim() && S.ui === ui) put(ui.draft, row.path, String(v).trim().slice(0, 32)); }).catch(() => {});
    return;
  }
  if (step(ui, row, d || 1)) k.sound.play('select');
}
function keepInView(ui, n) {
  if (ui.cursor < n) { if (ui.cursor < ui.scroll) ui.scroll = ui.cursor; if (ui.cursor >= ui.scroll + ROWS) ui.scroll = ui.cursor - ROWS + 1; }
}
function update(S2, k, dt) {
  const ui = S2.ui, inp = k.input;
  if (ui.msg && (ui.msg.t -= dt) <= 0) ui.msg = null;
  // changed meanwhile (the chat): start again from how it is now
  if ((ui.t.W.edits?.revs?.length || 0) !== ui.revs && ui.page !== 'review') fresh(ui);
  const it = pageItems(ui), n = it.rows ? it.rows.length : ui.reviewLen || listLen(it), btns = buttonBoxes(it.buttons), total = (it.rows ? n : 0) + btns.length;
  const back = () => { if (ui.page === 'main') { close(ui); return false; } (it.buttons.find((b) => b.label === 'Back' || b.label === 'Done')).go(); return true; };
  // touch
  const p = k.ui.menuPoint(inp.pointer());
  if (p.pressed) ui.touch = { x0: p.x, y0: p.y, scroll0: ui.scroll, moved: false };
  const t = ui.touch;
  if (t) {
    if (Math.hypot(p.x - t.x0, p.y - t.y0) > 6) t.moved = true;
    const maxScroll = Math.max(0, n - ROWS);
    if (t.moved && p.down && inBox({ x: t.x0, y: t.y0 }, PANEL)) ui.scroll = Math.max(0, Math.min(maxScroll, Math.round(t.scroll0 - (p.y - t.y0) / ROW_H)));
    if (p.released) {
      ui.touch = null;
      if (!t.moved) {
        if (inBox(p, CLOSE) || !inBox(p, { x: 0, y: 38, w: 320, h: 187 })) { close(ui); return false; }
        const bi = btns.findIndex((b) => inBox(p, b.b));
        if (bi >= 0) { if (!btns[bi].off) { btns[bi].go(); k.sound.play('select'); } ui.cursor = (it.rows ? n : 0) + bi; return true; }
        if (it.rows && p.y >= ROW_Y - 6 && p.y < ROW_Y - 6 + ROWS * ROW_H && p.x >= PANEL.x && p.x < PANEL.x + PANEL.w) {
          const i = ui.scroll + Math.floor((p.y - ROW_Y + 6) / ROW_H);
          if (i < n) {
            ui.cursor = i;
            const row = it.rows[i];
            if (row.opts && p.x >= VAL.l - 10 && p.x < VAL.l + 10) press(ui, it, i, k, -1);
            else if (row.opts && p.x >= VAL.r - 10 && p.x < VAL.r + 10) press(ui, it, i, k, 1);
            else press(ui, it, i, k);
          }
        }
      }
    }
    if (!p.down && !p.released) ui.touch = null;
  }
  const wheel = inp.wheel?.() || 0;
  if (wheel) ui.scroll = Math.max(0, Math.min(Math.max(0, n - ROWS), ui.scroll + wheel));
  // controller
  if (inp.pressed('b')) { back(); k.sound.play('select'); return !!S2.ui; }
  if (inp.pressed('y') && ui.page === 'main') { it.buttons[0].go(); return true; }
  if (inp.pressed('x') && ui.page === 'main') { const r = it.buttons[2]; if (!r.off) r.go(); else say(ui, 'Nothing changed yet'); return true; }
  const dir = inp.pressed('down') ? 1 : inp.pressed('up') ? -1 : 0;
  if (dir && total) {
    if (it.rows) { ui.cursor = (ui.cursor + dir + total) % total; keepInView(ui, n); } else { ui.scroll = Math.max(0, Math.min(Math.max(0, n - ROWS), ui.scroll + dir)); }
  }
  const lr = inp.pressed('right') ? 1 : inp.pressed('left') ? -1 : 0;
  const onRow = it.rows && ui.cursor < n;
  if (lr) {
    if (onRow && it.rows[ui.cursor].opts) { if (step(ui, it.rows[ui.cursor], lr)) k.sound.play('select'); }
    else { const bi = onRow ? -1 : it.rows ? ui.cursor - n : ui.cursor; ui.cursor = (it.rows ? n : 0) + Math.max(0, Math.min(btns.length - 1, (bi < 0 ? 0 : bi + lr))); }
  }
  if (inp.pressed('a')) {
    if (onRow) press(ui, it, ui.cursor, k);
    else { const b = btns[(it.rows ? ui.cursor - n : ui.cursor)] || btns[0]; if (b && !b.off) { b.go(); k.sound.play('select'); } }
  }
  if (!it.rows && ui.cursor >= btns.length) ui.cursor = 0;
  return !!S2.ui;
}

// ---------------------------------------------------------------- drawing
function wrap(ctx, s, w) {
  ctx.font = 'normal 6.5px ui-rounded, system-ui, sans-serif';
  const out = [];
  let line = '';
  for (const word of String(s).split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > w && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function draw(ctx, S2) {
  const ui = S2.ui, W = ui.t.W, it = pageItems(ui);
  ctx.fillStyle = '#000000a0';
  ctx.fillRect(-320, -225, 960, 675);
  const title = ui.page === 'review' ? (ui.how === 'undo' ? 'Go back to this?' : 'The change') : ui.page === 'history' ? 'Changes so far' : ui.page === 'sub' ? ui.sub.label : 'Change this world';
  text(ctx, title, 12, 48.5, { size: 8.5, color: '#ffe28a' });
  text(ctx, W.name || '', 276, 48.5, { size: 6.5, align: 'right', color: '#9aa3b5' });
  ctx.fillStyle = '#3a2228'; ctx.fillRect(CLOSE.x, CLOSE.y + 1, CLOSE.w, CLOSE.h - 2);
  text(ctx, '✕ B', CLOSE.x + CLOSE.w / 2, CLOSE.y + 7.5, { size: 7, align: 'center', color: '#ffb0b0' });
  ctx.fillStyle = '#10141ce8'; ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 1; ctx.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.w - 1, PANEL.h - 1);
  const btns = buttonBoxes(it.buttons);
  if (it.rows) {
    const n = it.rows.length;
    if (!n) text(ctx, ui.page === 'history' ? 'No changes yet: this world is as it was made.' : 'Nothing here.', 160, 110, { size: 7, align: 'center', weight: 'normal', color: '#9aa3b5' });
    for (let r = 0; r < ROWS; r++) {
      const i = ui.scroll + r, row = it.rows[i];
      if (!row) break;
      const y = ROW_Y + r * ROW_H, on = ui.cursor === i;
      if (on) { ctx.fillStyle = '#2b3550'; ctx.fillRect(PANEL.x + 2, y - 6, PANEL.w - 4, ROW_H - 1); }
      if (row.kind === 'rev') { text(ctx, row.label, 14, y, { size: 6.5, weight: 'normal', color: row.now ? '#ffe28a' : on ? '#ffffff' : '#c8d0e0' }); continue; }
      text(ctx, row.label, 14, y, { size: 6.5, color: on ? '#ffe28a' : row.kind === 'locked' ? '#8a93a6' : '#dfe4ee' });
      const v = shown(ui, row), changed = row.kind !== 'locked' && JSON.stringify(dig(ui.draft, row.path)) !== JSON.stringify(dig(ui.base, row.path));
      if (row.opts) { text(ctx, '◀', VAL.l, y, { size: 6.5, align: 'center', color: '#7d879a' }); text(ctx, '▶', VAL.r, y, { size: 6.5, align: 'center', color: '#7d879a' }); }
      text(ctx, v.length > 18 ? `${v.slice(0, 17)}…` : v, (VAL.l + VAL.r) / 2, y, { size: 6.5, align: 'center', weight: 'normal', color: changed ? '#ffffff' : '#b8c0d0' });
      text(ctx, CLASS_WORDS[row.cls] || '', 306, y, { size: 5.5, align: 'right', weight: 'normal', color: CLS_COLOR[row.cls] || '#8a93a6' });
    }
    if (ui.scroll > 0) text(ctx, '▲', 160, 59.5, { size: 5.5, align: 'center', color: '#6a7388' });
    if (ui.scroll + ROWS < n) text(ctx, '▼', 160, 171.5, { size: 5.5, align: 'center', color: '#6a7388' });
  } else {
    // review: wrapped lines, scrolled
    const flat = [];
    for (const l of it.lines) {
      if (l.head) { flat.push({ t: l.head, head: true, color: l.color }); continue; }
      for (const w of wrap(ctx, l.t, 280)) flat.push({ t: w, dim: l.dim, color: l.color });
    }
    ui.reviewLen = flat.length;
    const top = Math.min(ui.scroll, Math.max(0, flat.length - 13));
    for (let r = 0; r < 13; r++) {
      const l = flat[top + r];
      if (!l) break;
      text(ctx, l.t, l.head ? 14 : 20, 63 + r * 8.8, l.head ? { size: 7, color: l.color } : { size: 6.5, weight: 'normal', color: l.dim ? '#8a93a6' : '#dfe4ee' });
    }
    if (top + 13 < flat.length) text(ctx, '▼ more', 300, 171, { size: 5.5, align: 'right', color: '#6a7388' });
  }
  const n = it.rows ? it.rows.length : 0;
  btns.forEach((b, i) => {
    const on = it.rows ? ui.cursor === n + i : ui.cursor === i;
    ctx.fillStyle = b.off ? '#161b26' : b.main ? (on ? '#3d6a3a' : '#2c4a2a') : on ? '#2b3550' : '#1c2230';
    ctx.fillRect(b.b.x, b.b.y, b.b.w, b.b.h);
    if (on) { ctx.strokeStyle = '#ffe28a'; ctx.strokeRect(b.b.x + 0.5, b.b.y + 0.5, b.b.w - 1, b.b.h - 1); }
    text(ctx, b.label, b.b.x + b.b.w / 2, b.b.y + b.b.h / 2, { size: 7, align: 'center', color: b.off ? '#6a7388' : '#e8ecf2' });
  });
  const hint = ui.msg?.text || (ui.page === 'main' ? '▲▼ pick · ◀▶ change · A why / open · X review · Y chat · B close'
    : ui.page === 'review' ? 'A apply · ▲▼ scroll · B back' : ui.page === 'history' ? 'A go back to one · B back' : '◀▶ change · B done');
  text(ctx, hint, 160, 213, { size: 6, align: 'center', weight: 'normal', color: ui.msg ? '#ffd08a' : '#7d879a' });
}

ownScreen('world', { update, draw });
// (tests) the rows and buttons on the open page, with their boxes
export function worldScreenItems() {
  const ui = S?.ui;
  if (ui?.screen !== 'world') return null;
  const it = pageItems(ui);
  return { page: ui.page, rows: (it.rows || []).map((r, i) => ({ label: r.label, cls: r.cls, kind: r.kind, value: r.kind === 'rev' ? '' : shown(ui, r), y: ROW_Y + (i - ui.scroll) * ROW_H })), lines: it.lines || null, buttons: buttonBoxes(it.buttons).map((b) => ({ label: b.label, off: !!b.off, ...b.b })), close: CLOSE, cursor: ui.cursor, scroll: ui.scroll };
}
