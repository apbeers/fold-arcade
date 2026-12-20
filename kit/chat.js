// The game helper: a floating chat panel that answers questions about the game from its
// manual (games/<id>/manual.js), on the phone, offline. Opened from the pause menu (Ask),
// the Manual viewer, or by the game itself (k.chat.open, kit.js).
//
// Three sizes (data-mode):
//   max   maximized: nearly the whole phone screen, over the game and the controller (safe areas
//         kept). The game is paused. For menus and anything done before playing.
//   full  normal: the game screen and the top of the controller, down to about where the phone's keyboard
//         comes up (just the game screen with a Bluetooth controller); the game is paused.
//   mini  collapsed: a small panel in a corner of the game screen (drag it to another corner, or
//         tap ⇄); the game keeps running and the controller goes to the game.
// ⤢ makes it bigger (mini to the last big size, full to max), ⤡ makes max normal again, ▾ collapses,
// ✕ closes. The last size and corner are kept per game (k.store 'chat'): one for the game's menus
// (k.chat.menus true: maximized unless changed) and one for play (normal unless changed), so a chat
// maximized on a title screen doesn't hide the controller the next time it's opened mid-game.
// Where maximized would be no bigger (a Bluetooth controller, a computer: the game already fills
// the screen) ⤢ to max isn't offered.
//
// Modes: 'ask' (the manual's questions and answers, always there) and the game's own, added with
// k.chat.addMode({ id, label, when, intro, reply, ... }) (see addMode in kit.js and kit/AGENTS.md):
// tabs at the top switch between them, each with its own conversation.
//
// Answers in 'ask': with the helper model downloaded and a phone that can run it (helper.js), the
// model writes the answer from the best-matching manual sections (manual-data.js); otherwise,
// or if the model fails, the answer is those sections themselves ("From the manual").
//
//   touch: type with the phone keyboard, Send / Stop, Clear, ▾ ⤢ ⤡ sizes, ✕ close
//   controller (max or full): up / down scroll, ◀▶ move between the tabs and the newest buttons,
//   A presses the one picked (else types), Y types, X collapses, B / START closes
//
// Tests: window.__FA_HELPER_ENGINE__ = { chat(messages, { signal, onToken }) } stands in for
// the model; tools/tests/browser/manual.cjs, chat-modes.cjs.

import { h, ownTouches } from './manual.js';
import { contextFor, systemPrompt, manualAnswer, rankSections, terms } from './manual-data.js';
import { helperStatus, onHelperStatus, getEngine, refreshStatus, MODEL_LABEL, SMALL_MODELS } from './helper.js';
export { startHelperDownload } from './helper.js';

const CORNERS = ['br', 'bl', 'tl', 'tr'];
const SIZES = ['max', 'full', 'mini'];
const CONTEXT_CHARS = 3200;   // manual text per question: about 900 of the model's 4,096 tokens
const HISTORY = 4;            // earlier messages sent along (two questions and answers)

