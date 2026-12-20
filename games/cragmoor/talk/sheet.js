// Villagers' talk: a character's fact sheet. Everything a villager can say comes from here: who they are,
// what they know, what they've heard and from whom, how they stand with you, the story's leads they hold,
// the real places round them, what they sell, and what they may do. The model is given these facts and
// only words them (model.js); without the model, the game's own lines say the same facts (reply.js).
// Built on demand (a conversation's turn), never per frame.
//
//   sheetOf(m, ask)    the facts for villager m (ask: what the player just said, for a where-question)
//   sheetText(sh)      the facts as short lines for the model's prompt

import { S, T } from '../state.js';
import { ITEMS } from '../defs.js';
import { offersOf } from '../villagers.js';
import { personOf, mannerWords, giftName } from './people.js';
import { bondOf, friendWord, othersKnown } from './bonds.js';
import { newsFor } from './gossip.js';
import { newsLine, ago } from './lines.js';
import { placesKnown, placeLine, askWhere } from './where.js';
import { meKey, playerName, TK } from './store.js';
import { weatherName } from '../weather.js';
import * as WX from '../weather.js';

// Others may add facts: story leads (clues.js), event-driven requests (asks.js), lines of their own in sh.extra
// (towns/: the town's history, what they'd build for you; pastimes/: waystones, the noticeboard, dishes, skills): fn(m, sheet)
export const providers = [];
const itemName = (id) => ITEMS[id]?.name || 'something';
const TIMES = ['night', 'early morning', 'morning', 'midday', 'afternoon', 'evening', 'night'];

export function sheetOf(m, ask = '') {
  const p = personOf(m), me = meKey(), b = bondOf(m, me);
  const myName = T?.active ? T.nameOf(T.s.me) : '';
  const town = TK().towns[m.village];
  const sh = {
    who: p, town: town?.n || '', bond: b, standing: friendWord(b.f), name: myName,
    time: TIMES[Math.min(6, Math.floor((S.time || 0) * 7))], weather: weatherName?.() || '',
    forecast: typeof WX.forecast === 'function' ? safe(() => WX.forecast()) : null,
    news: newsFor(m, 4).map((n) => ({ ...n, line: newsLine(n, me, p) })),
    others: othersKnown(m, me).map((o) => `${playerName(o.who)} (${friendWord(o.f)}), last here ${ago(o.last)}`),
    places: placesKnown(m, 5),
    stock: stockLines(m),
    neighbours: neighbourTastes(m, town),
    leads: [], requests: [], answer: ask ? askWhere(m, ask) : null, extra: [],
  };
  for (const fn of providers) { try { fn(m, sh); } catch (e) { console.warn('Cragmoor talk: a fact provider failed', e); } }
  return sh;
}
const safe = (f) => { try { return f(); } catch { return null; } };
function stockLines(m) {
  const list = (() => { try { return offersOf(m) || []; } catch { return []; } })();
  return list.slice(0, 6).map(([g, gn, w, wn]) => ({ give: g, gn, get: w, wn, line: `${wn} ${itemName(w)} for ${gn} ${itemName(g)}` }));
}
// A neighbour or two and what they love: "ask around" finds favourite gifts
function neighbourTastes(m, town) {
  if (!town) return [];
  return Object.entries(town.p).filter(([h]) => +h !== m.house).slice(0, 2)
    .map(([h, [name, prof]]) => { const q = personOf({ village: m.village, house: +h, name, prof }); return `${name} loves ${giftName(q.likes[0])}`; });
}

// The facts as lines for the model (short: the prompt has a budget)
export function sheetText(sh) {
  const p = sh.who, b = sh.bond, out = [];
  out.push(`YOU ARE ${p.name}, the ${p.job.toLowerCase()}${sh.town ? ` of ${sh.town}` : ''}${p.era ? ` (${p.era} people)` : ''}. Manner: ${mannerWords(p)}. Quirk: ${p.quirk}.`);
  out.push(`Loves to be given: ${p.likes.map(giftName).join(', ')}. Can't stand: ${p.dislikes.map(giftName).join(', ')}.${b.f >= 5 ? ` A secret you might share with a dear friend: ${p.secret}.` : ''}`);
  if (p.unreliable) out.push('You like to exaggerate gossip a little.');
  out.push(`THE PLAYER${sh.name ? ` (${sh.name})` : ''} is ${b.met < 0 ? 'someone you have never met' : sh.standing}${b.met >= 0 ? `: ${b.n} talks, ${b.g} gifts, ${b.h} times helped, ${b.x} times harmed, ${b.t} trades` : ''}.`);
  if (sh.others.length) out.push(`Other travellers you know: ${sh.others.join('; ')}.`);
  out.push(`NOW: ${sh.time}, ${sh.weather || 'clear'}${sh.forecast?.text ? `; ${sh.forecast.text}` : ''}.`);
  if (sh.news.length) out.push(`NEWS YOU HAVE HEARD: ${sh.news.map((n) => n.line).join(' ')}`);
  else out.push('NEWS: nothing much lately.');
  for (const l of sh.leads) out.push(`STORY LEAD YOU KNOW: ${l.line}`);
  for (const r of sh.requests) out.push(`YOU NEED: ${r.line}`);
  if (sh.places.length) out.push(`PLACES YOU KNOW: ${sh.places.map(placeLine).join('; ')}.`);
  if (sh.stock.length) out.push(`YOU SELL: ${sh.stock.map((s) => s.line).join('; ')}.`);
  if (sh.neighbours.length) out.push(`NEIGHBOURS: ${sh.neighbours.join('; ')}.`);
  for (const l of sh.extra || []) out.push(l);              // (other parts' facts: towns/deals.js)
  if (sh.answer) out.push(`ANSWER TO THEIR QUESTION (true): ${sh.answer.text}`);
  return out.join('\n');
}
