// The arcade's sharing screens, the same on the home screen, in Settings and in every game's pause menu:
// "My QR code" (my FRIEND card, safe to share; in a world I own, the world's invite card beside it), "Scan a code"
// (the camera, with a box to type or paste a code under it), the one confirm card every code gets
// (kit/people.js says what it is), and a friend's "ask to join" (Yes / No). Draws over the page or the game
// screen; works by touch, mouse, keys and controller (step(input): d-pad moves, A picks, B goes back).
//
//   const sh = createShare({ cloud, parent, place: (el) => {}, gameTitle, onOpenChange(open), onDone(result) })
//   sh.cards({ world })     world: { space, id, name, picture } of a world being played (the invite card shows
//                           only to its owner), or none: just my friend card (never the private player code)
//   sh.scan()               the scanner (camera, a picture from the photo library or files, or typed), then the confirm card;  sh.confirm(text, how): straight to the card
//   sh.ask(ask, friends)    "Bob asks to join Misty Heath": Yes / No (friends: kit/people.js createFriends)
//   sh.addMe()              this device shows a one-time "add me" code for a device that's already you to scan
//   sh.hello(onName)        the first launch: your player, and a box to change the name
//   sh.open · sh.close() · sh.step(input) · sh.escape() (back one screen; false when closed)
//   onDone({ kind: 'invite', world } | { kind: 'friend', player } | { kind: 'player', player } | { kind: 'addme' }): after a yes went through

import { qrCanvas, startCamera, readQRFromImage } from './qr.js';
import { codeLink, readCode } from './codes.js';
import { confirmFor, iconOf, deviceWord } from './people.js';
import { createTextBox } from './textbox.js';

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
  a.style.background = p?.color || '#555';
  a.title = p?.name || '';
  return a;
}
const copy = (text, b) => {
  const done = () => { const was = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = was; }, 1400); };
  (navigator.clipboard?.writeText(text) || Promise.reject()).then(done, () => {
    const t = el('textarea'); t.value = text; document.body.append(t); t.select();
    try { document.execCommand('copy'); done(); } catch { /* the words are on screen */ } t.remove();
  });
};
const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const offline = (e) => e?.offline || e?.status === 0 || e?.code === 'off' || (typeof navigator !== 'undefined' && navigator.onLine === false);

