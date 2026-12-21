// Achievements and play stats for every game (shown on the home screen).
//
// A game lists its achievements in games/games.js, so the home screen can show them without loading
// the game:  achievements: [[id, name, how, rule], ...]  where rule is
//   { score: N }     unlocked by k.scores.submit(score >= N)
//   { minutes: N }   unlocked after N minutes of play in total
//   { plays: N }     unlocked the Nth time the game is opened
//   (none)           the game unlocks it itself with k.achieve(id)
// Unknown ids passed to k.achieve are ignored, so a game can call it freely.
//
// Stored per game and per device in the vault (synced): '<id>/stats/dev.<device>' =
//   { plays, seconds, last, got: { <achievement id>: time unlocked } }
// Each device writes only its own piece, so nothing conflicts; a game's stats are the sum of every device's
// (plays and time added up, unlocks joined).

import { GAMES } from '../games/games.js';
import { vault, PLATFORM } from './vault.js';

function deviceKey() {
  let d = vault.get(PLATFORM, 'device', 'id', null);
  if (!d) { d = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); vault.set(PLATFORM, 'device', 'id', d); }
  return `dev.${d}`;
}
const blank = () => ({ plays: 0, seconds: 0, last: 0, got: {} });
const own = (id) => ({ ...blank(), ...(vault.get(id, 'stats', deviceKey(), null) || {}) });

export function readStats(id) {
  const out = blank();
  for (const k of vault.keys(id, 'stats')) {
    if (!k.startsWith('dev.')) continue;
    const s = vault.get(id, 'stats', k, null);
    if (!s || typeof s !== 'object') continue;
    out.plays += s.plays || 0; out.seconds += s.seconds || 0; out.last = Math.max(out.last, s.last || 0);
    for (const [a, t] of Object.entries(s.got || {})) out.got[a] = Math.min(out.got[a] || Infinity, t);
  }
  return out;
}
// This device's piece: unlocks are merged with what's stored, so a second writer (another tab) never loses one.
function writeStats(id, s) {
  s.got = { ...own(id).got, ...s.got };
  vault.set(id, 'stats', deviceKey(), s);
}

export const achievementsOf = (id) => (GAMES.find((g) => g.id === id)?.achievements || [])
  .map(([aid, name, how, rule]) => ({ id: aid, name, how, rule: rule || null }));

// Every game's stats and achievements, for the home screen.
export function arcadeSummary() {
  const games = GAMES.map((g) => {
    const st = readStats(g.id), list = achievementsOf(g.id);
    return { id: g.id, title: g.title, color: g.color, stats: st, list, got: list.filter((a) => st.got[a.id]).length };
  });
  return {
    games,
    got: games.reduce((n, g) => n + g.got, 0),
    total: games.reduce((n, g) => n + g.list.length, 0),
    seconds: games.reduce((n, g) => n + g.stats.seconds, 0),
    plays: games.reduce((n, g) => n + g.stats.plays, 0),
  };
}

export const playTime = (secs) => {
  const m = Math.floor(secs / 60), h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : m ? `${m} min` : secs > 0 ? 'under a minute' : '—';
};

// The tracker the kit runs for the game being played. onUnlock(achievement) shows the banner.
export function createTracker(id, onUnlock) {
  const st = own(id), list = achievementsOf(id), all = () => readStats(id);
  let pending = 0;
  const unlock = (a) => {
    if (!a || st.got[a.id] || all().got[a.id]) return false;
    st.got[a.id] = Date.now();
    writeStats(id, st);
    onUnlock?.(a);
    return true;
  };
  const check = (kind, value) => list.forEach((a) => { if (a.rule && a.rule[kind] != null && value >= a.rule[kind]) unlock(a); });
  return {
    opened() { st.plays++; st.last = Date.now(); writeStats(id, st); check('plays', all().plays); },
    // called every step while the game runs (not paused)
    tick(dt) {
      st.seconds += dt; pending += dt;
      if (pending >= 10) { pending = 0; writeStats(id, st); check('minutes', all().seconds / 60); }
    },
    flush() { if (pending > 0) { pending = 0; writeStats(id, st); check('minutes', all().seconds / 60); } },
    score(n) { check('score', n); },
    achieve(aid) { return unlock(list.find((a) => a.id === aid)); },
    has: (aid) => !!(st.got[aid] || all().got[aid]),
    get stats() { return all(); },
  };
}
