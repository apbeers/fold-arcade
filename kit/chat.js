// Ask, the game helper: a chat that answers questions about the game and the arcade from the Guide (the
// game's games/<id>/manual.js and the arcade's platform-manual.js), on the phone, offline. Opened from the
// pause menu (Ask) or the Guide.
//
// Full screen it uses the whole screen (no title bar: a few round buttons in the top-left corner, below the
// status bar and clear of the outer screen's pill) and the game is paused; swipe it away (down from the top,
// or sideways) or tap ✕ to close it. The question goes in the kit's text box (textbox.js: a rounded box with
// the send arrow inside). Minimized it is a small panel in a corner of the game screen (drag it to another
// corner, or tap ⇄), the game keeps running and the controller goes to the game.
//
// Answers: with the helper model downloaded and a phone that can run it (helper.js), the
// model writes the answer from the best-matching manual sections (manual-data.js); otherwise,
// or if the model fails, the answer is those sections themselves ("From the manual").
//
//   touch: type with the phone keyboard, the arrow sends (■ stops), Clear, ▾ minimize, ⤢ full screen, ✕ close
//   controller (full screen): up / down scroll, Y or A types, X minimizes, B / START closes
//
// Tests: window.__FA_HELPER_ENGINE__ = { chat(messages, { signal, onToken }) } stands in for
// the model; tools/tests/browser/manual.cjs.

import { h, ownTouches } from './manual.js';
import { contextFor, systemPrompt, manualAnswer, rankSections, terms } from './manual-data.js';
import { helperStatus, onHelperStatus, getEngine, refreshStatus } from './helper.js';
import { createTextBox } from './textbox.js';
import { swipeAway } from './frame.js';
export { startHelperDownload } from './helper.js';

const CORNERS = ['br', 'bl', 'tl', 'tr'];
const CONTEXT_CHARS = 3200;   // manual text per question: about 900 of the model's 4,096 tokens
const HISTORY = 4;            // earlier messages sent along (two questions and answers)

