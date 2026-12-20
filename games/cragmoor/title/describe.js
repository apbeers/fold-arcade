// Describe a world… (maker.js): the Writing page's progress and Cancel, the summary page's Create, Tweak…,
// Try again, Save… and Create online server, and without the model the closest built-in recipe.

import { kk, toast } from '../state.js';
import { createServer } from '../online.js';
import { recipeFile, recipeSeed, builtinRecipe } from '../recipe.js';
import { wantsStory, makeWorld, closestRecipe, THEMED } from '../maker.js';
import { H, homePage, pickRecipe, addRecipe, create } from './menu.js';
import { openLand } from './land.js';

// ---------------------------------------------------------------- Describe a world (maker.js)
// The player says what they'd like; the helper's model on the phone (k.helper) writes the recipe. Without it,
// the ready-made world nearest their words. H.mk: { text, story, ctl, pass, of, phase, progress, tokens, tail,
// t0 } while writing; then { text, story, result: { recipe, notes, storyNote, source: 'model' | 'match', key, reason } }.
export const DESCRIBE_EXAMPLES = [
  'Frozen islands with fishing villages and a ghost story', 'A cozy farming valley with no monsters and long days',
  'Volcanic badlands full of ruins and buried treasure', 'A jungle of temples and wizard towers, with a mystery',
  'A tiny world with every kind of land close together', 'Endless empty plains: just me, the sky and some horses',
];
const helperOf = () => kk?.helper || null;
const helperState = () => helperOf()?.status?.() || { state: 'unavailable', reason: 'The game helper isn’t on this phone.' };
export function describeWorld(prefill = '') {
  const ui = kk?.online?.ui;
  if (!ui?.askText) { toast('Describing a world needs the app on a phone or computer', '#ffd08a'); return; }
  const go = (st) => {
    const ready = st.state === 'ready';
    ui.askText({
      title: 'Describe a world', value: prefill, maxLength: 400, examples: DESCRIBE_EXAMPLES,
      help: ready ? 'The land, the places, the people, the mood: say what you’d like. The helper on your phone writes it, offline, in a minute or two.'
        : `${st.reason || 'The helper isn’t ready.'} You’ll get the closest ready-made world for now.`,
      placeholder: 'A misty coast of lighthouses and fishing villages…', button: ready ? 'Write it' : 'Find it',
      toggles: [{ id: 'story', label: 'With a story', on: false }],
    }).then((a) => { if (a?.text) startMaking(a.text, !!a.toggles?.story || wantsStory(a.text)); }).catch(() => {});
  };
  const h = helperOf();
  if (h?.refresh) h.refresh().then(go, () => go(helperState())); else go(helperState());
}
const tailOf = (t) => String(t || '').replace(/\s+/g, ' ').slice(-120);
function startMaking(text, story) {
  const helper = helperOf(), st = helperState();
  if (!helper?.generate || st.state !== 'ready') { showMatch(text, story, st.reason || 'The helper isn’t ready.'); return; }
  const ctl = new AbortController();
  const mk = { text, story, ctl, pass: 1, of: story ? 2 : 1, phase: 'loading', progress: 0, tokens: 0, tail: '', t0: Date.now() };
  Object.assign(H, { page: 'making', focus: 0, mk });
  makeWorld(helper, { text, story, preset: H.preset, signal: ctl.signal, onStep: (p) => {
    if (H.mk !== mk) return;
    Object.assign(mk, { pass: p.pass, of: p.of, phase: p.phase, progress: p.progress ?? mk.progress, tokens: p.tokens ?? mk.tokens, tail: p.text != null ? tailOf(p.text) : mk.tail });
  } }).then((out) => {
    if (H.mk !== mk) return;
    Object.assign(H, { page: 'made', focus: 0, mk: { text, story, result: { ...out, source: 'model' } } });
  }).catch((e) => {
    if (H.mk !== mk) return;
    if (e?.name === 'AbortError') { leaveMaker(); toast('Stopped writing'); return; }
    console.warn('world maker: falling back to a ready-made world', e);
    showMatch(text, story, e?.name === 'HelperJSONError' ? 'The helper’s answer came out garbled.' : e?.name === 'HelperUnavailable' ? e.reason : `The helper stopped (${e?.message || e}).`, true);
  });
}
export function cancelMaking() { H.mk?.ctl?.abort(); }
// Without the model (or when it failed): the closest ready-made world, with plain wishes applied.
function showMatch(text, story, reason, retry = false) {
  const m = closestRecipe(text, { preset: H.preset });
  Object.assign(H, { page: 'made', focus: 0, mk: { text, story, result: { recipe: m.recipe, notes: m.notes, storyNote: '', source: 'match', key: m.key, reason, retry } } });
}
export function leaveMaker() { Object.assign(H, { page: 'create', focus: 0, mk: null }); }
// The made page's recipe into Create New World: picked (a built-in one as it is), or kept on this phone.
function takeMade() {
  const r = H.mk?.result;
  if (!r) return false;
  const back = H.back, preset = H.preset;
  homePage('create', { back, preset });
  if (r.source === 'match' && !r.notes.length) pickRecipe(r.key);
  else addRecipe(r.recipe);
  return true;
}
export function createMade() { if (takeMade()) create(); }
export function tweakMade() { if (takeMade()) openLand(); }
export function saveMade() {
  const r = H.mk?.result?.recipe, ui = kk?.online?.ui;
  if (!r) return;
  if (!ui?.saveFile) { toast('Saving a recipe needs the app on a phone or computer', '#ffd08a'); return; }
  const f = recipeFile(r);
  ui.saveFile({ title: `Save the recipe of ${r.name}`, help: 'Load it in Create New World (Load recipe…) to make this world on any phone, or share it.', name: f.name, text: f.text, type: 'application/json' })
    .then((how) => { if (how) toast('Recipe saved'); }).catch(() => {});
}
export function serverMade() {
  const r = H.mk?.result?.recipe;
  if (!r || !kk?.online) return;
  createServer({ seed: recipeSeed(r) ?? Math.floor(Math.random() * 2 ** 31), mode: r.rules.mode === 'creative' ? 'creative' : 'survival', recipe: r }, r.world.name || r.name);
  homePage('multi');
}
export function retryMade() {
  const mk = H.mk;
  if (!mk) return;
  if (mk.result?.source === 'match' && helperState().state !== 'ready') describeWorld(mk.text);
  else startMaking(mk.text, mk.story);
}
// The ready-made worlds to pick from without the model (◀▶ on the made page).
export function nextMatch(d) {
  const r = H.mk?.result;
  if (!r) return;
  const i = Math.max(0, THEMED.indexOf(r.key));
  const key = THEMED[(i + d + THEMED.length * 2) % THEMED.length];
  Object.assign(r, { key, recipe: builtinRecipe(key, H.preset), notes: [] });
}
