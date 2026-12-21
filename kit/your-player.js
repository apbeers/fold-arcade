// Settings → Your player: your name (change it any time), colour and picture, your player card and New code,
// your devices (rename one, sign one out), adding this device to your player from another (the "add me"
// code), and friends: the list (remove one), Add players I play with, Show me online.
//
//   mountYourPlayer(section, { gameTitle })   fills the section (a <section> on the Settings page)

import { cloud } from './vault-cloud.js';
import { createShare, avatar } from './share.js';
import { createFriends, placeOf, COLORS, PICK_ICONS, iconOf, deviceWord } from './people.js';
import { createTextBox } from './textbox.js';
import { notice } from './notice.js';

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
  const share = createShare({ cloud, gameTitle, onDone: (r) => { if (r.kind === 'player') location.reload(); else if (r.kind === 'invite') location.href = `play.html?g=${encodeURIComponent(r.world.game)}&world=${encodeURIComponent(r.world.id)}`; } });
  const me = el('div', 'group'), devs = el('div', 'group'), fr = el('div', 'group');
  section.append(el('h2', null, 'Your player'), me,
    el('h2', 'sub-h2', 'Your devices'), el('p', 'sect-note', 'Every device signed in as you shares your saves and settings.'), devs,
    el('h2', 'sub-h2', 'Friends'), el('p', 'sect-note', 'Anyone you play with is added. Friends see when you’re online and what you play, and can join you.'), fr);

  // ---------------------------------------------------------------- name, colour, picture, card
  function drawMe() {
    const p = cloud.player();
    me.replaceChildren();
    const top = el('div', 'row player-top');
    const face = avatar(p || { name: '?' }, 'l');
    // a plain box and a Save button that always fits beside it; Save (or Enter) saves and the pill says "Saved"
    const save = (v) => {
      v = String(v ?? box.value).trim();
      if (!v) { notice('Type a name first', { tone: 'warn' }); return; }
      if (v === cloud.player()?.name) { notice('Saved', { tone: 'ok' }); return; }
      Promise.resolve(cloud.setName(v)).then(() => { notice('Saved', { tone: 'ok' }); drawMe(); }, (e) => notice(offline(e) ? 'Connect to the internet to change this' : 'Couldn’t save it right now', { tone: 'warn' }));
    };
    const box = createTextBox({ value: p?.name || '', placeholder: 'Your name', send: false, max: 24, enterHint: 'done', onSend: save });
    box.el.classList.add('player-name');
    const saveBtn = btn('Save', () => save(), 'save-btn');
    top.append(face, box.el, saveBtn);
    me.append(top);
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
      row('My player card', 'Your QR code: scan it on your other devices to play as you there', btn('Show', () => share.cards())),
      row('Scan a code', 'A friend’s invite, your player card, or a new device’s code', btn('Scan', () => share.scan())),
      row('Add this device to your player', `This ${deviceWord()} becomes you: scan its code with one that already is`, btn('Show code', () => share.addMe())),
      row('New code', 'Your old player card stops working; devices already signed in stay', btn('New code', () => newCode(), 'danger')));
  }
  async function look(l) {
    try { await cloud.setLook(l); drawMe(); } catch (e) { notice(offline(e) ? 'Connect to the internet to change this' : 'Couldn’t change it right now', { tone: 'warn' }); }
  }
  async function newCode() {
    if (!confirm('Make a new player code? Your old player card stops working. Devices already signed in stay signed in.')) return;
    try { await cloud.newPlayerCode(); notice('New player code made'); } catch (e) { notice(offline(e) ? 'Connect to the internet to do this' : 'Couldn’t make a new code', { tone: 'warn' }); }
  }
  cloud.onPlayer(() => drawMe());
  drawMe();

  // ---------------------------------------------------------------- devices
  async function drawDevices() {
    devs.replaceChildren(row('Loading…'));
    let list;
    try { list = await cloud.devices(); } catch (e) { devs.replaceChildren(row(offline(e) ? 'Connect to the internet to see your devices' : 'Couldn’t load your devices')); return; }
    devs.replaceChildren();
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
      toggle('Add players I play with', 'Anyone in the same world as you becomes a friend', 'auto_friends'),
      toggle('Show me online', 'Friends see when you’re online, what you play, and can join', 'show_presence'));
    if (friends.error === 'offline') fr.append(row('Connect to the internet to see your friends'));
    else if (!friends.list.length) fr.append(row(friends.ready ? 'No friends yet' : 'Loading…', friends.ready ? 'Play with someone, or join a world by its code' : ''));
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
  return { share, friends };
}
