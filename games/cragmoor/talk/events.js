// Villagers' talk: the world's event log. What happens in the world (fires, raids, storms, builds, bosses
// beaten, story choices, deaths, discoveries, trades, help and harm) is written down here, short and capped,
// so villagers can know about it and pass it on (gossip.js). Nothing here changes the world: the log is
// fed by watching the game's own state a few times a second (no other file has to call in), and by a
// guest's phone sending what its player did ('talkact' messages, together.js's extra handlers).
//
//   noteEvent(kind, { x, z, w, a, imp, p })  the host writes an event (on a guest: sent to the host)
//   watchLocal(dt)   every phone: its own player's deaths, finds, trades, building, quests
//   watchWorld(dt)   the host: storms, fires, raids, bosses beaten, story steps and choices, hurt animals

import { S, T } from '../state.js';
import { CHUNK } from '../defs.js';
import { MOBS } from '../mobs.js';
import { sitesNear } from '../sites.js';
import { TK, now, meKey, EVENTS_MAX, isHost, settings } from './store.js';
import * as WX from '../weather.js';
import { fireDebug } from '../fire.js';
import { ST, storyData, stepsOf } from '../story.js';

// What each kind is: how much it matters (1 a little, 3 the whole land hears of it), how far away people
// see it happen (blocks), and how long it's worth talking about (days)
export const KINDS = {
  fire: { imp: 2, see: 80, days: 6 }, storm: { imp: 1, see: 200, days: 2 }, raid: { imp: 2, see: 60, days: 5 }, build: { imp: 1, see: 60, days: 6 },
  boss: { imp: 3, see: 60, days: 20 }, choice: { imp: 3, see: 0, days: 30 }, story: { imp: 2, see: 0, days: 10 }, death: { imp: 1, see: 50, days: 3 },
  found: { imp: 1, see: 0, days: 5 }, trade: { imp: 1, see: 20, days: 2 }, harm: { imp: 2, see: 40, days: 4 }, help: { imp: 2, see: 40, days: 8 },
  rebuild: { imp: 2, see: 80, days: 12 }, gift: { imp: 1, see: 20, days: 3 }, clue: { imp: 2, see: 0, days: 60 }, drought: { imp: 2, see: 300, days: 4 },
};
const listeners = [];
export const onEvent = (fn) => listeners.push(fn);

