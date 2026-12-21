// Two phones, no server: a WebRTC data channel set up by scanning QR codes.
//
//   const link = await k.net.host();   // shows a QR code, then scans the other phone's reply
//   const link = await k.net.join();   // scans the host's QR code, then shows a reply to scan
//   link.send({ any: 'json' });        // to the other phone
//   for (const msg of link.receive()) ...   // what arrived since the last call (poll each step)
//   link.open / link.closed            // state; link.close() hangs up
//   link.isHost                        // true on the phone that hosted
//
// Both phones must be on the same Wi-Fi, or one on the other's personal hotspot. The
// connection details (the WebRTC offer and answer) travel as QR codes: deflated SDP, cut
// down to the lines a data channel needs. A text code can be copied and pasted instead,
// for computers (and the tests). The pairing screen is the kit's own, over the game
// screen; host()/join() reject with 'cancelled' if the player closes it.
//
// iOS drops the connection when the app goes to the background: games should treat
// link.closed as "the other phone left" and offer to pair again.
//
// The same screen asks for and shows online play's invite codes (kit/online.js): net.askCode() resolves to
// what was scanned or typed (or null), net.showInvite(code, { link }) shows it as a QR and words.

import { jsQR, qrcode } from './vendor/qr.min.js';

const PREFIX = 'FA1';
const KEEP = /^(v=|o=|s=|t=|m=|c=|a=(group|msid-semantic|ice-ufrag|ice-pwd|ice-options|fingerprint|setup|mid|sctp-port|max-message-size|candidate))/;
const GATHER_MS = 2500;
const FRAG = 16000;

function h(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  Object.assign(n, attrs);
  n.append(...children);
  return n;
}

// ---------------------------------------------------------------- SDP <-> short code

function trimSdp(sdp) {
  return sdp.split(/\r?\n/).filter((l) => KEEP.test(l) && !/ tcp /i.test(l)).join('\n');
}

async function deflate(text) {
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const buf = new Uint8Array(await new Response(s).arrayBuffer());
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function inflate(code) {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(s).text();
}

export async function encodeDesc(desc) {
  return `${PREFIX}${desc.type === 'offer' ? 'O' : 'A'}${await deflate(trimSdp(desc.sdp))}`;
}

export async function decodeDesc(code) {
  code = String(code).trim();
  if (!code.startsWith(PREFIX)) throw new Error('not a Fold Arcade code');
  const type = code[PREFIX.length] === 'O' ? 'offer' : 'answer';
  const sdp = (await inflate(code.slice(PREFIX.length + 1))).split('\n').join('\r\n') + '\r\n';
  return { type, sdp };
}

// ---------------------------------------------------------------- the link

class Link {
  constructor(pc, channel, isHost) {
    this.pc = pc; this.isHost = isHost;
    this.queue = [];
    this.open = false; this.closed = false;
    this.ready = new Promise((res) => { this._ready = res; });
    this._attach(channel);
    pc.addEventListener('connectionstatechange', () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) this._close();
    });
  }
  _attach(ch) {
    if (!ch) return;
    this.channel = ch;
    ch.onopen = () => { this.open = true; this._ready(this); };
    ch.onclose = () => this._close();
    ch.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; /* not ours */ }
      // a big message arrives in pieces (see send)
      if (m && m._fr != null) {
        const parts = (this.parts ||= new Map());
        const got = parts.get(m._fr) || [];
        got[m.i] = m.s;
        if (got.filter((x) => x != null).length < m.n) { parts.set(m._fr, got); return; }
        parts.delete(m._fr);
        try { m = JSON.parse(got.join('')); } catch { return; }
      }
      this.queue.push(m);
    };
    if (ch.readyState === 'open') ch.onopen();
  }
  _close() {
    if (this.closed) return;
    this.open = false; this.closed = true;
    try { this.channel?.close(); this.pc.close(); } catch { /* already gone */ }
  }
  // Any plain JSON. Messages over 16 KB go in pieces, since phones limit a message's size.
  send(msg) {
    if (!this.open) return false;
    try {
      const s = JSON.stringify(msg);
      if (s.length <= FRAG) this.channel.send(s);
      else {
        const id = (this.fragId = (this.fragId || 0) + 1), n = Math.ceil(s.length / FRAG);
        for (let i = 0; i < n; i++) this.channel.send(JSON.stringify({ _fr: id, i, n, s: s.slice(i * FRAG, (i + 1) * FRAG) }));
      }
      return true;
    } catch { this._close(); return false; }
  }
  // How much is waiting to go out (to hold back big transfers).
  get buffered() { return this.channel?.bufferedAmount || 0; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() { this._close(); }
}

function newPeer() {
  // No STUN: on one Wi-Fi (or a hotspot) host candidates are all we need, and it means
  // pairing works with no internet at all.
  return new RTCPeerConnection({ iceServers: [] });
}

