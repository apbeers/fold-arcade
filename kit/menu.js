// The menu frame's model: one way every menu in the arcade works (the kit's pause menu and every
// game's own menus, `k.menu`). Pure (no DOM): the page, what's highlighted, and what each button and
// key does, so Node bots drive a game's menus exactly as players do. kit/frame.js draws it (big,
// centred, clear of the status bar pill) and turns taps, clicks and hovers into the calls below.
//
// A page is plain data (or a function returning it, read again whenever it's shown, so values stay live):
//   { title, text: 'a line' | ['lines'], items: [...], back: () => {} | null, hint: '…' }
//   warn: 'what went wrong' (amber, under the title); code: { code, link } (its QR and words, beside the items);
//   people: [{ name, color, icon, you, host }] (who's here, above the items): kit/together.js's lobby
//   back: what B, Esc, ✕ and a tap outside do (default: the page before, or close); null: no way back
//   (a game's own main menu: START still opens the pause menu)
// An item:
//   { label, sub, pick() }                       a button (A / tap)
//   { label, sub, items: [...] }                 a fold: picking it shows or hides its items below it
//   { label, value, change(d) }                  a setting: ◀ ▶ (or a tap on its halves) change it by -1 / +1;
//                                                A or a tap in the middle steps it on (+1)
//   { label, kind: 'text', value, placeholder, input(text), max }   a text box (frame.js shows kit/textbox.js)
//   { label, kind: 'note' }                     a line of text between the buttons (never highlighted)
//   main: true (the big one), danger: true (red), off: true (shown, can't be picked), color, icon: '#hex',
//   pic: a picture's URL (a world's: in place of the icon), dot: '#hex' (a small light before the label)
//   row: 'name'  items next to each other with the same row share a line (◀ ▶ move between them)
//   more: { label: '✎', name: 'Edit', pick() }   a small second button on the item (X on a controller)
// look: 'clear' shows the game behind the menu (no dimming)
// long: true  a bag, a shop: more rows than fit (about six on a phone) scroll, and the words stay easy to read
//
//   const m = createMenu();  m.show(page) · push(page) · back() · close() · confirm({ title, text, yes, go })
//   m.open · m.page() (the page as shown) · m.items() · m.focus · m.step(input) (one step of buttons)
//   m.setTheme({ colours, fonts, shapes, sounds }) · m.theme: the look only (theme.js lists them; a game
//   sets `menuTheme` in its module, once). Pages, items and keys never depend on it.
//   m.activate(i, d) · m.choose(label) (tests: pick the item whose label starts with it) · m.rev (bumps on change)

