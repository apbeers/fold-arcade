// Travel: waystones and the roads. A town's waystone stands in its square (pastimes/towns.js sets it down the
// first time someone comes, on open ground only); you can make your own at a workbench for your own places.
// Tap one to attune to it; then from any waystone, or the big map's Travel button, the travel screen takes you to
// any you're attuned to: it costs food, and time passes (not when playing together: then only you go, and the
// host checks the stone is there and you're not in a fight). Never while creatures are on you. Travel helpers:
// paths, cobbles and flagstones speed walkers and horses (pastimes.roads), and "Show the way" puts a stone on
// your compass line and map. The world keeps which waystones there are (S.stones, the host's); each player
// keeps their own attunements (S.attuned) and the way they're following (S.wayTo). Recipe: pastimes.fastTravel,
// .travelCost, .roads.

import { S, world, T, kk, toast, dayLength } from '../state.js';
import { B } from '../defs.js';
import { MOBS } from '../mobs.js';
import { saved } from '../saved.js';
import { system } from '../sched.js';
import { feat } from '../goals.js';
import { text } from '../screens.js';
import { providers } from '../talk/sheet.js';
import { MAP_BUTTONS, MAP_MARKS } from '../mapview.js';
import { PERK, PLACED } from './hooks.js';
import { pastimesOf } from './settings.js';
import { useHooks } from '../actions.js';
import { panel, openPanel, say } from './panel.js';
import { onAct, onRes, ask, shared } from './sync.js';
import { walkPerk, ridePerk, addXp } from './skills.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const str = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
const keyOf = (x, y, z) => `${x},${y},${z}`;
const posOf = (key) => key.split(',').map(Number);
// Saved with the world: the waystones there are { "x,y,z": { n: name, t: 'town' | 'own', town } }
const cleanStones = (v) => Object.fromEntries(Object.entries(obj(v)).filter(([k, s]) => /^-?\d+,\d+,-?\d+$/.test(k) && s && typeof s.n === 'string').slice(0, 400)
  .map(([k, s]) => [k, { n: str(s.n), t: s.t === 'town' ? 'town' : 'own', ...(typeof s.town === 'string' ? { town: str(s.town, 60) } : {}) }]));
saved('stones', { fresh: () => ({}), clean: cleanStones });
shared('stones', cleanStones);
// The player's own: the stones they're attuned to (keys), and the one they're heading for
const cleanAttuned = (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && /^-?\d+,\d+,-?\d+$/.test(k)))].slice(0, 200) : []);
saved('attuned', { scope: 'player', fresh: () => [], clean: cleanAttuned });
saved('wayTo', { scope: 'player', fresh: () => null, clean: (v) => (typeof v === 'string' && /^-?\d+,\d+,-?\d+$/.test(v) ? v : null) });

export const settings = () => pastimesOf(S?.recipe);
export const stats = { travels: 0, attuned: 0, refused: 0, ms: 0 };

