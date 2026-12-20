// Villagers' talk: asking about the real world. "Where can I find iron?", "Is there a smith?", "What's
// east of here?" are answered from the world's actual places (sites.js, the towns' people), only within
// what someone living here would plausibly know (a few hundred blocks; a cartographer or a traveller more).
// The answer is a fact (a place's name, kind, how far and which way) that a conversation can mark on the map.
//
//   placesKnown(m)     the notable places round villager m, nearest first (for the fact sheet)
//   askWhere(m, text)  { topic, text, place } for a question, or null if it isn't a where-question

import { S } from '../state.js';
import { CHUNK } from '../defs.js';
import { sitesNear, smallSite, KIND_NAMES } from '../sites.js';
import { nearestPlace } from '../libraries.js';
import { TK } from './store.js';

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (dx, dz) => COMPASS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
export const howFar = (d) => (d < 40 ? 'just nearby' : d < 90 ? 'a short walk' : `about ${Math.round(d / 50) * 50} blocks`);
export const reachOf = (m) => (['cartographer', 'traveller', 'hermit', 'sailor', 'librarian'].includes(m?.prof) ? 900 : 500);
const SKIP = new Set(['treasure', 'emberhold', 'warcamp']);
const nameOf = (s) => s.name || s.kindName || KIND_NAMES[s.kind] || 'a place';
const kindOf = (s) => (s.kindName || KIND_NAMES[s.kind] || s.kind || 'place').toLowerCase();

// A place as the facts give it: "Highmoor Lighthouse (lighthouse), about 250 blocks north-east"
export function placeFact(p, from) {
  const d = Math.hypot(p.x - from.x, p.z - from.z);
  return { n: nameOf(p), k: kindOf(p), kind: p.kind, x: Math.round(p.x), z: Math.round(p.z), d, dir: compass(p.x - from.x, p.z - from.z), far: howFar(d) };
}
export const placeLine = (f) => `${f.n} (${f.k}), ${f.far} ${f.dir}`;

const cache = new Map();
export function placesKnown(m, n = 6) {
  const key = `${S.seed}|${m.village}|${Math.round(m.x / 64)},${Math.round(m.z / 64)}`;
  if (cache.has(key)) return cache.get(key).slice(0, n);
  const out = [];
  for (const s of sitesNear(S.seed, Math.floor(m.x / CHUNK), Math.floor(m.z / CHUNK), 5)) {
    if (SKIP.has(s.kind) || s.key === m.village) continue;
    const f = placeFact(s, m);
    if (f.d < reachOf(m) && f.d > 12) out.push(f);
  }
  out.sort((a, b) => a.d - b.d);
  if (cache.size > 50) cache.clear();
  cache.set(key, out);
  return out.slice(0, n);
}

