// The small round-the-corner buttons over the game screen: chat, "?" (help), and what a game adds (k.corner). They
// share one place, the bottom right, in one row or, where a screen is narrow, two: chat in the corner, the others
// left of it and above. They stay in the free strip a game leaves beside its own HUD (`corner`, in game pixels),
// so none covers a hotbar, or another button.
//
//   const b = k.corner.button({ id: 'here', icon: '📍', label: 'I’m here', order: 3, tap() {...} })
//   b.show(true)   b.light(true)      (cheap to call every frame: only a change touches the page)
//
// order: 1 is nearest the corner (chat 1, help 2, a game's own from 3).

import { h, ownTouches } from './dom.js';

export function createCorner({ parent, placeOver, free }) {
  const row = h('div', { className: 'fa-corner-row' });
  const layer = h('div', { id: 'fa-corner' }, row);
  parent.append(layer);
  const all = [];
  return {
    button({ id, icon, label, order = 3, tap, className = '' }) {
      const el = h('button', { className: `fa-corner-btn ${className}`.trim(), textContent: icon, title: label, 'aria-label': label, hidden: true });
      el.dataset.corner = id;
      ownTouches(el);
      el.onclick = (e) => { el.blur(); tap(e); };
      const was = all.findIndex((x) => x.el.dataset.corner === id);      // (a game started again makes its own again)
      if (was >= 0) all.splice(was, 1);
      all.push({ el, order });
      all.sort((a, b) => a.order - b.order);
      row.replaceChildren(...all.map((x) => x.el));
      let shown = false, lit = false;
      return {
        el,
        show(on) { if (on !== shown) { shown = on; el.hidden = !on; } },
        light(on) { if (on !== lit) { lit = on; el.classList.toggle('lit', on); el.setAttribute('aria-pressed', String(on)); } },
      };
    },
    // after a layout: scale is how big a game pixel is, side the width left of and right of the game's own screen
    place(scale, side) {
      placeOver(layer);
      layer.style.paddingTop = '0px';
      row.style.maxWidth = free ? `${Math.max(44, Math.floor(free * scale + side))}px` : '60%';
    },
  };
}
