// Community: adding to your world, in the chat: the helper chat's "Add to world" tab (k.chat.addMode), while you
// play. Say what you'd like near you; the on-phone model writes a plan (addplan.js: its prompt within the model's
// budget, its answer repaired), or without the model the words make one. A card lists the pieces and what it
// costs; Preview closes the chat on the ghost preview where you move, turn and place it (addplace.js). "Undo"
// takes the last addition back.
//
//   ADD_MODE              the chat mode
//   registerAddChat()     game.js's init: the tab
//   planFrom(text, api)   the plan for these words: { plan, lead } (the model's, or the words')

import { S, T, kk, toast } from '../state.js';
import { KINDS } from '../towns/plans.js';
import { meKey } from '../talk/store.js';
import { addMessages, addSchema, repairPlan, wordsPlan } from './addplan.js';
import { openPreview, faceOf, groundAt, waterDir, whyNot, undoLast, refund, net as placeNet } from './addplace.js';
import { ADDED, settings, sfx } from './store.js';

const EXAMPLES = ['A small fishing hut by this lake', 'A ruined tower on that hill', 'A village of 5 houses here', 'Take back the last one'];
const C = { plan: null, anchor: null, face: 0 };
export const _chatAdd = C;
const inWorld = () => !!S?.phase && S.phase !== 'title' && !T?.dedicated;
const helperOf = () => kk?.helper || null;
async function ready() {
  try { await helperOf()?.refresh?.(); } catch { /* as it was */ }
  return helperOf()?.generate && helperOf()?.status?.()?.state === 'ready';
}
const WORDS = ['ahead', 'to the right', 'behind', 'to the left'];
// Where it goes: the block you look at (within 40), else 8 ahead on the ground; which way you face; the water
export function spotHere() {
  const P = S.player, face = faceOf(P.yaw);
  let x, y, z;
  const t = S.target;
  if (t && Math.hypot(t.x - P.x, t.z - P.z) < 40) ({ x, y, z } = t);
  else { x = Math.floor(P.x - Math.sin(P.yaw) * 8); z = Math.floor(P.z - Math.cos(P.yaw) * 8); y = groundAt(x, z, Math.floor(P.y)) ?? Math.floor(P.y) - 1; }
  const wd = waterDir(x, z, y);
  const rel = wd == null ? null : (wd - face + 4) & 3;
  return { anchor: { x, y, z }, face, waterDir: rel, water: rel == null ? 'no water near' : `water ${WORDS[rel]}` };
}
export async function planFrom(text, api, ctx) {
  const max = settings().addPieces || 8;
  if (await ready()) {
    const line = api.thinking?.('Planning it…');
    try {
      const raw = await helperOf().generate({ messages: addMessages(text, ctx, max), schema: addSchema(max), maxTokens: 300, temperature: 0.5, signal: api.signal,
        onProgress: (p) => line?.text?.(`Planning it… ${p.tokens || 0} words`) });
      line?.remove?.();
      return { plan: repairPlan(raw, max), lead: 'Here’s my plan.' };
    } catch (e) {
      line?.remove?.();
      if (e?.name === 'AbortError') return null;
      console.warn('add chat: by plain words instead', e);
    }
  }
  return { plan: wordsPlan(text, ctx, max), lead: 'From your words (without the helper):' };
}
function undo(api) {
  if (!ADDED()[meKey()] && !T?.guest) { api.say('There’s nothing of yours to take back.'); return; }
  if (placeNet.undo?.()) { api.say('Asked the host to take your last addition back.'); return; }
  const r = undoLast(meKey());
  if (r.why) { api.say(`${r.why}.`); return; }
  refund(r.paid);
  sfx.undo(kk);
  api.say(`Took back ${r.what || 'your last addition'} (${r.n} blocks)${Object.keys(r.paid).length ? ', and gave you back what you paid' : ''}.`, { chips: EXAMPLES.slice(0, 3) });
}

// The pause menu's Undo last addition: the same, said in a toast
export function undoFromMenu() { undo({ say: (t) => toast(t.replace(/\.$/, ''), '#bfe8a0') }); }

export const ADD_MODE = {
  id: 'add',
  label: 'Add to world',
  title: 'Add to my world',
  placeholder: 'A fishing hut by this lake…',
  when: () => inWorld() && settings().addWorld !== 'off',
  intro(api) {
    C.plan = null;
    const why = whyNot(!!S.creative);
    if (why) { api.say(`${why}.`); return; }
    api.say(`Say what you’d like built near you, and I’ll plan it from the game’s own buildings. Look at the spot first. You’ll see a ghost of it to move and turn before anything is built${S.creative ? '' : '; in Survival the nearest town’s builders put it up for a price'}.`, { chips: EXAMPLES });
  },
  async reply(text, api) {
    const why = whyNot(!!S.creative);
    if (why) { api.say(`${why}.`); return; }
    if (/^\s*(undo|take (it )?back|remove (the )?last)/i.test(text)) { undo(api); return; }
    if (C.plan && /^\s*(preview|show|yes|ok|place|build it)\b/i.test(text)) { preview(api); return; }
    const here = spotHere();
    const got = await planFrom(text, api, { water: here.water, waterDir: here.waterDir });
    if (!got) { api.say('Stopped: nothing was planned.'); return; }
    Object.assign(C, { plan: got.plan, anchor: here.anchor, face: here.face });
    const rows = got.plan.pieces.map((q, i) => [`${i + 1}`, `${KINDS[q.piece]?.name || q.piece}${q.dx || q.dz ? ` · ${Math.abs(q.dx)} ${q.dx < 0 ? 'left' : 'right'}, ${Math.abs(q.dz)} ${q.dz < 0 ? 'back' : 'ahead'}` : ' · on the spot'}`]);
    api.say(got.lead, {
      title: got.plan.name, rows, notes: got.plan.notes.slice(0, 3),
      buttons: [
        { label: 'Preview', main: true, go: () => preview(api) },
        { label: 'Cancel', go: () => { C.plan = null; api.say('Nothing was added.'); } },
      ],
    });
  },
};
function preview(api) {
  if (!C.plan) return;
  api.close?.();
  openPreview(C.plan, C.anchor, C.face);
  C.plan = null;
}
export function registerAddChat() {
  try { kk?.chat?.addMode?.(ADD_MODE); } catch (e) { console.warn('chat add mode', e); }
}
export function openAddChat() {
  if (!kk?.chat?.open) { toast('The chat isn’t on this phone'); return false; }
  kk.chat.refresh?.();
  return kk.chat.open({ mode: 'add' }) !== false;
}
