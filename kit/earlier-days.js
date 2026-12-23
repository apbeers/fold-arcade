// Settings → Earlier days: every game's saves and every world as they were at the end of the days they were played, and
// Restore (days.js keeps them on this device; server/saves/points.py those of worlds that are online).
//
//   await earlierDays({ box, games, say, toast })   fills `box`: a row for each game and world, with Choose a day; games:
//                                                   games.js; say(text): the closed section's line

import { cloud } from './vault-cloud.js';
import { gameDays, restoreGame, dayWorlds, localWorldDays, restoreLocalWorld } from './days.js';

const WHY = { update: 'Before an update', back: 'Before you restored' };
const when = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const reason = (e) => (e?.code === 'playing' ? `${e.body?.names?.length ? e.body.names.join(' and ') : 'Someone'} is in this world now. Try again when nobody is` : e?.offline ? 'This needs the internet' : e?.message || 'It didn’t work. Try again');

// The days of a world: the server's, and this device's where the server has none of the same day.
async function daysOfWorld(game, w) {
  const here = (await localWorldDays(game, w.id)).map((d) => ({ ...d, go: () => restoreLocalWorld(game, w.id, d.id) }));
  let there = [];
  try { if (w.online) there = await cloud.worldDays(game, w.id); } catch (e) { if (!here.length) throw e; }
  const dates = new Set(there.map((d) => new Date(d.at).toDateString()));
  return [...there.map((d) => ({ ...d, at: +new Date(d.at), go: () => cloud.goBack(game, w.id, d.id) })), ...here.filter((d) => !dates.has(new Date(d.at).toDateString()))].sort((a, b) => b.at - a.at);
}
// What there is to choose from: [{ name, small, days() or null, warn }].
async function choices(games) {
  const out = [];
  for (const g of games) {
    const worlds = await dayWorlds(g.id), mine = await gameDays(g.id);
    if (mine.length) out.push({ name: g.title, small: '', days: async () => (await gameDays(g.id)).map((d) => ({ ...d, go: () => restoreGame(g.id, d.id) })),
      warn: 'This replaces what is in the game now: the game in progress and what you’ve unlocked in it. Best scores and trophies stay.' });
    for (const w of worlds) out.push({ name: w.name, small: w.mine ? g.title : `${g.title} · Only ${w.owner || 'its owner'} can restore it`, days: w.mine ? () => daysOfWorld(g.id, w) : null,
      warn: 'This replaces the world as it is now, for everyone in it. What each player carries stays with them.' });
  }
  return out;
}

function row(text, small, label) {
  const r = document.createElement('div'), what = document.createElement('span'), b = label && document.createElement('button');
  r.className = 'row'; what.textContent = text;
  if (small) { const s = document.createElement('small'); s.textContent = small; what.append(s); }
  r.append(what);
  if (b) { b.textContent = label; r.append(b); }
  return [r, b];
}
export async function earlierDays({ box, games, say, toast }) {
  const list = await choices(games), rows = [];
  say(list.length ? 'Undo something that went wrong' : 'Nothing yet');
  if (!list.length) rows.push(row('Nothing yet. A day is kept for each day you play')[0]);
  for (const c of list) {
    const [r, open] = row(c.name, c.small, c.days && 'Choose a day');
    rows.push(r);
    open?.addEventListener('click', async () => {
      open.disabled = true;
      let days;
      try { days = await c.days(); } catch (e) { toast(reason(e), 'bad'); open.disabled = false; return; }
      if (!days.length) { toast('No earlier days yet. One is kept for each day it’s played'); open.disabled = false; return; }
      let after = r;
      for (const d of days) {
        const [line, go] = row(when(d.at), WHY[d.why] || '', 'Restore');
        line.classList.add('day');
        after.after(line); after = line;
        go.addEventListener('click', async () => {
          if (!confirm(`Restore ${c.name} from ${when(d.at)}?\n\n${c.warn}\n\nHow it is now is kept too: you can go back to that the same way.`)) return;
          for (const b of box.querySelectorAll('button')) b.disabled = true;
          go.textContent = 'Restoring…';
          try { await d.go(); toast(`${c.name} is as it was on ${when(d.at)}`); } catch (e) { toast(reason(e), 'bad'); }
          await earlierDays({ box, games, say, toast });
        });
      }
    });
  }
  box.replaceChildren(...rows);
}