// ---------------------------------------------------------------- waystones
export function addStone(x, y, z, n, t = 'own', town = null) {
  S.stones ||= {};
  const k = keyOf(x, y, z);
  S.stones[k] = { n: str(n) || 'Waystone', t, ...(town ? { town } : {}) };
  return k;
}
// A name for a waystone of your own: the nearest place you've found, or where it stands
export function nameFor(x, z) {
  let best = null, bd = 80;
  for (const f of Object.values(S.found || {})) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
  return best ? `Waystone by ${best.n}` : `Waystone at ${Math.round(x)}, ${Math.round(z)}`;
}
export function attune(k) {
  S.attuned = cleanAttuned(S.attuned);
  if (S.attuned.includes(k)) return false;
  S.attuned.push(k);
  stats.attuned++;
  addXp('exploring', 5);
  return true;
}
// The stones you can go to: attuned, still standing (as the host knows), with how far
export function destinations(from = S.player) {
  return cleanAttuned(S.attuned).map((k) => {
    const [x, y, z] = posOf(k), s = S.stones?.[k];
    return { k, x, y, z, n: s?.n || 'A lost waystone', gone: !s, d: Math.hypot(x - from.x, z - from.z) };
  }).sort((a, b) => a.d - b.d);
}
// Tapping a waystone: attune, then the travel screen
useHooks.push((t) => {
  if (t.id !== B.waystone) return false;
  const k = keyOf(t.x, t.y, t.z);
  if (!S.stones?.[k]) {
    // one the world doesn't know yet (a guest's, not yet heard of; or from before): known from now on
    if (!T?.guest) addStone(t.x, t.y, t.z, nameFor(t.x, t.z));
    else ask('stone', { x: t.x, y: t.y, z: t.z });
  }
  const fresh = attune(k);
  kk?.sound?.tone?.({ freq: 392, to: 784, dur: 0.4, type: 'sine', vol: 0.06 });
  if (fresh) toast(`Attuned to ${S.stones?.[k]?.n || 'this waystone'}`, '#9ae8ff');
  openTravel({ here: k });
  return true;
});
// A waystone set down: the world knows it, and you're attuned to it
PLACED.push((x, y, z, id) => {
  if (id !== B.waystone) return;
  const k = keyOf(x, y, z);
  if (T?.guest) ask('stone', { x, y, z }); else addStone(x, y, z, nameFor(x, z));
  attune(k);
  toast(`A waystone of your own: ${S.stones?.[k]?.n || nameFor(x, z)}`, '#9ae8ff');
});
onAct('stone', (d) => {
  const x = Math.floor(+d.x), y = Math.floor(+d.y), z = Math.floor(+d.z);
  const id = world?.get(x, y, z);
  if (![x, y, z].every(Number.isFinite) || (id !== B.waystone && id !== 0)) return null;   // (0: the guest's block on its way; checkStones forgets it if it never comes)
  if (!S.stones?.[keyOf(x, y, z)]) addStone(x, y, z, nameFor(x, z));
  return null;
});
// The host forgets stones that were broken (checked where the ground is loaded, a few at a time)
let checkT = 0, checkI = 0;
function checkStones(dt) {
  if (T?.guest || (checkT -= dt) > 0) return;
  checkT = 2;
  const keys = Object.keys(S.stones || {});
  for (let n = 0; n < Math.min(8, keys.length); n++) {
    const k = keys[(checkI++) % keys.length], [x, y, z] = posOf(k), id = world?.get(x, y, z);
    if (id >= 0 && id !== B.waystone) delete S.stones[k];
  }
}

