// The Ask chat: a question, and its answer from the game's guide, over the whole screen while the game waits. Loaded when
// first opened (ask.js). With the model on this device (ask-model.js, a player's own choice) the answer comes in its words;
// without it, or when it fails, it is the guide's best-matching topics. Nothing typed here leaves the device or is kept.
//
//   touch: type, the arrow sends; a topic's name opens that topic    controller: ▲▼ scroll, A or Y type, B or START close
//
// The game's little pictures go into every text by code (mark): the model is too small to put them in each time.

import { h, ownTouches } from './dom.js';
import { contextFor, guideAnswer, systemPrompt, terms } from './ask-guide.js';
import * as model from './ask-model.js';
import { createTextBox } from './textbox.js';
import { applyTheme } from './theme.js';

const mb = (n) => Math.round(n / 1e6);
const PIC = 22;          // CSS px of a thing's picture

export function createAskChat({ title, ask, mark, look, k, place, cover, theme, onClose }) {
  if (!document.querySelector('link[data-fa-ask]')) {
    const l = h('link', { rel: 'stylesheet', href: new URL('./ask.css', import.meta.url).href });
    l.dataset.faAsk = '1';
    document.head.append(l);
  }
  const btn = (text, onclick, cls = '') => h('button', { type: 'button', className: `fa-ask-btn ${cls}`.trim(), textContent: text, onclick });
  const log = h('div', { className: 'fa-ask-log', 'aria-live': 'polite' });
  const bar = h('div', { className: 'fa-ask-helper' });
  const box = createTextBox({ placeholder: `Ask about ${title}`, max: 200, label: 'Your question', onSend: (q) => answer(q) });
  const x = btn('✕', () => close(), 'fa-ask-close');
  x.setAttribute('aria-label', 'Close');
  const head = h('div', { className: 'fa-ask-head' }, x, h('div', { className: 'fa-ask-title', textContent: 'Ask' }));
  const root = h('div', { id: 'fa-ask', hidden: true, role: 'dialog', 'aria-label': `Ask about ${title}` },
    h('div', { className: 'fa-ask-in' }, head, log, bar, box.el));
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
  let said = [], busy = null;
  const bubble = (who, ...inside) => { const b = h('div', { className: `fa-ask-msg fa-ask-${who}` }, ...inside); log.append(b); log.scrollTop = log.scrollHeight; return b; };
  const chips = (label, topics) => h('div', { className: 'fa-ask-chips' }, label, ...topics.map((i) => btn(ask.guide[i][0], () => topic(i), 'fa-ask-chip')));
  const top = (b) => { log.scrollTop = Math.max(0, b.offsetTop - log.offsetTop - 6); };        // (a long answer is read from its start)
  function topic(i) { top(bubble('it', h('b', { textContent: ask.guide[i][0] }), ...lines(ask.guide[i][1]))); }
  function hello() {
    bubble('it', h('p', { textContent: `Ask me anything about ${title}. I look it up in the guide, on this device, so it works offline too.` }),
      h('div', { className: 'fa-ask-chips' }, ...(ask.tips || []).map((t) => btn(t, () => answer(t), 'fa-ask-chip'))));
  }
  async function answer(question) {
    busy?.abort();
    const mine = busy = new AbortController(), { signal } = mine;
    box.blur();
    const q = bubble('me', question), b = bubble('it fa-ask-wait', h('p', { textContent: '…' }));
    // ("and then?" has no word of its own: it goes with the question before it)
    const about = terms(question).length ? question : `${said.at(-2)?.content || ''} ${question}`;
    const found = guideAnswer(ask.guide, about);
    let text = '';
    try {
      const engine = await model.engine((p) => { if (!signal.aborted) b.replaceChildren(h('p', { textContent: `Waking the helper… ${Math.round(p * 100)}%` })); });
      if (signal.aborted) { b.remove(); return; }
      if (engine) text = (await engine.chat([{ role: 'system', content: systemPrompt(title, contextFor(ask.guide, about)) }, ...said.slice(-4), { role: 'user', content: question }], {
        signal, onText: (t) => { if (signal.aborted || !t.trim()) return; const low = log.scrollHeight - log.scrollTop - log.clientHeight < 60; b.classList.remove('fa-ask-wait'); b.replaceChildren(...lines(t)); if (low) log.scrollTop = log.scrollHeight; },
      })).trim();
    } catch (e) { console.warn('the helper failed: the guide answers', e); text = ''; }
    if (signal.aborted) { if (b.classList.contains('fa-ask-wait')) b.remove(); return; }
    b.classList.remove('fa-ask-wait');
    if (text) b.replaceChildren(...lines(text), ...(found.length ? [chips('More: ', found.slice(0, 2).map((f) => f.topic))] : []));
    else if (found.length) { b.replaceChildren(...found.flatMap((f) => [h('b', { textContent: f.title }), ...f.text.flatMap(lines)]), chips('More: ', found.map((f) => f.topic))); top(q); }
    else b.replaceChildren(h('p', { textContent: 'The guide has nothing about that. Its topics:' }), chips('', ask.guide.map((_, i) => i)));
    said.push({ role: 'user', content: question }, { role: 'assistant', content: (text || found.map((f) => f.text.join(' ')).join(' ')).slice(0, 600) });
    if (busy === mine) busy = null;
    helper();
  }

  // ---------------------------------------------------------------- the helper: getting it, stopping, giving its space back
  let asked = false, sure = false;
  function helper(s = model.status()) {
    const size = `${mb(s.total)} MB`, row = (text, ...b) => [h('span', { textContent: text }), ...b];
    const agree = () => { asked = true; model.get(); };
    root.dataset.helper = s.state;
    if (s.state === 'getting') {
      const line = h('div', { className: 'fa-ask-line' }, h('i'));
      line.firstChild.style.width = `${Math.min(100, 100 * s.bytes / s.total)}%`;
      const had = bar.querySelector('.fa-ask-got');          // (the Stop button stays the same one while the numbers run)
      if (had) { had.textContent = `Getting the helper: ${mb(s.bytes)} of ${size}`; bar.querySelector('i').style.width = line.firstChild.style.width; return; }
      const got = h('span', { className: 'fa-ask-got', textContent: `Getting the helper: ${mb(s.bytes)} of ${size}` });
      bar.replaceChildren(got, btn('Stop', () => model.stop()), line);
    } else if (s.state === 'ready' && model.closedTheGame()) {
      bar.replaceChildren(...row('The helper was too much for this phone last time, so the guide answers.', btn('Try it again', () => { model.tryAgain(); helper(); }), btn(`Remove (${size})`, () => model.remove())));
    } else if (s.state === 'ready') {
      if (sure) bar.replaceChildren(...row(`Remove the helper? It gives back ${size}.`, btn('Remove', () => { sure = false; model.remove(); }), btn('Keep', () => { sure = false; helper(); })));
      else bar.replaceChildren(...row('The helper is on this device. It can be wrong: tap More to read the guide.', btn('Remove', () => { sure = true; helper(); }, 'fa-ask-quiet')));
    } else if (s.state === 'part') {
      bar.replaceChildren(...row(s.error || `The helper: ${mb(s.bytes)} of ${size} is here.`, btn('Carry on', agree, 'fa-ask-main'), btn('Remove', () => model.remove(), 'fa-ask-quiet')));
    } else if (s.state === 'none' && !asked) {
      bar.replaceChildren(...row(s.error || `Want answers in full sentences? Get the helper: a ${size} download, once. Wi-Fi is best.`, btn('Not now', () => { asked = true; helper(); }), btn(`Get it (${size})`, agree, 'fa-ask-main')));
    } else if (s.state === 'none') bar.replaceChildren(...row(s.error, btn(`Get the helper (${size})`, agree, 'fa-ask-quiet')));
    else bar.replaceChildren();                              // ('no': the guide answers, and there is nothing to choose)
  }
  model.on((s) => { if (C.isOpen) helper(s); });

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
    busy?.abort(); busy = null;
    box.blur();
    root.hidden = true;
    model.release();
    onClose();
  }
  const C = {
    get isOpen() { return !root.hidden; },
    close, place: put,
    show() {
      root.hidden = false; sure = false;
      put();
      if (!log.childElementCount) hello();
      helper();
      model.look();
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