// The town an event belongs to: the nearest village or realm within 160 blocks of it
export function townNear(x, z, max = 160) {
  let best = null, bd = max;
  for (const s of sitesNear(S.seed, Math.floor(x / CHUNK), Math.floor(z / CHUNK), 1)) {
    if (s.kind !== 'village' && s.kind !== 'realm') continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

export function noteEvent(kind, o = {}) {
  const K = KINDS[kind];
  if (!K || !S) return null;
  if (!isHost()) { T?.s?.send('talkact', { a: 'ev', k: kind, o: { x: o.x, z: o.z, a: o.a, p: o.p, imp: o.imp } }, 0); return null; }
  return addEvent(kind, { ...o, w: o.w ?? meKey() });
}
// The host adds it (its own player's, or a guest's: w is their key)
export function addEvent(kind, o) {
  const K = KINDS[kind], tk = TK();
  if (!K) return null;
  const x = Number.isFinite(o.x) ? Math.round(o.x) : Math.round(S.player.x), z = Number.isFinite(o.z) ? Math.round(o.z) : Math.round(S.player.z);
  const town = o.tn ? null : townNear(x, z);
  const ev = { i: tk.n++, k: kind, d: now(), x, z, p: String(o.p || town?.name || '').slice(0, 60), w: String(o.w || '').slice(0, 40), a: String(o.a || '').slice(0, 60),
    imp: Math.max(1, Math.min(3, o.imp || K.imp)), tn: o.tn || town?.key || '' };
  // the same thing again soon after (a fire still burning, a second death): the first one stands
  if (tk.ev.some((e) => e.k === kind && e.tn === ev.tn && e.w === ev.w && e.a === ev.a && ev.d - e.d < (kind === 'trade' || kind === 'build' ? 0.5 : 0.25))) return null;
  tk.ev.push(ev);
  trim();
  for (const fn of listeners) fn(ev, town);
  return ev;
}
// Old and small things are forgotten first; a story's turns and bosses beaten are remembered longest.
function trim() {
  const tk = TK(), t = now();
  tk.ev = tk.ev.filter((e) => t - e.d < (KINDS[e.k]?.days || 5) * (e.imp >= 3 ? 3 : 1));
  while (tk.ev.length > EVENTS_MAX) {
    let worst = 0, ws = Infinity;
    tk.ev.forEach((e, i) => { const s = e.imp * 10 - (t - e.d); if (s < ws) { ws = s; worst = i; } });
    tk.ev.splice(worst, 1);
  }
}
export const events = () => TK().ev;
export const eventById = (i) => TK().ev.find((e) => e.i === i) || null;

// ---------------------------------------------------------------- watching: this phone's own player
let local = null;
export function watchLocal(dt) {
  if (!S || S.phase === 'title' || T?.dedicated) return;
  const P = S.player, st = S.stats || {};
  const cur = { dead: S.phase === 'dead', found: Object.keys(S.found || {}).length, trades: st.trades || 0, placed: st.placed || 0, quests: S.quests?.done || 0, list: (S.quests?.list || []).map((q) => q.giver) };
  if (!local || local.world !== S.worldId) { local = { ...cur, world: S.worldId, built: 0, buildT: 0 }; return; }
  if (cur.dead && !local.dead) noteEvent('death', { x: P.x, z: P.z });
  if (cur.found > local.found) {
    const last = Object.values(S.found || {}).at(-1);
    if (last) noteEvent('found', { x: last.x, z: last.z, a: last.n });
  }
  if (cur.trades > local.trades && S.ui?.trader?.village) {
    const m = S.ui.trader;
    noteEvent('trade', { x: m.x, z: m.z, a: m.name || '' });
    hooks.bond?.(m, 'trade');
  }
  // building near a town: enough blocks placed within a short while
  if (cur.placed > local.placed) {
    local.built += cur.placed - local.placed;
    if (local.built >= 40) {
      const tn = townNear(P.x, P.z, 70);
      if (tn) noteEvent('build', { x: P.x, z: P.z });
      local.built = 0;
    }
  }
  if ((local.buildT += dt) > 240) { local.buildT = 0; local.built = 0; }
  if (cur.quests > local.quests) {
    const gone = local.list.find((g) => !cur.list.includes(g));
    if (gone) hooks.helped?.(gone);
  }
  Object.assign(local, cur);
}
export const hooks = { bond: null, helped: null };

// ---------------------------------------------------------------- watching: the world (the host)
let wt = 0, lastWeather = '', storyAt = null, lastFireT = 0, nightRaid = {};
const bosses = new Set();
export function watchWorld(dt) {
  if (!S || S.phase === 'title' || !isHost()) return;
  if ((wt -= dt) > 0) return;
  wt = 1;
  const P = S.player;
  // storms (a storm, blizzard, hail or a sandstorm coming in)
  const kind = S.weather?.kind || 'clear';
  if (kind !== lastWeather) {
    if (['storm', 'blizzard', 'hail', 'sandstorm'].includes(kind) && lastWeather) noteEvent('storm', { x: P.x, z: P.z, a: WX.weatherName?.(kind) || kind, w: '' });
    lastWeather = kind;
  }
  // a fire: enough burning at once near a town
  if ((lastFireT -= 1) <= 0) {
    const q = fireDebug.queue?.();
    const n = q?.size ?? q?.length ?? 0;
    if (n >= 6) {
      const first = (q.keys ? q.keys().next().value : q[0]) || '';
      const [fx, , fz] = String(first).split(',').map(Number);
      if (Number.isFinite(fx) && townNear(fx, fz, 90)) { noteEvent('fire', { x: fx, z: fz, w: '' }); lastFireT = 60; } else lastFireT = 5;
    } else lastFireT = 3;
  }
  // bosses beaten, monsters at a town by night, a town's animals hurt
  const night = (S.daylight ?? 1) < 0.3;
  let raid = null;
  for (const m of S.mobs) {
    const t = MOBS[m.type];
    if (!t) continue;
    if (t.boss) {
      if ((m.hp <= 0 || m.yielded) && !bosses.has(m.id)) { bosses.add(m.id); noteEvent('boss', { x: m.x, z: m.z, a: t.name, w: whoNear(m.x, m.z) }); }
    }
    if (t.hostile && night && !raid) raid = m;
    if (m.kept && !t.hostile && m.hp != null) {
      if (m.talkHp != null && m.hp < m.talkHp) {
        const by = whoNear(m.x, m.z, 6);
        if (by) { const ev = noteEvent('harm', { x: m.x, z: m.z, a: t.name, w: by }); if (ev) hooks.harmed?.(ev, m); }
      }
      m.talkHp = m.hp;
    }
  }
  if (raid) {
    const tn = townNear(raid.x, raid.z, 50);
    const many = tn && S.mobs.filter((m) => MOBS[m.type]?.hostile && Math.hypot(m.x - tn.x, m.z - tn.z) < 50).length >= 3;
    if (many && nightRaid[tn.key] !== S.day) { nightRaid[tn.key] = S.day; noteEvent('raid', { x: tn.x, z: tn.z, w: '' }); }
  }
  // the story: steps done and choices made
  const st = S.story, data = st && storyData();
  if (data) {
    const at = { n: st.learned?.length || 0, c: st.choices?.length || 0 };
    if (storyAt && at.c > storyAt.c) {
      const c = st.choices.at(-1), step = stepsOf(data).find((s) => s.type === 'choose' && s.choice === c?.id);
      noteEvent('choice', { w: !c?.by || c.by === T?.nameOf?.(0) ? 'me' : c.by, a: step?.options?.[c.opt]?.label || c?.opt || '', p: data.choices?.[c?.id]?.title || '', x: P.x, z: P.z, imp: 3 });
    } else if (storyAt && at.n > storyAt.n) {
      const step = stepsOf(data).find((s) => s.id === st.learned.at(-1));
      if (step && (step.type === 'win' || step.type === 'rally' || step.chapter?.steps?.at(-1) === step)) noteEvent('story', { a: step.chapter?.title || '', x: P.x, z: P.z, w: '' });
    }
    storyAt = at;
  }
  // rebuilt houses in a burned village
  const rb = Object.values(S.rebuilt || {}).reduce((a, b) => a + b, 0);
  if (watchWorld.rb != null && rb > watchWorld.rb) noteEvent('rebuild', { x: P.x, z: P.z });
  watchWorld.rb = rb;
  // a long dry spell: no rain for days in a farming world (villagers ask for water)
  if (settings().chattiness > 0) {
    const wet = WX.wetness?.() > 0.2;
    if (wet) watchWorld.dry = now();
    else if (watchWorld.dry != null && now() - watchWorld.dry > 4 && !TK().ev.some((e) => e.k === 'drought' && now() - e.d < 4)) noteEvent('drought', { x: P.x, z: P.z, w: '' });
    watchWorld.dry ??= now();
  }
}
// The player nearest a spot (who did it), or '' when nobody is close
function whoNear(x, z, max = 12) {
  let best = '', bd = max;
  const d0 = Math.hypot(S.player.x - x, S.player.z - z);
  if (!T?.dedicated && d0 < bd) { bd = d0; best = 'me'; }
  for (const f of S.others || []) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = T.nameOf(f.fid ?? f.id); } }
  return best;
}
export function resetWatch() { local = null; wt = 0; lastWeather = ''; storyAt = null; lastFireT = 0; nightRaid = {}; bosses.clear(); watchWorld.rb = null; watchWorld.dry = null; }
// tests
export const eventsDebug = { townNear, addEvent, trim, resetWatch, get local() { return local; } };
