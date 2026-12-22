// The kit's code screen, over the game: net.askCode() resolves to what was scanned or typed (or null),
// net.showInvite(code, { link }) shows a code as a QR and words. Online play (kit/online.js, kit/duo.js) uses
// both; net.close() puts it away.

import { qrCanvas, startCamera } from './qr.js';

function h(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  Object.assign(n, attrs);
  n.append(...children);
  return n;
}

// ---------------------------------------------------------------- the screen

export function createNet({ parent, placeOver, onOpenChange = () => {} }) {
  const box = h('div', { id: 'fa-net', hidden: true });
  const panel = h('div', { className: 'fa-net-panel' });   // the card (the kit's frame look, like the share screens)
  parent.append(box);
  let session = null;      // { cancel }
  const net = { open: false, close, askCode, showInvite };

  // One box that shows something, with ✕.
  function dialog(title, help, fill) {
    session?.cancel();
    return new Promise((resolve) => {
      let done = false, camera = null, timer = 0;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer); camera?.getTracks().forEach((t) => t.stop());
        box.hidden = true; box.innerHTML = '';
        net.open = false; session = null; onOpenChange(false);
        resolve(v);
      };
      session = { cancel: () => finish(null) };
      net.open = true; onOpenChange(true);
      placeOver(box);
      box.hidden = false;
      const closeBtn = h('button', { className: 'fa-net-close', textContent: '✕' });
      closeBtn.onclick = () => finish(null);
      const stage = h('div', { className: 'fa-net-stage' }), row = h('div', { className: 'fa-net-row' });
      panel.replaceChildren(closeBtn, h('div', { className: 'fa-net-title', textContent: title }), stage, h('div', { className: 'fa-net-help', textContent: help }), row);
      box.replaceChildren(panel);
      fill({ stage, row, finish, camera: (s) => { camera = s; }, later: (fn, ms) => { timer = setTimeout(fn, ms); }, done: () => done });
    });
  }
  // "Scan or type a code": resolves to what was scanned or typed (a QR's text: a link or the words), or null.
  function askCode({ title = 'Join with a code', help = 'Scan a friend’s code, or type its words.', want = /#w=|^[a-z]+([\s_.,-]+[a-z]+){3}$/i } = {}) {
    return dialog(title, help, ({ stage, row, finish, camera }) => {
      const video = h('video', { className: 'fa-net-video', playsInline: true, muted: true, autoplay: true });
      const input = h('input', { className: 'fa-net-paste', placeholder: 'four words, like otter-maple-ruby-cedar', autocomplete: 'off', autocapitalize: 'none' });
      input.onkeydown = (e) => { if (e.key === 'Enter' && input.value.trim()) finish(input.value.trim()); };
      stage.replaceChildren(video, input);
      row.replaceChildren(h('button', { textContent: 'Join', onclick: () => input.value.trim() && finish(input.value.trim()) }));
      const cam = startCamera(video, { onCode: (text) => { if (want.test(text)) finish(text); }, onFail: () => video.remove() });
      camera({ getTracks: () => [{ stop: () => cam.stop() }] });
    });
  }
  // Show an invite: its QR (a link a phone's camera opens) and its words, to read out or copy.
  // waiting: no Done button (kit/duo.js closes it when the friend is in)
  function showInvite(code, { title = 'Invite a friend', help = 'They scan this, or type the words in Join with a code.', link = code, waiting = false } = {}) {
    return dialog(title, help, ({ stage, row, finish }) => {
      const words = h('div', { className: 'fa-net-title', textContent: code });
      stage.replaceChildren(qrCanvas(link, { cls: 'fa-net-qr', ecc: 'L' }), words);
      row.replaceChildren(h('button', { textContent: 'Copy', onclick: () => navigator.clipboard?.writeText(code).catch(() => {}) }), ...(waiting ? [] : [h('button', { textContent: 'Done', onclick: () => finish(true) })]));
    });
  }

  function close() { session?.cancel(); }

  return net;
}
