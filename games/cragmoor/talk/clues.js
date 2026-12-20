// Villagers' talk: the story's leads, spread by word of mouth. When a story step becomes the one to do,
// its lead starts with one villager (in the town nearest where it points) and spreads like any news
// (gossip.js): through that town over a day or so, then to other towns. The longer you're stuck, the
// plainer it gets: a rumour first, then which way, then the place by name and how far, then they offer to
// mark it on your map (the recipe's talk.hints sets how soon; 0: no leads). Talking to anyone who knows it
// counts as finding it: your journal's Now page writes down what you heard, from whom and where; a
// tale-teller's lead stays "unconfirmed" until someone else says the same, or you get there.
// Big choices stay with the story's own characters: a choice's lead only says who to see.
// It reads only the story's data (steps' `clues` or `rumours`, `place`, `who`, characters' `at`), so the
// Moor Chronicle and stories written in a recipe work alike (stories/README.md → "Leads").
//
//   tickClues(dt)     the host: a new lead when the step changes (the 'clues' system)
//   leadFor(m)        what villager m knows of the current lead, or null (sheet.js's provider)

import { S } from '../state.js';
import { ST, storyData, storyOn, currentStep, placeOf, fill } from '../story.js';
import { bookById } from '../books.js';
import { readerHooks } from '../reader.js';
import { TK, now, meKey, settings, hashOf, vkey, cleanHeard, isHost, HEARD_MAX } from './store.js';
import { addEvent, eventById } from './events.js';
import { knows, addTown } from './gossip.js';
import { personOf } from './people.js';
import { providers } from './sheet.js';
import { compass, howFar } from './where.js';
import { addMark } from './marks.js';

export const stats = { started: 0, heard: 0 };
const strength = () => Math.max(0, Math.min(3, settings().hints ?? 1));
// Where a step points: its place, or the place of the character it's about
export function targetOf(step) {
  const data = storyData();
  if (!step || !data) return null;
  const id = step.place || step.at || data.characters?.[step.who]?.at
    || (step.type === 'choose' ? data.characters?.[Object.values(step.options || {})[0]?.who]?.at : null);
  const p = id ? (ST().places[id] || (isHost() ? placeOf(id) : null)) : null;
  return p ? { n: p.n, k: p.kind || 'place', x: p.x, z: p.z, id } : null;
}
// ---------------------------------------------------------------- the host starts each step's lead
let t = 0;
export function tickClues(dt) {
  if (!S || S.phase === 'title' || !isHost() || (t -= dt) > 0) return;
  t = 2;
  if (!storyOn() || !strength()) return;
  const step = currentStep(), tk = TK();
  if (!step || step.type === 'todo') return;
  if (tk.clue?.step === step.id && eventById(tk.clue.ev)) return;
  const at = targetOf(step) || { x: S.spawn?.[0] ?? S.player.x, z: S.spawn?.[2] ?? S.player.z };
  // the town nearest where it points, among the towns the world knows of; it starts with one of its people
  let town = null, td = Infinity;
  for (const [key, tw] of Object.entries(tk.towns)) { const d = Math.hypot(tw.x - at.x, tw.z - at.z); if (d < td && Object.keys(tw.p).length) { td = d; town = key; } }
  if (!town) return;                       // no town known yet: the lead waits for the first one
  const houses = Object.keys(tk.towns[town].p);
  const who = `${town}#${houses[Math.floor(hashOf(step.id, 'who') * houses.length)]}`;
  const ev = addEvent('clue', { x: tk.towns[town].x, z: tk.towns[town].z, a: shortOf(step), w: '', tn: town });
  if (!ev) return;
  // only its first teller knows at first (not the whole town at once)
  tk.towns[town].k[ev.i] = [ev.d, 'clue'];
  tk.clue = { step: step.id, since: now(), town, who, ev: ev.i };
  stats.started++;
}
const shortOf = (step) => fill((step.clues?.[0] || step.rumours?.[0] || step.journal || 'there\'s talk of something strange')).slice(0, 60);

