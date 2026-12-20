// Recipe section 'talk': how villagers talk (games/cragmoor/talk/): how often they speak up as you pass,
// how fast news travels, how plainly they hint at the story's next lead when you're stuck, how many tell
// tales, voices, whether the on-phone model words their replies, and personalities written for anyone by name.
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, and `existing`.
// Nothing here touches world generation: a recipe without it plays exactly as before.

import { num, numberIn, boolOf, isObj, text } from '../util.js';

export const key = 'talk';
export const order = 105;
export const existing = 'live';      // read as the game runs (talk/store.js settings())
export const homes = ['chattiness', 'gossip', 'hints', 'unreliable', 'voices'];
// (the same as talk/store.js DEFAULTS: bots/cragmoor-talk.mjs checks)
export const defaults = () => ({ chattiness: 1, gossip: 1, hints: 1, unreliable: 0.1, voices: false, model: true, people: {} });
const PERSON = ['job', 'manner', 'quirk', 'likes', 'dislikes', 'secret', 'unreliable'];
export const MAX_PEOPLE = 12;
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'how villagers talk', properties: {
  chattiness: num(0, 2, 'how often villagers speak up as you pass (0 never, 1 as designed, 2 chatty)'),
  gossip: num(0, 3, 'how fast news spreads between people and towns (0 only those who saw it, 1 a day or two, 3 fast)'),
  hints: num(0, 3, 'how plainly villagers hint at the story\'s next lead the longer you\'re stuck (0 never, 1 as designed, 3 soon and plainly)'),
  unreliable: num(0, 1, 'share of villagers who tell tales (what they pass on may be wrong)'),
  voices: { type: 'boolean', description: 'villagers speak aloud (the phone\'s own voices; players can still turn it off)' },
  model: { type: 'boolean', description: 'the on-phone model words villagers\' replies (false: the game\'s own lines)' },
  people: { type: 'object', description: 'personalities by a villager\'s or story character\'s name', maxProperties: MAX_PEOPLE, additionalProperties: { type: 'object', additionalProperties: false, properties: {
    job: { type: 'string', maxLength: 40 }, manner: { type: 'string', maxLength: 40, description: 'warm, gruff, shy, cheerful, dry, nosy, dreamy, fussy, or own words' },
    quirk: { type: 'string', maxLength: 80 }, likes: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 24 }, description: 'item keys they love as gifts' },
    dislikes: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 24 } }, secret: { type: 'string', maxLength: 80 }, unreliable: { type: 'boolean' },
  } } },
} });
export function before(r) {
  if (r.talk != null && !isObj(r.talk)) r.talk = r.talk === false || r.talk === 'off' || r.talk === 'none' ? { chattiness: 0 } : {};
}
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Tk = sec.talk, DT = D.talk;
  out.talk.chattiness = numberIn(Tk.chattiness, DT.chattiness, [0, 2], 'talk.chattiness', notes);
  out.talk.gossip = numberIn(Tk.gossip, DT.gossip, [0, 3], 'talk.gossip', notes);
  out.talk.hints = numberIn(Tk.hints, DT.hints, [0, 3], 'talk.hints', notes);
  out.talk.unreliable = numberIn(Tk.unreliable, DT.unreliable, [0, 1], 'talk.unreliable', notes);
  out.talk.voices = boolOf(Tk.voices, DT.voices, 'talk.voices', notes);
  out.talk.model = boolOf(Tk.model, DT.model, 'talk.model', notes);
  out.talk.people = {};
  if (Tk.people != null && !isObj(Tk.people)) notes.push('talk.people is { name: { quirk, likes, ... } }: left out');
  for (const [name, p] of Object.entries(isObj(Tk.people) ? Tk.people : {})) {
    if (Object.keys(out.talk.people).length >= MAX_PEOPLE) { notes.push(`talk.people: only ${MAX_PEOPLE} people are kept`); break; }
    if (!isObj(p) || !name.trim()) { notes.push(`talk.people.${name} isn't a person ({ quirk, likes, ... }): left out`); continue; }
    const q = {};
    for (const f of ['job', 'manner', 'quirk', 'secret']) if (p[f] != null) { const t = text(p[f], 80).trim(); if (t) q[f] = t; }
    for (const f of ['likes', 'dislikes']) if (p[f] != null) {
      const list = (Array.isArray(p[f]) ? p[f] : [p[f]]).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 24)).slice(0, 3);
      if (list.length) q[f] = list;
    }
    if (typeof p.unreliable === 'boolean') q.unreliable = p.unreliable;
    for (const k of Object.keys(p)) if (!PERSON.includes(k)) notes.push(`talk.people.${name}.${k} isn't a person's setting, so it was left out`);
    out.talk.people[name.trim().slice(0, 40)] = q;
  }
  for (const k of Object.keys(Tk)) if (![...Object.keys(DT)].includes(k)) notes.push(`talk.${k} isn't a talk setting, so it was left out`);
}
export const catalog = ({ compact }) => [`## talk: chattiness 0-2, gossip 0-3 (news speed), hints 0-3 (story hints when stuck), unreliable 0-1 (tale-tellers), voices true/false, model true/false${compact ? '' : ', people { "Name": { job, manner, quirk, likes [item keys], dislikes, secret, unreliable } }'}`];
export const makerLines = () => ['talk: chattiness 0-2, gossip 0-3 (how fast news spreads), hints 0-3 (story hints), unreliable 0-1, voices'];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'talk talkative chat chatty gossip rumour rumor news speak voice hint tale liar villager';
