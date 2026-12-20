// Villagers' talk: the on-phone model wording a villager's reply. It gets the character's fact sheet
// (sheet.js) and the last few turns, and must answer as JSON { say, suggestions, actions } held to a schema
// (k.helper.generate, in the helper's worker: never on the frame). `say` comes first, so the words show as
// they're written. The answer is repaired: 1-3 sentences, 2-3 short suggestions, and only actions the game
// accepts (actions.js checks each before it runs). No model (not downloaded, no GPU, out of memory, the
// world's recipe says no): the game's own reply (reply.js) is used, and nothing waits.

import { kit, settings } from './store.js';
import { sheetText } from './sheet.js';
import { ACTIONS } from './actions.js';
import { ecoOn } from '../eco.js';

export const REPLY_TOKENS = 170;
export const SYSTEM = 'You voice one villager in a cosy block-building game. Answer the player in 1-3 short sentences, in character (their manner and quirk), plain and warm, no lists. '
  + 'Use ONLY the facts given: never invent places, people, items, events or directions; if they ask something the facts don\'t cover, say you don\'t know. '
  + 'When you pass on news, say who told you. Then give 2-3 short things the player might say next (under 7 words each). '
  + `actions (optional, at most 2): ${ACTIONS.join(', ')}; "mark"/"way" need a "place" from PLACES or the ANSWER, "give" an "item" you sell, "build"/"chore" a "what" from CAN BUILD/CAN DO (only if listed). Never anything else.`;
export function replySchema() {
  return { type: 'object', additionalProperties: false, required: ['say', 'suggestions', 'actions'], properties: {
    say: { type: 'string', maxLength: 300 },
    suggestions: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'string', maxLength: 48 } },
    actions: { type: 'array', maxItems: 2, items: { type: 'object', additionalProperties: false, required: ['type'], properties: {
      type: { enum: ACTIONS }, place: { type: 'string', maxLength: 40 }, item: { type: 'string', maxLength: 30 }, what: { type: 'string', maxLength: 20 } } } },
  } };
}
// The prompt: the facts, then the conversation so far (the last few turns), then what they just said
export function replyMessages(sh, turns, said) {
  const msgs = [{ role: 'system', content: `${SYSTEM}\n\nFACTS:\n${sheetText(sh)}` }];
  for (const t of turns.slice(-4)) msgs.push(t.me ? { role: 'user', content: t.text } : { role: 'assistant', content: JSON.stringify({ say: t.text, suggestions: [], actions: [] }) });
  msgs.push({ role: 'user', content: said || '(The player walks up to you.)' });
  return msgs;
}
let down = '';             // why the model can't be used this session (it failed to load)
export function modelReady() {
  const k = kit();
  if (settings().model === false || down || !k?.helper?.status || ecoOn()) return false;   // battery saver: the game's own lines (eco.js)
  try { return k.helper.status().state === 'ready'; } catch { return false; }
}
export const modelState = () => { const k = kit(); try { return down ? 'unavailable' : k?.helper?.status?.().state || 'unavailable'; } catch { return 'unavailable'; } };

// The words written so far, from a half-written JSON answer
export function partialSay(text) {
  const m = /"say"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(text || '');
  if (!m) return '';
  try { return JSON.parse(`"${m[1].replace(/\\$/, '')}"`); } catch { return m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"'); }
}
// A model's answer made safe to show: short, in sentences, suggestions short and different
export function repairReply(r) {
  const o = r && typeof r === 'object' ? r : {};
  let say = typeof o.say === 'string' ? o.say.replace(/\s+/g, ' ').trim() : '';
  const sentences = say.match(/[^.!?]+[.!?]+["”’]?|[^.!?]+$/g) || [];
  say = sentences.slice(0, 3).map((x) => x.trim()).join(' ').slice(0, 300);
  const suggestions = (Array.isArray(o.suggestions) ? o.suggestions : []).filter((s) => typeof s === 'string').map((s) => s.trim().replace(/^["“]|["”]$/g, '').slice(0, 48)).filter((s, i, a) => s && a.indexOf(s) === i).slice(0, 3);
  const actions = (Array.isArray(o.actions) ? o.actions : []).filter((a) => a && typeof a === 'object').slice(0, 2);
  return { say, suggestions, actions };
}
// Ask the model. onWords(text so far) while it writes. Resolves to a repaired reply, or null (no model,
// cancelled, or it failed: the caller uses the game's own reply)
export async function modelReply(sh, turns, said, { onWords, signal } = {}) {
  if (!modelReady()) return null;
  try {
    const out = await kit().helper.generate({ messages: replyMessages(sh, turns, said), schema: replySchema(), maxTokens: REPLY_TOKENS, temperature: 0.75, signal,
      onProgress: (p) => { if (p.phase === 'writing') onWords?.(partialSay(p.text)); } });
    const r = repairReply(out);
    return r.say ? r : null;
  } catch (e) {
    if (e?.name === 'HelperUnavailable') down = e.reason || 'unavailable';
    else if (e?.name !== 'AbortError') console.warn('Cragmoor talk: the model\'s reply', e?.name || e);
    return null;
  }
}
export const modelDebug = { reset: () => { down = ''; }, get down() { return down; } };
