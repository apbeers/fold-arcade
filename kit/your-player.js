// Settings → Your player: your name (change it any time), colour and picture, then the separate PRIVATE section "Sign in on another device": the private code
// is hidden until shown behind a confirm, has no Share button, Copy only behind one more confirm, and hides
// again after 60 seconds, when the page goes to the background and when you leave, and Reset private code. Then your devices (rename one, sign one out), and friends:
// the list (remove one), Add people I play with as friends, Show me online.
//
//   mountYourPlayer(section, { gameTitle })   fills the section (a <section> on the Settings page)

import { cloud } from './vault-cloud.js';
import { createShare, avatar } from './share.js';
import { qrCanvas } from './qr.js';
import { codeLink } from './codes.js';
import { createFriends, placeOf, COLORS, PICK_ICONS, iconOf, deviceWord } from './people.js';
import { createTextBox } from './textbox.js';
import { notice } from './notice.js';
import { createFold } from './fold.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const row = (label, small, right) => {
  const r = el('div', 'row');
  const l = el('span', null, label);
  if (small) l.append(el('small', null, small));
  r.append(l);
  if (right) r.append(right);
  return r;
};
const btn = (label, fn, cls = '') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
const ago = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 120 ? 'now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} days ago`;
};
const offline = (e) => e?.offline || e?.status === 0;

