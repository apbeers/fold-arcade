// Cragmoor: the story engine. It runs a story written as data (stories/<id>.js, explained in
// stories/README.md): chapters of steps (talk to someone, read a book, visit a place, bring things, make a
// choice), the characters who live at the story's places, the Wayfarer's Journal and the Chronicle Map,
// rumours in villagers' talk, signs, memorial stones, and the books on library shelves. Nothing here
// knows what the Moor Chronicle is about: a new story needs a data file, not a change here.
//
// One story per world, shared by everyone in it (S.story, saved with the world). The host runs it: it finds
// the story's places in this world (nearest of a kind to where everyone began), brings its characters in,
// sees who reaches a place, and completes steps. A guest's actions (reading, talking, bringing, choosing,
// taking a book off a shelf, writing a sign) go to the host as 'storyact' messages; the host sends the
// story back ('storyst') whenever it changes, and what a guest earned ('storygive').
//
// Step types are a table (STEP_TYPES): a type says which events complete it: talking, reading, visiting,
// bringing, choosing, rebuilding a house in a burned village, rallying allies (enough of them, counted from
// what the world's players did: stories' `allies`), and winning (an event a feature sends, like siege.js's
// gate, Regent and beast). A choice can be offered by a place rather than a person (`at`), with options
// that need flags, steps done, or stand in when nothing else fits (`fallback`).

import { S, world, kk, T, give, toast } from './state.js';
import { saved } from './saved.js';
import { I, B, ITEMS, CHUNK, MEMORIAL, toolId, armorId } from './defs.js';
import { bookById, bookByN, shelfPool, BOOKS, registerBooks, unregisterBooks } from './books.js';
import { STEP_DOCS, CUSTOM_STORY, CUSTOM_BASE } from './stories/steps.js';
import { STORIES, DEFAULT_STORY } from './stories/index.js';
import { homeChunk, spawnPoint, shelfKind, nearestPlace } from './libraries.js';
import { smallSite, roadSignAt, KIND_NAMES, oneSite } from './sites.js';
import { reached } from './places.js';
import { addItem, countItem, removeItem } from './inventory.js';
import { spawnMob } from './mobs.js';
import { LOOT_EXTRA } from './structures.js';
import { hash2 } from './noise.js';
import { KINDS } from './furniture.js';

// ---------------------------------------------------------------- saved
// The story's progress, with the world. step: the id of the step to do (null: the first); on: begun (the
// first step done); done: past the last step; flags: set by choices; choices: [{ id, opt, by, day }];
// learned: the steps done, in order (the journal's "What I know"); places: the story's places as found in
// this world; inked: marks on the Chronicle Map; given: shelf steps whose book has been found.
export function freshStory(id = DEFAULT_STORY) {
  return { id, off: false, on: false, done: false, step: null, flags: {}, choices: [], learned: [], places: {}, inked: {}, given: {}, v: 1 };
}
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export function cleanStory(v) {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string') return freshStory();
  const f = freshStory(v.id);
  return {
    ...v, id: v.id, off: !!v.off, on: !!v.on, done: !!v.done, step: typeof v.step === 'string' ? v.step : null,
    flags: obj(v.flags), choices: Array.isArray(v.choices) ? v.choices.filter((c) => c && typeof c.id === 'string') : [],
    learned: Array.isArray(v.learned) ? v.learned.filter((x) => typeof x === 'string') : [],
    places: Object.fromEntries(Object.entries(obj(v.places)).filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.z))),
    inked: Object.fromEntries(Object.entries(obj(v.inked)).filter(([, p]) => p && typeof p.n === 'string' && Number.isFinite(p.x) && Number.isFinite(p.z))),
    given: obj(v.given), v: f.v,
  };
}
saved('story', { fresh: () => freshStory(), clean: cleanStory });
// Library shelves whose book has been taken ("x,y,z": 1), and what players wrote on signs ("x,y,z": text).
saved('shelves', { fresh: () => ({}), clean: (v) => obj(v) });
saved('signs', { fresh: () => ({}), clean: (v) => Object.fromEntries(Object.entries(obj(v)).filter(([, t]) => typeof t === 'string').map(([k, t]) => [k, t.slice(0, 80)])) });
// Each player's own: the books they've read (book numbers), for the Lore page and Bookworm.
saved('reading', { fresh: () => [], clean: (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []), scope: 'player' });

// ---------------------------------------------------------------- the story and its steps
export const ST = () => (S.story ||= freshStory());
// A world's own story, written as data in its recipe (recipe.js: S.recipe.story, checked by repairRecipe, in
// this same format): its id is always CUSTOM_STORY, and its books are numbers CUSTOM_BASE + n, registered
// when the world first asks for it (in place of another world's own story's).
export { CUSTOM_STORY, CUSTOM_BASE };
let inline = null;
export function inlineStory() {
  const d = S?.recipe?.story;
  if (!d || typeof d !== 'object' || d.id !== CUSTOM_STORY) return null;
  if (d !== inline) {
    unregisterBooks(CUSTOM_STORY);
    try { registerBooks(d.books || [], { base: CUSTOM_BASE, story: CUSTOM_STORY }); } catch (e) { console.warn('Cragmoor: the recipe\'s books', e); }
    inline = d;
  }
  return d;
}
export const storyData = () => STORIES[ST().id] || (ST().id === CUSTOM_STORY ? inlineStory() : null);
export const storyOn = () => !!storyData() && !ST().off;
// Every step of a story, in order, with its chapter.
const flatCache = new WeakMap();
export function stepsOf(data) {
  if (!data) return [];
  if (!flatCache.has(data)) flatCache.set(data, data.chapters.flatMap((c, ci) => c.steps.map((s) => ({ ...s, chapter: c, ci }))));
  return flatCache.get(data);
}
// How the story ended: the first of its `endings` whose flags fit, else its `end` (text), or null.
export function endText(data = storyData()) {
  const e = (data?.endings || []).find((x) => flagsMatch(x.requires));
  return e?.text || data?.end || null;
}
const stepIndex = (id) => stepsOf(storyData()).findIndex((s) => s.id === id);
export function currentStep() {
  const data = storyData(), st = ST();
  if (!data || st.done) return null;
  const all = stepsOf(data);
  // a step a newer version took away (act 1's 'c4.todo'): the story's `moved` names the one in its place
  if (st.step && data.moved?.[st.step] && !all.some((s) => s.id === st.step)) st.step = data.moved[st.step];
  return (st.step && all.find((s) => s.id === st.step)) || all[0] || null;
}
const flagsMatch = (req) => !req || Object.entries(req).every(([k, v]) => ST().flags[k] === v);