export function createShare({ cloud, parent = document.body, place = null, gameTitle = (id) => id, onOpenChange = () => {}, onDone = () => {} }) {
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
  const sh = { get open() { return !root.hidden; }, cards, scan, confirm, ask, addMe, hello, close, step, escape: () => (sh.open ? (back(), true) : false), el: root };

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

  // ------------------------------------------------------------ cards
  // My code: the FRIEND card. Safe to share: it only lets people add you as a friend. The private
  // sign-in code is never drawn here (Settings → Your player, behind two confirms, no Share button).
  function friendCard() {
    const card = el('div', 'fa-sh-card fa-sh-player');
    card.append(el('div', 'fa-sh-head', 'My friend code'));
    const me = cloud.player();
    const who = el('div', 'fa-sh-who');
    who.append(avatar(me || { name: '?' }, 'l'), el('b', null, me?.name || 'You'));
    const body = el('div', 'fa-sh-body', 'Getting your code…');
    card.append(who, body);
    cloud.friendCode().then((code) => {
      const link = codeLink('friend', code);
      body.replaceChildren(qrCanvas(link, { px: 4, cls: 'fa-qr' }), el('div', 'fa-sh-words', code),
        el('div', 'fa-sh-note fa-sh-safe', 'Friend code: safe to share. It only lets people add you as a friend.'));
      const row = el('div', 'fa-sh-row');
      row.append(button('Copy', (b) => copy(link, b)));
      if (canShare()) row.append(button('Share', () => navigator.share({ title: 'Add me on Fold Arcade', text: `Add me as a friend on Fold Arcade: ${link}` }).catch(() => {})));
      body.append(row);
      // (the who line follows a first launch's new player)
      const p = cloud.player();
      if (p) who.replaceChildren(avatar(p, 'l'), el('b', null, p.name));
      focusFirst();
    }, (e) => { body.replaceChildren(el('div', 'fa-sh-note fa-sh-warn', offline(e) ? 'Connect to the internet to show your code.' : 'Your code couldn’t be fetched. Try again in a moment.')); });
    return card;
  }

  function inviteCard(world) {
    const card = el('div', 'fa-sh-card fa-sh-invite');
    card.append(el('div', 'fa-sh-head', 'Invite to this world'));
    const top = el('div', 'fa-sh-world');
    if (world.picture) { const img = el('img', 'fa-sh-pic'); img.src = world.picture; img.alt = ''; top.append(img); }
    top.append(el('b', null, world.name || 'This world'));
    const body = el('div', 'fa-sh-body', 'Getting the code…');
    card.append(top, body);
    let once = false;
    const fill = async () => {
      let inv;
      try { inv = await cloud.invite(world.space, world.id, { once }); } catch (e) {
        cloud.log?.add('share.failed', { error: e?.code || e?.name }, { level: 'warning' });
        body.replaceChildren(el('div', 'fa-sh-note fa-sh-warn', offline(e) ? 'Connect to the internet to invite friends.' : e.code === 'owner_only' ? 'Only the world’s owner can invite.' : 'The code couldn’t be fetched. Try again in a moment.'));
        return;
      }
      const link = codeLink('invite', inv.code);
      const row = el('div', 'fa-sh-row');
      row.append(button('Copy', (b) => copy(inv.code, b)));
      if (canShare()) row.append(button('Share', () => navigator.share({ title: `Join ${world.name}`, text: `Join my world ${world.name} in Fold Arcade: ${inv.code}`, url: link }).catch(() => {})));
      const modes = el('div', 'fa-sh-seg');
      for (const [label, v] of [['Always', false], ['Once', true]]) {
        const b = button(label, () => { once = v; body.textContent = 'Getting the code…'; fill(); }, once === v ? 'on' : '');
        modes.append(b);
      }
      const help = el('div', 'fa-sh-note', once ? 'A one-time code: it works for one friend.' : 'Works for every friend you give it to, until you make a new code.');
      const people = el('div', 'fa-sh-people');
      const open = el('label', 'fa-sh-toggle');
      const box = el('input'); box.type = 'checkbox'; box.checked = inv.world?.open_without_owner !== false;
      box.addEventListener('change', () => { cloud.setOpen(world.space, world.id, box.checked).catch(() => { box.checked = !box.checked; }); });
      open.append(box, el('span', null, 'Friends can play without me'));
      const fresh = button('New code', () => {
        confirmIn(body, 'Make a new code?', 'Every code you gave out before stops working. Friends who already joined stay.', 'New code', async () => {
          await cloud.newInvite(world.space, world.id); once = false; fill();
        }, () => fill());
      }, 'fa-sh-small');
      body.replaceChildren(qrCanvas(link, { px: 4, cls: 'fa-qr' }), el('div', 'fa-sh-words', inv.code), row, modes, help, people, open, fresh);
      cloud.members(world.space, world.id).then((list) => {
        const me = cloud.player()?.id;
        const others = list.filter((p) => p.id !== me);
        people.replaceChildren(el('span', 'fa-sh-label', others.length ? 'People' : 'Nobody has joined yet'));
        for (const p of others) {
          const f = button('', () => confirmIn(body, `Remove ${p.name}?`, `${p.name} won’t be able to play ${world.name} any more.`, 'Remove', async () => {
            await cloud.removeMember(world.space, world.id, p.id); fill();
          }, () => fill()), 'fa-sh-person');
          f.append(avatar(p, 's'), el('span', null, p.name));
          f.setAttribute('aria-label', `${p.name}: tap to remove`);
          people.append(f);
        }
      }, () => {});
      focusFirst();
    };
    fill();
    return card;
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

  async function cards({ world = null } = {}) {
    let mine = false;
    if (world) { try { mine = (await cloud.worldMeta(world.space, world.id)).role === 'owner'; } catch { mine = false; } }
    show({
      name: 'cards',
      show(p) {
        title(mine ? 'Share' : 'My QR code');
        const row = el('div', 'fa-sh-cards');
        if (mine) row.append(inviteCard(world));
        row.append(friendCard());
        p.append(row);
        const act = el('div', 'fa-sh-row');
        act.append(button('Scan a code', () => scan()), button('Done', () => close()));
        p.append(act);
      },
    });
  }

  // ------------------------------------------------------------ scanning
  function scan() {
    show({
      name: 'scan',
      show(p) {
        title('Scan a code', 'Point the camera at a Fold Arcade QR code, pick a picture of one, or type the code’s words.');
        const stage = el('div', 'fa-sh-cam');
        const video = el('video', 'fa-sh-video');
        Object.assign(video, { playsInline: true, muted: true, autoplay: true });
        video.setAttribute('playsinline', '');
        const msg = el('div', 'fa-sh-cammsg', 'Starting the camera…');
        stage.append(video, msg);
        const tb = createTextBox({ placeholder: 'or type a code: otter-maple-ruby-cedar', send: true, max: 200, onSend: (t) => { if (t.trim()) confirm(t.trim(), 'typed'); } });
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
          stopCam(); confirm(text, 'picture');
        });
        p.append(stage, fromPic, tb.el);
        let seen = false;
        cam = startCamera(video, {
          onCode: (text) => { if (seen || !readCode(text)) return; seen = true; stopCam(); confirm(text, 'camera'); },
          onFail: (why) => { cloud.log?.add('scan.no_camera', { why }); stage.classList.add('none'); msg.textContent = why === 'none' ? 'No camera here: type or paste the code below.' : 'The camera isn’t allowed: type or paste the code below, or allow the camera in your settings.'; },
        });
        video.addEventListener('playing', () => { msg.textContent = ''; });
      },
    });
  }

  // ------------------------------------------------------------ the confirm card
  function confirm(text, how = 'link') {
    const screen = {
      name: 'confirm', card: null,
      show(p) {
        if (!screen.card) { title('Checking the code…'); return; }
        const c = screen.card;
        title(c.title);
        for (const t of c.text || []) p.append(el('div', 'fa-sh-text', t));
        if (c.world?.owner) { const who = el('div', 'fa-sh-who'); who.append(avatar(c.world.owner), el('span', null, c.world.owner.name)); p.append(who); }
        if (c.player) { const who = el('div', 'fa-sh-who'); who.append(avatar(c.player, 'l'), el('b', null, c.player.name)); p.append(who); }
        if (c.warn) p.append(el('div', 'fa-sh-warn', c.warn));
        if (c.danger) p.querySelector('.fa-sh-title').classList.add('fa-sh-danger');
        const row = el('div', 'fa-sh-row');
        if (c.bad || c.own) row.append(button(c.own ? 'OK' : 'Try again', () => (c.own ? close() : back()), 'main'));
        else if (c.next) {      // a private sign-in code: the strong warning first, then the usual card
          row.append(button(c.no || 'Cancel', () => close(), 'main'), button(c.yes || 'Continue', () => { screen.card = c.next; render(); }, 'danger'));
        } else {
          row.append(button(c.yes || 'Yes', async (b) => {
            b.disabled = true; b.textContent = 'One moment…';
            try { done(await c.go()); } catch (e) { screen.card = { bad: true, title: offline(e) ? 'Connect to the internet to use a code' : 'That code isn’t working', text: [offline(e) ? 'Try again once you have a connection.' : 'It may have been used up, or a newer code replaced it.'] }; render(); }
          }, 'main'), button('Cancel', () => close()));
        }
        p.append(row);
      },
    };
    if (stack[stack.length - 1]?.name === 'confirm') replace(screen); else show(screen);
    confirmFor(cloud, text, { gameTitle, how }).then((c) => { screen.card = c; if (stack.includes(screen)) render(); });
  }
  function done(result) {
    const screen = {
      name: 'done',
      show(p) {
        if (result.kind === 'invite') {
          const w = result.world;
          title(`You’re in ${w.name}`, `${gameTitle(w.game) || w.game} · it’s in your worlds on all your devices.`);
          const row = el('div', 'fa-sh-row');
          row.append(button('Play now', () => { cloud.log?.add('join.play', {}, { world: w.id }); close(); onDone(result); }, 'main'), button('Later', () => { cloud.log?.add('join.later', {}, { world: w.id }); close(); }));
          p.append(row);
        } else if (result.kind === 'friend') {
          title(`You and ${result.player?.name || 'your friend'} are friends`, 'You will see each other online and can join each other’s games.');
          const row = el('div', 'fa-sh-row'); row.append(button('OK', () => close(), 'main')); p.append(row);
          onDone(result);
        } else if (result.kind === 'player') {
          title(`You’re ${result.player.name} on this ${deviceWord()} now`, 'Your saves and settings are coming down. The arcade opens again in a moment.');
          setTimeout(() => { close(); onDone(result); }, 1500);
        } else {
          title('Done', 'Your new device is in. It gets your saves and settings in a moment.');
          const row = el('div', 'fa-sh-row'); row.append(button('OK', () => close(), 'main')); p.append(row);
          onDone(result);
        }
      },
    };
    replace(screen);
  }

  // ------------------------------------------------------------ this device joins my player ("add me")
  function addMe() {
    let req = null;
    show({
      name: 'addme',
      show(p) {
        title('Add this device to your player', 'On a phone or computer that’s already you: Scan code, then scan this. This device then plays as you: your saves replace the ones here (those are put aside, not deleted).');
        const body = el('div', 'fa-sh-body', 'Getting a code…');
        p.append(body);
        try { req = cloud.addMe(); } catch (e) { body.textContent = 'Connect to the internet to add this device.'; return; }
        req.ready.then(() => {
          body.replaceChildren(qrCanvas(codeLink('addme', req.code), { px: 4, cls: 'fa-qr' }), el('div', 'fa-sh-words', req.code), el('div', 'fa-sh-note', 'Waiting… the code works for 10 minutes.'));
        }, (e) => { body.textContent = offline(e) ? 'Connect to the internet to add this device.' : 'The code couldn’t be made. Try again in a moment.'; });
        req.done.then((player) => { if (stack[stack.length - 1]?.name === 'addme') done({ kind: 'player', player }); }, () => {});
      },
      stop() { req?.cancel(); },
    });
  }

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
