// The arcade home screen's people: "My code" (it adds a friend) and "Scan" in the header (the same scanner as every game's pause menu), the friends
// at the top (every friend, online or not; who can be joined first: the game, the world or map, and Join or Ask to join;
// a few are shown, with Show all, so the games stay in sight), asks from friends to join your worlds (Yes / No), a code the arcade was opened with (a phone's camera opening a QR's link: #p= / #f= / #w=)
// read straight away, and on the first launch online a hello with the player's name to change.
//
//   mountHomePeople({ buttons, strip, gameTitle })   buttons: where the header's buttons go; strip: the
//   friends section (always shown: with no friends it says how they come). Also the saved / synced dot
//   beside the buttons (save-status.js): tap it for what it means. Returns { share, friends }.

import { cloud } from './vault-cloud.js';
import { createShare, avatar, playUrl } from './share.js';
import { createFriends, placeOf } from './people.js';
import { linkHash } from './codes.js';
import { whyOf } from './together.js';
import { notice } from './notice.js';
import { vault, PLATFORM } from './vault.js';
import { saveStatus, statusWords } from './save-status.js';
import { leaving } from './leaving.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// The order friends are listed in: those you can join, those playing something else, the rest online, then who is offline.
const rank = (f) => (!f.online ? 3 : f.playing?.world ? 0 : f.playing?.game ? 1 : 2);
export const inOrder = (list) => [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

export function mountHomePeople({ buttons, strip, gameTitle = (id) => id }) {
  const share = createShare({ cloud, gameTitle });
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
    buttons.append(mk('My code', 'Show my code, so a friend can add me', () => share.myCode()), mk('⌖ Scan', 'Scan a friend’s code or invite', () => share.scan()));
  }
  // a code this page was opened with (then no hello: they came to join something)
  const linked = linkHash(location.hash);
  if (linked) {
    history.replaceState(null, '', location.pathname + location.search);
    if (cloud.url) share.read(linked.code, 'link');
    else notice('Open this code in the arcade online to use it', { tone: 'warn' });
  }

  // the first launch online: say hello and offer to change the name (once per device)
  const hello = () => {
    if (!cloud.url || vault.get(PLATFORM, 'device', 'hello', false) || share.open) return;
    vault.set(PLATFORM, 'device', 'hello', true);
    share.hello();
  };
  if (linked) { /* next time */ } else if (cloud.player()) hello(); else { const off = cloud.onPlayer((p) => { if (p) { off(); setTimeout(hello, 300); } }); }
  const friends = cloud.url ? createFriends(cloud) : null;
  if (!friends || !strip) return { share, friends };
  let shownAsks = new Set();
  let showAll = false, shown = 0;
  const asked = new Set();             // friends asked, waiting for their yes
  const columns = () => Math.max(1, Math.min(3, Math.floor((strip.clientWidth + 8) / 288)));    // (as .friends-list lays them out)
  const draw = () => {
    const cut = friends.error === 'offline';       // this phone is offline: nobody knows who is there
    const online = cut ? [] : friends.online(), all = inOrder(friends.list), at = strip.querySelector('.friends-list')?.scrollTop || 0;
    strip.hidden = false;
    strip.replaceChildren();
    const head = el('div', 'friends-head');
    head.append(el('h2', null, 'Friends'), el('span', 'friends-count', cut ? 'You’re offline' : online.length ? `${online.length} online` : all.length ? 'Nobody online right now' : ''));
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
    if (!all.length) {
      const none = el('div', 'friends-none');
      if (friends.ready) none.append(el('b', null, 'No friends yet'), el('small', null, 'Show a friend My code, or Scan theirs. People you play with show up here too.'));
      else if (friends.error) none.append(el('small', null, 'Your friends show here once you’re online.'));
      if (none.childNodes.length && !friends.incoming.length) strip.append(none);
      return;
    }
    const cols = columns(), few = cols === 1 ? 3 : cols * 2, open = showAll && all.length > few;
    shown = cols;
    const list = el('div', `friends-list${open ? ' all' : ''}`);
    for (const f of open ? all : all.slice(0, few)) list.append(rowOf(f, cut));
    strip.append(list);
    list.scrollTop = at;
    if (all.length > few) {
      const more = el('button', 'friends-more', open ? 'Show fewer' : `Show all ${all.length}`);
      more.type = 'button'; more.setAttribute('aria-expanded', String(open));
      more.onclick = () => { showAll = !open; draw(); };
      head.append(more);
    }
  };
  function rowOf(f, cut) {
    const row = el('div', 'friend'), words = el('div', 'friend-words'), top = el('div', 'friend-top'), on = f.online && !cut;
    top.append(el('b', null, f.name), el('span', `friend-on ${cut ? 'unknown' : on ? 'yes' : 'no'}`, cut ? '' : on ? 'Online' : 'Offline'));
    words.append(top);
    if (on && f.playing?.game) words.append(el('small', null, placeOf(f, gameTitle)));
    row.append(avatar(f), words);
    const w = on && f.playing?.world;      // (a game that can't be joined: its name, and nothing to tap)
    if (w) {
      const b = el('button', 'friend-join', asked.has(f.id) ? 'Asked…' : w.join === 'join' ? 'Join' : 'Ask to join');
      b.type = 'button'; b.disabled = asked.has(f.id);
      b.setAttribute('aria-label', `${b.textContent}: ${f.name}, ${placeOf(f, gameTitle)}`);
      b.onclick = () => join(f, b);
      row.append(b);
    }
    return row;
  }
  // (a phone folded or unfolded: as many as fit now)
  addEventListener('resize', () => { if (shown && columns() !== shown) draw(); });
  async function join(f, b) {
    b.disabled = true;
    try {
      const r = await friends.join(f);
      if (r?.world) { leaving.go(playUrl(r.world), 'join'); return; }
      if (r?.asked) {
        b.textContent = 'Asked…'; asked.add(f.id);
        notice(`Asked ${r.asked.world.owner.name}. You’ll join when they say yes.`);
        const off = friends.onAnswer((a) => {
          if (a.id !== r.asked.id) return;
          off(); asked.delete(f.id);
          if (a.answer === 'yes') { notice(`${a.world.owner.name} said yes`); leaving.go(playUrl(a.world), 'join'); } else { notice(`${a.world.owner.name} can’t play with you right now`, { tone: 'warn' }); draw(); }
        });
        return;
      }
    } catch (e) {
      notice(whyOf(e), { tone: 'warn' });
    }
    b.disabled = false;
  }
  friends.onChange(draw);
  draw();
  if (cloud.player()) friends.refresh(); else setTimeout(() => friends.refresh(), 3000);    // a first launch: the player is made first
  addEventListener('online', () => friends.refresh());
  return { share, friends };
}