export function mountYourPlayer(section, { gameTitle = (id) => id } = {}) {
  if (!cloud.url) {
    section.append(el('h2', null, 'Your player'), el('p', 'sect-note', 'This copy of the arcade has no online server, so there are no players, cloud saves or friends here.'));
    return;
  }
  const share = createShare({ cloud, gameTitle });
  const me = el('div', 'group'), priv = el('div', 'group fa-priv'), devs = el('div', 'group'), fr = el('div', 'group');
  const privHead = el('h2', 'sub-h2 fa-priv-h');
  privHead.append(el('span', 'fa-priv-lock', '🔒'), ' Sign in on another device (private)');
  const devFold = createFold({ key: 'devices', title: 'Your devices' }), frFold = createFold({ key: 'friends', title: 'Friends' });
  devFold.body.append(el('p', 'sect-note', 'Every device signed in as you shares your saves and settings.'), devs);
  frFold.body.append(el('p', 'sect-note', 'Friends see when you’re online and what you play, and can join you.'), fr);
  const rest = el('div', 'player-rest');       // (nothing in it works while signed out)
  rest.append(privHead, el('p', 'sect-note fa-priv-note', 'Never share this. Anyone with it can play as you and use your saves.'), priv,
    devFold.el, frFold.el);
  section.append(el('h2', null, 'Your player'), me, rest);

  // ---------------------------------------------------------------- name, colour, picture, card
  let drawnName = '';
  function drawMe() {
    const p = cloud.player();
    // (news from the server draws this again at any moment: a name being typed stays, or Save would keep the old one)
    const was = me.querySelector('.player-name input'), typed = was && was.value !== drawnName ? was.value : null, typing = !!was && document.activeElement === was, caret = was ? [was.selectionStart, was.selectionEnd] : null;
    drawnName = p?.name || '';
    me.replaceChildren();
    rest.hidden = !!cloud.signedOut?.();
    const top = el('div', 'row player-top');
    const face = avatar(p || { name: '?' }, 'l');
    // a plain box and a Save button that always fits beside it; Save (or Enter) saves and the pill says "Saved"
    const save = (v) => {
      v = String(v ?? box.value).trim();
      if (!v) { notice('Type a name first', { tone: 'warn' }); return; }
      if (v === cloud.player()?.name) { notice('Saved', { tone: 'ok' }); return; }
      Promise.resolve(cloud.setName(v)).then(() => { notice('Saved', { tone: 'ok' }); drawMe(); }, (e) => notice(offline(e) ? 'Connect to the internet to change this' : 'Couldn’t save it right now', { tone: 'warn' }));
    };
    const box = createTextBox({ value: typed ?? drawnName, placeholder: 'Your name', send: false, max: 24, enterHint: 'done', onSend: save });
    box.el.classList.add('player-name');
    const saveBtn = btn('Save', () => save(), 'save-btn');
    top.append(face, box.el, saveBtn);
    me.append(top);
    if (typing) { const i = box.el.querySelector('input'); i.focus(); i.setSelectionRange(...caret); }
    const out = cloud.signedOut?.();
    if (out) {
      // signed out by the server: never a new player by itself (their saves would seem gone); they choose
      me.replaceChildren(
        row(`This ${deviceWord()} was signed out of ${out.name}`, 'Everything on it is still here, but nothing syncs until you sign in again: scan or type your private code'),
        row('Sign in again', 'With your private code from another device', btn('Scan or type', () => share.scan())),
        row('Start as a new player', `Only if you can’t sign in as ${out.name}: what’s on this ${deviceWord()} stays`, btn('New player', async () => {
          if (!confirm(`Start as a new player? This ${deviceWord()} won’t be ${out.name} any more. ${out.name}’s saves stay online.`)) return;
          try { await cloud.startNew(); drawMe(); drawDevices(); } catch (e) { notice(offline(e) ? 'Connect to the internet to do this' : 'That didn’t work right now', { tone: 'warn' }); }
        }, 'danger')));
      return;
    }
    if (!p) me.append(row('Getting your player…', 'Needs a connection the first time'));
    const colors = el('div', 'row swatches');
    for (const c of COLORS) {
      const b = btn('', () => look({ color: c }), `swatch-btn${p?.color === c ? ' on' : ''}`);
      b.style.background = c; b.setAttribute('aria-label', `Colour ${c}`);
      colors.append(b);
    }
    const icons = el('div', 'row swatches');
    for (const i of PICK_ICONS) {
      const b = btn(iconOf(i), () => look({ icon: i }), `icon-btn${p?.icon === i ? ' on' : ''}`);
      b.setAttribute('aria-label', `Picture ${i}`);
      icons.append(b);
    }
    me.append(colors, icons,
      row('Scan a code', 'A friend’s code or invite, or your private code from another device', btn('Scan', () => share.scan())));
  }
  // an "are you sure?" inside a box of rows (no pop-up window: works with the controller and in tests)
  function sure(box, title, small, yes, go, back) {
    const r = el('div', 'row fa-priv-ask');
    const l = el('span', null, title); if (small) l.append(el('small', null, small));
    const acts = el('span', 'row-acts');
    acts.append(btn(yes, async () => { try { await go(); } catch (e) { notice(offline(e) ? 'Connect to the internet to do this' : 'That didn’t work right now', { tone: 'warn' }); back(); } }, 'danger'), btn('Cancel', back));
    r.append(l, acts);
    box.replaceChildren(r);
    acts.lastChild.focus?.({ preventScroll: true });
  }
  // ---------------------------------------------------------------- the PRIVATE code: hidden, guarded
  // Never on a share card, never offered to the share sheet, never in a notice or log. The words live only in
  // this closure and the DOM while shown; hide() clears both.
  let privTimer = 0, shownCode = null;
  function hidePrivate(why) {
    clearTimeout(privTimer); privTimer = 0; shownCode = null;
    drawPriv();
    if (why) notice(why);
  }
  function drawPriv() {
    const body = el('div');
    priv.replaceChildren(body);
    if (!shownCode) {
      body.append(row('Private sign-in code', 'Your key to being you on another device: scan it there. Never share it', btn('Show my private code', () => sure(body, 'Show your private code?', 'Make sure nobody can see your screen.', 'Show it', async () => {
        const code = await cloud.playerCode();
        shownCode = code;
        clearTimeout(privTimer); privTimer = setTimeout(() => hidePrivate('Private code hidden again'), 60000);
        drawPriv();
      }, drawPriv), 'danger')));
    } else {
      const show = el('div', 'fa-priv-show');
      const words = el('div', 'fa-priv-words', shownCode);
      show.append(qrCanvas(codeLink('player', shownCode), { px: 4, cls: 'fa-qr' }), words,
        el('div', 'fa-priv-warn', 'PRIVATE. Never share this. It hides again in 60 seconds.'));
      const acts = el('div', 'row fa-priv-acts');
      const slot = el('div', 'fa-priv-copy');
      const drawCopy = () => { slot.replaceChildren(btn('Copy', () => sure(slot, 'Copy the private code?', 'This code works like your password. Copy it?', 'Copy it', async () => {
        await navigator.clipboard.writeText(shownCode); notice('Copied. It is a password: paste it only on your own device'); drawCopy();
      }, drawCopy))); };
      drawCopy();
      acts.append(slot, btn('Hide', () => hidePrivate()));
      body.append(show, acts);
    }
    priv.append(
      row('Reset private code', 'Your old private code stops working; devices already signed in stay', btn('Reset private code', () => newCode(), 'danger')));
  }
  drawPriv();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && shownCode) hidePrivate(); });
  addEventListener('pagehide', () => { shownCode = null; clearTimeout(privTimer); });
  async function look(l) {
    try { await cloud.setLook(l); drawMe(); } catch (e) { notice(offline(e) ? 'Connect to the internet to change this' : 'Couldn’t change it right now', { tone: 'warn' }); }
  }
  async function newCode() {
    if (!confirm('Reset your private code? Your old private code stops working. Devices already signed in stay signed in.')) return;
    try { await cloud.newPlayerCode(); notice('Private code reset'); if (shownCode) hidePrivate(); } catch (e) { notice(offline(e) ? 'Connect to the internet to do this' : 'Couldn’t make a new code', { tone: 'warn' }); }
  }
  cloud.onPlayer(() => drawMe());
  drawMe();

  // ---------------------------------------------------------------- devices
  async function drawDevices() {
    devs.replaceChildren(row('Loading…'));
    let list;
    try { list = await cloud.devices(); } catch (e) { devs.replaceChildren(row(offline(e) ? 'Connect to the internet to see your devices' : 'Couldn’t load your devices')); return; }
    devs.replaceChildren();
    devFold.say(list.length === 1 ? 'Only this one' : `${list.length} devices`);
    for (const d of list) {
      const r = row(`${d.label || 'Device'}${d.current ? ' (this one)' : ''}`, `Last used ${ago(d.last_seen)}`);
      const acts = el('span', 'row-acts');
      acts.append(btn('Rename', async () => {
        const label = prompt('Name this device', d.label || '');
        if (label == null) return;
        try { await cloud.renameDevice(d.id, label.trim().slice(0, 40)); drawDevices(); } catch { notice('Couldn’t rename it right now', { tone: 'warn' }); }
      }));
      if (!d.current) acts.append(btn('Sign out', async () => {
        if (!confirm(`Sign out ${d.label || 'this device'}? It stops syncing your saves until it signs in again.`)) return;
        try { await cloud.signOutDevice(d.id); drawDevices(); } catch { notice('Couldn’t sign it out right now', { tone: 'warn' }); }
      }, 'danger'));
      r.append(acts);
      devs.append(r);
    }
  }
  drawDevices();

  // ---------------------------------------------------------------- friends
  const friends = createFriends(cloud, { every: 0 });
  const toggle = (label, small, key) => {
    const l = el('label', 'row');
    const words = el('span', null, label); words.append(el('small', null, small));
    const sw = el('span', 'switch'), input = el('input');
    input.type = 'checkbox'; input.checked = cloud.prefs()[key];
    input.onchange = async () => {
      try { await cloud.setPrefs({ [key]: input.checked }); } catch (e) { input.checked = !input.checked; notice(offline(e) ? 'Connect to the internet to change this' : 'Couldn’t change it right now', { tone: 'warn' }); }
    };
    sw.append(input, el('span'));
    l.append(words, sw);
    return l;
  };
  function drawFriends() {
    fr.replaceChildren(
      toggle('Add people I play with as friends', 'Off: you still play together, and nobody is added', 'auto_friends'),
      toggle('Show me online', 'Friends see when you’re online, what you play, and can join', 'show_presence'));
    if (friends.error === 'offline') fr.append(row('Connect to the internet to see your friends'));
    else if (!friends.list.length) fr.append(row(friends.ready ? 'No friends yet' : 'Loading…', friends.ready ? 'Show a friend My code on the home screen, or play together' : ''));
    const on = friends.online().length;
    frFold.say(!friends.list.length ? (friends.ready ? 'None yet' : '') : `${friends.list.length} friend${friends.list.length === 1 ? '' : 's'}${on ? `, ${on} online` : ''}`);
    for (const f of friends.list) {
      const r = el('div', 'row');
      const l = el('span', 'friend-row');
      const words = el('span'); words.append(f.name, el('small', null, placeOf(f, gameTitle)));
      l.append(avatar(f, 'm'), words);
      r.append(l, btn('Remove', async () => {
        if (!confirm(`Remove ${f.name} from your friends? You won’t see each other online.`)) return;
        try { await friends.remove(f); } catch { notice('Couldn’t remove them right now', { tone: 'warn' }); }
      }, 'danger'));
      fr.append(r);
    }
  }
  friends.onChange(drawFriends);
  drawFriends();
  friends.refresh();
  return { share, friends, hidePrivate };
}
