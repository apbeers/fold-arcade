// Villagers' talk: a conversation. Using a villager opens it (over the game, in the reader: S.reader mode
// 'chat'): their words at the top, then 2-3 things you might say and "Say something else…" (only then a
// keyboard). The game's own suggestions show at once; when the on-phone model is there it writes the
// villager's reply (shown as it's written) and new suggestions made for this moment, from the villager's
// fact sheet; whatever it asks to do is checked first (actions.js). No model: the game's own replies.
// Story characters, the burned village's survivor, curators and sellers keep their own talk.
//
//   Touch: tap a line. Controller: ▲▼ and A, B closes. Keyboard: 1-4, Enter for "Say something else…", Esc.

import { S, kk, toast } from '../state.js';
import { ITEMS } from '../defs.js';
import { removeItem } from '../inventory.js';
import { readerModes } from '../reader.js';
import { sheetOf } from './sheet.js';
import { gameReply, gameSuggestions, intentOf } from './reply.js';
import { modelReply, modelReady } from './model.js';
import { runAction } from './actions.js';
import { noteBond, bondOf } from './bonds.js';
import { personOf, giftTaste, giftName } from './people.js';
import { noteEvent } from './events.js';
import { settings, kit } from './store.js';
import { speak, hush } from './voice.js';
import { bark } from './barks.js';
import { farewell } from './lines.js';

const NOT_CHAT = ['story', 'survivor', 'curator', 'traveller'];
export const canChat = (m) => !!m && m.type === 'villager' && !m.table && !NOT_CHAT.includes(m.prof) && settings().chattiness !== -1;
export const stats = { opened: 0, model: 0, game: 0, aborted: 0 };
const OTHER = 'Say something else…';
let ctl = null;           // the model's request now (an AbortController), if any