// modes(): the game's modes offered now ([{ id, label, ... }], kit.js). store: k.store (the size kept).
// context(): 'menus' or 'play' (which size to remember). areas: { max(), full(), game(), cover() }.
export function createChat({ parent, title, manual, onClose, onCollapse, onExpand, openManualAt, modes = () => [], store = null, context = () => 'play', corner = 'br' }) {
  const kept = () => { try { return store?.get('chat', null) || {}; } catch { return {}; } };
  const root = h('div', { id: 'fa-chat', className: 'fa-help fa-chat', hidden: true, role: 'dialog', 'aria-label': `Ask about ${title}`, dataset: { mode: 'full', corner: kept().corner || corner, canmax: '1', conv: 'ask' } });
  ownTouches(root);
  const status = h('span', { className: 'fa-chat-status' });
  const btn = (text, label, fn, cls = '') => h('button', { className: `fa-help-btn ${cls}`, textContent: text, title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); fn(); } });
  const manualBtn = btn('Manual', 'Open the manual', () => openManualAt(null), 'fa-chat-big-only fa-chat-ask-only');
  const clearBtn = btn('Clear', 'Clear the conversation', () => clear(), 'fa-chat-big-only');
  const minBtn = btn('▾', 'Collapse: a small panel in a corner, the game runs', () => collapse(), 'fa-chat-min fa-chat-big-only');
  const bigBtn = btn('⤢', 'Maximize: use the whole screen', () => setSize('max'), 'fa-chat-big fa-chat-full-only');
  const restoreBtn = btn('⤡', 'Normal size: the game screen', () => setSize('full'), 'fa-chat-restore fa-chat-max-only');
  const maxBtn = btn('⤢', 'Bigger', () => expand(), 'fa-chat-max fa-chat-mini-only');
  const cornerBtn = btn('⇄', 'Move to the next corner', () => setCorner(CORNERS[(CORNERS.indexOf(root.dataset.corner) + 1) % 4]), 'fa-chat-corner fa-chat-mini-only');
  const closeBtn = btn('✕', 'Close', () => onClose(), 'fa-help-close');
  const titleEl = h('div', { className: 'fa-help-title', textContent: `Ask · ${title}` });
  const head = h('div', { className: 'fa-help-head fa-chat-head' },
    h('div', { className: 'fa-chat-titles' }, titleEl, status),
    manualBtn, clearBtn, minBtn, bigBtn, restoreBtn, cornerBtn, maxBtn, closeBtn);
  const tabs = h('div', { className: 'fa-chat-modes', role: 'tablist', hidden: true });
  const logs = h('div', { className: 'fa-chat-logs' });
  const field = h('input', { className: 'fa-chat-input', type: 'text', placeholder: 'Ask how something works…', 'aria-label': 'Your message', enterkeyhint: 'send', autocomplete: 'off', maxlength: '500' });
  const send = h('button', { className: 'fa-help-btn fa-chat-send', type: 'submit', textContent: 'Send' });
  const form = h('form', { className: 'fa-chat-form' }, field, send);
  const hint = h('div', { className: 'fa-help-hint fa-chat-big-only', textContent: '↑↓ scroll · ◀▶ pick · A press · Y type · X collapse · B close' });
  root.append(head, tabs, logs, form, hint);
  parent.append(root);

  // ---------------------------------------------------------------- conversations, one per mode
  // conv: { id, mode (null for 'ask'), log, messages, busy, placeholder, started }
  const convs = new Map();
  let conv = null;
  let modelNote = '';     // e.g. "Starting the helper… 40%"
  const ASK = { id: 'ask', label: 'Ask about the game', placeholder: 'Ask how something works…' };
  const allModes = () => [ASK, ...modes()];
  function convOf(id) {
    let c = convs.get(id);
    if (!c) {
      const mode = allModes().find((m) => m.id === id) || ASK;
      c = { id: mode.id, mode: mode === ASK ? null : mode, log: h('div', { className: 'fa-chat-log fa-help-scroll', 'aria-live': 'polite', dataset: { conv: mode.id } }), messages: [], busy: null, placeholder: mode.placeholder || '', started: false };
      c.log.addEventListener('click', (e) => { if (root.dataset.mode === 'mini' && !e.target.closest('button')) expand(); });
      convs.set(id, c);
      logs.append(c.log);
    }
    return c;
  }
  const log = () => conv.log;

  // ---------------------------------------------------------------- status line
  const fake = () => globalThis.__FA_HELPER_ENGINE__ || null;
  function statusText(s = helperStatus()) {
    if (modelNote) return modelNote;
    if (fake()) return `${MODEL_LABEL} ready (test engine)`;
    const pct = `${Math.floor((s.progress || 0) * 100)}%`;
    // the 0.5B from before answers while the 1.5B downloads (helper.js)
    const using = s.usable && s.state !== 'ready' ? `${SMALL_MODELS.f16.label} ready` : '';
    switch (s.state) {
      case 'ready': return `${s.model || MODEL_LABEL} ready · works offline`;
      case 'downloading': return using ? `${using} · ${s.model} downloading ${pct}` : `Helper downloading ${pct} · manual answers until then`;
      case 'paused': return using ? `${using} · ${s.model} paused at ${pct}` : `Helper download paused at ${pct} · manual answers`;
      case 'off': return 'Helper download is off (Settings) · manual answers';
      case 'none': return 'Helper not downloaded yet · manual answers';
      case 'unavailable': return 'This phone can\'t run the helper · manual answers';
      default: return 'Checking the helper…';
    }
  }
  const showStatus = (s) => {
    status.textContent = statusText(s);
    root.dataset.model = fake() ? 'ready' : modelNote ? 'loading' : (s || helperStatus()).usable ? 'ready' : (s || helperStatus()).state;
  };
  const unsubscribe = onHelperStatus(showStatus);

  // ---------------------------------------------------------------- messages
  const nearEnd = () => log().scrollHeight - log().scrollTop - log().clientHeight < 60;
  const scrollEnd = () => { if (conv) log().scrollTop = log().scrollHeight; };
  function bubble(role, text = '', c = conv) {
    const body = h('div', { className: 'fa-chat-text', textContent: text });
    const el = h('div', { className: `fa-chat-msg fa-chat-${role === 'user' ? 'me' : 'bot'}` }, body);
    c.log.append(el);
    if (c === conv) scrollEnd();
    return { el, body };
  }
  // Action buttons under a message (a mode's choices): only the newest message's stay pressable.
  function staleButtons(c = conv) { for (const b of c.log.querySelectorAll('.fa-chat-act:not([disabled])')) b.disabled = true; }
  function actions(el, list, c = conv) {
    const row = h('div', { className: 'fa-chat-acts' });
    for (const a of list) {
      const b = h('button', { className: `fa-help-btn fa-chat-act${a.main ? ' fa-chat-act-main' : ''}`, textContent: a.label, title: a.label });
      b.addEventListener('click', (e) => { e.stopPropagation(); if (b.disabled) return; staleButtons(c); a.go?.(); });
      row.append(b);
    }
    el.append(row);
    if (c === conv) scrollEnd();
    return row;
  }
  function chips(el, list, onPick) {
    el.append(h('div', { className: 'fa-chat-chips' }, ...list.map((t) => h('button', { className: 'fa-chat-chip', textContent: t, onclick: (e) => { e.stopPropagation(); onPick(t); } }))));
  }
  function sources(el, idx, label = 'From the manual:') {
    if (!idx.length) return;
    el.append(h('div', { className: 'fa-chat-sources' }, h('span', { textContent: label }),
      ...idx.map((i) => h('button', { className: 'fa-chat-chip', textContent: manual[i].title, onclick: () => openManualAt(i) }))));
  }
  // A bot message for a mode: text, an optional card ({ title, rows: [[label, value]] }), notes,
  // chips (fill the box and send) and buttons ([{ label, go, main }]).
  function say(c, text = '', o = {}) {
    const m = bubble('assistant', text, c);
    if (o.title || o.rows?.length) {
      const card = h('div', { className: 'fa-chat-card' });
      if (o.title) card.append(h('div', { className: 'fa-chat-card-title', textContent: o.title }));
      if (o.about) card.append(h('div', { className: 'fa-chat-card-about', textContent: o.about }));
      for (const [k, v] of o.rows || []) if (v) card.append(h('div', { className: 'fa-chat-row' }, h('span', { className: 'fa-chat-row-k', textContent: k }), h('span', { className: 'fa-chat-row-v', textContent: v })));
      m.el.append(card);
    }
    for (const n of o.notes || []) m.el.append(h('div', { className: 'fa-chat-note', textContent: n }));
    if (o.chips?.length) chips(m.el, o.chips, (t) => submit(t, c));
    if (o.buttons?.length) actions(m.el, o.buttons, c);
    if (c === conv) scrollEnd();
    const handle = {
      el: m.el,
      text(t) { const stick = c === conv && nearEnd(); m.body.textContent = t; if (stick) scrollEnd(); return handle; },
      thinking(on = true) { m.el.classList.toggle('fa-chat-thinking', !!on); return handle; },
      buttons(list) { staleButtons(c); actions(m.el, list, c); return handle; },
      remove() { m.el.remove(); },
    };
    return handle;
  }
  // What a mode's intro and reply get: say(), the turn's signal (Stop), and the panel.
  function apiFor(c, signal = null) {
    return {
      say: (text, o) => say(c, text, o),
      thinking: (text = '…') => say(c, text).thinking(true),
      send: (text) => submit(text, c),       // as if the player wrote it (shown, then reply() with a Stop)
      signal,
      setPlaceholder: (t) => { c.placeholder = t; if (c === conv) field.placeholder = t; },
      focusInput: () => field.focus({ preventScroll: true }),
      close: () => onClose(),
      collapse: () => collapse(),
      setSize: (s) => setSize(s),
      get size() { return root.dataset.mode; },
      clear: () => clearConv(c),
    };
  }

  // ---------------------------------------------------------------- the Ask conversation
  function askIntro(c) {
    c.log.textContent = '';
    const tips = manual.slice(0, 4).map((s) => s.title);
    const el = h('div', { className: 'fa-chat-msg fa-chat-bot fa-chat-intro' },
      h('p', { textContent: `Ask anything about how ${title} works. Answers come from the game's manual, right here on your phone, even offline.` }));
    chips(el, tips, (t) => ask(`Tell me about ${t.toLowerCase()}`));
    c.log.append(el);
  }
  function startConv(c) {
    c.started = true;
    c.log.textContent = '';
    c.messages = [];
    if (!c.mode) return askIntro(c);
    try { c.mode.intro?.(apiFor(c)); } catch (e) { console.warn('chat mode intro failed', e); }
  }
  function clearConv(c = conv) {
    c.busy?.abort();
    startConv(c);
    staleButtons(c);
    if (c.mode) for (const b of c.log.querySelectorAll('.fa-chat-act')) b.disabled = false;
  }
  function clear() { clearConv(conv); }
  function setBusy(on, c = conv) {
    if (c !== conv) return;
    send.textContent = on ? 'Stop' : 'Send';
    send.classList.toggle('fa-chat-stop', !!on);
    root.dataset.busy = on ? '1' : '';
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (conv.busy) { conv.busy.abort(); return; }
    const q = field.value.trim();
    if (!q) { field.focus(); return; }
    field.value = '';
    submit(q, conv);
  });
  function submit(text, c = conv) {
    if (!c.mode) return ask(text);
    return modeReply(c, text);
  }

  async function modeReply(c, text) {
    if (c.busy) c.busy.abort();
    const ctl = new AbortController();
    c.busy = ctl;
    setBusy(true, c);
    staleButtons(c);
    bubble('user', text, c);
    c.messages.push({ role: 'user', content: text });
    try { await c.mode.reply?.(text, apiFor(c, ctl.signal)); } catch (e) {
      if (e?.name !== 'AbortError') { console.warn('chat mode failed', e); say(c, `Something went wrong: ${e?.message || e}`); }
    }
    if (c.busy === ctl) { c.busy = null; setBusy(false, c); }
  }

  async function ask(question) {
    const c = convOf('ask');
    if (conv !== c) switchTo('ask');
    if (c.busy) c.busy.abort();
    const ctl = new AbortController();
    c.busy = ctl;
    setBusy(true, c);
    bubble('user', question, c);
    const reply = bubble('assistant', '…', c);
    reply.el.classList.add('fa-chat-thinking');
    // The manual text for this question (and the one before, for follow-ups like "and then?").
    // A follow-up with no words of its own ("and then?") borrows the question before it.
    const prev = c.messages.filter((m) => m.role === 'user').slice(-1).map((m) => m.content).join(' ');
    const query = terms(question).length ? question : `${question} ${prev}`;
    const ctx = contextFor(manual, query, CONTEXT_CHARS);
    let text = '';
    let usedModel = false;
    try {
      const engine = fake() || (await getEngine((p) => { modelNote = `Starting the helper… ${Math.floor(p * 100)}%`; showStatus(); }));
      modelNote = ''; showStatus();
      if (engine && !ctl.signal.aborted) {
        usedModel = true;
        const history = c.messages.slice(-HISTORY);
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
    c.messages.push({ role: 'user', content: question }, { role: 'assistant', content: text.slice(0, 1200) });
    if (c.busy === ctl) { c.busy = null; setBusy(false, c); }
    if (c === conv) scrollEnd();
  }

  // ---------------------------------------------------------------- modes (tabs)
  function renderTabs() {
    const list = allModes();
    tabs.textContent = '';
    tabs.hidden = list.length < 2;
    for (const m of list) {
      const b = h('button', { className: `fa-chat-tab${conv?.id === m.id ? ' on' : ''}`, textContent: m.label || m.id, role: 'tab', 'aria-selected': conv?.id === m.id ? 'true' : 'false', dataset: { mode: m.id } });
      b.addEventListener('click', (e) => { e.stopPropagation(); switchTo(m.id); });
      tabs.append(b);
    }
  }
  function switchTo(id) {
    if (!allModes().some((m) => m.id === id)) id = 'ask';
    const c = convOf(id);
    conv = c;
    for (const l of logs.children) l.hidden = l !== c.log;
    if (!c.started) startConv(c);
    root.dataset.conv = id;
    titleEl.textContent = c.mode ? `${c.mode.title || c.mode.label} · ${title}` : `Ask · ${title}`;
    field.placeholder = c.placeholder || ASK.placeholder;
    setBusy(!!c.busy, c);
    renderTabs();
    scrollEnd();
  }
  // A mode was added or removed, or what's offered changed (the game left its menus).
  function refreshModes() {
    if (conv && conv.id !== 'ask' && !allModes().some((m) => m.id === conv.id)) switchTo('ask');
    else renderTabs();
  }

  // ---------------------------------------------------------------- sizes and corners
  let place = null, area = null;
  const remember = (patch) => { try { store?.set('chat', { ...kept(), ...patch }); } catch { /* storage full */ } };
  function setCorner(c) { root.dataset.corner = c; remember({ corner: c }); place?.(); }
  function rememberSize(s) { remember({ [context()]: s }); }
  // The size kept for this context (menus: maximized unless changed; play: the game screen).
  function keptSize() { const s = kept()[context()]; return SIZES.includes(s) ? s : context() === 'menus' ? 'max' : 'full'; }
  let lastBig = 'full';
  function setSize(s) {
    if (s === 'mini') return collapse();
    const was = root.dataset.mode;
    root.dataset.mode = s; lastBig = s;
    rememberSize(s);
    place?.();
    if (was === 'mini') onExpand();
    scrollEnd();
  }
  function collapse() { field.blur(); root.dataset.mode = 'mini'; rememberSize('mini'); place?.(); onCollapse(); scrollEnd(); }
  function expand() { setSize(lastBig === 'max' && root.dataset.canmax === '1' ? 'max' : 'full'); }

  // Drag the collapsed panel by its title bar; it snaps to the nearest corner.
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (root.dataset.mode !== 'mini' || e.target.closest('button')) return;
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

  // The on-screen keyboard: while typing in a big panel, its bottom stays above the keyboard
  // (visualViewport), so the box being typed in is never hidden.
  const vv = globalThis.visualViewport || null;
  const typing = () => document.activeElement === field;
  const onViewport = () => { if (!root.hidden && root.dataset.mode !== 'mini') place?.(); };
  vv?.addEventListener('resize', onViewport);
  vv?.addEventListener('scroll', onViewport);
  // iOS scrolls the page to show a focused box, pushing the game up out of view: the page stays put (the
  // panel itself follows the keyboard, above)
  const unscroll = () => { if (!root.hidden && (window.scrollY || document.documentElement.scrollTop)) window.scrollTo(0, 0); };
  window.addEventListener('scroll', unscroll);
  field.addEventListener('focus', () => { unscroll(); requestAnimationFrame(unscroll); setTimeout(onViewport, 50); setTimeout(unscroll, 300); });
  field.addEventListener('blur', () => setTimeout(onViewport, 50));

  convOf('ask');
  switchTo('ask');
  refreshStatus();
  return {
    el: root,
    get open() { return !root.hidden; },
    get mode() { return root.dataset.mode; },        // the size: 'max' | 'full' | 'mini'
    get size() { return root.dataset.mode; },
    get conversation() { return conv.id; },
    get corner() { return root.dataset.corner; },
    keptSize,
    // areas: { max(), full(), game(), cover() } page rectangles ({ x, y, w, h }; cover may be null).
    setPlacement(areas) {
      area = areas.game;
      place = () => {
        const s = root.dataset.mode;
        const big = areas.max(), full = areas.full();
        root.dataset.canmax = big.h - full.h > 24 || big.w - full.w > 24 ? '1' : '0';
        if (s === 'mini') {
          const a = areas.game();
          const w = Math.round(Math.min(a.w - 8, Math.max(190, a.w * 0.46))), hh = Math.round(Math.min(a.h - 8, Math.max(120, a.h * 0.5)));
          const c = root.dataset.corner;
          Object.assign(root.style, {
            left: `${c.endsWith('l') ? a.x + 4 : a.x + a.w - w - 4}px`, top: `${c.startsWith('t') ? a.y + 4 : a.y + a.h - hh - 4}px`, width: `${w}px`, height: `${hh}px`,
          });
          head.style.paddingRight = '';
          return;
        }
        const a = { ...(s === 'max' ? big : full) };
        // the keyboard: keep the panel's bottom above it while typing
        if (vv && typing()) {
          // (normal size reaches right down to the keyboard's top; maximized keeps above it)
          const kb = (vv.offsetTop || 0) + vv.height, top = Math.max(a.y, vv.offsetTop || 0), bottom = s === 'full' && kb < innerHeight - 80 ? kb : Math.min(a.y + a.h, kb);
          if (bottom - top >= 140) { a.h = bottom - top; a.y = top; }
        }
        Object.assign(root.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.w}px`, height: `${a.h}px` });
        // what the phone draws over the page (the outer screen's status pill): the buttons stay clear of it
        const cv = areas.cover?.();
        const under = cv && cv.x < a.x + a.w && cv.x + cv.w > a.x && cv.y < a.y + 50 && cv.y + cv.h > a.y;
        head.style.paddingRight = under ? `${Math.round(a.x + a.w - cv.x) + 6}px` : '';
      };
      if (!root.hidden) place();
    },
    place() { place?.(); },
    // show({ size, mode, question }): size 'max' | 'full' | 'mini' (default: as kept); mode: a mode's id
    show({ mini = false, size = null, mode = null, question = null } = {}) {
      root.hidden = false;
      const s = mini ? 'mini' : SIZES.includes(size) ? size : keptSize();
      root.dataset.mode = s;
      if (s !== 'mini') lastBig = s;
      refreshModes();
      if (mode) switchTo(mode);
      place?.();
      showStatus();
      scrollEnd();
      if (question) ask(question);
      return s;
    },
    hide() { for (const c of convs.values()) c.busy?.abort(); field.blur(); root.hidden = true; },
    ask,
    say: (text, o) => say(conv, text, o),
    submit: (text) => submit(text, conv),
    clear,
    switchTo,
    refreshModes,
    minimize: collapse,
    collapse,
    expand,
    setSize,
    setCorner,
    focusInput() { field.focus({ preventScroll: true }); },
    destroy() { unsubscribe(); window.removeEventListener('scroll', unscroll); vv?.removeEventListener('resize', onViewport); vv?.removeEventListener('scroll', onViewport); root.remove(); },
    // One step of controller input while big (the game is paused).
    step(input) {
      if (document.activeElement === field) return;
      if (input.pressed('start') || input.pressed('b')) return onClose();
      if (input.pressed('x')) return collapse();
      const ring = [...tabs.querySelectorAll('button'), ...[...log().querySelectorAll('.fa-chat-acts, .fa-chat-chips')].slice(-1).flatMap((r) => [...r.querySelectorAll('button:not([disabled])')])].filter((b) => b.offsetParent !== null);
      const at = ring.indexOf(document.activeElement);
      if (input.pressed('left') || input.pressed('right')) {
        if (ring.length) ring[(at < 0 ? (input.pressed('right') ? 0 : ring.length - 1) : at + (input.pressed('right') ? 1 : -1) + ring.length) % ring.length].focus();
        return;
      }
      if (input.pressed('a') && at >= 0) { ring[at].click(); return; }
      if (input.pressed('y') || input.pressed('a')) { field.focus(); return; }
      if (input.held('down')) log().scrollTop += 6;
      if (input.held('up')) log().scrollTop -= 6;
    },
  };
}
