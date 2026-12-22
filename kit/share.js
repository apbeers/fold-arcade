// The arcade's one way to share and scan, the same on the home screen, in Settings and in every game. People see two
// codes to share, which look different and say what they do: in a game Invite, "Join my game"; on the home screen My
// code, "Add me as a friend". One scanner reads both, by the camera, from a picture or typed, and does it straight
// away: "Joining...", then the game; or "Added Ann". Also a friend's
// "ask to join" (Yes / No). Draws over the page or the game screen; works by touch, mouse, keys and controller
// (step(input): d-pad moves, A picks, B goes back). The private sign-in code is never here: Settings alone has it
// (scanning it asks first).
//
//   const sh = createShare({ cloud, parent, place: (el) => {}, gameTitle, say, onOpenChange(open), playHere(world) })
//   sh.invite({ world: { space, id, name, picture } })   a world I’m in: its code, who's in it, New code
//   sh.invite({ room: { code, link, name } })            a room being played (a race): its code
//   sh.myCode()             My code: it only adds a friend
//   sh.scan()               the scanner;  sh.read(text, how): what a code does (kit/people.js)
//   sh.ask(ask, friends)    "Bob asks to join Misty Heath": Yes / No (friends: kit/people.js createFriends)
//   sh.hello(onName)        the first launch: your player, and a box to change the name
//   sh.open · sh.close() · sh.step(input) · sh.escape() (back one screen; false when closed)
//   say(text, { tone })     how short answers are shown ("Added Ann", when playing together made a friend): the pill
//   playHere(world)         joined by a code: true if this page plays it itself; else its game is opened, downloaded
//                           first if the phone doesn't have it (play.html?...&by=code: k.launch.scanned)
//   sendInvite({ code, link, name }, say)   the phone's share sheet, else the link copied

import { qrCanvas, startCamera, readQRFromImage } from './qr.js';
import { readCode } from './codes.js';
import { confirmFor, failCard, iconOf, deviceWord } from './people.js';
import { createTextBox } from './textbox.js';
import { isOffline } from './together.js';
import { notice } from './notice.js';
import { ensureGame } from './updates.js';
import { vault, PLATFORM } from './vault.js';
import { leaving } from './leaving.js';

let cssDone = false;
function loadCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('./share.css', import.meta.url).href;
  document.head.append(l);
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
function button(label, fn, cls = '') {
  const b = el('button', `fa-sh-btn ${cls}`.trim(), label);
  b.type = 'button';
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
  return b;
}
export function avatar(p, size = 'm') {
  const a = el('span', `fa-sh-face fa-sh-face-${size}`, iconOf(p?.icon));
  a.style.background = p?.color || 'var(--fa-off)';
  a.title = p?.name || '';
  return a;
}
const copyText = (text) => (navigator.clipboard?.writeText(text) || Promise.reject()).catch(() => {
  const t = el('textarea'); t.value = text; document.body.append(t); t.select();
  try { document.execCommand('copy'); } finally { t.remove(); }
});
const copy = (text, b) => copyText(text).then(() => { const was = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = was; }, 1400); }, () => { /* the words are on screen */ });
const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
export function sendInvite({ link, name }, say = notice) {
  if (canShare()) navigator.share({ title: `Join ${name}`, text: `Join ${name} in Fold Arcade`, url: link }).catch(() => {});
  else copyText(link).then(() => say('Invite copied: paste it to your friend', { tone: 'ok' }), () => say('Couldn’t copy it: read the words out instead', { tone: 'warn' }));
}

// The address of a game with a friend's world or room open. by: 'code' (a scanned invite) or nothing (from a list)
export const playUrl = (w, by) => `play.html?g=${encodeURIComponent(w.game)}&world=${encodeURIComponent(w.id)}${by ? `&by=${by}` : ''}`;

