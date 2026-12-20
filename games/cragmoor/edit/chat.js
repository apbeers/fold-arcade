// Changing a world by talking: the helper chat's "Change world" tab (k.chat.addMode), while a world is played
// (the host's, or your own) or open on Change this world's screen from the main menu. The player says what to
// change; the helper's model writes only what changes (maker/patch.js), or without it the plain words do
// (maker tweakRecipe). Either way the change is proposed (edit/change.js: the sections' repair, locked parts
// refused) and a card lists it before anything happens: what changes now, what only new land follows, and
// what can't change and why. Apply makes it (edit/target.js); See it on the screen opens the screen's review.

import { S, T, kk } from '../state.js';
import { tweakRecipe } from '../maker.js';
import { patchWorld } from '../maker/patch.js';
import { proposeChange, changeCount, recipeOf } from './change.js';
import { liveTarget, whyNot, applyTo } from './target.js';
import { openWorldScreen } from './screen.js';

const EXAMPLES = ['More rain and storms', 'Fewer monsters', 'Longer days', 'More trees in new land', 'Always winter'];
const C = { stage: 'idle', target: null, p: null };
export const _chatEdit = C;     // for tests

const helperOf = () => kk?.helper || null;
async function ready() {
  try { await helperOf()?.refresh?.(); } catch { /* as it was */ }
  return helperOf()?.generate && helperOf()?.status?.()?.state === 'ready';
}
const inWorld = () => !!S?.phase && S.phase !== 'title';
const target = () => C.target || (inWorld() ? liveTarget() : null);
const list = (es) => es.map((e) => `${e.label} (${e.words})`).join('; ');

// The card: the change, before it's made.
function card(api, lead) {
  const p = C.p;
  const rows = [];
  if (p.now.length) rows.push(['Changes now', list(p.now)]);
  if (p.newLand.length) rows.push(['New land only', list(p.newLand)]);
  if (p.refused.length) rows.push(['Can’t change', p.refused.map((e) => e.label).join('; ')]);
  const notes = [];
  if (p.newLand.length) notes.push('Land already made keeps what it has; land made from now on follows the new settings.');
  for (const e of p.refused.slice(0, 2)) notes.push(`${e.label}: ${e.why}`);
  for (const e of [...p.now, ...p.newLand]) if (e.note) notes.push(`${e.label}: ${e.note}.`);
  const n = changeCount(p);
  api.say(lead, {
    title: n ? 'The change' : 'Nothing to change', rows, notes,
    buttons: n ? [
      { label: 'Apply', main: true, go: () => apply(api) },
      { label: 'See it on the screen', go: () => { api.close(); openWorldScreen(target(), { proposal: p, how: 'chat' }); } },
      { label: 'Cancel', go: () => { C.stage = 'idle'; C.p = null; api.say('Nothing was changed.'); } },
    ] : [],
  });
  C.stage = n ? 'ready' : 'idle';
}
async function apply(api) {
  const t = target(), p = C.p;
  if (!p) return;
  C.stage = 'idle'; C.p = null;
  const n = await applyTo(t, p, 'chat');
  api.say(n == null ? 'That didn’t work: nothing was changed.' : `Done.${p.newLand.length ? ' New land will follow it as you explore.' : ''} Say another change, or go back to it on the Change this world screen (History).`, { chips: EXAMPLES.slice(0, 3) });
}
// What the words ask for: { wanted, how } (the model's patch, or the plain words).
async function wantedFrom(api, t, text) {
  const r = recipeOf(t.W);
  if (await ready()) {
    const line = api.thinking('Working out the change…');
    try {
      const out = await patchWorld(helperOf(), t.W, r, text, { signal: api.signal, onStep: (p) => line.text(`Working out the change… ${p.tokens || 0} words`) });
      line.remove();
      return { wanted: out.wanted, lead: 'Here’s the change.' };
    } catch (e) {
      line.remove();
      if (e?.name === 'AbortError') return null;
      console.warn('change chat: by plain words instead', e);
    }
  }
  const tw = tweakRecipe(r, text);
  return { wanted: tw.recipe, lead: tw.changed ? 'From your words (without the helper):' : 'I couldn’t tell what to change from that. Try words like “more rain”, “no monsters”, “longer days”.' };
}

export const CHANGE_MODE = {
  id: 'change',
  label: 'Change world',
  title: 'Change this world',
  placeholder: 'More rain, fewer monsters…',
  when: () => !!C.target || (inWorld() && !T?.dedicated),
  intro(api) {
    Object.assign(C, { stage: 'idle', p: null });
    const t = target(), why = whyNot(t);
    if (why) { api.say(`${why}.`); return; }
    api.say('Say what to change in this world: the weather, the creatures, the rules, the seasons, the air, or the trees, plants, ores and caves of land not made yet. You’ll see the change before anything happens.', { chips: EXAMPLES });
  },
  async reply(text, api) {
    const t = target(), why = whyNot(t);
    if (why) { api.say(`${why}.`); return; }
    if (C.stage === 'ready' && /^\s*(apply|yes|ok|do it|go)\b/i.test(text)) return apply(api);
    const w = await wantedFrom(api, t, text);
    if (!w) { api.say('Stopped: nothing was changed.'); return; }
    C.p = proposeChange(t.W, w.wanted);
    // anything the words ask for that can't change in this world is said, even when the model left it out
    const asked = proposeChange(t.W, tweakRecipe(recipeOf(t.W), text).recipe).refused;
    for (const e of asked) if (!C.p.refused.some((x) => x.path === e.path)) C.p.refused.push(e);
    card(api, w.lead);
  },
};
export function registerChangeChat() {
  try { kk?.chat?.addMode?.(CHANGE_MODE); } catch (e) { console.warn('chat change mode', e); }
}
// The chat on its Change world tab, for this target (null: the world being played). False without a chat.
export function openChangeChat(t = null) {
  if (!kk?.chat?.open) return false;
  C.target = t && !t.live ? t : null;
  kk.chat.refresh?.();
  return kk.chat.open({ mode: 'change' }) !== false;
}
// (the screen closing: the chat goes back to the world being played)
export function forgetChatTarget() { C.target = null; }
