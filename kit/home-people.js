// The arcade home screen's people: "My code" (the friend code, safe to share) and "Scan" in the header (the same two as every game's pause
// menu), the friends strip at the top (friends online: who, the game, the world or map, and Join or Ask to
// join), asks from friends to join your worlds (Yes / No), and a code the arcade was opened with (a phone's
// camera opening a QR's link: #p= / #f= / #w= / #a=) going straight to its confirm card, and on the first launch
// online a hello with the player's name to change.
//
//   mountHomePeople({ buttons, strip, gameTitle })   buttons: where the two header buttons go; strip: the
//   friends section (always shown: with no friends it says how to add them). Also the saved / synced dot
//   beside the buttons (save-status.js): tap it for what it means. Returns { share, friends }.

import { cloud } from './vault-cloud.js';
import { createShare, avatar } from './share.js';
import { createFriends, placeOf } from './people.js';
import { linkHash } from './codes.js';
import { notice } from './notice.js';
import { vault, PLATFORM } from './vault.js';
import { saveStatus, statusWords } from './save-status.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const playUrl = (w) => `play.html?g=${encodeURIComponent(w.game)}&world=${encodeURIComponent(w.id)}`;

export function mountHomePeople({ buttons, strip, gameTitle = (id) => id }) {
  const share = createShare({
    cloud, gameTitle,
    onDone: (r) => {
      if (r.kind === 'player') location.reload();
      else if (r.kind === 'invite' && r.world) location.href = playUrl(r.world);
    },
  });
  cloud.setActivity?.(null, null);       // on the home screen: online, not playing anything

  // the saved / synced dot: green when this device and (if online saves are on) the server are fine, red when not
  if (buttons) {
    const dot = el('button', 'status-dot'); dot.type = 'button';
    const light = el('span', 'status-dot-light'); dot.append(light);
    const paint = () => {
      const st = saveStatus(), ok = st.every((s) => s.ok);
      dot.classList.toggle('bad', !ok);
      dot.setAttribute('aria-label', `Save status: ${st.map((s) => s.label).join('. ')}`);
      dot.title = st.map((s) => s.label).join(' · ');
    };
    dot.onclick = () => {
      const st = saveStatus();
      notice(st.map(statusWords).join(' '), { id: 'save-status', sticky: true, tone: st.every((s) => s.ok) ? 'ok' : 'warn' });
    };
    paint(); vault.onStatus(paint);
    buttons.prepend(dot);
  }
  if (buttons && cloud.url) {
    const mk = (label, aria, fn) => { const b = el('button', 'people-btn', label); b.type = 'button'; b.setAttribute('aria-label', aria); b.onclick = fn; return b; };
    buttons.append(mk('▦ My code', 'Show my QR code', () => share.cards()), mk('⌖ Scan', 'Scan a QR code', () => share.scan()));
  }
  // the first launch online: say hello and offer to change the name (once per device)
  const hello = () => {
    if (!cloud.url || vault.get(PLATFORM, 'device', 'hello', false) || share.open) return;
    vault.set(PLATFORM, 'device', 'hello', true);
    share.hello();
  };
  if (cloud.player()) hello(); else { const off = cloud.onPlayer((p) => { if (p) { off(); setTimeout(hello, 300); } }); }
  // a code this page was opened with
  const linked = linkHash(location.hash);
  if (linked) {
    history.replaceState(null, '', location.pathname + location.search);
    if (cloud.url) share.confirm(linked.code, 'link');
    else notice('Open this code in the arcade online to use it', { tone: 'warn' });
  }

  const friends = cloud.url ? createFriends(cloud) : null;
  if (!friends || !strip) return { share, friends };
  let shownAsks = new Set();
  const draw = () => {
    const online = friends.online(), all = friends.list;
    strip.hidden = false;
    strip.replaceChildren();
    const head = el('div', 'friends-head');
    head.append(el('h2', null, 'Friends'), el('span', 'friends-count', online.length ? `${online.length} online` : all.length ? 'Nobody online right now' : ''));
    strip.append(head);
    for (const a of friends.incoming) {
      const row = el('div', 'friend ask');
      const words = el('div', 'friend-words');
      words.append(el('b', null, `${a.from.name} asks to join`), el('small', null, `${gameTitle(a.world.game) || a.world.game} · ${a.world.name}`));
      const ans = el('button', 'friend-join', 'Answer');
      ans.onclick = () => share.ask(a, friends);
      row.append(avatar(a.from), words, ans);
      strip.append(row);
      if (!shownAsks.has(a.id)) { shownAsks.add(a.id); if (!share.open) share.ask(a, friends); }
    }
    const list = el('div', 'friends-list');
    for (const f of online) {
      const row = el('div', 'friend');
      const face = avatar(f);
      face.classList.add('on');
      const words = el('div', 'friend-words');
      words.append(el('b', null, f.name), el('small', null, placeOf(f, gameTitle)));
      row.append(face, words);
      const w = f.playing?.world;
      if (w) {
        const b = el('button', 'friend-join', w.join === 'join' ? 'Join' : 'Ask to join');
        b.onclick = () => join(f, b);
        row.append(b);
      } else if (f.playing?.game) {
        const b = el('a', 'friend-join', 'Play');
        b.href = `play.html?g=${encodeURIComponent(f.playing.game)}`;
        row.append(b);
      }
      list.append(row);
    }
    if (!all.length && !friends.incoming.length) {
      const none = el('div', 'friends-none');
      none.append(el('b', null, 'No friends yet'), el('small', null, 'Use My code and Scan at the top to add friends. Anyone you play with is added automatically.'));
      strip.append(none);
    }
    strip.append(list);
  };
  async function join(f, b) {
    b.disabled = true;
    try {
      const r = await friends.join(f);
      if (r?.world) { location.href = playUrl(r.world); return; }
      if (r?.asked) {
        b.textContent = 'Asked…';
        notice(`Asked ${r.asked.world.owner.name}. You’ll join when they say yes.`);
        const off = friends.onAnswer((a) => {
          if (a.id !== r.asked.id) return;
          off();
          if (a.answer === 'yes') { notice(`${a.world.owner.name} said yes`); location.href = playUrl(a.world); } else { notice(`${a.world.owner.name} can’t play with you right now`, { tone: 'warn' }); b.disabled = false; b.textContent = 'Ask to join'; }
        });
        return;
      }
    } catch (e) {
      notice(e?.offline || e?.status === 0 ? 'Connect to the internet to join' : e?.code === 'world_full' ? 'That world is full' : 'Couldn’t join right now', { tone: 'warn' });
    }
    b.disabled = false;
  }
  friends.onChange(draw);
  draw();
  if (cloud.player()) friends.refresh(); else setTimeout(() => friends.refresh(), 3000);    // a first launch: the player is made first
  addEventListener('online', () => friends.refresh());
  return { share, friends };
}
