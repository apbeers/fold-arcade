// The world maker's answers made into a recipe (pure): wantsStory (did the player ask for a story), draftToStory
// (pass 2's simple story draft into the stories/ format: places, people, chapters of data-only steps, a choice
// with its endings) and makeRecipe (both passes into a repaired recipe).

import { repairRecipe, onPreset } from '../recipe.js';
import { clip, isObj, copy } from './prompts.js';

// The words in a description that ask for a story.
export const wantsStory = (text) => /\b(story|stories|quest|quests|mystery|mysteries|tale|legend|adventure|plot|saga|ghost|haunt\w*|missing|lost|curse\w*|rescue|treasure hunt|who ?dunn?it)\b/i.test(String(text || ''));

// ---------------------------------------------------------------- the story draft to a story
const slug = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16);
const squash = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const lineList = (v, n = 4) => (Array.isArray(v) ? v : v != null ? [v] : []).map((x) => clip(x, 400)).filter(Boolean).slice(0, n);
const PART = ['one', 'two', 'three'];

// The story pass 2 wrote (storySchema's shape, or near it) into the stories/ format (stories/README.md),
// ready for repairRecipe: ids made to match, a step's missing person or place taken as the nearest one,
// books for read steps given by the step before, the choice as a choose step with an ending per option.
export function draftToStory(d0) {
  const d = isObj(d0) ? d0 : {};
  // places, by id; 'home' is the cottage
  const places = {}, placeKinds = {};
  for (const p of (Array.isArray(d.places) ? d.places : []).filter(isObj).slice(0, 6)) {
    let id = slug(p.id || p.kind) || `place${Object.keys(places).length + 1}`;
    while (places[id]) id += '_';
    const kind = String(p.kind || '').toLowerCase().trim();
    placeKinds[id] = kind;
    places[id] = kind === 'home' || kind === 'cottage' ? { home: true }
      : { kinds: [kind], then: kind.startsWith('village') || kind === 'library' ? ['village'] : ['village:plain', 'village'] };
  }
  if (!Object.values(places).some((p) => p.home)) places.home = { home: true };
  const placeIds = Object.keys(places);
  const placeOf = (v, fallback = null) => {
    const s = slug(v);
    if (places[s]) return s;
    const q = squash(v);
    return placeIds.find((id) => q && (squash(id).includes(q) || q.includes(squash(id)))) || placeIds.find((id) => q && placeKinds[id] && q.includes(squash(placeKinds[id]))) || fallback;
  };
  // people
  const characters = {}, names = {};
  for (const [i, p] of (Array.isArray(d.people) ? d.people : []).filter(isObj).slice(0, 4).entries()) {
    let id = slug(p.id || p.name) || `person${i + 1}`;
    while (characters[id]) id += '_';
    const at = placeOf(p.place, placeIds.find((x) => !places[x].home) || 'home');
    characters[id] = { name: clip(p.name, 40) || `Stranger ${i + 1}`, title: clip(p.title, 60), at, color: (i * 4 + 2) % 12 };
    names[id] = squash(p.name);
  }
  if (!Object.keys(characters).length) characters.keeper = { name: 'The Keeper', title: '', at: 'home', color: 2 };
  const people = Object.keys(characters);
  const whoOf = (v) => {
    const s = slug(v), q = squash(v);
    if (characters[s]) return s;
    return people.find((id) => q && (names[id].includes(q) || q.includes(squash(id)) || squash(characters[id].name.split(' ')[0]) === q)) || people[0];
  };
  const out = { title: clip(d.title, 60) || 'A Story', blurb: clip(d.blurb, 160), books: [], places, characters, chapters: [], end: clip(d.end, 600) || undefined };
  let bookN = 1;
  if (clip(d.letter, 10)) {
    const from = characters[people[0]];
    out.books.push({ n: bookN++, id: 'letter', title: 'A Letter', author: from.name, pages: [clip(d.letter, 1200)] });
    out.start = { letter: 'letter' };
  }
  // the steps, in order
  const steps = [];
  for (const s0 of (Array.isArray(d.steps) ? d.steps : []).filter(isObj).slice(0, 10)) {
    const type = String(s0.type || '').toLowerCase();
    const st = { type, journal: clip(s0.journal, 600), learned: clip(s0.learned, 600) };
    if (type === 'talk') Object.assign(st, { who: whoOf(s0.who), say: lineList(s0.say, 4) });
    else if (type === 'visit') Object.assign(st, { place: placeOf(s0.place, placeIds.find((x) => !places[x].home) || placeIds[0]), arrive: lineList(s0.arrive, 3) });
    else if (type === 'bring') {
      const n = Math.max(1, Math.min(16, Math.round(Number(s0.count) || 1)));
      Object.assign(st, { who: whoOf(s0.who), items: [[String(s0.item || 'bread'), n]], need: lineList(s0.need, 2), say: lineList(s0.say, 3) });
    } else if (type === 'read') {
      const id = `book${bookN}`;
      out.books.push({ n: bookN++, id, title: clip(s0.title, 60) || 'A Note', pages: [clip(s0.text, 1200) || '…'] });
      Object.assign(st, { book: id });
    } else continue;      // anything else isn't a step a data story can run
    for (const k of Object.keys(st)) if (st[k] === '' || (Array.isArray(st[k]) && !st[k].length)) delete st[k];
    steps.push(st);
  }
  // a book to read comes from the step before (the first step's goes in the bag at the start, with the letter)
  steps.forEach((st, i) => {
    if (st.type !== 'read') return;
    if (i > 0) (steps[i - 1].give ||= []).push([`book:${st.book}`, 1]);
    else if (!out.start) out.start = { letter: st.book };
    else (out.startKit ||= []).push([`book:${st.book}`, 1]);
  });
  // the first step gives the journal and the map, with every place inked on it
  if (steps.length) {
    steps[0].give = [['journal', 1], ['chronmap', 1], ...(steps[0].give || [])];
    const ink = placeIds.filter((id) => !places[id].home);
    if (ink.length) steps[0].ink = ink;
  }
  // the choice: a choose step at the end, an ending for each option
  const ch = isObj(d.choice) ? d.choice : null;
  const opts = (Array.isArray(ch?.options) ? ch.options : []).filter(isObj).slice(0, 3);
  if (opts.length >= 2) {
    const who = whoOf(ch.who), q = clip(ch.question, 60) || 'A choice';
    const options = {};
    opts.forEach((o, i) => {
      const label = clip(o.label, 60) || `Option ${i + 1}`;
      options[`o${i + 1}`] = { who, label, say: lineList(o.say, 3), done: label.replace(/^\w/, (c) => c.toLowerCase()).slice(0, 120), learned: `I chose: ${label.replace(/^\w/, (c) => c.toLowerCase())}.` };
    });
    steps.push({ type: 'choose', choice: 'choice', title: q, journal: `${characters[who].name} asks: ${clip(ch.question, 300)} I should decide.`, options });
    out.endings = opts.map((o, i) => ({ requires: { choice: `o${i + 1}` }, text: clip(o.ending, 600) })).filter((e) => e.text);
  }
  // chapters of up to four steps
  const per = steps.length > 8 ? 4 : steps.length > 4 ? Math.ceil(steps.length / 2) : 4;
  for (let i = 0, c = 0; i < steps.length; i += per, c++) {
    const cid = `c${c + 1}`;
    out.chapters.push({ id: cid, title: c === 0 ? out.title : `Part ${PART[c] || c + 1}`, steps: steps.slice(i, i + per).map((st, j) => ({ id: `${cid}.s${i + j + 1}`, ...st })) });
  }
  if (!out.end) delete out.end;
  return out;
}

// The recipe from the two passes: the world, its story (or none), repaired. { recipe, notes }.
// preset: the preset it starts from (recipes/presets/): whatever the words leave out is as it has it.
export function makeRecipe(world, draft = null, { preset = null } = {}) {
  const w = isObj(world) ? onPreset(world, preset) : onPreset({}, preset);
  delete w.story;
  let extraKit = [];
  if (draft) {
    const story = draftToStory(draft);
    extraKit = story.startKit || [];
    delete story.startKit;
    w.story = story;
  } else w.story = 'none';
  if (extraKit.length) { w.rules = isObj(w.rules) ? w.rules : {}; w.rules.startKit = [...(Array.isArray(w.rules.startKit) ? w.rules.startKit : []), ...extraKit]; }
  w.format = 1;
  return repairRecipe(w);
}
