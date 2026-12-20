// Villagers' talk: the game's own replies and suggestions. Every turn offers 2-3 things to say, made by the
// game at once from the fact sheet (news, directions, trade, a task, a gift, goodbye), shown while the model
// writes its own and used whenever there's no model. A reply here is the same shape as the model's
// ({ say, suggestions, actions }), from the same facts, in plainer words.
//
//   gameSuggestions(m, sh, last)   suggestions: { label, intent }
//   gameReply(m, sh, said)         a reply to what the player said (a suggestion's intent, or their own words)

import { S } from '../state.js';
import { ITEMS } from '../defs.js';
import { giftName } from './people.js';
import { greeting, farewell, newsLine } from './lines.js';
import { placeLine } from './where.js';
import { pick, now } from './store.js';

// Other parts of the game add to the talk (towns/deals.js: commissions and chores):
//   intent(text) -> an intent or null; suggest(m, sh, last) -> suggestions to add, { top: [...] } to show them second,
//   or { only: [...] } to show just those (a menu); reply(m, sh, said, intent) -> a reply ({ say, suggestions, actions,
//   final: true for the game's own words even when the model is on }) or null
export const replyHooks = { intent: [], suggest: [], reply: [] };
const WHERE = ['Where can I find iron?', 'Is there a smith nearby?', 'What\'s east of here?', 'Any lighthouse near?', 'Where\'s the nearest village?', 'What\'s to the north?'];
export function gameSuggestions(m, sh, last = '') {
  const out = [];
  const held = S.player.inv[S.player.hand];
  if (sh.leads.length && last !== 'story') out.push({ label: 'Heard anything strange?', intent: 'story' });
  if (sh.news.length && last !== 'news') out.push({ label: 'What\'s the news?', intent: 'news' });
  if (sh.requests.length && last !== 'help') out.push({ label: 'Can I help with anything?', intent: 'help' });
  for (const h of replyHooks.suggest) { const r = h(m, sh, last); if (r?.only) return r.only; if (r?.top) out.splice(1, 0, ...r.top); else if (r?.length) out.push(...r); }
  out.push({ label: pick(WHERE, m.name, Math.floor(now() * 6), last), intent: 'where' });
  if (held && ITEMS[held.id] && last !== 'gift') out.push({ label: `Here, have this ${ITEMS[held.id].name}`.slice(0, 40), intent: 'gift' });
  if (last !== 'about') out.push({ label: 'Tell me about yourself', intent: 'about' });
  if (last !== 'likes') out.push({ label: 'Who likes what round here?', intent: 'likes' });
  out.push({ label: 'Any work for me?', intent: 'task' });
  return dedupe(out).slice(0, 3);
}
const dedupe = (list) => list.filter((s, i) => list.findIndex((x) => x.label === s.label) === i);

// What the player's own words ask for (when they typed something)
export function intentOf(text) {
  const t = String(text || '').toLowerCase();
  for (const h of replyHooks.intent) { const i = h(t); if (i) return i; }
  if (/\b(bye|goodbye|farewell|see you|later)\b/.test(t)) return 'bye';
  if (/\b(trade|buy|sell|shop|wares)\b/.test(t)) return 'trade';
  if (/\b(work|task|job|help you|quest|errand)\b/.test(t)) return 'task';
  if (/\b(strange|odd|mystery|story|rumou?r|secret|legend)\b/.test(t)) return 'story';
  if (/\b(news|happen|heard|gossip|going on|new)\b/.test(t)) return 'news';
  if (/\b(like|love|favourite|favorite|gift|present)\b/.test(t)) return 'likes';
  if (/\b(you|yourself|who are|your name|job)\b/.test(t)) return 'about';
  return 'chat';
}

export function gameReply(m, sh, said) {
  const p = sh.who, intent = said.intent || intentOf(said.text);
  const actions = [];
  let say;
  if (!said.first) for (const h of replyHooks.reply) { const r = h(m, sh, said, intent); if (r) return r; }
  if (said.first) say = greeting(p, sh.bond, sh.name);
  else if (sh.answer) {
    say = `${sh.answer.text}${sh.answer.place ? ' I\'ll mark it on your map.' : ''}`;
    if (sh.answer.place) actions.push({ type: 'mark', place: sh.answer.place.n });
  } else switch (intent) {
    case 'bye': say = farewell(p); break;
    case 'trade': say = 'Have a look.'; actions.push({ type: 'trade' }); break;
    case 'task': say = sh.requests[0] ? sh.requests[0].ask : 'Let me think… yes, there\'s something.'; actions.push({ type: 'task' }); break;
    case 'help': say = sh.requests[0]?.ask || 'We\'re managing, thanks.'; actions.push({ type: 'task' }); break;
    case 'news': say = sh.news.length ? sh.news.slice(0, 2).map((n) => n.line).join(' ') : 'Nothing much happens round here. Which suits me.'; break;
    case 'story': {
      const l = sh.leads[0];
      say = l ? l.say : 'Strange? No, nothing. Quiet as a mouse round here.';
      if (l?.place && l.mark) actions.push({ type: 'mark', place: l.place.n });
      break;
    }
    case 'about': say = `I'm ${p.name}, the ${p.job.toLowerCase()}${sh.town ? ` here in ${sh.town}` : ''}. They'll tell you I ${p.quirk}.${sh.bond.f >= 5 ? ` Between us? I ${p.secret}.` : ''}`; break;
    case 'likes': say = sh.neighbours.length ? `${sh.neighbours.join('. ')}. And me? ${giftName(p.likes[0])}, every time.` : `Me? ${giftName(p.likes[0])}, every time.`; break;
    case 'where': say = sh.places[0] ? `There's ${placeLine(sh.places[0])}.` : 'Not much round here but us.'; if (sh.places[0]) actions.push({ type: 'mark', place: sh.places[0].n }); break;
    default: say = sh.news[0] ? `Hm. Did you hear? ${newsLine(sh.news[0])}` : pick(['Hm. Can\'t say I follow.', 'Is that so?', 'Well, I never.'], p.key, said.text || '');
  }
  return { say, suggestions: [], actions };
}
