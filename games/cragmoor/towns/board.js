// Living towns: their history and their noticeboard. What happens to a town (it grew, a family left, settlers
// came back, a festival, bandits on the road, something built for you) goes in its short history (store.js
// addHist) and in the world's event log (talk/events.js), so villagers hear of it and pass it on. Each lively
// town puts up a noticeboard (a sign by its square, only where the ground is bare); using it reads the town as
// it is now (folk, food, what's being built or mended) and its history.
//
//   tell(e, kind, text)     history + the talk's event log (e: a lively town or { key, t })
//   tickBoards(dt)          the host puts up boards in lively towns that have none
//   useBoard(t)             a 'use' hook (actions.js useHooks): reading a board

import { S, world, T } from '../state.js';
import { B } from '../defs.js';
import { KINDS, addEvent } from '../talk/events.js';
import { addTown } from '../talk/gossip.js';
import { isNatural, isSoft } from '../sim/jobs.js';
import { TW, addHist, setBlock, isHost, today } from './store.js';
import { lively } from './places.js';
import { KINDS as BUILD_KINDS } from './plans.js';

// The talk's event kinds for towns (how much they matter, how far they're seen, how long remembered)
Object.assign(KINDS, {
  grew: { imp: 1, see: 120, days: 8 }, left: { imp: 1, see: 80, days: 6 }, settled: { imp: 2, see: 200, days: 10 },
  built: { imp: 2, see: 120, days: 12 }, festival: { imp: 1, see: 150, days: 3 }, bandits: { imp: 2, see: 200, days: 4 }, born: { imp: 1, see: 40, days: 4 },
  mended: { imp: 1, see: 60, days: 4 },
});

export function tell(e, kind, text, o = {}) {
  const t = e.t;
  addHist(t, text);
  if (!isHost() || !KINDS[kind]) return;
  addTown({ key: e.key, name: t.n, x: t.x, z: t.z, era: t.era });
  addEvent(kind, { x: o.x ?? t.x, z: o.z ?? t.z, tn: e.key, p: t.n, a: text.slice(0, 60), w: o.w || '' });
}

// ---- the noticeboard
let boardT = 0;
export function tickBoards(dt) {
  if (!S || !isHost() || (boardT -= dt) > 0) return;
  boardT = 5;
  for (const e of lively(0)) {
    const t = e.t;
    if (t.board && world.get(...t.board) === B.sign) continue;
    if (t.board && world.get(...t.board) >= 0) t.board = null;      // gone (someone took it down): put up again later
    if (t.board) continue;
    const at = boardSpot(e);
    if (at) { setBlock(world, at[0], at[1], at[2], B.sign, at[3]); t.board = at.slice(0, 3); }
  }
}
// a bare spot beside the square, facing it
function boardSpot(e) {
  const t = e.t, c = e.site?.plan?.centre, cx = c ? (c.x0 + c.x1) >> 1 : t.x, cz = c ? (c.z0 + c.z1) >> 1 : t.z;
  const r0 = c ? Math.max(c.x1 - c.x0, c.z1 - c.z0) / 2 + 1 : 4;
  for (let r = Math.round(r0); r <= r0 + 4; r++) for (const [dx, dz, face] of [[0, 1, 0], [1, 0, 3], [0, -1, 2], [-1, 0, 1]]) {
    const x = cx + dx * r + dz, z = cz + dz * r + dx;
    for (let y = t.y + 4; y >= t.y - 4; y--) {
      const id = world.get(x, y, z);
      if (id < 0) return null;
      if (id === 0 || isSoft(id)) continue;
      if ((isNatural(id) || id === B.path || id === B.cobbles || id === B.flagstone) && world.get(x, y + 1, z) === 0 && world.get(x, y + 2, z) === 0) return [x, y + 1, z, face];
      break;
    }
  }
  return null;
}
// Other features' lines on a town's board (community/: its projects): fn(key, town) -> [line]
export const boardLines = [];
const LEVEL = (v) => (v > 1.4 ? 'plenty' : v > 0.8 ? 'enough' : v > 0.4 ? 'short' : 'very short');
export function boardPages(key) {
  const t = TW().t[key];
  if (!t) return null;
  const people = `${t.pop} ${t.pop === 1 ? 'person lives' : 'people live'} here${t.kids.length ? `, and ${t.kids.length} ${t.kids.length === 1 ? 'child' : 'children'}` : ''}.`;
  const jobs = TW().jobs.filter((j) => j.tn === key);
  const left = (j) => (j.ops ? j.ops.length / 5 : j.left);
  const work = jobs.map((j) => (left(j) != null && j.n0 ? `Building ${BUILD_KINDS[j.k]?.name || j.what || 'something'}${j.w ? ' (asked for)' : ''}: ${Math.round(100 * (1 - left(j) / Math.max(1, j.n0)))}% done` : `${j.nm || 'Someone'} is ${j.what || 'busy'}`));
  const broken = Object.values(t.dmg).filter((b) => b[0] > 0).length;
  const now = [people, `Food: ${LEVEL(t.food)}. Safety: ${LEVEL(t.safe)}. Trade: ${LEVEL(t.rich)}.`,
    ...(work.length ? work : ['Nothing being built just now.']), ...(broken ? [`${broken} broken ${broken === 1 ? 'block' : 'blocks'} to mend.`] : []),
    ...(t.gone.length ? [`${t.gone.length} ${t.gone.length === 1 ? 'house stands' : 'houses stand'} empty.`] : []),
    ...boardLines.flatMap((f) => { try { return f(key, t) || []; } catch { return []; } })].join('\n');
  const hist = t.hist.slice(-8).reverse().map(([d, s]) => `Day ${d + 1}: ${s}`).join('\n') || 'Nothing written yet.';
  return { title: `${t.n} noticeboard`, lines: [now, hist] };
}
export function useBoard(hit) {
  if (hit.id !== B.sign) return false;
  const tw = S.towns || TW();
  const key = Object.keys(tw.t).find((k) => { const b = tw.t[k].board; return b && b[0] === hit.x && b[1] === hit.y && b[2] === hit.z; });
  if (!key) return false;
  const p = boardPages(key);
  if (!p) return false;
  S.reader = { mode: 'talk', title: p.title, sub: T?.guest ? '' : `day ${today() + 1}`, lines: p.lines, i: 0 };
  return true;
}