// ---------------------------------------------------------------- travelling
export const ROADS = new Set([B.path, B.cobbles, B.flagstone, B.gravel]);
const onRoad = (e) => world && ROADS.has(world.get(Math.floor(e.x), Math.floor(e.y - 0.2), Math.floor(e.z)));
PERK.walk = (P) => (settings().roads && onRoad(P) ? 1.15 : 1) * walkPerk();
PERK.ride = (m) => (settings().roads && onRoad(m) ? 1.3 : 1) * ridePerk();
// In a fight: something hostile close by (for a guest: by where the host sees them)
export function inCombat(p = S.player) {
  return (S.mobs || []).some((m) => m.hp > 0 && MOBS[m.type]?.hostile && Math.hypot(m.x - p.x, m.z - p.z) < 12 && Math.abs(m.y - p.y) < 8);
}
// What a trip costs: food (none in Creative) and the time it takes (a fraction of a day; none playing together)
export function costOf(d) {
  const c = settings().travelCost;
  return { food: S.creative || c <= 0 ? 0 : Math.max(1, Math.round(c * (1 + d / 300))), time: c <= 0 || T?.active ? 0 : Math.min(0.25, (d / 12) / dayLength()) };
}
// Why you can't go there now ('' when you can)
export function whyNot(dest, p = S.player) {
  if (!settings().fastTravel) return 'Waystones are quiet in this world: they only mark the way.';
  if (!dest || dest.gone) return 'That waystone is gone.';
  if (dest.d < 8) return 'You\'re already here.';
  if (inCombat(p)) return 'Not while creatures are on you!';
  if (p.riding) return 'Get down first: only you can go.';
  const c = costOf(dest.d);
  if (c.food && (p.food || 0) <= c.food) return `You're too hungry to travel so far (it takes ${c.food} food).`;
  return '';
}
const dayWords = (f) => (f < 0.03 ? 'a little while passes' : f < 0.08 ? 'an hour or two passes' : f < 0.16 ? 'half the day passes' : 'most of the day passes');
// Go (a guest asks the host first)
export function travelTo(k, ui = null) {
  const dest = destinations().find((x) => x.k === k), why = whyNot(dest);
  if (why) { say(ui, why, '#ff9a8a'); if (!ui) toast(why, '#ff9a8a'); stats.refused++; return false; }
  if (T?.guest) { ask('travel', { k, x: S.player.x, z: S.player.z }); say(ui, 'Asking the host…'); return 'asked'; }
  arrive(dest);
  return true;
}
function arrive(dest) {
  const P = S.player, c = costOf(dest.d);
  if (c.food) P.food = Math.max(0, P.food - c.food);
  if (c.time) { S.time = (S.time || 0) + c.time; if (S.time >= 1) { S.time -= 1; S.day = (S.day || 0) + 1; } }   // (only playing alone: together, the host's clock is everyone's)
  Object.assign(P, { x: dest.x + 1.5, y: dest.y, z: dest.z + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null, frozen: true, mine: null });
  if (S.wayTo === dest.k) S.wayTo = null;
  S.ui = null; S.mapView = null;
  stats.travels++;
  S.stats.travels = (S.stats.travels || 0) + 1;
  addXp('exploring', 3);
  const k = kk;
  k?.sound?.tone?.({ freq: 880, to: 220, dur: 0.6, type: 'sine', vol: 0.06 });
  k?.sound?.tone?.({ freq: 330, to: 660, dur: 0.5, type: 'triangle', vol: 0.05, delay: 0.5 });
  toast(`${dest.n}${c.food ? ` · −${c.food} food` : ''}${c.time ? ` · ${dayWords(c.time)}` : ''}`, '#9ae8ff');
}
// The host checks a guest's trip: the stone stands, and nothing hostile is on them
onAct('travel', (d, who, from) => {
  const k = str(d.k, 40), s = S.stones?.[k];
  const f = T?.players?.get?.(from), fig = f && Number.isFinite(f.x) ? f : { x: +d.x || 0, y: S.player.y, z: +d.z || 0 };
  const why = !settings().fastTravel ? 'Waystones are quiet in this world.' : !s ? 'That waystone is gone.' : inCombat(fig) ? 'Not while creatures are on you!' : '';
  if (why) stats.refused++;
  return { k, ok: !why, why };
});
onRes('travel', (d) => {
  const dest = destinations().find((x) => x.k === d.k);
  if (!d.ok || !dest) { toast(d.why || 'You can\'t travel there now', '#ff9a8a'); if (S.ui?.screen === 'travel') say(S.ui, d.why || 'Not now', '#ff9a8a'); return; }
  arrive(dest);
});