function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((res) => {
    const t = setTimeout(res, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}

// The two halves, without any screens (also used by the tests).
export async function makeOffer() {
  const pc = newPeer();
  const ch = pc.createDataChannel('game', { ordered: true });
  const link = new Link(pc, ch, true);
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  return { link, code: await encodeDesc(pc.localDescription), accept: async (answerCode) => {
    await pc.setRemoteDescription(await decodeDesc(answerCode));
  } };
}

export async function makeAnswer(offerCode) {
  const offer = await decodeDesc(offerCode);
  if (offer.type !== 'offer') throw new Error('that is a reply code: scan the host’s code');
  const pc = newPeer();
  const link = new Link(pc, null, false);
  pc.ondatachannel = (e) => link._attach(e.channel);
  await pc.setRemoteDescription(offer);
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { link, code: await encodeDesc(pc.localDescription) };
}

// A QR code of some text, as a canvas.
function qrCanvas(text) {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount(), c = h('canvas', { className: 'fa-net-qr', width: (n + 8) * 4, height: (n + 8) * 4 });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * 4, (y + 4) * 4, 4, 4);
  return c;
}

// ---------------------------------------------------------------- the pairing screen

export function createNet({ parent, placeOver, onOpenChange = () => {} }) {
  const box = h('div', { id: 'fa-net', hidden: true });
  parent.append(box);
  let session = null;      // { cancel }
  // host() / join(): one link at a time (it replaces net.link). pair(asHost): one more link,
  // leaving the others alone (Session uses this to bring in several phones).
  const net = { link: null, pairing: false, host: () => pair(true), join: () => pair(false), pair: (asHost) => pair(asHost, true), close, askCode, showInvite };

  // The same screen for online play's codes (kit/online.js): one box that shows something, with ✕.
  function dialog(title, help, fill) {
    session?.cancel();
    return new Promise((resolve) => {
      let done = false, camera = null, timer = 0;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer); camera?.getTracks().forEach((t) => t.stop());
        box.hidden = true; box.innerHTML = '';
        net.pairing = false; session = null; onOpenChange(false);
        resolve(v);
      };
      session = { cancel: () => finish(null) };
      net.pairing = true; onOpenChange(true);
      placeOver(box);
      box.hidden = false;
      const closeBtn = h('button', { className: 'fa-net-close', textContent: '✕' });
      closeBtn.onclick = () => finish(null);
      const stage = h('div', { className: 'fa-net-stage' }), row = h('div', { className: 'fa-net-row' });
      box.replaceChildren(closeBtn, h('div', { className: 'fa-net-title', textContent: title }), stage, h('div', { className: 'fa-net-help', textContent: help }), row);
      fill({ stage, row, finish, camera: (s) => { camera = s; }, later: (fn, ms) => { timer = setTimeout(fn, ms); }, done: () => done });
    });
  }
  // "Scan or type a code": resolves to what was scanned or typed (a QR's text: a link or the words), or null.
  function askCode({ title = 'Join with a code', help = 'Scan a friend’s code, or type its words.', want = /#w=|^[a-z]+([\s_.,-]+[a-z]+){3}$/i } = {}) {
    return dialog(title, help, ({ stage, row, finish, camera, later, done }) => {
      const video = h('video', { className: 'fa-net-video', playsInline: true, muted: true, autoplay: true });
      const input = h('input', { className: 'fa-net-paste', placeholder: 'four words, like otter-maple-ruby-cedar', autocomplete: 'off', autocapitalize: 'none' });
      input.onkeydown = (e) => { if (e.key === 'Enter' && input.value.trim()) finish(input.value.trim()); };
      stage.replaceChildren(video, input);
      row.replaceChildren(h('button', { textContent: 'Join', onclick: () => input.value.trim() && finish(input.value.trim()) }));
      if (!navigator.mediaDevices?.getUserMedia) return;
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((stream) => {
        if (done()) { stream.getTracks().forEach((t) => t.stop()); return; }
        camera(stream); video.srcObject = stream;
        const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
        const tick = () => {
          if (done()) return;
          if (video.videoWidth) {
            const k = Math.min(1, 640 / video.videoWidth);
            cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
            g.drawImage(video, 0, 0, cv.width, cv.height);
            const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
            if (hit && want.test(hit.data)) { finish(hit.data); return; }
          }
          later(tick, 120);
        };
        tick();
      }).catch(() => { video.remove(); });
    });
  }
  // Show an invite: its QR (a link a phone's camera opens) and its words, to read out or copy.
  function showInvite(code, { title = 'Invite a friend', help = 'They scan this, or type the words in Join with a code.', link = code } = {}) {
    return dialog(title, help, ({ stage, row, finish }) => {
      const words = h('div', { className: 'fa-net-title', textContent: code });
      stage.replaceChildren(qrCanvas(link), words);
      row.replaceChildren(h('button', { textContent: 'Copy', onclick: () => navigator.clipboard?.writeText(code).catch(() => {}) }), h('button', { textContent: 'Done', onclick: () => finish(true) }));
    });
  }

  function close() { session?.cancel(); net.link?.close(); net.link = null; }

  function pair(asHost, keep = false) {
    session?.cancel();
    if (!keep) { net.link?.close(); net.link = null; }
    return new Promise((resolve, reject) => {
      let done = false, camera = null, scanTimer = 0, pending = null;
      const finish = (err, link) => {
        if (done) return;
        done = true;
        stopCamera();
        box.hidden = true; box.innerHTML = '';
        net.pairing = false; session = null; onOpenChange(false);
        if (err) { pending?.close(); reject(err); } else { if (!keep) net.link = link; resolve(link); }
      };
      session = { cancel: () => finish(new Error('cancelled')) };
      net.pairing = true; onOpenChange(true);
      placeOver(box);
      box.hidden = false;

      const title = h('div', { className: 'fa-net-title' });
      const stage = h('div', { className: 'fa-net-stage' });
      const help = h('div', { className: 'fa-net-help' });
      const row = h('div', { className: 'fa-net-row' });
      const closeBtn = h('button', { className: 'fa-net-close', textContent: '✕' });
      closeBtn.onclick = () => session?.cancel();
      box.replaceChildren(closeBtn, title, stage, help, row);
      const say = (t, hl, buttons = []) => { title.textContent = t; help.textContent = hl; row.replaceChildren(...buttons); };
      const button = (label, fn) => { const b = h('button', { textContent: label }); b.onclick = fn; return b; };
      const fail = (e) => {
        if (done) return;
        say('Couldn’t connect', String(e?.message || e), [button('Try again', () => { stopCamera(); pending?.close(); pending = null; begin(); }), button('Close', () => session?.cancel())]);
        stage.replaceChildren();
      };

      // show a code as a QR, with copy for computers
      const showCode = (code) => {
        const c = qrCanvas(code);
        const text = h('textarea', { className: 'fa-net-code', readOnly: true, value: code });
        stage.replaceChildren(c, text);
        return h('button', { textContent: 'Copy code', onclick: () => { text.select(); navigator.clipboard?.writeText(code).catch(() => {}); } });
      };

      // scan a code with the camera (or paste one)
      const scan = (want, handle) => {
        // one code per scan: a second read of it (or a paste's extra change event) is ignored
        let used = false;
        const onCode = (code) => { if (used || done) return; used = true; handle(code); };
        const video = h('video', { className: 'fa-net-video', playsInline: true, muted: true, autoplay: true });
        const paste = h('input', { className: 'fa-net-paste', placeholder: 'or paste a code', autocomplete: 'off' });
        paste.onchange = () => { const v = paste.value.trim(); if (v) onCode(v); };
        stage.replaceChildren(video, paste);
        if (!navigator.mediaDevices?.getUserMedia) { help.textContent = 'No camera here: paste the code instead.'; return; }
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((stream) => {
          if (done) { stream.getTracks().forEach((t) => t.stop()); return; }
          camera = stream; video.srcObject = stream;
          const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
          const tick = () => {
            if (done || !camera) return;
            if (video.videoWidth) {
              const s = Math.min(1, 640 / video.videoWidth);
              cv.width = Math.round(video.videoWidth * s); cv.height = Math.round(video.videoHeight * s);
              g.drawImage(video, 0, 0, cv.width, cv.height);
              const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
              if (hit && hit.data.startsWith(PREFIX + want)) { stopCamera(); onCode(hit.data); return; }
            }
            scanTimer = setTimeout(tick, 120);
          };
          tick();
        }).catch(() => { help.textContent = 'Camera not allowed: paste the code instead, or allow the camera in Settings.'; });
      };
      function stopCamera() { clearTimeout(scanTimer); camera?.getTracks().forEach((t) => t.stop()); camera = null; }

      const connected = (link) => {
        say('Connecting…', 'Hold on a moment.');
        stage.replaceChildren();
        const t = setTimeout(() => fail(new Error('The phones can’t reach each other. Are they on the same Wi-Fi (or one on the other’s hotspot)?')), 15000);
        link.ready.then(() => { clearTimeout(t); finish(null, link); });
      };

      const begin = () => asHost ? beginHost() : beginJoin();
      const beginHost = () => {
        say('Host', 'Making a code…');
        makeOffer().then(({ link, code, accept }) => {
          if (done) { link.close(); return; }
          pending = link;
          const copy = showCode(code);
          say('Host: step 1 of 2', 'On the other phone choose Join and scan this code. Then scan the code it shows.', [
            copy,
            button('Scan their reply', () => {
              say('Host: step 2 of 2', 'Point the camera at the other phone’s code.', [button('Back', () => { showCode(code); })]);
              scan('A', (ans) => accept(ans).then(() => connected(link)).catch(fail));
            }),
          ]);
        }).catch(fail);
      };
      const beginJoin = () => {
        say('Join: step 1 of 2', 'Point the camera at the host’s code.');
        scan('O', (offer) => {
          say('Join', 'Making a reply…');
          makeAnswer(offer).then(({ link, code }) => {
            if (done) { link.close(); return; }
            pending = link;
            const copy = showCode(code);
            say('Join: step 2 of 2', 'Now let the host scan this code.', [copy]);
            link.ready.then(() => finish(null, link));
          }).catch(fail);
        });
      };
      begin();
    });
  }

  return net;
}