export function createShare({ cloud, parent = document.body, place = null, gameTitle = (id) => id, say = notice, onOpenChange = () => {}, playHere = () => false }) {
  loadCss();
  const root = el('div', 'fa-share');
  root.hidden = true;
  const panel = el('div', 'fa-sh-panel');
  root.append(panel);
  parent.append(root);
  root.addEventListener('click', (e) => { if (e.target === root) back(); });
  for (const ev of ['touchmove', 'selectstart']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); } });

  let stack = [];          // screens: [{ show(), stop() }]
  let cam = null;
  const dead = new Set();  // codes that don't work any more: the camera, still on one after Try again, looks past it
  const sh = { get open() { return !root.hidden; }, invite, myCode, scan, read, ask, hello, close, step, escape: () => (sh.open ? (back(), true) : false), el: root };

  function show(screen) {
    stopCam();
    if (root.hidden) { root.hidden = false; onOpenChange(true); }
    place?.(root);
    root.classList.toggle('fa-sh-short', (root.clientHeight || innerHeight) < 480);    // a game's small screen: QR beside the words
    stack.push(screen);
    render();
  }
  function replace(screen) { stack.pop()?.stop?.(); show(screen); }
  function render() {
    stopCam();
    const s = stack[stack.length - 1];
    panel.replaceChildren();
    const x = el('button', 'fa-sh-close', '✕');
    x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', (e) => { e.stopPropagation(); back(); });
    panel.append(x);
    s.show(panel);
    panel.dataset.screen = s.name || '';
    focusFirst();
  }
  function back() {
    stopCam();
    stack.pop()?.stop?.();
    if (stack.length) render(); else close();
  }
  function close() {
    stopCam();
    for (const s of stack) s.stop?.();
    stack = [];
    if (!root.hidden) { root.hidden = true; panel.replaceChildren(); onOpenChange(false); }
  }
  function stopCam() { cam?.stop(); cam = null; }
  function title(t, sub) { panel.append(el('div', 'fa-sh-title', t)); if (sub) panel.append(el('div', 'fa-sh-text', sub)); }

  // ------------------------------------------------------------ invites
  // A code's card: its QR, its words, Copy and Share, and what it's for.
  function codeCard(body, { link, code, note, share }, ...more) {
    const row = el('div', 'fa-sh-row');
    row.append(button('Copy', (b) => copy(link, b)));
    if (canShare()) row.append(button('Share', () => navigator.share({ ...share, url: link }).catch(() => {}), 'main'));
    body.replaceChildren(qrCanvas(link, { px: 4, cls: 'fa-qr' }), el('div', 'fa-sh-words', code), el('div', 'fa-sh-note', note), row, ...more);
    focusFirst();
  }
  const card = (cls, ...top) => {
    const c = el('div', `fa-sh-card ${cls}`), body = el('div', 'fa-sh-body', 'Getting the code…');
    c.append(...top, body);
    return { c, body };
  };
  const screenOf = (name, t, build) => show({ name, show(p) { title(t); p.append(build()); } });

  function invite({ world = null, room = null }) {
    if (world) { screenOf('invite', 'Invite', () => inviteCard(world)); return; }
    screenOf('invite', 'Invite', () => {
      const { c, body } = card('fa-sh-invite', el('span', 'fa-sh-head', 'Join my game'), el('b', null, room.name));
      codeCard(body, { ...room, note: 'A friend scans this to join you.', share: { title: `Join ${room.name}`, text: `Join ${room.name} in Fold Arcade` } });
      return c;
    });
  }

  function inviteCard(world) {
    const top = el('div', 'fa-sh-world');
    if (world.picture) { const img = el('img', 'fa-sh-pic'); img.src = world.picture; img.alt = ''; top.append(img); }
    top.append(el('b', null, world.name || 'This world'));
    const { c, body } = card('fa-sh-invite', el('span', 'fa-sh-head', 'Join my game'), top);
    const fill = async () => {
      let info, inv;
      try {
        info = await cloud.worldInfo(world.space, world.id);
        if (!info) throw Object.assign(new Error('offline'), { offline: true });
        inv = await cloud.invite(info.uuid);
      } catch (e) {
        cloud.log?.add('share.failed', { error: e?.code || e?.name }, { level: 'warning' });
        body.replaceChildren(el('div', 'fa-sh-note fa-sh-warn', isOffline(e) ? 'Connect to the internet to invite friends.' : 'The code couldn’t be fetched. Try again in a moment.'));
        return;
      }
      const people = el('div', 'fa-sh-people'), owner = info.role === 'owner';      // (anyone in it invites; the rest is the owner's)
      const open = el('label', 'fa-sh-toggle');
      const box = el('input'); box.type = 'checkbox'; box.checked = info.open_without_owner !== false;
      box.addEventListener('change', () => { cloud.setOpen(info.uuid, box.checked).catch(() => { box.checked = !box.checked; }); });
      open.append(box, el('span', null, 'Friends can play without me'));
      const fresh = button('New code', () => {
        confirmIn(body, 'Make a new code?', 'Every code you gave out before stops working. Friends who already joined stay.', 'New code', async () => { await cloud.newInvite(info.uuid); fill(); }, fill);
      }, 'fa-sh-small');
      codeCard(body, { ...inv, note: 'Friends scan this to join. One code for everyone.', share: { title: `Join ${world.name}`, text: `Join my world ${world.name} in Fold Arcade` } }, people, ...(owner ? [open, fresh] : []));
      cloud.members(info.uuid).then((list) => {
        const me = cloud.player()?.id;
        const others = list.filter((p) => p.id !== me);
        people.replaceChildren(el('span', 'fa-sh-label', others.length ? 'People' : 'Nobody has joined yet'));
        for (const p of others) {
          if (!owner) { const who = el('span', 'fa-sh-person'); who.append(avatar(p, 's'), el('span', null, p.name)); people.append(who); continue; }
          const f = button('', () => confirmIn(body, `Remove ${p.name}?`, `${p.name} won’t be able to play ${world.name} any more.`, 'Remove', async () => {
            await cloud.removeMember(info.uuid, p.id); fill();
          }, fill), 'fa-sh-person');
          f.append(avatar(p, 's'), el('span', null, p.name));
          f.setAttribute('aria-label', `${p.name}: tap to remove`);
          people.append(f);
        }
      }, () => {});
    };
    fill();
    return c;
  }
  // My code: scanning it makes you friends, and nothing else.
  function myCode() {
    cloud.listen?.();          // ("Added Bob" here as he scans it)
    screenOf('mycode', 'My code', () => {
      const me = cloud.player(), who = el('div', 'fa-sh-who');
      who.append(avatar(me, 'l'), el('b', null, me?.name || ''));
      const { c, body } = card('fa-sh-friend', el('span', 'fa-sh-head', 'Add me as a friend'), who);
      const fill = async (get = () => cloud.friendCode()) => {
        let mine;
        try { mine = await get(); } catch (e) {
          body.replaceChildren(el('div', 'fa-sh-note fa-sh-warn', isOffline(e) ? 'Connect to the internet to show your code.' : 'The code couldn’t be made right now.'), button('Try again', () => { body.textContent = 'Getting the code…'; fill(); }));
          focusFirst();
          return;
        }
        const fresh = button('New code', () => {
          confirmIn(body, 'Make a new code?', 'The old one stops working. Your friends stay.', 'New code', () => fill(() => cloud.newFriendCode()), () => fill());
        }, 'fa-sh-small');
        codeCard(body, { ...mine, note: 'A friend scans this and you’re friends. It doesn’t join a game.', share: { title: `Add ${me?.name || 'me'} as a friend`, text: 'Add me as a friend in Fold Arcade' } }, fresh);
      };
      fill();
      return c;
    });
  }
  // a small "are you sure?" inside a card
  function confirmIn(body, t, text, yes, go, cancel) {
    const b = el('div', 'fa-sh-ask');
    b.append(el('div', 'fa-sh-title', t), el('div', 'fa-sh-text', text));
    const row = el('div', 'fa-sh-row');
    row.append(button(yes, async (btn) => { btn.disabled = true; try { await go(); } catch { cancel(); } }, 'danger'), button('Cancel', cancel));
    b.append(row);
    body.replaceChildren(b);
    focusFirst();
  }

  // ------------------------------------------------------------ scanning
  function scan() {
    show({
      name: 'scan',
      show(p) {
        title('Scan a code', 'Point the camera at a friend’s code or invite, pick a picture of it, or type its words.');
        const stage = el('div', 'fa-sh-cam');
        const video = el('video', 'fa-sh-video');
        Object.assign(video, { playsInline: true, muted: true, autoplay: true });
        video.setAttribute('playsinline', '');
        const msg = el('div', 'fa-sh-cammsg', 'Starting the camera…');
        stage.append(video, msg);
        const tb = createTextBox({ placeholder: 'or type a code: otter-maple-ruby-cedar', send: true, max: 200, onSend: (t) => { if (t.trim()) read(t.trim(), 'typed'); } });
        tb.el.classList.add('fa-sh-paste');
        // a picture of a code (a screenshot someone sent): read on this device, no network
        const pick = el('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true; pick.className = 'fa-sh-file';
        const fromPic = el('div', 'fa-sh-frompic');
        const picNote = el('div', 'fa-sh-picnote');
        const picBtn = button('Pick a picture of a code', () => pick.click(), 'fa-sh-picbtn');
        fromPic.append(picBtn, picNote, pick);
        pick.addEventListener('change', async () => {
          const f = pick.files?.[0]; pick.value = '';
          if (!f) return;
          picNote.textContent = 'Reading the picture…';
          let text = null;
          try { text = await readQRFromImage(f); } catch { picNote.textContent = 'That doesn’t look like a picture.'; return; }
          if (!text) { picNote.textContent = 'No QR code found in that picture. Try another one, or type the code.'; return; }
          if (!readCode(text)) { picNote.textContent = 'That picture’s QR code isn’t a Fold Arcade code.'; return; }
          stopCam(); read(text, 'picture');
        });
        p.append(stage, fromPic, tb.el);
        let seen = false;
        cam = startCamera(video, {
          onCode: (text) => { const c = readCode(text); if (seen || !c || dead.has(c.code)) return; seen = true; stopCam(); read(text, 'camera'); },
          onFail: (why) => { cloud.log?.add('scan.no_camera', { why }); stage.classList.add('none'); msg.textContent = why === 'none' ? 'No camera here: type or paste the code below.' : 'The camera isn’t allowed: type or paste the code below, or allow the camera in your settings.'; },
        });
        video.addEventListener('playing', () => { msg.textContent = ''; });
      },
    });
  }

  // ------------------------------------------------------------ what a code does
  // An invite goes straight in; a private sign-in code, or a link opened from outside the arcade, asks first.
  function read(text, how = 'link') {
    const screen = {
      name: 'confirm', card: null,
      show(p) {
        if (!screen.card) { title(how === 'link' ? 'Checking the code…' : { invite: 'Joining…', friend: 'Adding your friend…' }[readCode(text)?.kind] || 'Checking the code…'); return; }
        const c = screen.card;
        title(c.title);
        for (const t of c.text || []) p.append(el('div', 'fa-sh-text', t));
        if (c.world?.owner) { const who = el('div', 'fa-sh-who'); who.append(avatar(c.world.owner), el('span', null, c.world.owner.name)); p.append(who); }
        if (c.player) { const who = el('div', 'fa-sh-who'); who.append(avatar(c.player, 'l'), el('b', null, c.player.name)); p.append(who); }
        if (c.warn) p.append(el('div', 'fa-sh-warn', c.warn));
        if (c.danger) p.querySelector('.fa-sh-title').classList.add('fa-sh-danger');
        const row = el('div', 'fa-sh-row');
        if (c.bad || c.own) row.append(button(c.own ? 'OK' : c.again ? 'Try again' : stack.length < 2 ? 'OK' : 'Try again', () => (c.own ? close() : c.again ? read(text, how) : back()), 'main'));
        else if (c.next) {      // a private sign-in code: the strong warning first, then the usual card
          row.append(button(c.no || 'Cancel', () => close(), 'main'), button(c.yes || 'Continue', () => { screen.card = c.next; render(); }, 'danger'));
        } else {
          row.append(button(c.yes || 'Yes', async (b) => {
            b.disabled = true; b.textContent = 'One moment…';
            try {
              const r = await c.go((words) => { b.textContent = words; });
              if (r.kind === 'player' || stack.includes(screen)) done(r);       // (closed meanwhile: signed in all the same)
            } catch (e) { screen.card = { ...failCard(e), again: true }; if (stack.includes(screen)) render(); }
          }, 'main'), button('Cancel', () => close()));
        }
        p.append(row);
      },
    };
    if (stack[stack.length - 1]?.name === 'confirm') replace(screen); else show(screen);
    confirmFor(cloud, text, { gameTitle, how }).then(async (c) => {
      if (c.bad && c.offline) c.again = true;
      if (c.now) {
        try { const r = await c.go(); if (stack.includes(screen)) done(r); return; } catch (e) { c = failCard(e); c.again = c.offline; if (e?.code === 'code_invalid') dead.add(readCode(text)?.code); }
      }
      screen.card = c;
      if (stack.includes(screen)) render();
    });
  }
  function done(result) {
    if (result.kind === 'invite') { join(result.world); return; }
    if (result.kind === 'friend') {
      close();
      if (result.already) say(`You and ${result.friend.name} are friends already`, { tone: 'ok' }); else added(result.friend.name);
      return;
    }
    replace({          // this device is that player now
      name: 'done',
      show() {
        title(`You’re ${result.player.name} on this ${deviceWord()} now`, 'Your saves and settings are coming down. The arcade opens again in a moment.');
        setTimeout(() => leaving.go(null, 'signed-in'), 1500);
      },
    });
  }
  // Into the world or game an invite was for: here, or in its own game. ✕ stops it.
  async function join(world) {
    cloud.log?.add('join.play', {}, { world: world.id });
    if (playHere(world)) { close(); if (world.added) added(world.added); return; }
    let bar = null;
    const screen = {
      name: 'joining',
      show(p) {
        title(`Joining ${world.name}…`);
        bar = el('div', 'fa-sh-bar'); bar.hidden = true; bar.append(el('span'));
        p.append(bar);
      },
    };
    replace(screen);
    try {
      await ensureGame(world.game, (f) => {
        if (bar.hidden) { bar.hidden = false; bar.before(el('div', 'fa-sh-text', `Getting ${gameTitle(world.game) || 'the game'} first`)); }
        bar.firstChild.style.width = `${Math.round(f * 100)}%`;
      });
    } catch (e) {
      cloud.log?.add('join.download_failed', { game: world.game, error: e?.name }, { level: 'warning' });
      if (stack.includes(screen)) replace({ name: 'confirm', show(p) { title('The game didn’t download', 'Check your connection, then try again.'); const row = el('div', 'fa-sh-row'); row.append(button('Try again', () => join(world), 'main'), button('Cancel', close)); p.append(row); } });
      return;
    }
    if (!stack.includes(screen)) return;
    if (world.added) vault.set(PLATFORM, 'device', 'added', world.added);       // (said once the game is up)
    leaving.go(playUrl(world, 'code'), 'join');
  }
  // Playing together, or a code, made a friend
  const added = (name) => say(`Added ${name}`, { tone: 'ok', id: `added ${name}` });
  cloud.onSocket?.((m) => { if (m.t === 'friends' && m.added && !['confirm', 'joining'].includes(stack[stack.length - 1]?.name)) added(m.added); });
  const met = vault.get(PLATFORM, 'device', 'added', null);
  if (met) { vault.del(PLATFORM, 'device', 'added'); added(met); }

  // ------------------------------------------------------------ the first launch: your name
  function hello(onName = () => {}) {
    show({
      name: 'hello',
      show(p) {
        const me = cloud.player();
        title('Welcome to Fold Arcade!', 'Here’s your player. Change your name now or any time in Settings → Your player.');
        const who = el('div', 'fa-sh-who'); who.append(avatar(me, 'l')); p.append(who);
        let name = me?.name || '';
        const tb = createTextBox({ value: name, placeholder: 'Your name', send: false, max: 24, onInput: (v) => { name = v; }, onSend: (v) => { name = v; } });
        tb.el.classList.add('fa-sh-paste');
        p.append(tb.el);
        const row = el('div', 'fa-sh-row');
        row.append(button('That’s me', () => { if (name.trim() && name.trim() !== me?.name) cloud.setName(name.trim()); onName(name.trim()); close(); }, 'main'));
        p.append(row);
      },
    });
  }

  // ------------------------------------------------------------ a friend asks to join
  function ask(a, friends) {
    show({
      name: 'ask',
      show(p) {
        title(`${a.from.name} asks to join ${a.world.name}`, `${gameTitle(a.world.game) || a.world.game}. Only you, the owner, can let friends in.`);
        const who = el('div', 'fa-sh-who'); who.append(avatar(a.from, 'l'), el('b', null, a.from.name)); p.append(who);
        const row = el('div', 'fa-sh-row');
        const answer = (yes) => async () => { try { await friends.answer(a, yes); } catch { /* answered elsewhere */ } back(); };
        row.append(button('Yes', answer(true), 'main'), button('No', answer(false)));
        p.append(row);
      },
    });
  }

  // ------------------------------------------------------------ controller and keys
  const buttons = () => [...panel.querySelectorAll('button:not([disabled]), input[type=checkbox], .fa-textbox-input')].filter((b) => b.offsetParent !== null || b.getClientRects().length);
  function focusFirst() {
    if (root.hidden) return;
    const all = buttons();
    const pick = all.find((b) => b.classList.contains('main')) || all.find((b) => !b.classList.contains('fa-sh-close') && b.tagName === 'BUTTON');
    if (pick && document.activeElement?.closest?.('.fa-share') !== panel.parentElement) { try { pick.focus({ preventScroll: true }); } catch { /* fine */ } }
  }
  function move(d) {
    const all = buttons();
    if (!all.length) return;
    const i = all.indexOf(document.activeElement);
    const n = all[(i + d + all.length) % all.length];
    n.focus({ preventScroll: true });
    n.scrollIntoView?.({ block: 'nearest' });
  }
  function step(input) {
    if (root.hidden) return;
    if (document.activeElement?.classList?.contains('fa-textbox-input')) { if (input.pressed('b')) document.activeElement.blur(); return; }
    if (input.pressed('down') || input.pressed('right')) move(1);
    else if (input.pressed('up') || input.pressed('left')) move(-1);
    if (input.pressed('a')) document.activeElement?.closest?.('.fa-share') && document.activeElement.click();
    else if (input.pressed('b') || input.pressed('start')) back();
  }
  return sh;
}