export function openChat(m, k) {
  if (!canChat(m) || S.reader || S.ui) return false;
  m.yaw = Math.atan2(S.player.x - m.x, S.player.z - m.z);
  m.trading = 30;
  noteBond(m, 'talk');
  const sh = sheetOf(m);
  const first = gameReply(m, sh, { first: true });
  S.reader = { mode: 'chat', m, turns: [], say: first.say, sug: gameSuggestions(m, sh), sel: 0, busy: false, by: 'game', n: 0 };
  stats.opened++;
  k?.sound?.play('select');
  speak(first.say, m);
  // the model's own greeting and suggestions, if it's there
  if (modelReady()) ask(S.reader, { text: '', first: true }, sh);
  return true;
}
// The player says something: a suggestion ({ label, intent }) or their own words ({ text })
export function say(r, s) {
  const m = r.m;
  if (!m) return;
  if (s.intent === 'bye') { close(r); bark(m, farewell(personOf(m))); return; }
  if (s.intent === 'gift') { gift(r); return; }
  if (s.intent === 'trade') { cancel(); runAction(m, { type: 'trade' }, sheetOf(m)); return; }
  const text = s.text ?? s.label;
  r.turns.push({ me: true, text });
  const sh = sheetOf(m, text);
  ask(r, { text, intent: s.intent || intentOf(text) }, sh);
}
// One turn: the game's reply at once (or a thinking pause while the model writes), then the model's
function ask(r, said, sh) {
  const m = r.m;
  cancel();
  const mine = gameReply(m, sh, said);
  r.sug = gameSuggestions(m, sh, said.intent);
  r.n++;
  if (!modelReady() || mine.final) { finish(r, mine, sh, 'game'); return; }      // (final: a menu of the game's own, towns/deals.js)
  r.busy = true; r.by = 'model';
  if (!said.first) r.say = '';
  const c = ctl = new AbortController(), turn = r.n;
  modelReply(sh, r.turns, said.first ? '' : said.text, { signal: c.signal, onWords: (w) => { if (S.reader === r && r.n === turn && w) r.say = w; } })
    .then((got) => {
      if (ctl === c) ctl = null;
      if (S.reader !== r || r.n !== turn) return;
      if (!got) { finish(r, said.first ? { ...mine, say: r.say || mine.say } : mine, sh, 'game'); return; }
      // the model's words; its suggestions (else the game's); its actions, each checked by the game. A
      // where-answer and a lead's mark the game makes itself either way.
      const actions = [...got.actions, ...mine.actions.filter((a) => a.type === 'mark' && !got.actions.some((b) => b.type === 'mark'))];
      finish(r, { say: got.say, suggestions: got.suggestions, actions }, sh, 'model');
    });
}
function finish(r, rep, sh, by) {
  const m = r.m;
  r.busy = false; r.by = by;
  r.say = rep.say;
  stats[by]++;
  const notes = [];
  for (const a of rep.actions || []) {
    if (a.type === 'trade') { r.after = a; continue; }       // trade last: it opens the trade screen
    const n = runAction(m, a, sh);
    if (n) notes.push(n);
  }
  r.note = notes.join(' ');
  if (rep.suggestions?.length >= 2) r.sug = rep.suggestions.map((label) => ({ label, intent: intentOf(label) }));
  r.turns.push({ me: false, text: rep.say });
  if (r.turns.length > 12) r.turns.splice(0, r.turns.length - 12);
  for (const l of sh.leads || []) if (rep.say && l.heard) l.heard(m);
  speak(rep.say, m);
  if (r.after) { const a = r.after; r.after = null; runAction(m, a, sh); }
}
// Giving what's in your hand: they love it, like it, or don't
function gift(r) {
  const m = r.m, P = S.player, slot = P.inv[P.hand];
  if (!slot || !ITEMS[slot.id]) return;
  const p = personOf(m), taste = giftTaste(p, slot.id), name = ITEMS[slot.id].name;
  removeItem(P.inv, slot.id, 1);
  const key = p.likes.find((k) => giftName(k) === name);
  noteBond(m, 'gift', taste, key ? { gave: key } : null);
  noteEvent('gift', { x: m.x, z: m.z, a: `${name} to ${m.name}` });
  r.turns.push({ me: true, text: `Here, have this ${name}.` });
  const sh = sheetOf(m);
  const line = taste >= 2 ? `${name}! Oh, you shouldn't have. You really shouldn't. My favourite!` : taste < 0 ? `Oh. ${name}. …Thank you. I suppose.` : `That's kind of you. Thank you.`;
  finish(r, { say: line, suggestions: [], actions: [] }, sh, 'game');
  r.sug = gameSuggestions(m, sh, 'gift');
  kit()?.sound?.play(taste >= 2 ? 'coin' : 'select');
}
function cancel() { if (ctl) { ctl.abort(); ctl = null; stats.aborted++; } }
export function close(r) { cancel(); hush(); if (S.reader === r) S.reader = null; if (r?.m) r.m.trading = 2; }
// The rows: suggestions, then Trade (always there: the trade screen, tasks and handing them in, as before
// talking), then "Say something else…"
const TRADE = { label: 'Trade', intent: 'trade' };
const rowsOf = (r) => [...r.sug.filter((s) => s.intent !== 'trade').slice(0, 3), TRADE, { label: OTHER, intent: 'other' }];
function pickRow(r, i, k) {
  const row = rowsOf(r)[i];
  if (!row) return;
  k?.sound?.play('select');
  if (row.intent === 'other') { typeLine(r); return; }
  say(r, row);
}
async function typeLine(r) {
  const ui = kk?.online?.ui;
  if (!ui?.askText) { toast('Typing isn\'t available here'); return; }
  r.typing = true;
  const got = await ui.askText({ title: `Say to ${r.m.name || 'them'}`, value: '', help: 'Ask about the news, a place, someone in town, anything.', button: 'Say', placeholder: 'Where can I find iron?', maxLength: 160,
    examples: ['Where can I find iron?', 'What happened here?', 'Who is your best friend?'] }).catch(() => null);
  r.typing = false;
  const text = (got?.text || '').replace(/\s+/g, ' ').trim();
  if (S.reader === r && text) say(r, { text: text.slice(0, 160) });
}

