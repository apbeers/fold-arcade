// World recipes: a story written as data, right in a recipe (stories/README.md): its schema, and the repair
// that checks it against the story engine (story.js) and fixes what it can. Every reference (a step's
// character, book, place; a character's place; a place's kinds) must be to something that exists, every step
// of a type a data-only story can use. What can't be fixed is left out, with a note. Pure.

import { ERA_ROLES } from '../eras/index.js';
import { KIND_NAMES, VILLAGE_KINDS } from '../sites.js';
import { STEP_DOCS, DATA_STEPS, CUSTOM_STORY } from '../stories/steps.js';
import { copy, num, str, lines, kit, flags, isObj, slug, text, lineList, matchKey, toNum, toBool } from './util.js';
import { SHELF_KINDS, CHEST_KINDS, STORY_PLACE_KINDS, STONE_KINDS, ROLE_KEYS, kitList, itemSpec } from './parts.js';

export function storySchema() {
  const step = {
    type: 'object', required: ['id', 'type'],
    properties: {
      id: str('unique in the story', 40), type: { enum: DATA_STEPS },
      journal: str('the journal page while this is the step to do, in the player\'s own voice', 600), learned: str('added to the journal\'s Known page when done', 600),
      rumours: lines('what villagers say while it\'s the step to do'), ink: { type: 'array', items: { type: 'string' }, description: 'place ids marked on the map when done' },
      give: kit('what whoever did it gets'), requires: flags,
      who: str('character id (talk, bring, rally, choose options)', 40), say: lines('what they say'), book: str('book id (read)', 40), shelf: { type: 'boolean' },
      place: str('place id (visit, rebuild)', 40), arrive: lines('shown on arriving (visit)'), items: kit('what to bring (bring)'), need: { description: 'bring: lines said until you have the items; rally: how many allies' },
      choice: str('choice id (choose)', 40), at: str('place id where the choice is offered (choose)', 40), ask: lines('the question (choose at a place)'), title: str('', 60),
      options: { type: 'object', additionalProperties: { type: 'object', properties: { who: str('character id', 40), label: str('the button', 60), say: lines(''), learned: str('', 600), give: kit(''), item: { $ref: '#/$defs/item', description: 'an item they must hand over' }, confirm: str('', 200), done: str('how the journal\'s Choices page puts it, e.g. "gave the shard to the monks"', 120), requires: flags, fallback: { type: 'boolean' } }, required: ['label'] } },
    },
  };
  return {
    type: 'object', description: 'A story written as data (stories/README.md): books, places by kind, characters, chapters of steps, choices and endings.',
    required: ['title', 'chapters'],
    properties: {
      title: str('', 60), blurb: str('', 160),
      start: { type: 'object', properties: { letter: str('a book id in your bag when the world begins', 40) } },
      books: { type: 'array', maxItems: 60, items: { type: 'object', required: ['n', 'id', 'title', 'pages'], properties: {
        n: { type: 'integer', minimum: 1, maximum: 999 }, id: str('', 40), title: str('', 60), author: str('', 60), pages: lines('about 400 letters each'), chronicle: { type: 'integer', minimum: 1 },
        where: { type: 'object', properties: { shelves: { type: 'array', items: { enum: SHELF_KINDS } }, chests: { type: 'array', items: { enum: CHEST_KINDS } }, chance: num(0, 1, '') } } } } },
      places: { type: 'object', description: 'placeId -> where it is: the nearest place of these kinds to where the world begins', additionalProperties: { type: 'object', properties: {
        kinds: { type: 'array', items: { enum: STORY_PLACE_KINDS } }, then: { type: 'array', items: { enum: STORY_PLACE_KINDS } }, max: { type: 'integer', minimum: 100, maximum: 2600 },
        home: { type: 'boolean', description: 'the cottage near where the world begins' }, one: { enum: ['emberhold'] }, part: { enum: ['', 'camp', 'keep'] } } } },
      characters: { type: 'object', additionalProperties: { type: 'object', required: ['name', 'at'], properties: {
        name: str('', 40), title: str('', 60), at: str('place id', 40), color: { type: 'integer', minimum: 0, maximum: 11 }, from: str('step id from which they are there', 40),
        requires: flags, gone: flags, talk: { type: 'object', additionalProperties: lines(''), description: 'chapterId -> what they say then' } } } },
      chapters: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'object', required: ['id', 'title', 'steps'], properties: { id: str('', 30), title: str('', 60), label: str('', 30), steps: { type: 'array', minItems: 1, items: step } } } },
      choices: { type: 'object', additionalProperties: { type: 'object', properties: { title: str('', 60), flag: str('', 40) } } },
      end: str('said when the last step is done', 600), endings: { type: 'array', items: { type: 'object', properties: { requires: flags, text: str('', 600) } } },
      allies: { type: 'object', properties: { base: { type: 'integer' }, house: { type: 'integer' }, task: { type: 'integer' }, tasks: { type: 'integer' } } },
      stones: { type: 'object', properties: Object.fromEntries(STONE_KINDS.map((k) => [k, lines('')])) },
    },
  };
}