// What a question asks for: place kinds, a trade (someone who does it), or a direction
const TOPICS = [
  [/\b(iron|ore|coal|copper|metal|mine|mining|dig)\b/i, { kinds: ['mine'], what: 'ore', hint: 'The old mines have ore. Or dig into the hills: coal near the top, iron deeper down.' }],
  [/\b(smith|blacksmith|armou?r|weapons?|tools?|sword|pickaxe)\b/i, { prof: 'smith', what: 'a smith' }],
  [/\b(farmer|farm|bread|grain|seeds?)\b/i, { prof: 'farmer', what: 'a farmer' }],
  [/\b(fisher|fishing|fish|boat|rod)\b/i, { prof: 'fisher', kinds: ['dock'], what: 'a fisher' }],
  [/\b(cook|food|pie|stew)\b/i, { prof: 'cook', what: 'a cook' }],
  [/\b(shepherd|wool|sheep|dye)\b/i, { prof: 'shepherd', what: 'a shepherd' }],
  [/\b(maps?|cartographer|compass)\b/i, { prof: 'cartographer', what: 'a cartographer' }],
  [/\b(books?|library|librarian|read)\b/i, { kinds: ['library', 'greatlib'], prof: 'librarian', what: 'books' }],
  [/\b(lighthouse)\b/i, { kinds: ['lighthouse'] }], [/\b(castle|fort)\b/i, { kinds: ['castle', 'hillfort'] }],
  [/\b(temple)\b/i, { kinds: ['temple'] }], [/\b(wizard|magic|enchant)/i, { kinds: ['wizard'] }],
  [/\b(museum)\b/i, { kinds: ['museum'] }], [/\b(monastery|monks?)\b/i, { kinds: ['monastery'] }],
  [/\b(tower)\b/i, { kinds: ['tower', 'wizard'] }], [/\b(witch)\b/i, { kinds: ['witch'] }],
  [/\b(spring|bath)\b/i, { kinds: ['spring'] }], [/\b(wreck|ship)\b/i, { kinds: ['wreck'] }],
  [/\b(stones|circle)\b/i, { kinds: ['stones'] }], [/\b(caves?|cavern|underground)\b/i, { kinds: ['caverns', 'icecave', 'geode', 'city'] }],
  [/\b(village|town|city|people)\b/i, { kinds: ['village'], other: true }], [/\b(shrine)\b/i, { kinds: ['shrine'] }],
  [/\b(camp)\b/i, { kinds: ['camp'] }], [/\b(falls|waterfall)\b/i, { kinds: ['falls'] }], [/\b(island)\b/i, { kinds: ['hermit', 'skyisle'] }],
];
const DIRS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const ASKING = /\b(where|find|any|is there|what'?s|who|know|nearest|closest|direction|way to|how do i get)\b/i;

export function askWhere(m, text) {
  const t = String(text || '');
  const dir = Object.keys(DIRS).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(t));
  const topic = TOPICS.find(([re]) => re.test(t))?.[1];
  if (!topic && !(dir && ASKING.test(t))) return null;
  const reach = reachOf(m);
  if (topic?.prof) {
    const p = personWith(m, topic.prof, reach);
    if (p) return { topic: topic.what, text: p.self ? `I'm ${topic.what} myself!` : `${p.name} the ${topic.prof} lives in ${p.town}${p.here ? ' (right here)' : `, ${p.far} ${p.dir}`}.`, place: p.here || p.self ? null : p.place };
  }
  if (topic?.kinds) {
    const s = nearestPlace(S.seed, m.x, m.z, topic.kinds, reach, smallSite);
    const okSite = s && !(topic.other && s.key === m.village);
    if (okSite) { const f = placeFact(s, m); return { topic: f.k, text: `${placeLine(f)}.${topic.hint ? ` ${topic.hint}` : ''}`, place: f }; }
    return { topic: topic.what || topic.kinds[0], text: topic.hint || `I don't know of a ${(KIND_NAMES[topic.kinds[0]] || topic.kinds[0]).toLowerCase()} anywhere near here.`, place: null };
  }
  if (dir) {
    const [dx, dz] = DIRS[dir];
    const list = placesKnown(m, 20).filter((f) => ((f.x - m.x) * dx + (f.z - m.z) * dz) > f.d * 0.6);
    if (list[0]) return { topic: dir, text: `To the ${dir}: ${list.slice(0, 2).map(placeLine).join('; ')}.`, place: list[0] };
    return { topic: dir, text: `Nothing much to the ${dir} that I know of. Just land.`, place: null };
  }
  return null;
}
// Someone of a trade: in their own town first, then in towns the game knows of
function personWith(m, prof, reach) {
  if (m.prof === prof) return { self: true };
  const tk = TK();
  let best = null, bd = reach;
  for (const [key, t] of Object.entries(tk.towns)) {
    const who = Object.values(t.p).find(([, p]) => p === prof);
    if (!who) continue;
    const d = key === m.village ? 0 : Math.hypot(t.x - m.x, t.z - m.z);
    if (d < bd || (d === 0)) { bd = d; best = { name: who[0], town: t.n, here: key === m.village, place: placeFact({ name: t.n, kind: 'village', x: t.x, z: t.z }, m) }; if (d === 0) break; }
  }
  if (best) return { ...best, far: best.place.far, dir: best.place.dir };
  // a village they'd know of whose houses include that trade (the world's own plan)
  for (const s of sitesNear(S.seed, Math.floor(m.x / CHUNK), Math.floor(m.z / CHUNK), 3)) {
    if (s.kind !== 'village' || s.variant === 'ruined' || s.variant === 'burned' || !s.houses?.some((h) => h.prof === prof)) continue;
    const f = placeFact(s, m);
    if (f.d < reach) return { name: 'someone', town: s.name, here: s.key === m.village, place: f, far: f.far, dir: f.dir };
  }
  return null;
}
