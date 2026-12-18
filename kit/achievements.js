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
// Stored per game in localStorage as fold-arcade.<id>.stats:
//   { plays, seconds, last, got: { <achievement id>: time unlocked } }

import { GAMES } from '../games/games.js';

const ROOT = 'fold-arcade.';
const key = (id) => `${ROOT}${id}.stats`;

export function readStats(id) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(key(id))); } catch { /* none */ }
  return { plays: 0, seconds: 0, last: 0, got: {}, ...(s && typeof s === 'object' ? s : {}) };
}
// Unlocks are merged with what's stored, so a second writer (another tab, a restore) never loses one.
function writeStats(id, s) {
  s.got = { ...readStats(id).got, ...s.got };
  try { localStorage.setItem(key(id), JSON.stringify(s)); } catch { /* full or blocked */ }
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
  const st = readStats(id), list = achievementsOf(id);
  let pending = 0;
  const unlock = (a) => {
    if (!a || st.got[a.id]) return false;
    st.got[a.id] = Date.now();
    writeStats(id, st);
    onUnlock?.(a);
    return true;
  };
  const check = (kind, value) => list.forEach((a) => { if (a.rule && a.rule[kind] != null && value >= a.rule[kind]) unlock(a); });
  return {
    opened() { st.plays++; st.last = Date.now(); writeStats(id, st); check('plays', st.plays); },
    // called every step while the game runs (not paused)
    tick(dt) {
      st.seconds += dt; pending += dt;
      if (pending >= 10) { pending = 0; writeStats(id, st); check('minutes', st.seconds / 60); }
    },
    flush() { if (pending > 0) { pending = 0; writeStats(id, st); check('minutes', st.seconds / 60); } },
    score(n) { check('score', n); },
    achieve(aid) { return unlock(list.find((a) => a.id === aid)); },
    has: (aid) => !!st.got[aid],
    get stats() { return st; },
  };
}
