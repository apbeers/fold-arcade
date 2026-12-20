// Manual and Ask for every game: the pause menu's two help items, the Manual viewer
// (manual.js) and the helper chat (chat.js), from the game's games/<id>/manual.js.
// A game without a manual gets neither. kit.js creates one of these and drives it:
//
//   help.has                 the game has a manual (show Manual and Ask in the menu)
//   help.openManual(i?)      the viewer, at a topic if given (pauses the game)
//   help.openChat(o)         the helper ({ size, mode, question, from }): at the size kept for the game's
//                            menus or for play unless o.size says; big sizes pause the game, collapsed doesn't
//   help.closeChat()         close it (where it was opened from: the menu or the game)
//   help.escape()            START / Escape while a help screen is up: back to the pause menu
//   help.place()             re-place after the layout changed
//   help.closeAll()          the phone was turned or folded away: hide everything
//
// kit hooks: hold(step) keeps the game paused with `step(input)` reading the controller,
// toMenu() shows the pause menu again, play() closes the menu so the game runs.

import { createManualViewer } from './manual.js';
import { createChat } from './chat.js';

let cssLoaded = false;
function loadCss() {
  if (cssLoaded || typeof document === 'undefined') return;
  cssLoaded = true;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./help.css', import.meta.url).href }));
}

export function createHelp({ title, manual, parent = document.body, fullArea, maxArea = fullArea, chatArea = fullArea, gameArea, coverArea = () => null, hold, toMenu, play, modes = () => [], store = null, context = () => 'play' }) {
  if (!manual?.length) return { has: false, openManual() {}, openChat() { return false; }, closeChat() {}, refreshModes() {}, escape() {}, place() {}, closeAll() {}, get busy() { return false; } };
  loadCss();
  let viewer = null, chat = null;
  let chatFrom = 'menu';    // where closing the full-screen chat goes: 'menu' or 'game'
  let manualFrom = 'menu';  // where closing the manual goes: 'menu', or back to the 'chat' that opened it

  const getViewer = () => (viewer ||= createManualViewer({
    parent, title, manual,
    onClose: () => { viewer.hide(); if (manualFrom === 'chat') openChat({ from: chatFrom }); else toMenu(); },
    onAsk: (i) => { viewer.hide(); openChat({ question: manual[i] ? `Explain "${manual[i].title}"` : null }); },
  }));
  const getChat = () => {
    if (chat) return chat;
    chat = createChat({
      parent, title, manual,
      modes, store, context,
      onClose: () => closeChat(),
      onCollapse: () => { chatFrom = 'game'; play(); },
      onExpand: () => { hold((input) => chat.step(input)); },
      openManualAt: (i) => { const from = chat.mode === 'mini' ? 'game' : chatFrom; chat.hide(); openManual(i, 'chat'); chatFrom = from; },
    });
    chat.setPlacement({ max: maxArea, full: chatArea, game: gameArea, cover: coverArea });
    return chat;
  };

  function openManual(i = null, from = 'menu') {
    manualFrom = from;
    if (chat?.open && chat.mode !== 'mini') chat.hide();
    const v = getViewer();
    place(v.el, fullArea());
    v.show(i);
    hold((input) => v.step(input));
  }
  function openChat({ question = null, from = 'menu', size = null, mode = null } = {}) {
    if (viewer?.open) viewer.hide();
    const c = getChat();
    chatFrom = from;
    const s = c.show({ question, size, mode });
    if (s === 'mini') { chatFrom = 'game'; play(); } else hold((input) => c.step(input));
    return s;                                   // the size it opened in (truthy)
  }
  function closeChat() {
    if (!chat?.open) return;
    const from = chat.mode === 'mini' ? 'game' : chatFrom;
    chat.hide();
    if (from === 'menu') toMenu(); else play();
  }

  return {
    has: true,
    openManual,
    openChat,
    closeChat,
    refreshModes() { chat?.refreshModes(); },
    get viewer() { return viewer; },
    get chat() { return chat; },
    escape() {
      if (viewer?.open) { viewer.hide(); manualFrom = 'menu'; toMenu(); return true; }
      if (chat?.open && chat.mode !== 'mini') { closeChat(); return true; }
      return false;
    },
    place() {
      if (viewer?.open) place(viewer.el, fullArea());
      chat?.place();
    },
    closeAll() { viewer?.hide(); chat?.hide(); },
  };
}

function place(el, r) {
  Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}