// What completes each type of step. match(step, event) -> true when the event does it. A story's act 2 adds
// its own here (or fills these stubs in): rebuild, rally and win never complete yet.
export const STEP_TYPES = {
  talk: { match: (s, e) => e.type === 'talk' && e.who === s.who },
  read: { match: (s, e) => e.type === 'read' && bookByN(e.book)?.id === s.book && bookByN(e.book)?.story === ST().id },
  visit: { match: (s, e) => e.type === 'visit' && e.place === s.place },
  bring: { match: (s, e) => e.type === 'bring' && e.who === s.who },
  choose: { match: (s, e) => e.type === 'choose' && e.choice === s.choice && !!s.options?.[e.opt] },
  todo: { match: () => false },                                            // the end of what's written so far
  // a house rebuilt in any burned village; if the world has none near enough, reaching the place it found
  rebuild: { match: (s, e) => e.type === 'rebuild' || (e.type === 'visit' && e.place === s.place && !burnedPlace(s.place)) },
  rally: { match: (s, e) => e.type === 'rally' && e.who === s.who && allyCount().n >= (s.need || 0) },
  win: { match: (s, e) => e.type === 'win' && e.goal === s.goal },          // sent by a feature (siege.js)
};
// (stories/steps.js describes every type, and which work in a story that is only data)
for (const t of Object.keys(STEP_TYPES)) if (!STEP_DOCS[t]) throw new Error(`story step ${t} isn't in stories/steps.js`);

const burnedPlace = (id) => /burned/i.test(`${ST().places[id]?.v || ''} ${ST().places[id]?.key || ''}`);

// ---------------------------------------------------------------- allies
// How many would fight beside the players, from the story's `allies`: a base, a number for flags (a choice
// made), and for each house rebuilt in a burned village (S.rebuilt) and villager task done (each player's
// S.quests, guests' from what they last sent), times `trust` when its flag is set. The host counts; guests
// read st.allies.
export function allyCount() {
  const a = storyData()?.allies, st = ST();
  if (!a) return { n: 0, houses: 0, tasks: 0 };
  if (T?.guest) return { n: st.allies || 0, houses: 0, tasks: 0 };
  const houses = Object.values(S.rebuilt || {}).reduce((n, v) => n + (Number.isFinite(v) ? v : 0), 0);
  let tasks = S.quests?.done || 0;
  for (const g of Object.values(S.guests || {})) tasks += Number.isFinite(g?.quests?.done) ? g.quests.done : 0;
  tasks = Math.min(a.tasks ?? 99, tasks);
  const times = a.trust && st.flags[a.trust.flag] === a.trust.is ? a.trust.by : 1;
  let n = (a.base || 0) + (houses * (a.house || 0) + tasks * (a.task || 0)) * times;
  for (const [flag, by] of Object.entries(a.flags || {})) n += by[st.flags[flag]] || 0;
  return { n, houses, tasks };
}

// ---------------------------------------------------------------- text
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (dx, dz) => COMPASS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
const roundDist = (d) => (d < 60 ? 'close by' : `about ${Math.round(d / 50) * 50} blocks`);
// My own name in a shared world (or '' alone), to write "I" for things I did.
function myName() { return T?.active ? T.nameOf(T.s.me) : ''; }
export function whoDid(by) { return !by || by === myName() ? 'I' : by; }
// Fill in {place:id}, {dir:id}, {dist:id}, {who:id}, {by:choice} in a story text.
export function fill(text) {
  const data = storyData(), st = ST();
  const home = st.places.home, spawn = S.spawn || [0, 0, 0];
  return String(text || '').replace(/\{(\w+):(\w+)\}/g, (all, what, id) => {
    const p = st.places[id] || (['place', 'dir', 'dist'].includes(what) ? placeOf(id) : null);
    const from = id === 'home' || !home ? { x: spawn[0], z: spawn[2] } : home;
    if (what === 'place') return p?.n || 'a place I haven’t found yet';
    if (what === 'dir') return p ? compass(p.x - from.x, p.z - from.z) : 'somewhere';
    if (what === 'dist') return p ? roundDist(Math.hypot(p.x - from.x, p.z - from.z)) : 'some way off';
    if (what === 'who') return data?.characters?.[id]?.name || id;
    if (what === 'by') { const c = st.choices.find((x) => x.id === id); return c ? whoDid(c.by) : 'I'; }
    if (what === 'count' && id === 'allies') return String(allyCount().n);
    return all;
  });
}