export function createChat({ parent, title, manual, onClose, onMinimize, onExpand, openManualAt, corner = 'br' }) {
  const root = h('div', { id: 'fa-chat', className: 'fa-help fa-chat', hidden: true, role: 'dialog', 'aria-label': `Ask about ${title}`, dataset: { mode: 'full', corner } });
  ownTouches(root);
  const status = h('div', { className: 'fa-chat-status' });
  const btn = (text, label, fn, cls = '') => h('button', { className: `fa-help-btn fa-chat-btn ${cls}`, textContent: text, title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); fn(); } });
  const closeBtn = btn('✕', 'Close', () => onClose(), 'fa-help-close fa-chat-close');
  const manualBtn = btn('Guide', 'Open the Guide', () => openManualAt(null), 'fa-chat-full-only');
  const clearBtn = btn('Clear', 'Clear the conversation', () => clear(), 'fa-chat-full-only');
  const minBtn = btn('▾', 'Minimize: keep playing with the answers in a corner', () => minimize(), 'fa-chat-min fa-chat-full-only');
  const maxBtn = btn('⤢', 'Full screen', () => expand(), 'fa-chat-max fa-chat-mini-only');
  const cornerBtn = btn('⇄', 'Move to the next corner', () => setCorner(CORNERS[(CORNERS.indexOf(root.dataset.corner) + 1) % 4]), 'fa-chat-corner fa-chat-mini-only');
  // the minimized panel's handle (drag it to a corner)
  const titles = h('div', { className: 'fa-chat-titles fa-chat-mini-only' }, h('div', { className: 'fa-help-title', textContent: 'Ask' }));
  const head = h('div', { className: 'fa-chat-bar' }, closeBtn, manualBtn, clearBtn, minBtn, titles, cornerBtn, maxBtn);
  const log = h('div', { className: 'fa-chat-log fa-help-scroll', 'aria-live': 'polite' });
  const box = createTextBox({ placeholder: `Ask about ${title}…`, max: 300, label: 'Your question', onSend: (q) => ask(q), onStop: () => busy?.abort() });
  const field = box.input;
  field.classList.add('fa-chat-input');
  const send = box.el.querySelector('.fa-textbox-btn');
  send.classList.add('fa-chat-send');
  const form = h('div', { className: 'fa-chat-form' }, box.el);
  const hint = h('div', { className: 'fa-help-hint fa-chat-full-only fa-chat-keys', textContent: '↑↓ scroll · Y type · X minimize · B close' });
  root.append(head, log, form, hint);
  parent.append(root);
  // swipe the full-screen chat away to close it (down from the top, or sideways)
  swipeAway(root, () => { if (root.dataset.mode === 'full' && !root.hidden) onClose(); }, { enabled: () => root.dataset.mode === 'full' });

  let messages = [];      // [{ role: 'user' | 'assistant', content }] for the model
  let busy = null;        // AbortController of the answer being written
  let modelNote = '';     // e.g. "Starting the helper… 40%"

  // ---------------------------------------------------------------- status line
  const fake = () => globalThis.__FA_HELPER_ENGINE__ || null;
  function statusText(s = helperStatus()) {
    if (modelNote) return modelNote;
    if (fake()) return 'Helper ready (test engine) · works offline';
    const pct = `${Math.floor((s.progress || 0) * 100)}%`;
    switch (s.state) {
      case 'ready': return 'Helper ready · works offline';
      case 'downloading': return `Helper downloading ${pct} · manual answers until then`;
      case 'paused': return `Helper download paused at ${pct} · manual answers`;
      case 'off': return 'Helper download is off (Settings) · manual answers';
      case 'none': return 'Helper not downloaded yet · manual answers';
      case 'unavailable': return 'This phone can\'t run the helper · manual answers';
      default: return 'Checking the helper…';
    }
  }
  const showStatus = (s) => {
    status.textContent = statusText(s);
    root.dataset.model = fake() ? 'ready' : modelNote ? 'loading' : (s || helperStatus()).state;
  };
  const unsubscribe = onHelperStatus(showStatus);

  // ---------------------------------------------------------------- conversation
  function intro() {
    log.textContent = '';
    const tips = manual.slice(0, 4).map((s) => s.title);
    log.append(h('div', { className: 'fa-chat-msg fa-chat-bot fa-chat-intro' },
      h('p', { textContent: `Ask anything about ${title} or the arcade: saving, playing together, settings. Answers come from the Guide, right here on your device, even offline.` }),
      status,
      h('div', { className: 'fa-chat-chips' }, ...tips.map((t) => h('button', { className: 'fa-chat-chip', textContent: t, onclick: () => ask(`Tell me about ${t.toLowerCase()}`) })))));
  }
  function bubble(role, text = '') {
    const body = h('div', { className: 'fa-chat-text', textContent: text });
    const el = h('div', { className: `fa-chat-msg fa-chat-${role === 'user' ? 'me' : 'bot'}` }, body);
    log.append(el);
    scrollEnd();
    return { el, body };
  }
  function sources(el, idx, label = 'From the manual:') {
    if (!idx.length) return;
    el.append(h('div', { className: 'fa-chat-sources' }, h('span', { textContent: label }),
      ...idx.map((i) => h('button', { className: 'fa-chat-chip', textContent: manual[i].title, onclick: () => openManualAt(i) }))));
  }
  const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const scrollEnd = () => { log.scrollTop = log.scrollHeight; };
  function clear() {
    busy?.abort();
    messages = [];
    intro();
  }
  function setBusy(on) {
    box.setBusy(on);
    send.classList.toggle('fa-chat-stop', !!on);
    root.dataset.busy = on ? '1' : '';
  }

  async function ask(question) {
    if (busy) busy.abort();
    const ctl = new AbortController();
    busy = ctl;
    setBusy(true);
    bubble('user', question);
    const reply = bubble('assistant', '…');
    reply.el.classList.add('fa-chat-thinking');
    // The manual text for this question (and the one before, for follow-ups like "and then?").
    // A follow-up with no words of its own ("and then?") borrows the question before it.
    const prev = messages.filter((m) => m.role === 'user').slice(-1).map((m) => m.content).join(' ');
    const query = terms(question).length ? question : `${question} ${prev}`;
    const ctx = contextFor(manual, query, CONTEXT_CHARS);
    let text = '';
    let usedModel = false;
    try {
      const engine = fake() || (await getEngine((p) => { modelNote = `Starting the helper… ${Math.floor(p * 100)}%`; showStatus(); }));
      modelNote = ''; showStatus();
      if (engine && !ctl.signal.aborted) {
        usedModel = true;
        const history = messages.slice(-HISTORY);
        const msgs = [{ role: 'system', content: systemPrompt(title, ctx.text) }, ...history, { role: 'user', content: question }];
        reply.body.textContent = '';
        reply.el.classList.remove('fa-chat-thinking');
        text = await engine.chat(msgs, {
          signal: ctl.signal,
          onToken: (_t, all) => { const stick = nearEnd(); reply.body.textContent = all; if (stick) scrollEnd(); },
        });
        if (!text.trim() && !ctl.signal.aborted) throw new Error('empty answer');
        reply.body.textContent = text + (ctl.signal.aborted ? ' …(stopped)' : '');
        sources(reply.el, ctx.sections.slice(0, 3), 'Based on:');
      }
    } catch (e) {
      console.warn('helper model failed, answering from the manual', e);
      modelNote = ''; showStatus();
      usedModel = false;
      text = '';
    }
    if (!usedModel) {
      // No model: the matching sections themselves.
      const a = manualAnswer(manual, query);
      reply.el.classList.remove('fa-chat-thinking');
      reply.el.classList.add('fa-chat-manual');
      reply.body.textContent = '';
      if (a.found) {
        reply.body.append(h('div', { className: 'fa-chat-label', textContent: 'From the manual:' }));
        for (const i of a.sections) {
          reply.body.append(h('div', { className: 'fa-chat-sec-title', textContent: manual[i].title }));
          for (const p of manual[i].body.split('\n')) reply.body.append(h('p', { textContent: p }));
        }
        sources(reply.el, a.sections, 'Open:');
      } else {
        reply.body.textContent = a.text;
        const near = rankSections(manual, '').slice(0, 3).map((r) => r.i);
        sources(reply.el, near, 'Topics:');
      }
      text = a.text;
    }
    messages.push({ role: 'user', content: question }, { role: 'assistant', content: text.slice(0, 1200) });
    if (busy === ctl) { busy = null; setBusy(false); }
    scrollEnd();
  }

  // ---------------------------------------------------------------- full screen / corner
  function setCorner(c) { root.dataset.corner = c; place?.(); }
  function minimize() { field.blur(); root.dataset.mode = 'mini'; place?.(); onMinimize(); scrollEnd(); }
  function expand() { root.dataset.mode = 'full'; place?.(); onExpand(); scrollEnd(); }

  // Drag the minimized panel by its title bar; it snaps to the nearest corner.
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (root.dataset.mode !== 'mini' || e.target.closest('button')) return;
    e.stopPropagation();
    const r = root.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    head.setPointerCapture?.(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag.moved = true;
    root.style.left = `${e.clientX - drag.dx}px`;
    root.style.top = `${e.clientY - drag.dy}px`;
  });
  const endDrag = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    const r = root.getBoundingClientRect(), a = area?.() || { x: 0, y: 0, w: innerWidth, h: innerHeight };
    const right = r.left + r.width / 2 > a.x + a.w / 2, bottom = r.top + r.height / 2 > a.y + a.h / 2;
    setCorner(`${bottom ? 'b' : 't'}${right ? 'r' : 'l'}`);
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
  // A tap on the minimized panel's text opens it full screen.
  log.addEventListener('click', (e) => { if (root.dataset.mode === 'mini' && !e.target.closest('button')) expand(); });

  let place = null, area = null;
  intro();
  refreshStatus();
  return {
    el: root,
    get open() { return !root.hidden; },
    get mode() { return root.dataset.mode; },
    get corner() { return root.dataset.corner; },
    // where(mode): the rectangle the panel sits in, in page pixels ({ x, y, w, h }).
    setPlacement(fn, areaFn) {
      area = areaFn;
      place = () => {
        const full = root.dataset.mode === 'full';
        const a = fn(full);
        if (full) {
          Object.assign(root.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
          // below the status bar (a.top); the round buttons sit in the top-left corner, clear of the pill
          root.style.setProperty('--fa-chat-top', `${Math.round(a.top || 0)}px`);
          const c = a.cover;
          root.style.setProperty('--fa-chat-right', `${c ? Math.max(0, a.x + a.w - c.x) : 0}px`);
        }
        else {
          const w = Math.round(Math.min(a.w - 8, Math.max(190, a.w * 0.46))), hh = Math.round(Math.min(a.h - 8, Math.max(120, a.h * 0.5)));
          const c = root.dataset.corner;
          Object.assign(root.style, {
            left: `${c.endsWith('l') ? a.x + 4 : a.x + a.w - w - 4}px`, top: `${c.startsWith('t') ? a.y + 4 : a.y + a.h - hh - 4}px`, width: `${w}px`, height: `${hh}px`,
          });
        }
      };
      if (!root.hidden) place();
    },
    place() { place?.(); },
    show({ mini = false, question = null } = {}) {
      root.hidden = false;
      root.dataset.mode = mini ? 'mini' : 'full';
      place?.();
      showStatus();
      scrollEnd();
      if (question) ask(question);
    },
    hide() { busy?.abort(); field.blur(); root.hidden = true; },
    ask,
    clear,
    minimize,
    expand,
    setCorner,
    focusInput() { field.focus(); },
    destroy() { unsubscribe(); root.remove(); },
    // One step of controller input while full screen (the game is paused).
    step(input) {
      if (document.activeElement === field) return;
      if (input.pressed('start') || input.pressed('b')) return onClose();
      if (input.pressed('x')) return minimize();
      if (input.pressed('y') || input.pressed('a')) { field.focus(); return; }
      if (input.held('down')) log.scrollTop += 6;
      if (input.held('up')) log.scrollTop -= 6;
    },
  };
}
