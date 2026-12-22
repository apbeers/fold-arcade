// The Guide for every game: the pause menu's help item and its viewer (manual.js), from the game's
// games/<id>/manual.js followed by the arcade's own pages (platform-manual.js). pause.js creates one and drives it:
//
//   help.has                      there is a Guide (show it in the menu)
//   help.open({ from, search })   the Guide (pauses the game); from: 'menu' | 'game', where closing it goes;
//                                 search: ready to type in its search box
//   help.escape()                 START / Escape while it's up: close it
//   help.place()                  re-place after the layout changed
//   help.closeAll()               the phone was turned or folded away: hide it
//
// kit hooks: hold(step) keeps the game paused with `step(input)` reading the controller,
// toMenu() shows the pause menu again, play() closes the menu so the game runs.

import { createManualViewer } from './manual.js';

let cssLoaded = false;
function loadCss() {
  if (cssLoaded || typeof document === 'undefined') return;
  cssLoaded = true;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./help.css', import.meta.url).href }));
}

export function createHelp({ title, manual, parent = document.body, area, hold, toMenu, play }) {
  if (!manual?.length) return { has: false, open() {}, escape() {}, place() {}, closeAll() {} };
  loadCss();
  let viewer = null, from = 'menu';
  const close = () => { viewer.hide(); if (from === 'game') play(); else toMenu(); };
  const place = () => { const r = area(); Object.assign(viewer.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); };
  return {
    has: true,
    open(o = {}) {
      from = o.from || 'menu';
      viewer ||= createManualViewer({ parent, title, manual, onClose: close });
      place();
      viewer.show();
      hold((input) => viewer.step(input));
      if (o.search) viewer.focusSearch();
    },
    escape() { if (!viewer?.open) return false; close(); return true; },
    place() { if (viewer?.open) place(); },
    closeAll() { viewer?.hide(); },
  };
}