// ---------------------------------------------------------------- places
// A story place, as found in this world: { key, kind, n, x, y, z, r }. The host finds it the first time
// it's needed (the nearest of its kinds to where everyone began) and keeps it; guests get it with the story.
const FALLBACK = ['monastery', 'castle', 'lighthouse', 'wizard', 'village', 'tower', 'stones', 'dock'];
export function placeOf(id) {
  const st = ST(), def = storyData()?.places?.[id];
  if (!def) return null;
  if (st.places[id]) return st.places[id];
  if (T?.guest) return null;
  const s = findPlace(S.seed, def, S.spawn);
  if (!s) return null;
  st.places[id] = { key: s.key, kind: s.kind, n: s.name, x: Math.round(s.x), y: s.y, z: Math.round(s.z), r: s.r || 8, ...(Number.isFinite(s.floor) ? { floor: s.floor } : {}), ...(s.variant ? { v: s.variant } : {}) };
  dirty = true;
  return st.places[id];
}
// Pure (the tests call it): the site a place definition picks for a seed.
export function findPlace(seed, def, spawn) {
  if (def.home) { const h = homeChunk(seed); return smallSite(seed, h.cx, h.cz); }
  if (def.one) return oneSite(seed, def.one, def.part) || findPlace(seed, { kinds: ['castle'], then: FALLBACK, max: 2600 }, spawn);
  const [sx, , sz] = spawn || spawnPoint(seed), max = def.max || 1200;
  return nearestPlace(seed, sx, sz, def.kinds, max, smallSite)
    || (def.then && nearestPlace(seed, sx, sz, def.then, max, smallSite))
    || nearestPlace(seed, sx, sz, [...def.kinds, ...(def.then || [])], 2600, smallSite)
    || nearestPlace(seed, sx, sz, FALLBACK, 2600, smallSite);
}
// Ink a place on the Chronicle Map (shared by everyone in the world).
export function ink(key, p) {
  if (!p) return;
  const st = ST();
  if (st.inked[key]) return;
  st.inked[key] = { n: p.n, k: p.kind || p.k, x: Math.round(p.x), z: Math.round(p.z) };
  dirty = true;
}
export function inkedList() {
  const P = S.player;
  return Object.entries(ST().inked || {}).map(([key, f]) => ({ key, ...f, d: Math.hypot(f.x - P.x, f.z - P.z), a: Math.atan2(f.x - P.x, -(f.z - P.z)) }));
}

// ---------------------------------------------------------------- items
// An item named in story data: 'coal', 'book:vol1' (a book of this story, or of the land's library),
// 'pick:iron:keen' (a tool or armor piece, with an enchantment). -> { id, dmg, ench } or null.
const TIERS = { wood: 1, stone: 2, copper: 3, iron: 4, sunstone: 5 };
export function itemOf(spec) {
  const [a, b, c] = String(spec).split(':');
  if (a === 'book') { const bk = bookById(b, ST().id) || bookById(b, null); return bk ? { id: I.book, dmg: bk.n, ench: null } : null; }
  if (['pick', 'axe', 'shovel', 'sword', 'hoe'].includes(a) && TIERS[b]) return { id: toolId(a, TIERS[b]), dmg: 0, ench: c || null };
  if (['helm', 'coat', 'legs', 'boots'].includes(a) && b) return { id: armorId(a, b), dmg: 0, ench: c || null };
  return I[a] != null ? { id: I[a], dmg: 0, ench: null } : null;
}
// [[spec, n], ...] -> [[id, n, dmg, ench], ...] (the shape 'storygive' and T.giveTo use)
const itemsOf = (list) => (list || []).map(([spec, n]) => { const it = itemOf(spec); return it ? [it.id, n || 1, it.dmg, it.ench] : null; }).filter(Boolean);
function giveLocal(items) {
  for (const [id, n, dmg, ench] of items) {
    const left = addItem(S.player.inv, id, n, dmg || 0, ench || null);
    if (left) toast('Bag full: make room and ask again', '#ff9a8a');
    else toast(`+${n > 1 ? n + ' ' : ''}${ITEMS[id]?.nameOf?.({ id, dmg }) || ITEMS[id]?.name || 'something'}`, '#c8f0a0');
  }
}
// Give to a player: null is this phone's own player; a number, a guest (the host sends it).
function giveTo(by, items) {
  if (!items.length) return;
  if (by == null) giveLocal(items);
  else T?.s?.send('storygive', items, by);
}
function sayTo(by, say) {
  if (by == null) openTalk(say);
  else T?.s?.send('storysay', say, by);
}

// ---------------------------------------------------------------- events: what players do
// Something a player did that may complete a step. On the host (or alone) it's applied; a guest sends it.
// ev: { type: 'read', book } | { type: 'talk', who } | { type: 'bring', who, items } |
//     { type: 'choose', choice, opt } | { type: 'visit', place } | act 2's own types
export function storyEvent(ev) {
  if (!storyData()) return false;
  if (T?.guest) { T.s?.send('storyact', { a: 'ev', ev }, 0); return true; }
  return applyEvent({ ...ev, by: null });
}
function applyEvent(ev) {
  if (!storyOn()) return refuse(ev);
  const step = currentStep();
  const type = step && STEP_TYPES[step.type];
  if (!type || !type.match(step, ev)) return refuse(ev);
  complete(step, ev);
  return true;
}
// An event that didn't count: what it took is given back (a bring's items, a choice's item).
function refuse(ev) {
  if (ev.type === 'bring' && Array.isArray(ev.items)) giveTo(ev.by, ev.items);
  if (ev.type === 'choose' && Array.isArray(ev.items)) giveTo(ev.by, ev.items);
  return false;
}

