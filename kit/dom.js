// Small helpers for the kit's own pages and panels (games never touch the DOM).

// h('button', { className: 'x', onclick: fn }, 'text', child): an element, its attributes and what's in it.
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
