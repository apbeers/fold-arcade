// The Ask chat: a question, and its answer from the game's guide, over the whole screen while the game waits. Loaded when
// first opened (ask.js). The answer is always the guide's own words. A small model on this device (ask-ahead.js) finds
// them by what the question means; without it they are found by words. Nothing typed here leaves the device or is kept.
//
//   touch: type, the arrow sends; a topic's name opens that topic    controller: ▲▼ scroll, A or Y type, B or START close
//
// The game's little pictures go into every text here (mark).

import { h, ownTouches } from './dom.js';
import { guideAnswer, terms } from './ask-guide.js';
import { model } from './ask-ahead.js';
import { createTextBox } from './textbox.js';
import { applyTheme } from './theme.js';

const PIC = 22;          // CSS px of a thing's picture

export function createAskChat({ title, ask, mark, look, k, place, cover, theme, onClose }) {
  if (!document.querySelector('link[data-fa-ask]')) {
    const l = h('link', { rel: 'stylesheet', href: new URL('./ask.css', import.meta.url).href });
    l.dataset.faAsk = '1';
    document.head.append(l);
  }
  const btn = (text, onclick, cls = '') => h('button', { type: 'button', className: `fa-ask-btn ${cls}`.trim(), textContent: text, onclick });
  const log = h('div', { className: 'fa-ask-log', 'aria-live': 'polite' });
  const box = createTextBox({ placeholder: `Ask about ${title}`, max: 200, label: 'Your question', onSend: (q) => answer(q) });
  const x = btn('✕', () => close(), 'fa-ask-close');
  x.setAttribute('aria-label', 'Close');
  const head = h('div', { className: 'fa-ask-head' }, x, h('div', { className: 'fa-ask-title', textContent: 'Ask' }));
  const root = h('div', { id: 'fa-ask', hidden: true, role: 'dialog', 'aria-label': `Ask about ${title}` },
    h('div', { className: 'fa-ask-in' }, head, log, box.el));
  ownTouches(root);
  applyTheme(root, theme);
  document.body.append(root);

  // ---------------------------------------------------------------- a text with its pictures
  const pics = new Map();
  function picture(id) {
    if (!pics.has(id)) {
      const c = h('canvas', { width: PIC * 2, height: PIC * 2 }), ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      try { ask.picture(ctx, id, 0, 0, PIC * 2); pics.set(id, c.toDataURL()); } catch { pics.set(id, ''); }
    }
    return h('img', { className: 'fa-ask-pic', src: pics.get(id), alt: '' });
  }
  const piece = (p) => {
    if (typeof p === 'string') return p;
    if (p.sign) { const [back, ink] = look(p.as), s = h('span', { className: `fa-ask-sign fa-ask-${p.as.length === 1 ? 'round' : p.as}`, textContent: p.sign }); s.style.background = back; s.style.color = ink; return s; }
    return h('span', { className: 'fa-ask-thing' }, picture(p.thing), p.text);         // (kept on one line together)
  };
  // (a bracket or a full stop touching a picture or button never goes to the next line without it)
  function line(text) {
    const parts = mark(text), out = [];
    for (let i = 0; i < parts.length; i++) {
      if (typeof parts[i] === 'string') { out.push(parts[i]); continue; }
      const before = typeof out.at(-1) === 'string' ? out.at(-1).match(/[^\s]*$/)[0] : '', after = typeof parts[i + 1] === 'string' ? parts[i + 1].match(/^[^\s]*/)[0] : '';
      if (before) out.push(out.pop().slice(0, -before.length));
      if (after) parts[i + 1] = parts[i + 1].slice(after.length);
      out.push(before || after ? h('span', { className: 'fa-ask-thing' }, before, piece(parts[i]), after) : piece(parts[i]));
    }
    return h('p', {}, ...out);
  }
  const lines = (text) => text.split('\n').filter((t) => t.trim()).map(line);

  // ---------------------------------------------------------------- the conversation
  let before = '', asked = 0;
  const bubble = (who, ...inside) => { const b = h('div', { className: `fa-ask-msg fa-ask-${who}` }, ...inside); log.append(b); log.scrollTop = log.scrollHeight; return b; };
  const chips = (label, topics) => h('div', { className: 'fa-ask-chips' }, label, ...topics.map((i) => btn(ask.guide[i][0], () => topic(i), 'fa-ask-chip')));
  const top = (b) => { log.scrollTop = Math.max(0, b.offsetTop - log.offsetTop - 6); };        // (a long answer is read from its start)
  function topic(i) { top(bubble('it', h('b', { textContent: ask.guide[i][0] }), ...lines(ask.guide[i][1]))); }
  function hello() {
    bubble('it', h('p', { textContent: `Ask me anything about ${title}. I look it up in the guide, on this device, so it works offline too.` }),
      h('div', { className: 'fa-ask-chips' }, ...(ask.tips || []).map((t) => btn(t, () => answer(t), 'fa-ask-chip'))));
  }
  async function answer(question) {
    const mine = ++asked;
    box.blur();
    const q = bubble('me', question), b = bubble('it fa-ask-wait', h('p', { textContent: '…' }));
    // ("and then?" has no word of its own: it goes with the question before it)
    before = terms(question).length ? question : `${before} ${question}`;
    const about = before, near = await nearness(about);
    if (mine !== asked && root.hidden) { b.remove(); q.remove(); return; }                  // (closed meanwhile)
    const found = guideAnswer(ask.guide, about, { means: ask.means, near, skip: k.desktop ? [] : ask.computer });
    b.classList.remove('fa-ask-wait');
    if (found.length) b.replaceChildren(...found.flatMap((f) => [h('b', { textContent: f.title }), ...f.text.flatMap(lines)]), chips('More: ', found.map((f) => f.topic)));
    else b.replaceChildren(h('p', { textContent: 'The guide has nothing about that. Its topics:' }), chips('', ask.guide.map((_, i) => i)));
    top(q);
  }

  // ---------------------------------------------------------------- what the question means
  // Opened with Ask, so it's ready by the time a question is typed; its memory goes when Ask closes.
  let meaning = null;
  const open = () => (meaning ||= (async () => {
    if (!ask.numbers) return null;
    const [m, res] = await Promise.all([model(), fetch(ask.numbers)]);
    if (!m || !res.ok) return null;
    const { openVectors } = await import('./ask-meaning.js'), near = openVectors(await res.arrayBuffer(), ask.guide);
    return (text) => near(m.embed(text));
  })().catch((e) => { console.warn('Ask goes by words alone', e); return null; }));
  async function nearness(text) {          // (not here soon: words alone)
    const f = await Promise.race([open(), new Promise((r) => setTimeout(r, 2500, null))]);
    root.dataset.by = f ? 'meaning' : 'words';
    if (f) await new Promise((r) => setTimeout(r, 30));            // (the question is on the screen before the sum)
    try { return f?.(text); } catch (e) { console.warn('Ask goes by words alone', e); return null; }
  }

  // ---------------------------------------------------------------- on the screen
  const vv = globalThis.visualViewport;
  function put() {
    place(root);
    const c = cover();
    head.style.paddingRight = c ? `${Math.max(0, innerWidth - c.x)}px` : '';           // (beside the outer screen's status bar)
    // the phone's keyboard is up: only the part above it
    if (vv && box.focused && vv.height < innerHeight - 120) Object.assign(root.style, { top: `${vv.offsetTop}px`, height: `${vv.height}px`, paddingBottom: '4px' });
  }
  vv?.addEventListener('resize', () => { if (C.isOpen) put(); });
  vv?.addEventListener('scroll', () => { if (C.isOpen) put(); });
  box.input.addEventListener('blur', () => setTimeout(() => { if (C.isOpen) put(); }, 50));
  function close() {
    if (root.hidden) return;
    asked++; meaning = null;
    box.blur();
    root.hidden = true;
    onClose();
  }
  const C = {
    get isOpen() { return !root.hidden; },
    close, place: put,
    show() {
      root.hidden = false;
      put();
      if (!log.childElementCount) hello();
      open();
      if (k.desktop) box.focus();
    },
    step(input) {
      if (box.focused) return;
      if (input.pressed('b') || input.pressed('start')) { close(); return; }
      if (input.pressed('a') || input.pressed('y')) { box.focus(); return; }
      if (input.held('down')) log.scrollTop += 6;
      if (input.held('up')) log.scrollTop -= 6;
    },
  };
  return C;
}