function complete(step, ev) {
  const st = ST(), data = storyData(), by = ev.by;
  const name = by == null ? myName() : T?.nameOf?.(by) || '';
  let learned = step.learned, gives = step.give, say = null;
  if (step.type === 'choose') {
    const opt = step.options[ev.opt];
    const ch = data.choices?.[step.choice] || {};
    st.flags[ch.flag || step.choice] = ev.opt;
    st.choices.push({ id: step.choice, opt: ev.opt, by: name, day: S.day || 0 });
    learned = opt.learned; gives = opt.give;
    if (opt.say) say = { title: data.characters?.[opt.who]?.name || '', sub: data.characters?.[opt.who]?.title || '', lines: opt.say };
  }
  if (step.type === 'visit' && step.arrive) say = { title: st.places[step.place]?.n || '', sub: 'Discovered', lines: step.arrive };
  st.learned.push(step.id);              // every step done is kept, in order (one without text shows nothing)
  giveTo(by, itemsOf(gives));
  for (const id of step.ink || []) ink(id, placeOf(id));     // what they told you of goes on the map
  if (step.shelf) st.given[step.id] = 1;
  st.on = true;
  // the next step whose flags fit
  const all = stepsOf(data);
  let i = all.findIndex((s) => s.id === step.id) + 1;
  while (i < all.length && !flagsMatch(all[i].requires)) i++;
  if (i >= all.length) {
    st.done = true; st.step = null;
    // the end: what the story says of it (its `endings` by the choices made, or `end`), after the last words
    const end = endText(data);
    if (end) say = say ? { ...say, lines: [...say.lines, end] } : { title: data.title || '', sub: 'The end', lines: [end] };
  } else st.step = all[i].id;
  if (say) sayTo(by, say);
  dirty = true;
  if (kk) kk.sound.play('coin');
}

// Back to an earlier step (a lost battle to fight again): the steps from it on are forgotten, choices too.
export function rewind(id) {
  const st = ST(), all = stepsOf(storyData()), i = all.findIndex((s) => s.id === id);
  if (i < 0 || T?.guest) return false;
  const later = new Set(all.slice(i).map((s) => s.id));
  st.learned = st.learned.filter((x) => !later.has(x));
  st.step = id; st.done = false;
  dirty = true;
  return true;
}
// Which of a choice step's options can be taken now: those whose flags (`requires`) and steps done
// (`after`) fit; if none, those marked `fallback`; if none of those either, all of them.
export function optionsOpen(step) {
  const st = ST(), all = Object.entries(step?.options || {});
  const ok = all.filter(([, o]) => flagsMatch(o.requires) && (o.after || []).every((id) => st.learned.includes(id)));
  if (ok.length) return ok;
  const fb = all.filter(([, o]) => o.fallback);
  return fb.length ? fb : all;
}

// ---------------------------------------------------------------- the host, every second
let tickT = 0, syncT = 0, dirty = false, charT = 0, lastSeen = '';
export function tickStory(dt) {
  if (!S || !world) return;
  if ((tickT -= dt) > 0) return;
  tickT = 1;
  inlineStory();                 // a recipe's own story: its books ready (also on guests)
  achievements();
  offerAtPlace();
  if (T?.guest) return;
  const data = storyData();
  if (!data) return;
  const st = ST(), step = currentStep();
  if (data.allies) { const n = allyCount().n; if (n !== st.allies) { st.allies = n; dirty = true; } }
  if (step && storyOn() && step.at) placeOf(step.at);               // a choice a place offers: found, for everyone
  if (step && storyOn() && step.type === 'rebuild' && allyCount().houses > 0) applyEvent({ type: 'rebuild', by: null });   // done already
  // a visit step's place goes on the map, and the host watches for anyone reaching it
  if (step && storyOn() && (step.type === 'visit' || (step.type === 'rebuild' && step.place))) {
    const p = placeOf(step.place);
    ink(step.place, p);
    if (p) {
      for (const [who, pos] of players()) if (reached(p, pos) && (step.type === 'visit' || !burnedPlace(step.place))) { applyEvent({ type: 'visit', place: step.place, by: who }); break; }
    }
  }
  if ((charT -= 1) <= 0) { charT = 3; bringCharacters(); }
  // share the story with guests when it changes (and now and then, for one who just joined)
  syncT -= 1;
  if (T?.host && T.s && (dirty || syncT <= 0)) { syncT = 4; T.s.send('storyst', { s: st, sh: S.shelves || {}, sg: S.signs || {} }); }
  dirty = false;
}
// [who, position] for everyone in the world: null for this phone's player (not on an online server's host).
function players() {
  const out = [];
  if (!T?.dedicated && S.phase === 'play') out.push([null, S.player]);
  for (const o of S.others || []) out.push([o.id, o]);
  return out;
}
// Achievements: each phone its own, from the shared story and its own reading.
function achievements() {
  if (!kk?.achieve) return;
  const st = ST(), data = storyData();
  if (!data) return;
  const a = data.achievements || {};
  const key = `${st.learned.length},${st.choices.length},${(S.reading || []).length},${st.done}`;
  if (key === lastSeen) return;
  if (lastSeen && T?.guest && st.learned.length > (+lastSeen.split(',')[0] || 0) && countItem(S.player.inv, I.journal)) toast('A new page in my journal', '#ffe28a');
  lastSeen = key;
  if (st.on && a.start) kk.achieve(a.start);
  if (st.choices.length && a.choose) kk.achieve(a.choose);
  for (const [cid, ach] of Object.entries(a.chapter || {})) {
    const c = data.chapters.find((x) => x.id === cid);
    if (c && c.steps.every((s) => st.learned.includes(s.id))) kk.achieve(ach);
  }
  for (const [flag, ach] of Object.entries(a.flags || {})) { const [f, v] = flag.split(':'); if (st.flags[f] === v) kk.achieve(ach); }
  for (const [sid, ach] of Object.entries(a.steps || {})) if (st.learned.includes(sid)) kk.achieve(ach);
  if ((S.reading || []).length >= 20) kk.achieve('bookworm');
}

