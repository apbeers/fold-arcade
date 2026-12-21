// The Guide: a game's manual (games/<id>/manual.js) and then the arcade's own pages (platform-manual.js,
// marked platform: true) over the game screen, opened from the pause menu. A list of topics with a search
// box, and one page per topic.
//
//   touch: tap a topic, scroll with a finger, ‹ Topics goes back, ✕ closes
//   controller: up / down choose (or scroll a page), A opens, left / right turn pages,
//               B goes back (and closes from the list), Y searches, X asks the helper, START closes
//
// Created by help.js, which the kit (kit.js) drives; games never touch it.

import { searchManual } from './manual-data.js';

export function h(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [key, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (key === 'dataset') Object.assign(n.dataset, v);
    else if (key.startsWith('on')) n.addEventListener(key.slice(2), v);
    else if (key === 'className' || key === 'textContent' || key === 'hidden' || key === 'type' || key === 'placeholder' || key === 'value' || key === 'title') n[key] = v;
    else n.setAttribute(key, v);
  }
  n.append(...children.filter((c) => c != null && c !== false));
  return n;
}

// Touch scrolling inside a panel. The kit stops the page from scrolling (it cancels every
// touchmove, and selection) so the game never drags; a panel keeps its own touches.
export function ownTouches(el) {
  for (const ev of ['touchmove', 'selectstart', 'gesturestart']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  // The keyboard types into the panel's text boxes, not into the game.
  for (const ev of ['keydown', 'keyup']) {
    el.addEventListener(ev, (e) => {
      if (!e.target.matches?.('input, textarea') || e.key === 'Escape') return;   // (Esc still closes the panel)
      e.stopPropagation();
    });
  }
}

export function createManualViewer({ parent, title, manual, onClose, onAsk }) {
  const root = h('div', { id: 'fa-manual', className: 'fa-help fa-manual', hidden: true, role: 'dialog', 'aria-label': `${title} guide` });
  ownTouches(root);
  const search = h('input', { className: 'fa-help-search', type: 'search', placeholder: 'Search the Guide', 'aria-label': 'Search the Guide', enterkeyhint: 'search', autocomplete: 'off' });
  const askBtn = h('button', { className: 'fa-help-btn', textContent: 'Ask', title: 'Ask the helper (X)', onclick: () => onAsk(view === 'page' ? pageIndex : null) });
  const closeBtn = h('button', { className: 'fa-help-btn fa-help-close', textContent: '✕', title: 'Close (B)', 'aria-label': 'Close', onclick: () => onClose() });
  const head = h('div', { className: 'fa-help-head' }, h('div', { className: 'fa-help-title', textContent: 'Guide' }), search, askBtn, closeBtn);
  const list = h('div', { className: 'fa-manual-list fa-help-scroll' });
  const page = h('div', { className: 'fa-manual-page fa-help-scroll', hidden: true });
  const hint = h('div', { className: 'fa-help-hint' });
  root.append(head, list, page, hint);
  parent.append(root);

  let view = 'list';         // 'list' | 'page'
  let items = [];            // [{ i, section }] shown in the list
  let sel = 0;               // highlighted row in the list
  let pageIndex = -1;        // section on the page

  function renderList() {
    items = searchManual(manual, search.value);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.textContent = '';
    if (!items.length) list.append(h('div', { className: 'fa-help-empty', textContent: `Nothing in the Guide matches “${search.value.trim()}”.` }));
    const words = (search.value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
    items.forEach(({ i, section }, n) => {
      // the arcade's own pages after the game's, under a heading of their own
      if (section.platform && !items[n - 1]?.section.platform) list.append(h('div', { className: 'fa-manual-group', textContent: 'Fold Arcade' }));
      const b = h('button', { className: 'fa-manual-topic', dataset: { i } },
        h('span', { className: 'fa-manual-topic-title', textContent: section.title }),
        h('span', { className: 'fa-manual-topic-snip', textContent: snippet(section.body, words) }));
      b.addEventListener('click', () => openPage(i));
      b.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && sel !== n) { sel = n; highlight(); } });
      list.append(b);
    });
    highlight();
    setHint();
  }
  function highlight() {
    [...list.querySelectorAll('.fa-manual-topic')].forEach((b, n) => b.classList.toggle('sel', n === sel));
    list.querySelectorAll('.fa-manual-topic')[sel]?.scrollIntoView?.({ block: 'nearest' });
  }
  function openPage(i) {
    pageIndex = i;
    view = 'page';
    const s = manual[i];
    page.textContent = '';
    const nav = h('div', { className: 'fa-manual-nav' },
      h('button', { className: 'fa-help-btn', textContent: '‹ Topics', onclick: () => showList() }),
      h('span', { className: 'fa-manual-count', textContent: `${i + 1} / ${manual.length}` }),
      h('button', { className: 'fa-help-btn', textContent: '◀', 'aria-label': 'Previous topic', disabled: i === 0 ? '' : null, onclick: () => turn(-1) }),
      h('button', { className: 'fa-help-btn', textContent: '▶', 'aria-label': 'Next topic', disabled: i === manual.length - 1 ? '' : null, onclick: () => turn(1) }));
    page.append(nav, h('h2', { className: 'fa-manual-h', textContent: s.title }));
    for (const para of s.body.split('\n')) page.append(h('p', { className: 'fa-manual-p', textContent: para }));
    page.append(h('button', { className: 'fa-help-btn fa-manual-ask', textContent: `Ask about “${s.title}”`, onclick: () => onAsk(i) }));
    page.hidden = false; list.hidden = true;
    page.scrollTop = 0;
    setHint();
  }
  function turn(d) { const i = pageIndex + d; if (i >= 0 && i < manual.length) openPage(i); }
  function showList() {
    view = 'list';
    page.hidden = true; list.hidden = false;
    const n = items.findIndex((it) => it.i === pageIndex);
    if (n >= 0) sel = n;
    highlight();
    setHint();
  }
  function setHint() {
    hint.textContent = view === 'list' ? '↑↓ choose · A open · Y search · X ask · B close' : '↑↓ scroll · ◀▶ topics · B back · X ask';
  }

  search.addEventListener('input', () => { sel = 0; if (view !== 'list') showList(); renderList(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { search.blur(); if (items[0]) openPage(items[sel]?.i ?? items[0].i); }
    if (e.key === 'Escape') { search.blur(); e.stopPropagation(); }   // (Esc leaves the search box; again closes the manual)
    if (e.key === 'ArrowDown') { search.blur(); }
  });

  return {
    el: root,
    get open() { return !root.hidden; },
    get view() { return view; },
    get page() { return pageIndex; },
    show(i = null) {
      root.hidden = false;
      if (i != null && manual[i]) { renderList(); openPage(i); } else { renderList(); showList(); }
    },
    hide() { root.hidden = true; search.blur(); },
    focusSearch() { if (view !== 'list') showList(); search.focus(); },
    // One step of controller input while the viewer is open (the game is paused).
    step(input) {
      if (document.activeElement === search) return;
      if (input.pressed('start')) return onClose();
      if (input.pressed('x')) return onAsk(view === 'page' ? pageIndex : null);
      if (view === 'list') {
        if (input.pressed('down') && items.length) { sel = (sel + 1) % items.length; highlight(); }
        if (input.pressed('up') && items.length) { sel = (sel - 1 + items.length) % items.length; highlight(); }
        if ((input.pressed('a') || input.pressed('right')) && items[sel]) openPage(items[sel].i);
        else if (input.pressed('y')) search.focus();
        else if (input.pressed('b')) { if (search.value) { search.value = ''; renderList(); } else onClose(); }
      } else {
        if (input.held('down')) page.scrollTop += 6;
        if (input.held('up')) page.scrollTop -= 6;
        if (input.pressed('right') || input.pressed('a')) turn(1);
        if (input.pressed('left')) turn(-1);
        if (input.pressed('b')) showList();
        if (input.pressed('y')) { showList(); search.focus(); }
      }
    },
  };
}

// The start of a section's text, or the part around the first searched word.
function snippet(body, words) {
  const flat = body.replace(/\n/g, ' ');
  const low = flat.toLowerCase();
  const at = words.map((w) => low.indexOf(w)).filter((n) => n >= 0).sort((a, b) => a - b)[0];
  if (at == null || at < 40) return flat.slice(0, 90) + (flat.length > 90 ? '…' : '');
  return '…' + flat.slice(at - 30, at + 60) + '…';
}
