// Settings → Earlier days of a world: the owner of a world takes all of it back to how it was on an earlier day, for
// everyone in it (server/saves/points.py makes and keeps the days; vault-cloud.js worldDays, goBack).
//
//   await earlierDays({ box, games, say, toast })   fills `box` with the player's own worlds that are online, each with
//                                                   Choose a day; games: games.js; say(text): the closed section's line

import { vault, splitName } from './vault.js';
import { cloud } from './vault-cloud.js';

const WHY = { update: 'Before an update', back: 'Before you went back' };
const when = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export async function ownWorlds(v = vault) {
  return (await v.sync.meta.all()).filter(([cid, m]) => cid.startsWith('w:') && m?.registered && m.role === 'owner' && !m.archived && !m.deleted && !m.gone)
    .map(([cid, m]) => { const { space: game, store } = splitName(`${cid.slice(2)}/`); return { game, id: store.slice(6), name: m.name || 'A world' }; });
}
const reason = (e) => (e?.code === 'playing' ? `${e.body?.names?.length ? e.body.names.join(' and ') : 'Someone'} is in this world now. Try again when nobody is` : e?.offline ? 'This needs the internet' : e?.message || 'It didn’t work. Try again');

function row(text, small, label) {
  const r = document.createElement('div'), what = document.createElement('span'), b = document.createElement('button');
  r.className = 'row'; what.textContent = text; b.textContent = label;
  if (small) { const s = document.createElement('small'); s.textContent = small; what.append(s); }
  r.append(what, b);
  return [r, b];
}
export async function earlierDays({ box, games, say, toast }) {
  const list = await ownWorlds();
  box.innerHTML = '';
  say(list.length ? 'Undo something that went wrong' : 'No worlds of yours are online');
  if (!list.length) { const r = document.createElement('div'); r.className = 'row'; r.textContent = 'No worlds of yours are online'; box.append(r); }
  for (const w of list) {
    const [r, open] = row(w.name, games.find((g) => g.id === w.game)?.title || w.game, 'Choose a day');
    box.append(r);
    open.addEventListener('click', async () => {
      open.disabled = true;
      let days;
      try { days = await cloud.worldDays(w.game, w.id); } catch (e) { toast(reason(e), 'bad'); open.disabled = false; return; }
      if (!days.length) { toast('No earlier days yet. One is kept for each day it’s played'); open.disabled = false; return; }
      let after = r;
      for (const d of days) {
        const [line, go] = row(when(d.at), WHY[d.why] || '', 'Go back');
        line.classList.add('day');
        after.after(line); after = line;
        go.addEventListener('click', async () => {
          if (!confirm(`Take ${w.name} back to ${when(d.at)}?\n\nEverything built or changed since then goes, for everyone in it. What each player carries stays with them.\n\nHow it is now is kept too: you can go back to that the same way.`)) return;
          for (const b of box.querySelectorAll('button')) b.disabled = true;
          go.textContent = 'Going back…';
          try { await cloud.goBack(w.game, w.id, d.id); toast(`${w.name} is as it was on ${when(d.at)}`); } catch (e) { toast(reason(e), 'bad'); }
          await earlierDays({ box, games, say, toast });
        });
      }
    });
  }
}