// ---------------------------------------------------------------- characters
// The host brings a story's characters in near any player close to their place, once the story has reached
// them: villagers (mobs.js 'villager') with prof 'story', their id in m.house and the story in m.village.
const NEAR = 72;
function bringCharacters() {
  const data = storyData(), st = ST();
  if (!data || st.id === 'none') return;
  for (const [cid, c] of Object.entries(data.characters || {})) {
    const here = S.mobs.find((m) => m.prof === 'story' && m.house === cid);
    if (!present(c)) { if (here) S.mobs = S.mobs.filter((m) => m !== here); continue; }   // gone from the story now
    const p = placeOf(c.at);
    if (!p) continue;
    if (here) continue;
    if (!players().some(([, pos]) => Math.hypot(pos.x - p.x, pos.z - p.z) < NEAR)) continue;
    const at = standSpot(p, c.at === 'home' || storyData().places[c.at]?.home);
    if (!at) continue;
    const m = spawnMob('villager', at[0] + 0.5, at[1], at[2] + 0.5);
    Object.assign(m, { village: `story:${st.id}`, house: cid, prof: 'story', color: c.color ?? 1, home: at, square: [at[0] + 0.5, at[2] + 0.5], name: c.name });
    S.mobs.push(m);
  }
}
// Is a character in the story now: from their step on, while their flags fit (`requires`: all must be set
// so; `gone`: any one set so takes them away).
function present(c) {
  const st = ST();
  if (c.from && !(st.done || st.learned.includes(c.from) || stepIndex(currentStep()?.id) >= stepIndex(c.from))) return false;
  if (c.requires && !flagsMatch(c.requires)) return false;
  if (c.gone && Object.entries(c.gone).some(([k, v]) => st.flags[k] === v)) return false;
  return true;
}
// Where a character stands at their place: inside the cottage for the first one, otherwise on open ground
// just outside the place, at about its height. Null until that ground is loaded.
function standSpot(p, inside) {
  const ok = (x, y, z) => world.get(x, y, z) === 0 && world.get(x, y + 1, z) === 0 && world.isSolid(x, y - 1, z) && world.get(x, y - 1, z) !== B.water;
  if (inside) {
    for (let y = p.y + 1; y <= p.y + 3; y++) if (world.get(p.x, y, p.z) >= 0 && ok(p.x, y, p.z)) return [p.x, y, p.z];
    if (world.get(p.x, p.y + 1, p.z) < 0) return null;
  }
  for (let d = (p.r || 6) - 2; d <= (p.r || 6) + 8; d++) for (let a = 0; a < 16; a++) {
    const x = Math.round(p.x + Math.cos(a * Math.PI / 8) * d), z = Math.round(p.z + Math.sin(a * Math.PI / 8) * d);
    if (world.get(x, p.y, z) < 0) return null;            // not loaded yet
    for (let y = p.y - 3; y <= p.y + 6; y++) if (ok(x, y, z)) return [x, y, z];
  }
  return null;
}

// Talking to a story character (villagers.js tradeWith), on any phone. What they say depends on the step:
// theirs to talk about, things to bring them, a choice to offer, or just chatter.
export function talkStory(m, k) {
  const data = storyData(), cid = m.house, c = data?.characters?.[cid];
  m.yaw = Math.atan2(S.player.x - m.x, S.player.z - m.z);
  m.trading = 8;
  if (!c) { openTalk({ title: m.name || 'Someone', lines: ['…'] }); return true; }
  const head = { title: c.name, sub: c.title || '' };
  if (!storyOn()) { openTalk({ ...head, lines: [ST().id === 'none' ? 'Lovely day for it. Mind how you go.' : 'Lovely to see you. Sit a while, if you like.'] }); return true; }
  const step = currentStep(), inv = S.player.inv;
  if (step?.type === 'talk' && step.who === cid) {
    openTalk({ ...head, lines: step.say || chatter(c) });
    storyEvent({ type: 'talk', who: cid });
    return true;
  }
  if (step?.type === 'bring' && step.who === cid) {
    const need = itemsOf(step.items);
    if (need.every(([id, n]) => countItem(inv, id) >= n)) {
      for (const [id, n] of need) removeItem(inv, id, n);
      openTalk({ ...head, lines: step.say || ['Thank you.'] });
      storyEvent({ type: 'bring', who: cid, items: need });
    } else openTalk({ ...head, lines: (step.need || ['Have you brought it?']).map(fill) });
    return true;
  }
  if (step?.type === 'rally' && step.who === cid) {
    const n = allyCount().n;
    if (n >= (step.need || 0)) { openTalk({ ...head, lines: step.say || ['Then we march.'] }); storyEvent({ type: 'rally', who: cid }); }
    else openTalk({ ...head, lines: (step.need_say || [`{count:allies} would march with us. We need ${step.need}.`]).map(fill) });
    return true;
  }
  if (step?.type === 'choose' && !step.at) {
    const mine = optionsOpen(step).filter(([, o]) => o.who === cid);
    if (mine.length) {
      const options = mine.map(([opt, o]) => {
        const it = o.item ? itemOf(o.item) : null, has = !it || countItem(inv, it.id) > 0;
        return { label: o.label, off: !has, why: has ? '' : `You need the ${ITEMS[it.id]?.name || 'item'}`, go: () => confirmChoice(step, opt, o, it) };
      });
      openTalk({ ...head, lines: chatter(c), options });
      return true;
    }
  }
  // the one who started it all hands a journal and map to anyone in the world who hasn't one
  const first = stepsOf(data)[0];
  if (first?.who === cid && ST().on && !countItem(inv, I.journal)) {
    openTalk({ ...head, lines: ['You’re with the traveller, aren’t you? Here: a journal and a map of your own. Write everything down.'] });
    giveLocal(itemsOf([['journal', 1], ['chronmap', 1]]));
    return true;
  }
  openTalk({ ...head, lines: chatter(c) });
  return true;
}
// A character's chatter for the chapter the story is in (the latest they have lines for).
function chatter(c) {
  const step = currentStep(), data = storyData(), ci = step ? step.ci : data.chapters.length;
  let lines = null;
  data.chapters.forEach((ch, i) => { if (i <= ci && c.talk?.[ch.id]) lines = c.talk[ch.id]; });
  return (lines || ['Hello again.']).map(fill);
}
// A choice offered by a place (a step's `at`), not a person: on each phone, when its player stands there
// and nothing else is open, the options come up (again after a while, if closed without choosing).
let offeredT = 0;
function offerAtPlace() {
  offeredT = Math.max(0, offeredT - 1);
  if (!storyOn() || S.reader || S.ui || S.phase !== 'play' || T?.dedicated) return;
  const step = currentStep();
  if (step?.type !== 'choose' || !step.at || offeredT > 0) return;
  const p = ST().places[step.at];
  if (!p || !reached(p, S.player)) return;
  if (step.when && !step.when()) return;
  offeredT = 25;
  offerChoice(step);
}
export function offerChoice(step = currentStep()) {
  if (step?.type !== 'choose') return false;
  const inv = S.player.inv;
  const options = optionsOpen(step).map(([opt, o]) => {
    const it = o.item ? itemOf(o.item) : null, has = !it || countItem(inv, it.id) > 0;
    return { label: o.label, off: !has, why: has ? '' : `You need the ${ITEMS[it.id]?.name || 'item'}`, go: () => confirmChoice(step, opt, o, it) };
  });
  openTalk({ title: step.title || 'A choice', sub: step.sub || '', lines: (step.ask || ['What will you do?']).map(fill), options });
  return true;
}
function confirmChoice(step, opt, o, it) {
  S.reader = {
    mode: 'confirm', title: 'Are you sure?', lines: ['This changes the story, for everyone in this world.', fill(o.confirm || '')],
    yes: o.label, go: () => {
      const items = it ? [[it.id, 1, it.dmg, it.ench]] : [];
      if (it) removeItem(S.player.inv, it.id, 1);
      S.reader = null;
      storyEvent({ type: 'choose', choice: step.choice, opt, items });
    },
  };
}
export function openTalk({ title = '', sub = '', lines = [], options = null }) {
  S.reader = { mode: 'talk', title, sub, lines: lines.map(fill), i: 0, options, sel: 0 };
  if (kk) kk.sound.play('select');
}