// ---------------------------------------------------------------- the reader's 'chat' mode
const PAD = 14;
function layout(r, box) {
  const rows = rowsOf(r).length, rowH = 14, top = box.Y0 + box.H - 8 - rows * rowH;
  return { rows, rowH, top, x: box.X0 + PAD, w: box.W - PAD * 2 };
}
readerModes.chat = {
  close: (r) => close(r),
  update(r, k) {
    if (!r.m || r.m.hp <= 0 || Math.hypot(r.m.x - S.player.x, r.m.z - S.player.z) > 8) { close(r); return; }
    r.m.trading = Math.max(r.m.trading || 0, 5);
    if (r.typing) return;
    const inp = k.input, n = rowsOf(r).length;
    if (inp.pressed('down')) { r.sel = (r.sel + 1) % n; k.sound.play('select'); }
    if (inp.pressed('up')) { r.sel = (r.sel + n - 1) % n; k.sound.play('select'); }
    if (inp.pressed('a')) { pickRow(r, r.sel, k); return; }
    for (let i = 0; i < n; i++) if (inp.keyPressed?.(`Digit${i + 1}`)) { pickRow(r, i, k); return; }
    if (inp.keyPressed?.('Enter')) { pickRow(r, n - 1, k); return; }
    const tap = inp.pointer();
    if (tap.pressed && r.lay) {
      const { top, rowH, x, w } = r.lay;
      const i = Math.floor((tap.y - top) / rowH);
      if (tap.x >= x && tap.x <= x + w && i >= 0 && i < n) { r.sel = i; pickRow(r, i, k); }
    }
  },
  draw(ctx, r, h) {
    const { box } = h;
    h.paper(ctx);
    h.closeBox(ctx);
    const m = r.m, b = bondOf(m), p = personOf(m);
    const L = r.lay = layout(r, box);
    h.ink(ctx, `${m.name || 'Villager'}`, box.X0 + PAD, box.Y0 + 11, { size: 8.5, color: h.RED });
    h.ink(ctx, `${p.job}${b.met >= 0 ? ` · ${b.f >= 5 ? 'a dear friend' : b.f >= 3 ? 'a friend' : b.f <= -3 ? 'wary of you' : 'met before'}` : ''}`, box.X0 + PAD + 4 + ctx.measureText(m.name || 'Villager').width * 1.1, box.Y0 + 11, { size: 6.5, color: h.FADED, weight: 'normal' });
    let y = box.Y0 + 25;
    const lastMine = [...r.turns].reverse().find((t) => t.me);
    if (lastMine) { for (const l of h.wrap(ctx, `You: ${lastMine.text}`, L.w, 6.5).slice(0, 1)) { h.ink(ctx, l, L.x, y, { size: 6.5, color: h.FADED, weight: 'normal' }); y += 9; } }
    const words = r.busy && !r.say ? `…${'.'.repeat(Math.floor(Date.now() / 400) % 3)}` : `“${r.say}”`;
    const lines = h.wrap(ctx, words, L.w, 7.5);
    const room = Math.max(2, Math.floor((L.top - 6 - y) / 9.5) - (r.note ? 1 : 0));
    for (const l of lines.slice(0, room)) { h.ink(ctx, l, L.x, y, { size: 7.5 }); y += 9.5; }
    if (r.note) h.ink(ctx, h.wrap(ctx, r.note, L.w, 6)[0], L.x, y, { size: 6, color: '#2a6a7a', weight: 'normal' });
    rowsOf(r).forEach((row, i) => {
      const ry = L.top + i * L.rowH, on = i === r.sel;
      ctx.fillStyle = on ? '#d8c49a' : '#efe4c6'; ctx.fillRect(L.x - 4, ry, L.w + 8, L.rowH - 2);
      if (on) { ctx.fillStyle = h.RED; ctx.fillRect(L.x - 4, ry, 2, L.rowH - 2); }
      const label = row.label.length > 46 ? `${row.label.slice(0, 45)}…` : row.label;
      h.ink(ctx, `${kk?.desktop ? `${i + 1}  ` : ''}${label}`, L.x + 2, ry + 6.5, { size: 7, color: row.intent === 'other' ? h.FADED : h.INK, weight: row.intent === 'other' ? 'normal' : 'bold' });
    });
    if (r.busy) h.ink(ctx, 'thinking…', box.X0 + box.W - PAD, box.Y0 + 25, { size: 5.5, align: 'right', color: h.FADED, weight: 'normal' });
  },
};
export const convoDebug = { say, pickRow, rowsOf, close, get ctl() { return ctl; } };