// How plain the lead is now: 0 a rumour, 1 which way, 2 the place and how far, 3 they'll mark it
export function levelNow() {
  const c = TK().clue;
  if (!c) return -1;
  return Math.min(3, Math.floor((now() - c.since) * strength() / 1.2));
}
// What villager m knows of the current lead (null: nothing). A tale-teller may point the wrong way.
export function leadFor(m) {
  const tk = TK(), c = tk.clue, step = storyOn() ? currentStep() : null;
  if (!c || !step || step.id !== c.step || !m?.village) return null;
  const ev = eventById(c.ev);
  if (!ev) return null;
  const key = vkey(m), first = key === c.who;
  const k = first ? { since: c.since, from: '' } : knows(m, ev);
  if (!k) return null;
  const p = personOf(m), level = levelNow(), target = targetOf(step);
  const data = storyData();
  const shaky = p.unreliable;
  let dir = target ? compass(target.x - m.x, target.z - m.z) : null;
  if (shaky && dir && hashOf(key, c.step) < 0.6) dir = compass(-(target.x - m.x), -(target.z - m.z));       // tales: the wrong way
  const base = fill(step.clues?.[Math.min(level, (step.clues?.length || 1) - 1)] || step.rumours?.[Math.floor(hashOf(key, 'r') * (step.rumours?.length || 1))] || generic(step, data));
  let line = base;
  if (level >= 1 && dir && !step.clues?.[level]) line += ` Somewhere ${dir} of here, they say.`;
  if (level >= 2 && target && !shaky) line += ` ${target.n}, ${howFar(Math.hypot(target.x - m.x, target.z - m.z))} ${dir}.`;
  if (step.type === 'choose') line = `${base} That's for ${data.characters?.[Object.values(step.options || {})[0]?.who]?.name || 'the right person'} to help you decide, not me.`;
  const from = first ? 'heard it first' : k.from ? `heard it from ${k.from.replace(/^@/, '')}` : 'heard it about town';
  return {
    line: `${line} (You ${from}.${shaky ? ' You tend to exaggerate.' : ''})`, say: line,
    place: level >= 2 && target && !shaky ? { ...target, dir, far: howFar(Math.hypot(target.x - m.x, target.z - m.z)) } : null,
    mark: level >= 3 && !shaky, unreliable: shaky,
    heard: (who) => noteHeard(who, step, line, shaky, level >= 2 && target && !shaky ? target : null),
  };
}
function generic(step, data) {
  const who = data?.characters?.[step.who]?.name;
  if (step.type === 'read') { const b = bookById(step.book, ST().id) || bookById(step.book, null); return `There's an old book folk mention: "${b?.title || 'a chronicle'}". Libraries keep that sort of thing.`; }
  if (who) return `${who} has been asking after travellers.`;
  return 'Something\'s stirring out there. People are talking.';
}
// The player heard it: into their journal, with who and where; a second teller (or a reliable one) confirms it
function noteHeard(m, step, text, shaky, target) {
  const list = (S.heard = cleanHeard(S.heard)), town = TK().towns[m.village]?.n || '';
  const same = list.filter((h) => h.s === step.id);
  if (same.some((h) => h.from === m.name)) return;
  const ok = !shaky && same.length > 0;
  if (ok) for (const h of same) h.ok = true;
  list.push({ i: TK().clue?.ev || 0, s: step.id, t: text.slice(0, 200), from: m.name || 'someone', at: town, d: now(), ok: ok || (!shaky && !!target), u: shaky });
  while (list.length > HEARD_MAX) list.shift();
  if (target && levelNow() >= 3) addMark(target, m.name);
  stats.heard++;
}
// The journal's Now page: what you've heard of the lead now, from whom and where
readerHooks.now.push(() => {
  const step = storyOn() ? currentStep() : null;
  const list = (S.heard || []).filter((h) => h.s === step?.id);
  if (!list.length) return [];
  return [{ t: 'What I\'ve heard:', c: 'faded' }, ...list.slice(-4).map((h) => ({ t: `• "${h.t}" (${h.from}${h.at ? `, ${h.at}` : ''}${h.ok ? '' : ', unconfirmed'})` }))];
});
// A villager who knows the lead has it in their facts (sheet.js)
providers.push((m, sh) => { const l = leadFor(m); if (l) sh.leads.push(l); });
// Reaching where it pointed confirms what you heard
export function confirmHeard() {
  for (const h of S.heard || []) if (!h.ok && ST().learned.includes(h.s)) h.ok = true;
}
export const cluesDebug = { reset: () => { t = 0; }, levelNow, targetOf, leadFor, noteHeard, addTown, meKey };