// Ordinary villagers' talk (the trade screen's rows): a rumour of the story's next lead, and the librarian's
// map-inking. villagers.js adds these through its talk.rows hook (game.js).
const CHATTER = ['Fine weather for drying washing, if it holds.', 'The bees have been cross all week. Storm coming, mark my words.',
  'If you’re passing the well, it’s the left bucket that leaks.', 'My cousin swears she saw a light out on the moor last night. Probably a lantern. Probably.'];
export function storyRows(m) {
  if (!m || m.table || m.prof === 'story') return [];
  const rows = [{ text: 'Chat', icon: [I.book, 0], value: 'Listen', action: true, change: () => rumourFrom(m) }];
  if (m.prof === 'librarian') rows.push({ text: 'Ink a place on my map', icon: [I.chronmap, 0], value: '3 coins', dim: !countItem(S.player.inv, I.chronmap) || countItem(S.player.inv, I.coin) < 3, action: true, change: () => buyInk(m) });
  return rows;
}
export function rumourFrom(m) {
  const step = storyOn() ? currentStep() : null, all = [...(step?.rumours || []), ...CHATTER.slice(step?.rumours?.length ? 2 : 0)];
  const i = Math.floor(hash2((S.day || 0) + 17, Math.floor(m.x / 4), Math.floor(m.z / 4) + (m.house | 0)) * all.length);
  S.ui = null;
  openTalk({ title: m.name || 'Villager', sub: 'says', lines: [`“${fill(all[i])}”`] });
}
function buyInk() {
  const inv = S.player.inv;
  if (!countItem(inv, I.chronmap)) { toast('You need a Chronicle Map for them to ink', '#ffd08a'); return; }
  if (countItem(inv, I.coin) < 3) { toast('You need 3 Moorcoins', '#ffd08a'); return; }
  removeItem(inv, I.coin, 3);
  S.ui = null;
  if (T?.guest) { T.s?.send('storyact', { a: 'ink', x: S.player.x, z: S.player.z }, 0); return; }
  inkFor(null, S.player.x, S.player.z);
}
// What a librarian inks: the story's next place not on the map, else the nearest notable place nobody has
// found or inked. Nothing left: the coins come back.
const NOTABLE = ['greatlib', 'monastery', 'wizard', 'lighthouse', 'castle', 'shrine', 'city', 'caverns', 'temple', 'museum'];
function inkFor(by, x, z) {
  const st = ST(), data = storyData();
  let got = null;
  if (storyOn()) for (const id of Object.keys(data.places || {})) {
    const p = placeOf(id);
    if (p && !st.inked[id]) { ink(id, p); got = p; break; }
  }
  if (!got) for (const kind of NOTABLE) {
    const s = nearestPlace(S.seed, x, z, [kind], 900, smallSite);
    if (s && !st.inked[s.key] && !S.found?.[s.key]) { ink(s.key, { n: s.name, kind: s.kind, x: s.x, z: s.z }); got = { n: s.name }; break; }
  }
  if (!got) { giveTo(by, [[I.coin, 3, 0, null]]); sayTo(by, { title: 'Librarian', lines: ['I’ve inked everything I know on your map already. Here: your coins back.'] }); return; }
  sayTo(by, { title: 'Librarian', lines: [`There: ${got.n}, inked on your map. Mind the smudge, it’s still wet.`] });
}