// ---------------------------------------------------------------- the travel screen
const compass = (dx, dz) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
export const openTravel = (extra = {}) => openPanel('travel', extra);
panel('travel', {
  title: (ui) => (ui.here ? `Waystone: ${S.stones?.[ui.here]?.n || 'here'}` : 'Travel'),
  rows: () => destinations().filter((x) => x.d >= 8).map((x) => {
    const c = costOf(x.d), why = whyNot(x);
    return {
      k: x.k, label: x.n, right: x.gone ? 'gone' : `${Math.round(x.d)} m`, dim: !!why, color: S.wayTo === x.k ? '#9ae8ff' : null,
      detail: [
        { t: x.n, bold: true, color: '#ffe28a' },
        `${Math.round(x.d)} blocks ${compass(x.x - S.player.x, x.z - S.player.z)}.`,
        settings().fastTravel ? (c.food || c.time ? `Costs ${c.food ? `${c.food} food` : ''}${c.food && c.time ? ', and ' : ''}${c.time ? dayWords(c.time) : ''}.` : 'Free to travel.') : '',
        why ? { t: why, color: '#ff9a8a' } : { t: 'A: travel there now', color: '#9ae0ff' },
      ],
      go: (ui) => travelTo(x.k, ui),
    };
  }),
  buttons: (ui) => {
    const rows = destinations().filter((x) => x.d >= 8), sel = rows[ui.cursor];
    return [
      { label: 'Travel', main: true, off: !sel ? 'Pick a waystone first' : whyNot(sel) || false, go: () => travelTo(sel.k, ui) },
      { label: sel && S.wayTo === sel.k ? 'Stop showing' : 'Show the way', off: !sel ? 'Pick a waystone first' : false, go: () => { S.wayTo = S.wayTo === sel.k ? null : sel.k; say(ui, S.wayTo ? `Your compass line points to ${sel.n}` : 'No longer showing the way', '#9ae8ff'); } },
      { label: 'Close', go: () => { S.ui = null; } },
    ];
  },
  empty: () => (S.attuned?.length ? 'You\'re attuned to no other waystone yet. Find the waystone in another town\'s square, or make your own at a workbench (stone bricks and crystal shards).' : 'Tap a waystone to attune to it: every town has one in its square. Then travel between any you\'re attuned to from here or from the big map.'),
  hint: () => '▲▼ pick · A travel · B close',
});
MAP_BUTTONS.push({ label: 'Travel', key: 'r', go: () => openTravel() });
MAP_MARKS.push(() => destinations().map((x) => ({ x: x.x, z: x.z, color: S.wayTo === x.k ? '#ffe28a' : '#5ac8f0', label: S.wayTo === x.k ? x.n : '' })));
// the compass line: where the way you're following is
export function drawWay(ctx) {
  if (!S.wayTo || S.ui || S.mapView) return;
  const [x, , z] = posOf(S.wayTo), P = S.player, d = Math.hypot(x - P.x, z - P.z);
  if (d < 6) { S.wayTo = null; toast('You\'ve arrived', '#9ae8ff'); return; }
  const n = S.stones?.[S.wayTo]?.n || 'Waystone';
  text(ctx, `➤ ${n.length > 24 ? `${n.slice(0, 23)}…` : n}: ${Math.round(d)} m ${compass(x - P.x, z - P.z)}`, 160, 60, { size: 6.5, align: 'center', color: '#9ae8ff' });
}

// ---------------------------------------------------------------- achievements, talk, the frame
feat('attuned', () => (S.attuned?.length || 0) >= 2);
feat('wayfarer', () => (S.stats?.travels || 0) >= 5);
providers.push((m, sh) => {
  if (!m?.village) return;
  const town = Object.entries(S.stones || {}).find(([, s]) => s.town === m.village);
  if (town) sh.extra.push(`YOUR TOWN'S WAYSTONE stands in the square: travellers attune to it by touching it, and travel between waystones they know${settings().fastTravel ? '' : ' (here they only mark the way)'}.`);
});
function tickTravel(dt) {
  const t0 = performance.now?.() ?? 0;
  checkStones(dt);
  stats.ms = (performance.now?.() ?? 0) - t0;
}
system('travel', { phase: 'frame', eco: 'run', order: 475, budget: 0.05, defer: true, tick: (dt) => tickTravel(dt) });
export const travelDebug = { destinations, travelTo, whyNot, costOf, inCombat, attune, addStone, nameFor, checkStones, stats, ROADS, onRoad, keyOf };