export function createMenu({ sound = null, onClose = null } = {}) {
  let stack = [];          // [{ spec, focus }]
  let rev = 0;
  const unfolded = new Set();   // the labels of the folds that are open
  let editing = -1;        // the text item being typed in (frame.js focuses its box)
  let theme = null;        // the look (frame.js applies it; here only its sounds matter): see theme.js
  const bump = () => { rev++; };
  const top = () => stack[stack.length - 1] || null;
  const resolve = (spec) => {
    let p;
    try { p = typeof spec === 'function' ? spec() : spec; } catch (e) { console.warn('menu page failed', e); p = null; }
    p = p || { title: '', items: [] };
    // (a fold: its row, and what is in it right below while it is open)
    const items = (p.items || []).filter(Boolean).flatMap((it) => (!it.items ? [it] : [
      { ...it, fold: true, open: unfolded.has(it.label), pick() { if (!unfolded.delete(it.label)) unfolded.add(it.label); } },
      ...(unfolded.has(it.label) ? it.items.filter(Boolean) : [])]));
    return { ...p, items, text: p.text == null ? [] : Array.isArray(p.text) ? p.text.filter((t) => t != null && t !== '') : [p.text] };
  };
  const usable = (it) => !!it && !it.off && it.kind !== 'note';
  const click = () => { try { sound?.play?.(theme?.sounds?.select || 'select'); } catch { /* no sound */ } };

  function fixFocus(entry, items) {
    if (!items.length) { entry.focus = 0; return; }
    entry.focus = Math.max(0, Math.min(items.length - 1, entry.focus | 0));
    if (!usable(items[entry.focus])) {
      const i = items.findIndex(usable);
      if (i >= 0) entry.focus = i;
    }
  }
  function enter(spec, focus) {
    const e = { spec, focus: 0 };
    const items = resolve(spec).items;
    e.focus = focus != null ? focus : Math.max(0, items.findIndex((it) => usable(it) && it.main) >= 0 ? items.findIndex((it) => usable(it) && it.main) : items.findIndex(usable));
    fixFocus(e, items);
    return e;
  }

  // the rows of a page: [[index, ...], ...] (items with the same row next to each other share one)
  function rowsOf(items) {
    const rows = [];
    items.forEach((it, i) => {
      const last = rows[rows.length - 1];
      if (it.row && last && items[last[0]].row === it.row) last.push(i); else rows.push([i]);
    });
    return rows;
  }

  const api = {
    get open() { return stack.length > 0; },
    get rev() { return rev; },
    get depth() { return stack.length; },
    get editing() { return editing; },
    // The look of this menu (and the notices): set once by the game. Mechanics never depend on it.
    get theme() { return theme; },
    setTheme(t) { theme = t || null; bump(); return api; },
    get focus() { return top()?.focus ?? 0; },
    set focus(i) { const t = top(); if (!t) return; const items = api.items(); if (usable(items[i]) && t.focus !== i) { t.focus = i; bump(); } },
    page() { const t = top(); return t ? resolve(t.spec) : null; },
    items() { return api.page()?.items || []; },
    rows() { return rowsOf(api.items()); },
    // A new menu (replaces whatever was showing)
    show(spec, { focus } = {}) { stack = [enter(spec, focus)]; editing = -1; bump(); return api; },
    // A page over this one (B comes back here)
    // (a page already on top is not pushed again: B would only "go back" to the same page, and a game's main
    // menu, whose B pauses, would sit twice on the stack and stop the first Esc pausing)
    push(spec, { focus } = {}) {
      if (top() && top().spec === spec) { if (focus != null) top().focus = focus; editing = -1; bump(); return api; }
      stack.push(enter(spec, focus)); editing = -1; bump(); return api;
    },
    // Swap the page shown for another at the same depth
    replace(spec, { focus } = {}) { if (!stack.length) return api.show(spec, { focus }); stack[stack.length - 1] = enter(spec, focus); editing = -1; bump(); return api; },
    refresh() { bump(); },
    close() {
      if (!stack.length) return;
      stack = []; editing = -1; bump();
      try { onClose?.(); } catch (e) { console.warn(e); }
    },
    // B, Esc, ✕ or a tap outside: the page's own back, else the page before, else close
    canBack() { const p = api.page(); return !!p && p.back !== null; },
    back() {
      const p = api.page();
      if (!p) return false;
      if (editing >= 0) { editing = -1; bump(); return true; }
      if (p.back === null) return false;
      click();
      if (typeof p.back === 'function') { p.back(); bump(); return true; }
      if (stack.length > 1) { stack.pop(); bump(); return true; }
      api.close();
      return true;
    },
    // The page on top away, whatever its back does
    pop() { if (stack.length > 1) { stack.pop(); editing = -1; bump(); } else api.close(); },
    // Are you sure? Two buttons: yes (go) and Cancel; B cancels.
    confirm({ title, text = [], yes = 'OK', no = 'Cancel', danger = false, go }) {
      api.push({
        title, text, confirm: true,
        items: [
          { label: yes, danger, row: 'confirm', pick: () => { stack.pop(); bump(); go?.(); } },
          { label: no, row: 'confirm', pick: () => { api.back(); } },
        ],
      }, { focus: 1 });
      return api;
    },
    // Do what an item does: d = -1 / +1 for a setting's ◀ ▶ (a tap on its left or right half); none: A or a tap
    activate(i, d = 0) {
      const t = top();
      const items = api.items(), it = items[i];
      if (!t || !usable(it)) return false;
      t.focus = i;
      if (it.kind === 'text') { editing = i; click(); bump(); return true; }
      click();
      try {
        if (it.change && (d || !it.pick)) it.change(d || 1);
        else it.pick?.();
      } catch (e) { console.warn('menu item failed', e); }
      if (top()) fixFocus(top(), api.items());
      bump();
      return true;
    },
    // An item's small second button (more), X on a controller
    more(i) {
      const t = top(), it = api.items()[i];
      if (!t || !it?.more || it.off) return false;
      t.focus = i; click();
      try { it.more.pick(); } catch (e) { console.warn(e); }
      if (top()) fixFocus(top(), api.items());
      bump();
      return true;
    },
    // A text item's new text (frame.js, while typing)
    input(i, text) {
      const it = api.items()[i];
      if (!it || it.kind !== 'text') return;
      const v = String(text ?? '').slice(0, it.max || 40);
      try { it.input?.(v); } catch (e) { console.warn(e); }
      bump();
    },
    endEdit() { if (editing >= 0) { editing = -1; bump(); } },
    // tests and tools: activate the item whose label starts with this (d as in activate)
    choose(label, d = 0) {
      const i = api.items().findIndex((it) => String(it.label).startsWith(label));
      return i >= 0 && api.activate(i, d);
    },
    // Move the highlight: dy rows up or down, dx along a row (or change a setting)
    move(dx, dy) {
      const t = top();
      if (!t) return;
      const items = api.items(), rows = rowsOf(items);
      const r = rows.findIndex((row) => row.includes(t.focus)), col = Math.max(0, rows[r]?.indexOf(t.focus) ?? 0);
      if (dy) {
        for (let n = 1; n <= rows.length; n++) {
          const row = rows[(r + dy * n + rows.length * n) % rows.length];
          const pickIn = row[Math.min(col, row.length - 1)];
          const i = usable(items[pickIn]) ? pickIn : row.find((j) => usable(items[j]));
          if (i != null) { if (i !== t.focus) { t.focus = i; click(); bump(); } return; }
        }
        return;
      }
      if (dx) {
        const it = items[t.focus];
        if (it?.change && rows[r]?.length === 1) { api.activate(t.focus, dx); return; }
        const row = rows[r] || [];
        for (let n = col + dx; n >= 0 && n < row.length; n += dx) {
          if (usable(items[row[n]])) { t.focus = row[n]; click(); bump(); return; }
        }
      }
    },
    // One step of the controller / keyboard (the kit calls it while the menu is open)
    step(input) {
      if (!stack.length) return;
      if (editing >= 0) { if (input.pressed('b')) api.endEdit(); return; }   // typing: the text box has the keys (B on a controller stops)
      if (input.pressed('down')) api.move(0, 1);
      else if (input.pressed('up')) api.move(0, -1);
      else if (input.pressed('left')) api.move(-1, 0);
      else if (input.pressed('right')) api.move(1, 0);
      if (input.pressed('a') || input.keyPressed?.('Enter') || input.keyPressed?.('NumpadEnter')) api.activate(api.focus);
      else if (input.pressed('b')) api.back();
      else if (input.pressed('x') && api.items()[api.focus]?.more) api.more(api.focus);
      else {
        // a page's own shortcuts: keys: { x: fn, y: fn }
        const keys = api.page()?.keys || {};
        for (const k of ['x', 'y']) if (keys[k] && input.pressed(k)) { click(); keys[k](); bump(); break; }
      }
    },
  };
  return api;
}