// ---------------------------------------------------------------- books
// Reading a book (using it, or from a shelf): it opens in the reader, counts as read for you, and may be
// what the story's step asks for.
export function readBook(n) {
  const b = bookByN(n);
  S.reader = { mode: 'book', n, page: 0, title: b?.title || 'Old Book', author: b?.author || '', pages: b?.pages || ['The pages are blank: a book from a newer Cragmoor.'] };
  if (kk) kk.sound.play('select');
  if (!b) return;
  S.reading ||= [];
  if (!S.reading.includes(n)) S.reading.push(n);
  if (b.story && b.story === ST().id) storyEvent({ type: 'read', book: n });
}
export const isShelf = (id, meta) => KINDS.some((k) => k.key === 'bookshelf' && k.blockId === id && k.index === meta >> 2);
// Using a bookshelf in a library: its book, once (whoever takes it first). Bookshelves you placed are just
// shelves.
export function useShelf(x, y, z) {
  const kind = shelfKind(S.seed, x, y, z, smallSite);
  if (!kind) return false;
  if (T?.guest) { T.s?.send('storyact', { a: 'shelf', x, y, z }, 0); toast('You look along the shelf…'); return true; }
  return takeShelf(null, x, y, z, kind);
}
function takeShelf(by, x, y, z, kind = shelfKind(S.seed, x, y, z, smallSite)) {
  if (!kind) return false;
  const key = `${x},${y},${z}`;
  // the story's step wants a book from a shelf: the first library shelf anyone tries has it
  const step = storyOn() ? currentStep() : null;
  if (step?.type === 'read' && step.shelf && !ST().given[step.id] && kind !== 'cottage') {
    const b = bookById(step.book, ST().id);
    if (b) { ST().given[step.id] = 1; dirty = true; giveTo(by, [[I.book, 1, b.n, null]]); sayTo(by, { title: 'On the shelf', lines: [`Between two dusty ledgers: ${b.title}.`] }); return true; }
  }
  S.shelves ||= {};
  if (S.shelves[key]) { sayTo(by, { title: 'An empty shelf', lines: ['Someone has already taken the book that stood here. A clean rectangle in the dust shows where it was.'] }); return true; }
  const pool = shelfPool(kind, storyOn() ? ST().id : null);
  if (!pool.length) { sayTo(by, { title: 'A shelf', lines: ['Only old ledgers, too damp to read.'] }); return true; }
  const n = pool[Math.floor(hash2(S.seed + 51, x * 7 + y, z) * pool.length)];
  S.shelves[key] = 1; dirty = true;
  giveTo(by, [[I.book, 1, n, null]]);
  return true;
}

// Chests: the land's books, and a story's, turn up in chests of the kinds they name (books' where.chests).
LOOT_EXTRA.push((kind, r) => {
  const pool = [...BOOKS.values()].filter((b) => (b.where.chests || []).includes(kind) && (!b.story || (S && storyOn() && b.story === ST().id)));
  for (const b of pool) if (r() < (b.where.chance ?? 0.1)) return { id: I.book, n: 1, dmg: b.n };
  return null;
});

// ---------------------------------------------------------------- signs and stones
// Using a sign: a road's signpost names where the road goes; a sign someone wrote says what they wrote; a
// blank one asks you to write (where the phone can type). A memorial stone says what the story has it say.
export function useSign(x, y, z, id) {
  if (id === B.memorial) {
    const meta = world.getMeta(x, y, z), kind = Object.keys(MEMORIAL).find((k) => MEMORIAL[k] === meta) || '';
    const data = storyData() || STORIES[DEFAULT_STORY];
    S.reader = { mode: 'sign', stone: true, title: 'A memorial stone', lines: data?.stones?.[kind] || ['The words are worn away.'] };
    return true;
  }
  const meta = world.getMeta(x, y, z), key = `${x},${y},${z}`;
  if (meta & 4) {
    const r = roadSignAt(S.seed, x, z);
    const lines = r ? [`${r.to.name}  →`, `${Math.round(Math.hypot(r.to.x - x, r.to.z - z))} blocks, ${compass(r.to.x - x, r.to.z - z)}`, '', `←  ${r.from.name}`] : ['The paint has worn off.'];
    S.reader = { mode: 'sign', title: 'A signpost', lines };
    return true;
  }
  const t = S.signs?.[key];
  if (!t && writeSign(x, y, z)) return true;
  S.reader = { mode: 'sign', title: 'A sign', lines: t ? [t] : ['It’s blank.'], key, write: canWrite() };
  return true;
}
export const canWrite = () => !!kk?.online?.ui?.askName;
export function writeSign(x, y, z) {
  if (!canWrite()) return false;
  const key = `${x},${y},${z}`;
  kk.online.ui.askName({ title: 'Write on the sign', value: S.signs?.[key] || '', help: 'A few words for anyone passing by.', button: 'OK', placeholder: 'Your words' })
    .then((v) => { if (v != null) setSign(key, String(v).trim().slice(0, 80)); }).catch(() => {});
  return true;
}
export function setSign(key, text) {
  if (T?.guest) T.s?.send('storyact', { a: 'sign', k: key, t: text }, 0);
  (S.signs ||= {})[key] = text;
  if (!text) delete S.signs[key];
  dirty = true;
}
// A sign placed, or broken: whatever was written there before is gone.
export function signGone(x, y, z) { if (S.signs?.[`${x},${y},${z}`] != null) setSign(`${x},${y},${z}`, ''); }

