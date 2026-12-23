// Ask: a question about the game, answered on the device from the game's own guide. This file is what every start loads:
// the "?" button (corner.js), its key on a computer, and the little pictures (marks). The chat itself (ask-chat.js) loads
// only when a player opens it.
//
// A game turns it on with
//   ask: {
//     guide: [[title, text], ...],       // plain text; paragraphs split by \n
//     things: [{ id, name, also, exact }], plain: [...],       // names that get a picture beside them (ask-guide.js)
//     picture(ctx, id, x, y, size) {},   // draws one
//     same: { b: 'zr' },               // on a computer another button's key does what the guide says of B
//     means: { wheat: 'grain' },       // players' words, and the guide's for the same: what makes it find the right part
//     numbers: new URL('./guide.vec', import.meta.url).href,       // what the guide means (node tools/ask.mjs guides makes it)
//     computer: ['Keyboard and mouse'],  // topics only for a computer: left out of a phone's answers
//     tips: ['How do I …?'],             // questions to start with
//     shown(k) {},                       // false while a screen of the game's own is up: no "?" button then
//   }
// and has, for its own guide too:
//   k.ask.mark(text)                 the text in pieces: strings, { thing, text } and { sign, as }: a button of the controller,
//                                    or on a computer the key that does the same
//   k.ask.signWidth(ctx, piece, size), k.ask.sign(ctx, piece, x, y, size)     a button or key, drawn (y: its middle)
//   k.ask.open()

import { marker } from './ask-guide.js';
import { keyName } from './input.js';

const KEY = 'Slash';
const FONT = 'ui-rounded, system-ui, sans-serif';

export function createAsk(sh, { k, corner, input }) {
  const { game } = sh, o = game.ask;
  if (!o) return null;
  let cut = null, chat = null, loading = null, colors = null;

  // ---------------------------------------------------------------- the little pictures
  // On a computer nobody has a B: the key that does it
  function signOf(piece) {
    if (piece.key) return { sign: piece.text, as: 'key' };
    const b = piece.button;
    if (!k.desktop) return { sign: piece.text, as: b.length === 1 ? b : 'sys' };
    if (b === 'start') return { sign: 'P', as: 'key' };
    const code = input.keysOf(b === 'lr' ? 'l' : o.same?.[b] || b)[0];
    return { sign: /^Wheel/.test(code) ? 'Wheel' : keyName(code) || piece.text, as: 'key' };
  }
  const mark = (text) => (cut ||= marker(o))(text).map((p) => (p.button || p.key ? signOf(p) : p));
  function look(as) {
    if (!colors) {
      const css = getComputedStyle(sh.padEl), v = (n) => css.getPropertyValue(n).trim();       // (as the theme has the controller)
      colors = { key: [v('--fa-on-veil'), v('--fa-veil')], sys: [v('--fa-pad-sys'), v('--fa-pad-sys-ink')], line: v('--fa-pad-sys-line') };
      for (const b of 'abxy') colors[b] = [v(`--fa-btn-${b}`), v(`--fa-btn-${b}-ink`)];
    }
    return colors[as];
  }
  const signFont = (size) => `bold ${size * 0.86}px ${FONT}`;
  function signWidth(ctx, p, size) {
    if (p.as.length === 1) return size * 1.35;
    const was = ctx.font;
    ctx.font = signFont(size);
    const w = Math.max(size * 1.35, ctx.measureText(p.sign).width + size * 0.8);
    ctx.font = was;
    return w;
  }
  function sign(ctx, p, x, y, size) {
    const w = signWidth(ctx, p, size), hh = size * 1.35, [back, ink] = look(p.as);
    ctx.save();
    ctx.fillStyle = back; ctx.strokeStyle = colors.line; ctx.lineWidth = size * 0.08;
    ctx.beginPath(); ctx.roundRect(x, y - hh / 2, w, hh, p.as === 'key' ? size * 0.28 : hh / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.font = signFont(size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.sign, x + w / 2, y + size * 0.04);
    ctx.restore();
  }

  // ---------------------------------------------------------------- opening it
  async function open() {
    if (sh.blocked || sh.crashed || A.isOpen || loading) return;
    loading = import('./ask-chat.js');
    try {
      const { createAskChat } = await loading;
      chat ||= createAskChat({ title: game.title, ask: o, mark, look, k, place: (el) => sh.placeOverGame(el, { grow: true }), cover: () => sh.L?.cover, theme: game.menuTheme, onClose: () => sh.release() });
      if (sh.blocked || sh.crashed) return;
      sh.hold(chat.step);
      chat.show();
    } catch (e) { console.warn('Ask did not open', e); k.notice('Ask couldn’t open. Try again when you’re online.', { tone: 'warn' }); } finally { loading = null; }
  }
  const btn = corner.button({ id: 'ask', icon: '?', label: 'Ask a question', order: 2, className: 'fa-ask-open', tap: open });
  const A = {
    mark, sign, signWidth, open,
    get isOpen() { return !!chat?.isOpen; },
    close() { chat?.close(); },
    place() { if (chat?.isOpen) chat.place(); },
    // every frame: is the button there?
    frame() { btn.show(sh.started && !sh.menuOpen && !k.menu.open && !sh.ownMenu() && (o.shown ? !!o.shown(k) : true)); },
    // a computer's key, while playing: true when it was ours
    key(e) {
      if (e.code !== KEY || e.ctrlKey || e.metaKey || !k.desktop || sh.menuOpen || k.menu.open || sh.ownMenu() || input.byCode.has(KEY)) return false;
      if (!e.repeat) open();
      return true;
    },
  };
  return A;
}