// Checks a story against the engine (story.js; stories/README.md) and fixes what it can: every reference
// (a step's character, book, place; a character's place; a place's kinds) must be to something that exists,
// every step of a type a data-only story can use. What can't be fixed is left out, with a note. A story with
// no steps left is no story.
export function repairStory(st, notes = []) {
  const say = (t) => notes.push(`story: ${t}`);
  const s = copy(st);
  const out = { id: CUSTOM_STORY, title: text(s.title, 60).trim() || 'A Story', blurb: text(s.blurb, 160).trim(), bookBase: 9000, start: {}, books: [], places: {}, characters: {}, chapters: [], choices: {} };
  // books
  const ids = new Set(), ns = new Set();
  for (const [i, b] of (Array.isArray(s.books) ? s.books : isObj(s.books) ? Object.entries(s.books).map(([id, v]) => ({ id, ...v })) : []).entries()) {
    if (!isObj(b)) { say(`book ${i + 1} isn't a book: left out`); continue; }
    let id = slug(b.id || b.title || `book${i + 1}`) || `book${i + 1}`;
    while (ids.has(id)) id += '_';
    let n = Number.isInteger(b.n) && b.n >= 1 && b.n <= 999 && !ns.has(b.n) ? b.n : 0;
    if (!n) { n = 1; while (ns.has(n)) n++; }
    const pages = lineList(b.pages ?? b.text, 30, 1200);
    if (!pages.length) { say(`book ${id} has no pages: left out`); continue; }
    ids.add(id); ns.add(n);
    const where = isObj(b.where) ? b.where : {};
    const bk = { n, id, title: text(b.title, 60).trim() || 'An Old Book', author: text(b.author, 60).trim(), pages };
    if (Number.isInteger(b.chronicle) && b.chronicle > 0) bk.chronicle = b.chronicle;
    const sh = (Array.isArray(where.shelves) ? where.shelves : []).filter((k) => SHELF_KINDS.includes(k));
    const ch = (Array.isArray(where.chests) ? where.chests : []).filter((k) => CHEST_KINDS.includes(k));
    if (sh.length || ch.length) bk.where = { ...(sh.length ? { shelves: sh } : {}), ...(ch.length ? { chests: ch, chance: Math.max(0, Math.min(1, toNum(where.chance) ?? 0.1)) } : {}) };
    out.books.push(bk);
  }
  const letter = s.start?.letter ?? s.letter;
  if (letter != null) { if (ids.has(slug(letter))) out.start.letter = slug(letter); else say(`the starting letter "${letter}" isn't one of its books: none`); }
  // places
  const placeNames = { ...KIND_NAMES, ...Object.fromEntries(Object.entries(VILLAGE_KINDS).map(([v, n]) => [`village:${v}`, n])), library: 'Library' };
  const kindList = (l) => (Array.isArray(l) ? l : typeof l === 'string' ? [l] : []).map((k) => matchKey(String(k), STORY_PLACE_KINDS, placeNames)).filter(Boolean);
  for (const [pid0, p0] of Object.entries(isObj(s.places) ? s.places : {})) {
    const pid = slug(pid0);
    let p = p0;
    if (typeof p === 'string' || Array.isArray(p)) p = { kinds: p };
    if (!isObj(p) || !pid) { say(`place ${pid0} isn't a place: left out`); continue; }
    if (toBool(p.home) || p.kinds === 'home' || p.kinds === 'cottage' && !p.then) { out.places[pid] = { home: true }; continue; }
    if (p.one === 'emberhold' || p.kinds === 'emberhold' && !p.then) { out.places[pid] = { one: 'emberhold', ...(['camp', 'keep'].includes(p.part) ? { part: p.part } : {}) }; continue; }
    const kinds = kindList(p.kinds ?? p.kind), then = kindList(p.then);
    const asked = [p.kinds ?? p.kind, p.then].flatMap((l) => (Array.isArray(l) ? l : l != null ? [l] : []));
    const unknown = asked.filter((k) => !kindList([k]).length);
    if (unknown.length) say(`place ${pid}: ${unknown.map((k) => `"${k}"`).join(', ')} isn't a kind of place the game has${kinds.length || then.length ? ', so the others are used' : ''}`);
    if (!kinds.length && !then.length) { say(`place ${pid} has no kinds of place the game has: left out`); continue; }
    out.places[pid] = { kinds: kinds.length ? kinds : then, ...(then.length && kinds.length ? { then } : {}), ...(toNum(p.max) ? { max: Math.max(100, Math.min(2600, Math.round(toNum(p.max)))) } : {}) };
  }
  const placeOk = (id) => id != null && out.places[slug(id)] ? slug(id) : null;
  // characters (who they are; `from` once the steps are known)
  const chars = {};
  for (const [cid0, c] of Object.entries(isObj(s.characters) ? s.characters : {})) {
    const cid = slug(cid0);
    if (!isObj(c) || !cid) { say(`character ${cid0} isn't a character: left out`); continue; }
    // an era's role (eras/: a jarl, a senator, a captain...): its title and colour, and its place if none is given
    const role = ERA_ROLES[slug(c.role)] ? slug(c.role) : null;
    if (c.role != null && !role) say(`${c.name || cid}'s role "${c.role}" isn't one the eras have (${ROLE_KEYS.join(', ')}): none`);
    let at = placeOk(c.at ?? c.place);
    if (!at && role && c.at == null) { at = `${role}_place`; out.places[at] ||= { kinds: [ERA_ROLES[role].at], then: ['village'] }; }
    if (!at) {
      // somewhere to be after all: the story's home (the cottage where the world begins), made if need be
      at = Object.keys(out.places).find((id) => out.places[id].home) || (out.places.home ? null : ((out.places.home = { home: true }), 'home'));
      if (!at) { say(`${c.name || cid} has no place to be (at: "${c.at}"): left out`); continue; }
      say(`${c.name || cid}'s place "${c.at ?? ''}" isn't one of the story's places: at ${at} instead`);
    }
    chars[cid] = { name: text(c.name, 40).trim() || cid, title: text(c.title, 60).trim() || (role ? ERA_ROLES[role].title : ''), at, color: Number.isInteger(c.color) ? Math.max(0, Math.min(11, c.color)) : role ? ERA_ROLES[role].color : 1, from: c.from ?? null, ...(role ? { role } : {}),
      ...(isObj(c.requires) ? { requires: flagMap(c.requires) } : {}), ...(isObj(c.gone) ? { gone: flagMap(c.gone) } : {}),
      talk: Object.fromEntries(Object.entries(isObj(c.talk) ? c.talk : {}).map(([k, v]) => [slug(k), lineList(v, 8)]).filter(([, v]) => v.length)) };
  }
  out.characters = chars;
  // a character by id; one who isn't there is the first character instead (said), so the step still works
  const who = (id) => {
    if (id != null && chars[slug(id)]) return slug(id);
    const first = Object.keys(chars)[0];
    if (first && id != null && id !== '') say(`"${id}" isn't one of the story's characters: ${chars[first].name} instead`);
    return id != null && id !== '' ? first || null : null;
  };
  // chapters and steps
  let chapters = Array.isArray(s.chapters) ? s.chapters : Array.isArray(s.steps) ? [{ id: 'c1', title: out.title, steps: s.steps }] : [];
  chapters = chapters.filter(isObj);
  const stepIds = new Set(), chapIds = new Set();
  for (const [ci, c] of chapters.entries()) {
    let cid = slug(c.id) || `c${ci + 1}`;
    while (chapIds.has(cid)) cid += '_';
    const ch = { id: cid, title: text(c.title, 60).trim() || `Chapter ${ci + 1}`, ...(c.label ? { label: text(c.label, 30) } : {}), steps: [] };
    for (const [si, st0] of (Array.isArray(c.steps) ? c.steps : []).entries()) {
      const step = repairStep(st0, `${cid}.${si + 1}`, { chars, who, placeOk, ids, say });
      if (!step) continue;
      while (stepIds.has(step.id)) step.id += '_';
      stepIds.add(step.id);
      ch.steps.push(step);
    }
    if (ch.steps.length) { chapIds.add(cid); out.chapters.push(ch); } else if (Array.isArray(c.steps) && c.steps.length) say(`chapter ${ch.title} has no steps left: left out`);
  }
  if (!out.chapters.length) { say('no steps the game can run: no story'); return 'none'; }
  for (const c of Object.values(chars)) {
    if (c.from != null && !stepIds.has(c.from)) { if (c.from !== '') say(`${c.name} appears from step "${c.from}", which isn't a step: there from the start`); c.from = null; }
    if (c.from == null) delete c.from;
    for (const k of Object.keys(c.talk)) if (!chapIds.has(k)) delete c.talk[k];
  }
  // choices: one for every choose step
  const given = isObj(s.choices) ? s.choices : {};
  for (const step of out.chapters.flatMap((c) => c.steps)) if (step.type === 'choose') {
    const g = isObj(given[step.choice]) ? given[step.choice] : {};
    out.choices[step.choice] = { title: text(g.title, 60).trim() || step.title || step.choice.replace(/^\w/, (x) => x.toUpperCase()), flag: step.choice };
  }
  // the end
  if (s.end) out.end = text(s.end, 600);
  if (Array.isArray(s.endings)) { const e = s.endings.filter(isObj).map((x) => ({ requires: flagMap(x.requires || {}), text: text(x.text, 600) })).filter((x) => x.text); if (e.length) out.endings = e; }
  if (isObj(s.allies)) { const a = {}; for (const k of ['base', 'house', 'task', 'tasks']) if (toNum(s.allies[k]) != null) a[k] = Math.max(0, Math.round(toNum(s.allies[k]))); if (Object.keys(a).length) out.allies = a; }
  if (isObj(s.stones)) { const st2 = {}; for (const [k, v] of Object.entries(s.stones)) if (STONE_KINDS.includes(k) && lineList(v).length) st2[k] = lineList(v, 8); if (Object.keys(st2).length) out.stones = st2; }
  for (const k of ['siege', 'achievements', 'moved', 'bookBase', 'id']) if (s[k] != null && k !== 'id' && k !== 'bookBase') say(`${k} needs the game's own code, so it was left out`);
  return out;
}
const flagMap = (v) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).map(([k, x]) => [slug(k), slug(x)]).filter(([k, x]) => k && x));
function repairStep(st, fallbackId, { who, placeOk, ids, say }) {
  if (!isObj(st)) { say(`step ${fallbackId} isn't a step: left out`); return null; }
  const sink = { push: (t) => say(t) };
  const id = slug(st.id) || fallbackId;
  const type = String(st.type || '').toLowerCase();
  if (!STEP_DOCS[type]) { say(`step ${id}'s type "${st.type}" isn't one of ${DATA_STEPS.join(', ')}: left out`); return null; }
  if (!DATA_STEPS.includes(type)) { say(`step ${id} (${type}) needs the game's own code: left out`); return null; }
  const books = [...ids];
  const out = { id, type };
  for (const k of ['journal', 'learned']) if (st[k]) out[k] = text(st[k], 600);
  const rum = lineList(st.rumours ?? st.rumors, 6); if (rum.length) out.rumours = rum;
  const ink = (Array.isArray(st.ink) ? st.ink : st.ink ? [st.ink] : []).map(placeOk).filter(Boolean); if (ink.length) out.ink = ink;
  const give = kitList(st.give, `step ${id}'s give`, sink, books); if (give.length) out.give = give;
  if (isObj(st.requires)) out.requires = flagMap(st.requires);
  const need = (cond, what) => { if (!cond) say(`step ${id} (${type}) ${what}: left out`); return !!cond; };
  if (type === 'talk') { out.who = who(st.who); if (!need(out.who, `talks to "${st.who}", who isn't a character`)) return null; const l = lineList(st.say, 10); if (l.length) out.say = l; }
  if (type === 'read') { out.book = ids.has(slug(st.book)) ? slug(st.book) : null; if (!need(out.book, `reads "${st.book}", which isn't one of its books`)) return null; if (toBool(st.shelf)) out.shelf = true; }
  if (type === 'visit' || type === 'rebuild') { out.place = placeOk(st.place); if (!need(out.place, `goes to "${st.place}", which isn't one of its places`)) return null; const a = lineList(st.arrive, 8); if (a.length && type === 'visit') out.arrive = a; }
  if (type === 'bring') {
    out.who = who(st.who); if (!need(out.who, `brings things to "${st.who}", who isn't a character`)) return null;
    out.items = kitList(st.items, `step ${id}'s items`, sink, books); if (!need(out.items.length, 'asks for nothing the game has')) return null;
    for (const k of ['need', 'say']) { const l = lineList(st[k], 8); if (l.length) out[k] = l; }
  }
  if (type === 'rally') {
    out.who = who(st.who); if (!need(out.who, `rallies at "${st.who}", who isn't a character`)) return null;
    out.need = Math.max(0, Math.min(40, Math.round(toNum(st.need) ?? 4)));
    for (const k of ['say', 'need_say']) { const l = lineList(st[k], 8); if (l.length) out[k] = l; }
  }
  if (type === 'choose') {
    out.choice = slug(st.choice) || id.replace(/\W/g, '_');
    if (st.at != null) { out.at = placeOk(st.at); if (!out.at) say(`step ${id}'s choice is offered at "${st.at}", which isn't one of its places: by its people instead`); }
    if (!out.at) delete out.at;
    for (const k of ['title', 'sub']) if (st[k]) out[k] = text(st[k], 60);
    const ask = lineList(st.ask, 6); if (ask.length) out.ask = ask;
    const opts = Array.isArray(st.options) ? Object.fromEntries(st.options.filter(isObj).map((o, i) => [o.id || `opt${i + 1}`, o])) : isObj(st.options) ? st.options : {};
    out.options = {};
    for (const [oid0, o] of Object.entries(opts)) {
      const oid = slug(oid0);
      if (!isObj(o) || !oid) continue;
      const ow = who(o.who);
      if (!ow && !out.at) { say(`step ${id}'s option ${oid} is offered by "${o.who}", who isn't a character: left out`); continue; }
      const opt = { label: text(o.label, 60).trim() || oid, ...(ow ? { who: ow } : {}) };
      for (const k of ['learned', 'confirm', 'done']) if (o[k]) opt[k] = text(o[k], k === 'done' ? 120 : 600);
      const l = lineList(o.say, 8); if (l.length) opt.say = l;
      const g = kitList(o.give, `step ${id}'s option ${oid}`, sink, books); if (g.length) opt.give = g;
      if (o.item) { const it = itemSpec(o.item, books); if (it) opt.item = it; }
      if (isObj(o.requires)) opt.requires = flagMap(o.requires);
      if (Array.isArray(o.after)) opt.after = o.after.map(slug).filter(Boolean);
      if (toBool(o.fallback)) opt.fallback = true;
      out.options[oid] = opt;
    }
    if (!need(Object.keys(out.options).length >= 1, 'has no options anyone can offer')) return null;
  }
  return out;
}

// ---------------------------------------------------------------- what a recipe makes
// The world's land settings (worldgen.js `gen`). The Default recipe's are exactly presetGen('default').
