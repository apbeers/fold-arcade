// Guide and Ask for every game: the pause menu's two help items, the Guide viewer (manual.js) and the helper
// chat (chat.js), from the game's games/<id>/manual.js followed by the arcade's own pages (platform-manual.js),
// so every game has them. kit.js creates one of these and drives it:
//
//   help.has                 there is a Guide (show Guide and Ask in the menu)
//   help.openManual(i?)      the Guide, at a topic if given (pauses the game)
//   help.openChat()          Ask, the whole screen (pauses the game)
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

export function createHelp({ title, manual, parent = document.body, fullArea, chatArea = fullArea, gameArea, hold, toMenu, play }) {
  if (!manual?.length) return { has: false, openManual() {}, openChat() {}, escape() {}, place() {}, closeAll() {}, get busy() { return false; } };
  loadCss();
  let viewer = null, chat = null;
  let chatFrom = 'menu';    // where closing the full-screen chat goes: 'menu' or 'game'
  let manualFrom = 'menu';  // where closing the manual goes: 'menu', the 'game' (opened from it), or back to the 'chat' that opened it

  const getViewer = () => (viewer ||= createManualViewer({
    parent, title, manual,
    onClose: () => { viewer.hide(); if (manualFrom === 'chat') openChat({ from: chatFrom }); else if (manualFrom === 'game') play(); else toMenu(); },
    onAsk: (i) => { viewer.hide(); openChat({ question: manual[i] ? `Explain "${manual[i].title}"` : null }); },
  }));
  const getChat = () => {
    if (chat) return chat;
    chat = createChat({
      parent, title, manual,
      onClose: () => { const from = chat.mode === 'mini' ? 'game' : chatFrom; chat.hide(); if (from === 'menu') toMenu(); else play(); },
      onMinimize: () => { chatFrom = 'game'; play(); },
      onExpand: () => { hold((input) => chat.step(input)); },
      openManualAt: (i) => { const from = chat.mode === 'mini' ? 'game' : chatFrom; chat.hide(); openManual(i, 'chat'); chatFrom = from; },
    });
    chat.setPlacement((full) => (full ? chatArea() : gameArea()), gameArea);
    return chat;
  };

  function openManual(i = null, from = 'menu') {
    manualFrom = from;
    if (chat?.open && chat.mode === 'full') chat.hide();
    const v = getViewer();
    place(v.el, fullArea());
    v.show(i);
    hold((input) => v.step(input));
  }
  function openChat({ question = null, from = 'menu' } = {}) {
    if (viewer?.open) viewer.hide();
    const c = getChat();
    chatFrom = from;
    c.show({ question });
    hold((input) => c.step(input));
  }

  return {
    has: true,
    openManual,
    openChat,
    get viewer() { return viewer; },
    get chat() { return chat; },
    escape() {
      if (viewer?.open) { const from = manualFrom; viewer.hide(); manualFrom = 'menu'; if (from === 'game') play(); else toMenu(); return true; }
      if (chat?.open && chat.mode === 'full') { chat.hide(); if (chatFrom === 'game') play(); else toMenu(); return true; }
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