// ---------------------------------------------------------------- items you use
// Using a book or the journal opens the reader; the Chronicle Map works as a map (mapview.js).
export function useStoryItem(slot) {
  if (slot?.id === I.book) { readBook(slot.dmg || 0); return true; }
  if (slot?.id === I.journal) { openJournal(); return true; }
  if (slot?.id === I.heartshard) { openTalk({ title: 'The heart-shard', lines: ['It is warm, and it beats slowly, like something asleep.'] }); return true; }
  return false;
}
export function openJournal(tab = 'now') { S.reader = { mode: 'journal', tab, top: 0 }; if (kk) kk.sound.play('select'); }

// A new world's start from its recipe (recipe.js): what you carry (rules.startKit; a world without a recipe
// gets 3 apples, as always), and the recipe's words for the beginning (world.intro).
export function startKit() {
  const kit = S.recipe ? S.recipe.rules?.startKit || [] : [['apple', 3]];
  for (const [spec, n] of kit) { const it = itemOf(spec); if (it) give(it.id, n, it.dmg, it.ench); }
}
export function recipeIntro() {
  const t = S.recipe?.world?.intro;
  if (t) openTalk({ title: S.name || 'A new world', sub: S.recipe.name || '', lines: [t] });
}

// A new world with a story: the first letter is in your pocket.
export function storyNewWorld() {
  const data = storyData();
  if (!data || ST().off || !data.start?.letter) return;
  const b = bookById(data.start.letter, data.id);
  if (b) give(I.book, 1, b.n);
}

// ---------------------------------------------------------------- the journal's pages
export function journalNow() {
  const data = storyData(), st = ST();
  if (!data) return { title: 'My journal', lines: ['Nothing to write about yet. Plenty of empty pages.'] };
  if (st.off) return { title: 'My journal', lines: ['I’ve put the old story aside, for now. The moor is big enough to wander for its own sake.'] };
  if (st.done) return { title: data.title, lines: [fill(endText(data) || 'The story is told, as far as anyone knows it.')] };
  const step = currentStep();
  return { title: `${step.chapter.title}`, chapter: data.chapters.indexOf(step.chapter), lines: [fill(step.journal || '')] };
}
export function journalKnown() {
  const all = stepsOf(storyData()), st = ST();
  const out = [];
  for (const id of st.learned) {
    const s = all.find((x) => x.id === id);
    if (!s) continue;
    if (s.type === 'choose') { const c = st.choices.find((x) => x.id === s.choice); const o = c && s.options[c.opt]; if (o?.learned) out.push(fill(o.learned)); continue; }
    if (s.learned) out.push(fill(s.learned));
  }
  return out;
}
// The Lore page: the story's chronicle books in order, read or not (a gap where you haven't).
export function journalLore() {
  const id = ST().id;
  return [...BOOKS.values()].filter((b) => b.story === id && b.chronicle).sort((a, b) => a.chronicle - b.chronicle)
    .map((b) => ({ n: b.n, title: b.title, read: (S.reading || []).includes(b.n) }));
}
export function journalChoices() {
  const data = storyData(), st = ST();
  return Object.entries(data?.choices || {}).map(([id, c]) => {
    const made = st.choices.find((x) => x.id === id);
    if (!made) return { title: c.title, text: 'Not decided yet.' };
    const step = stepsOf(data).find((s) => s.type === 'choose' && s.choice === id);
    const o = step?.options?.[made.opt];
    return { title: c.title, text: `${whoDid(made.by)} ${o?.done || o?.label?.replace(/^Give/, 'gave') || 'chose ' + made.opt}.`, made: true };
  });
}

// ---------------------------------------------------------------- playing together
// What guests send the host, and what the host sends back (together.js T.extra).
export function storyMessages(T) {
  T.extra.storyact = (d, from) => {
    if (!T.host || !d || typeof d !== 'object') return;
    if (d.a === 'ev' && d.ev && typeof d.ev.type === 'string') {
      const ev = { ...d.ev, by: from };
      if (Array.isArray(ev.items)) ev.items = ev.items.filter((x) => Array.isArray(x) && ITEMS[x[0]] && x[1] > 0 && x[1] <= 64).slice(0, 4);
      applyEvent(ev);
    } else if (d.a === 'shelf' && [d.x, d.y, d.z].every(Number.isInteger)) {
      if (!takeShelf(from, d.x, d.y, d.z)) sayTo(from, { title: 'A shelf', lines: ['Just an ordinary bookshelf.'] });
    } else if (d.a === 'sign' && typeof d.k === 'string' && typeof d.t === 'string') {
      (S.signs ||= {})[d.k] = d.t.slice(0, 80);
      if (!d.t) delete S.signs[d.k];
      dirty = true;
    } else if (d.a === 'ink' && Number.isFinite(d.x) && Number.isFinite(d.z)) inkFor(from, d.x, d.z);
  };
  T.extra.storyst = (d) => {
    if (T.host || !d?.s || !T.welcomed) return;
    S.story = cleanStory(d.s);
    S.shelves = obj(d.sh); S.signs = obj(d.sg);
  };
  T.extra.storygive = (d) => { if (!T.host && Array.isArray(d)) giveLocal(d.filter((x) => Array.isArray(x) && ITEMS[x[0]])); };
  T.extra.storysay = (d) => { if (d && Array.isArray(d.lines)) openTalk(d); };
}

// For the tests and _debug.
export const storyDebug = { inlineStory, endText, allyCount, rewind, optionsOpen, offerChoice, freshStory, cleanStory, currentStep, stepsOf, storyEvent, placeOf, findPlace, fill, journalNow, journalKnown, journalLore, journalChoices, itemOf, talkStory, readBook, useShelf, takeShelf, useSign, inkFor, storyRows, rumourFrom, tickStory, storyNewWorld, setSign, openTalk, openJournal, KIND_NAMES,
  setDirty: () => { dirty = true; }, resetTimers: () => { tickT = 0; syncT = 0; charT = 0; lastSeen = ''; } };
