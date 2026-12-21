// Chat while playing online (a game turns it on with `chat: true`; kit/online.js carries the lines through
// the server, which never stores them). Over the game screen: the last lines fade in and out at the bottom
// left, and a chat button opens a small floating panel (the helper's panel style, help.css) with one-tap
// messages, a text box (120 characters), who's here with a Mute switch each, and the recent lines. The game
// keeps running underneath; typing never reaches the game.
//
//   const talk = createTalk({ parent, placeOver })   talk.attach(room) / talk.detach()   talk.open() / close()

import { h, ownTouches } from './manual.js';
import { QUICK } from './online.js';

const SHOW_MS = 9000;      // a line stays this long over the game (then fades)

export function createTalk({ parent, placeOver, onOpenChange = () => {} }) {
  const lines = h('div', { className: 'fa-talk-lines', 'aria-live': 'polite' });
  const btn = h('button', { className: 'fa-talk-btn', textContent: '💬', title: 'Chat', 'aria-label': 'Chat' });
  const layer = h('div', { id: 'fa-talk', hidden: true }, lines, btn);
  const log = h('div', { className: 'fa-help-scroll fa-talk-log' });
  const input = h('input', { className: 'fa-help-search fa-talk-input', placeholder: 'Say something', maxlength: '120', autocomplete: 'off', enterkeyhint: 'send' });
  const send = h('button', { className: 'fa-help-btn', textContent: 'Send' });
  const quick = h('div', { className: 'fa-talk-quick' });
  const who = h('div', { className: 'fa-talk-who' });
  const close = h('button', { className: 'fa-help-btn fa-help-close', textContent: '✕', title: 'Close', 'aria-label': 'Close chat' });
  const panel = h('div', { id: 'fa-talk-panel', className: 'fa-help fa-talk-panel', hidden: true, role: 'dialog', 'aria-label': 'Chat' },
    h('div', { className: 'fa-help-head' }, h('div', { className: 'fa-help-title', textContent: 'Chat' }), h('div', { style: 'flex:1' }), close),
    quick, h('div', { className: 'fa-talk-row' }, input, send), log, who);
  ownTouches(panel);
  parent.append(layer, panel);

  let room = null, off = null;
  const T = {
    get isOpen() { return !panel.hidden; },
    attach(r) {
      if (room === r) return;
      T.detach();
      room = r;
      off = r.onChat((l) => { show(l); if (T.isOpen) fill(); });
      layer.hidden = false;
      place();
    },
    detach() { off?.(); off = null; room = null; layer.hidden = true; lines.replaceChildren(); T.close(); },
    open() { if (!room) return; panel.hidden = false; place(); fill(); onOpenChange(true); },
    close() { if (panel.hidden) return; panel.hidden = true; input.blur(); onOpenChange(false); },
    place,
  };
  function place() {
    if (layer.hidden) return;
    placeOver(layer);
    if (panel.hidden) return;
    // the panel floats over the lower part of the game screen
    placeOver(panel);
    const top = parseFloat(panel.style.top), ht = parseFloat(panel.style.height);
    Object.assign(panel.style, { top: `${top + ht * 0.3}px`, height: `${ht * 0.7}px`, paddingTop: '0px' });
  }
  const text = (l) => (l.kind === 'join' ? `${l.name} joined` : l.kind === 'leave' ? `${l.name} left` : `${l.name}: ${l.text}`);
  function show(l) {
    const el = h('div', { className: `fa-talk-line fa-talk-${l.kind}`, textContent: text(l) });
    lines.append(el);
    while (lines.children.length > 5) lines.firstChild.remove();
    setTimeout(() => el.classList.add('fa-talk-old'), SHOW_MS);
    setTimeout(() => el.remove(), SHOW_MS + 800);
  }
  function say(t) {
    if (!room?.say(t)) { input.placeholder = 'A moment…'; setTimeout(() => { input.placeholder = 'Say something'; }, 1000); return false; }
    return true;
  }
  function fill() {
    if (!room) return;
    quick.replaceChildren(...QUICK.map((q) => h('button', { className: 'fa-help-btn', textContent: q, onclick: () => say(q) })));
    log.replaceChildren(...room.chat.slice(-30).map((l) => h('div', { className: `fa-talk-line fa-talk-${l.kind}`, textContent: text(l) })));
    log.scrollTop = log.scrollHeight;
    const me = room.here.find((e) => e.device === room.me)?.player;
    const seen = new Set();
    who.replaceChildren(...room.here.filter((e) => e.player !== me && !seen.has(e.player) && seen.add(e.player)).map((e) => {
      const muted = room.muted.has(e.player);
      return h('div', { className: 'fa-talk-person' }, h('span', { textContent: e.name, style: `color:${e.color || '#e6e9ef'}` }),
        h('button', { className: 'fa-help-btn', textContent: muted ? 'Unmute' : 'Mute', onclick: () => { room.mute(e.player, !muted); fill(); } }));
    }));
  }
  const submit = () => { if (input.value.trim() && say(input.value)) input.value = ''; };
  send.onclick = submit;
  input.onkeydown = (e) => { if (e.key === 'Enter') submit(); else if (e.key === 'Escape') T.close(); };
  btn.onclick = () => (T.isOpen ? T.close() : T.open());
  close.onclick = () => T.close();
  return T;
}
