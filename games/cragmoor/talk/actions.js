// Villagers' talk: what a villager may do in a conversation, checked by the game before it happens. The
// model may only ask for these, and only with what the facts hold (a place from the sheet, an item they
// sell); anything else is refused and logged, never run. The game makes the same moves itself without
// the model (reply.js).
//
//   mark    { place }   mark a place they know on your map (marks.js)
//   way     { place }   point the way: they turn to face it (and mark it)
//   trade   {}          open their trades
//   task    {}          give you a task (quests.js), at most one a day each, as the quests' own rules say
//   give    { item }    give you one thing they sell, free: only a friend, once a day
//   follow  {}          walk with you for a minute, never far from home
//   build   { what }    build you something (towns/deals.js: a house, a well, a road… at a spot you show them)
//   chore   { what }    do something for you (towns/deals.js: tend your crops, guard your house, …)
//
//   checkAction(m, a, sh)  -> { ok, why, run }      runAction(m, a, sh) -> words for the player, or ''

import { S, T } from '../state.js';
import { ITEMS, I } from '../defs.js';
import { addItem } from '../inventory.js';
import { dropLoose } from '../farm.js';
import { tradeWith } from '../villagers.js';
import { makeQuest, questText, MAX_QUESTS, cleanQuests } from '../quests.js';
import { addMark } from './marks.js';
import { TK, now, vkey, kit } from './store.js';

export const ACTIONS = ['mark', 'way', 'trade', 'task', 'give', 'follow', 'build', 'chore'];
// Actions another part of the game checks and runs (towns/deals.js: build, chore): { check(m, a, sh) -> { ok, why }, run(m, a, sh, c) -> words }
export const actionHooks = {};
export const stats = { ok: 0, refused: 0, last: '' };
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// A place named in the facts (by name, or loosely: "the lighthouse")
function placeIn(sh, name) {
  const all = [...(sh.places || []), ...(sh.answer?.place ? [sh.answer.place] : []), ...(sh.leads || []).map((l) => l.place).filter(Boolean)];
  const n = norm(name);
  if (!n) return all.length === 1 ? all[0] : sh.answer?.place || null;
  return all.find((p) => norm(p.n) === n) || all.find((p) => norm(p.n).includes(n) || n.includes(norm(p.n))) || all.find((p) => n.includes(norm(p.k))) || null;
}
function stockItem(sh, name) {
  const n = norm(name);
  return (sh.stock || []).find((s) => s.get !== I.coin && (norm(ITEMS[s.get]?.name) === n || (n && norm(ITEMS[s.get]?.name).includes(n)))) || null;
}
const gaveToday = (m) => TK().gifts?.[vkey(m)] === Math.floor(now());

export function checkAction(m, a, sh) {
  const no = (why) => { stats.refused++; stats.last = `${a?.type}: ${why}`; return { ok: false, why }; };
  if (!a || typeof a !== 'object' || !ACTIONS.includes(a.type)) return no('not something a villager can do');
  if (a.type === 'mark' || a.type === 'way') {
    const p = placeIn(sh, a.place);
    return p ? { ok: true, place: p } : no(`no such place in what they know (${String(a.place).slice(0, 30)})`);
  }
  if (a.type === 'trade') return sh.stock?.length ? { ok: true } : no('they have nothing to trade');
  if (a.type === 'task') {
    const q = (S.quests ||= cleanQuests(null));
    if (q.list.length >= MAX_QUESTS) return no('too many tasks already');
    if (q.asked?.[vkey(m)] === (S.day || 0)) return no('they gave a task today');
    if (['survivor', 'curator', 'traveller', 'story'].includes(m.prof)) return no('they have no tasks');
    return { ok: true };
  }
  if (a.type === 'give') {
    if ((sh.bond?.f ?? 0) < 4) return no('only for friends');
    if (gaveToday(m)) return no('already gave something today');
    const s = stockItem(sh, a.item);
    return s ? { ok: true, stock: s } : no(`they don't have that (${String(a.item).slice(0, 30)})`);
  }
  if (a.type === 'follow') {
    if (!m.home || m.prof === 'story' || m.prof === 'survivor') return no('they stay put');
    if (T?.guest) return no('only the host\'s villagers walk with you yet');
    return { ok: true };
  }
  if (actionHooks[a.type]) { const c = actionHooks[a.type].check(m, a, sh); return c.ok ? c : no(c.why || 'not now'); }
  return no('unknown');
}

// Run a checked action; returns a short line for the conversation (what happened), or ''
export function runAction(m, a, sh) {
  const c = checkAction(m, a, sh);
  if (!c.ok) return '';
  stats.ok++;
  const P = S.player;
  switch (a.type) {
    case 'mark': return addMark(c.place, m.name) ? `(${c.place.n} is marked on your map)` : '';
    case 'way': {
      m.yaw = Math.atan2(c.place.x - m.x, c.place.z - m.z);
      m.pointT = 3;
      return addMark(c.place, m.name) ? `(they point ${c.place.dir}: ${c.place.n} is marked on your map)` : `(they point ${c.place.dir})`;
    }
    case 'trade': S.reader = null; tradeWith(m, kit()); return '';
    case 'task': {
      const t = (sh.requests?.[0]?.quest?.(m)) || makeQuest(m);
      (S.quests.asked ||= {})[vkey(m)] = S.day || 0;
      if (!t) return '';
      S.quests.list.push(t);
      return `(new task: ${questText(t)})`;
    }
    case 'give': {
      const s = c.stock;
      (TK().gifts ||= {})[vkey(m)] = Math.floor(now());
      const left = addItem(P.inv, s.get, Math.min(s.wn, 4));
      if (left) dropLoose(s.get, P.x, P.y + 0.5, P.z, left);
      kit()?.sound?.play('coin');
      return `(you got ${Math.min(s.wn, 4)} ${ITEMS[s.get]?.name})`;
    }
    case 'follow': {
      walkWith(m, 60);
      return '(they walk with you a while)';
    }
    default: if (actionHooks[a.type]) return actionHooks[a.type].run(m, a, sh, c) || '';
  }
  return '';
}
// Walking with you: for a while the place they want to be is beside you (their square follows you), never
// more than 48 blocks from home; then back to their own square.
const walking = new Set();
export function walkWith(m, secs) {
  if (!m.walkWith) m.walkWith = { sq: m.square, roam: m.roam };
  m.walkWith.t = secs;
  walking.add(m);
}
export function tickWalks(dt) {
  for (const m of walking) {
    const w = m.walkWith;
    if (!w || (w.t -= dt) <= 0 || m.hp <= 0 || !S.mobs.includes(m) || Math.hypot(m.home[0] - S.player.x, m.home[2] - S.player.z) > 48) {
      if (w) { m.square = w.sq; if (w.roam == null) delete m.roam; else m.roam = w.roam; delete m.walkWith; }
      walking.delete(m);
      continue;
    }
    m.square = [S.player.x, S.player.z]; m.roam = 2.5;
  }
}
export const actionsDebug = { placeIn, stockItem, walking };
