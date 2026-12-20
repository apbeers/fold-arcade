// Cragmoor: making a world by talking, in the kit's helper chat (k.chat, kit/chat.js). A "Make a world" tab
// next to Ask while the title's menus are up (not while playing). The player describes a world; one quick
// question if the wish is very short; the helper's model writes it (maker.js makeWorld, the same as
// Describe…); a card says what it will be (name, lands, places, towns and giants, life, weather, story), with
// Make world / Change something / Cancel. A change ("more snow, a bigger castle") goes to the model with the
// world as it is (reviseWorld), or without the model to tweakRecipe (plain words). Make world goes through
// title.js createFromRecipe, like Describe… does.
// Without the model (not downloaded, still downloading, a phone that can't run it): the closest ready-made
// world (closestRecipe), and changes by plain words, with the reason said once.

import { S, kk } from './state.js';
import { makeWorld, closestRecipe, summarize, wantsStory, reviseWorld, tweakRecipe, giantsLine, storySteps } from './maker.js';
import { createFromRecipe, DESCRIBE_EXAMPLES, chosenPreset } from './title.js';

const CHANGE_EXAMPLES = ['More snow and mountains', 'A colossal citadel', 'Bigger cities', 'No monsters', 'Call it Ashenmere'];
const BIG_EXAMPLES = ['A colossal citadel above a mega-city of knights', 'Giant statues and pyramids along a desert river', 'Pirate seas with huge ships and a great sea wall'];

const helperOf = () => kk?.helper || null;
const statusOf = () => helperOf()?.status?.() || { state: 'unavailable', reason: 'The game helper isn’t on this phone.' };
async function freshStatus() {
  try { await helperOf()?.refresh?.(); } catch { /* the status as it was */ }
  return statusOf();
}
// Why the model can't write it, in plain words.
function whyNot(st) {
  if (st.state === 'downloading') return `The helper is still downloading (${Math.floor((st.progress || 0) * 100)}%).`;
  if (st.state === 'checking') return 'The helper is still starting.';
  return st.reason || 'The helper isn’t on this phone.';
}
const isUnavailable = (e) => e?.name === 'HelperUnavailable';
const failWords = (e) => (e?.name === 'HelperJSONError' ? 'The helper’s answer came out garbled.' : isUnavailable(e) ? (e.reason || 'The helper can’t run on this phone right now.') : `The helper stopped (${e?.message || e}).`);

// The chat's conversation state (one: the kit keeps one conversation per tab).
const C = { stage: 'idle', text: '', recipe: null, notes: [], source: '', asked: false };

function progressLine(p) {
  const pass = p.of > 1 ? (p.pass === 1 ? 'the world' : 'its story') : 'your world';
  if (p.phase === 'loading') return `Starting the helper… ${Math.floor((p.progress || 0) * 100)}%`;
  return `Writing ${pass}… ${p.tokens || 0} words${p.of > 1 ? ` (part ${p.pass} of ${p.of})` : ''}`;
}

// The card: what the world will be.
function card(api, lead, notes = []) {
  const r = C.recipe, s = summarize(r);
  const st = r.settlements || {};
  const rows = [
    ['Lands', s.land],
    ['Places', s.places],
    ['Life', s.life],
    ['Story', s.story],
  ];
  const g = giantsLine(r);
  if (g || st.citySize > 2) rows.splice(2, 0, ['Big builds', [g, st.citySize > 2 && st.cities > 0 ? `${st.citySize >= 3.5 ? 'colossal' : 'huge'} cities` : ''].filter(Boolean).join('; ')]);
  api.say(lead, {
    title: r.world?.name || r.name, about: r.world?.intro || r.about, rows, notes,
    buttons: [
      { label: 'Make world', main: true, go: () => makeIt(api) },
      { label: 'Change something', go: () => askChange(api) },
      { label: 'Cancel', go: () => cancel(api) },
    ],
  });
  C.stage = 'ready';
  api.setPlaceholder('Say what to change, or press Make world');
}

function makeIt(api) {
  const r = C.recipe;
  if (!r) return;
  api.say(`Making ${r.world?.name || r.name}…`);
  C.stage = 'idle';
  api.close();
  // over the title: a world made from the recipe, as Describe… does it
  setTimeout(() => {
    try { createFromRecipe(r); } catch (e) { console.warn('chat world: create failed', e); }
  }, 0);
}
function askChange(api) {
  C.stage = 'change';
  api.say('What would you like to change? Say it in your own words.', { chips: CHANGE_EXAMPLES });
  api.setPlaceholder('More snow, a bigger castle…');
  api.focusInput();
}
function cancel(api) {
  Object.assign(C, { stage: 'idle', recipe: null, text: '', asked: false });
  api.say('Nothing was made. Describe another world whenever you like.', { chips: DESCRIBE_EXAMPLES.slice(0, 2) });
  api.setPlaceholder('Describe a world…');
}

// A new world from the words.
async function write(api, text) {
  C.text = text;
  const story = wantsStory(text);
  const st = await freshStatus();
  const helper = helperOf();
  if (!helper?.generate || st.state !== 'ready') return matched(api, text, `${whyNot(st)} Here’s the closest ready-made world, changed where your words were plain.`);
  const line = api.thinking('Starting the helper…');
  try {
    const out = await makeWorld(helper, { text, story, preset: chosenPreset(), signal: api.signal, onStep: (p) => line.text(progressLine(p)) });
    line.remove();
    Object.assign(C, { recipe: out.recipe, notes: out.notes, source: 'model' });
    const n = [...(out.storyNote ? [out.storyNote] : []), ...(out.notes.length ? [`${out.notes.length} thing${out.notes.length > 1 ? 's' : ''} fixed to fit the game.`] : [])];
    card(api, story && typeof out.recipe.story === 'object' ? `Here it is, with a story of ${storySteps(out.recipe)} steps.` : 'Here it is.', n);
  } catch (e) {
    line.remove();
    if (e?.name === 'AbortError') { api.say('Stopped. Say it again, or describe another.'); C.stage = 'idle'; return; }
    console.warn('chat world: falling back to a ready-made world', e);
    matched(api, text, `${failWords(e)} Here’s the closest ready-made world instead.`);
  }
}
function matched(api, text, why) {
  const m = closestRecipe(text, { preset: chosenPreset() });
  Object.assign(C, { recipe: m.recipe, notes: m.notes, source: 'match' });
  card(api, why, m.notes);
}

// A change to the world in hand.
async function change(api, text) {
  const st = await freshStatus();
  const helper = helperOf();
  if (helper?.generate && st.state === 'ready') {
    const line = api.thinking('Changing it…');
    try {
      const out = await reviseWorld(helper, C.recipe, text, { signal: api.signal, onStep: (p) => line.text(p.phase === 'loading' ? progressLine(p) : `Changing it… ${p.tokens || 0} words`) });
      line.remove();
      Object.assign(C, { recipe: out.recipe, source: 'model' });
      return card(api, 'Changed. Here’s how it is now.');
    } catch (e) {
      line.remove();
      if (e?.name === 'AbortError') { api.say('Stopped: the world is as it was.'); return card(api, 'Still this one:'); }
      console.warn('chat world: change by words instead', e);
      return byWords(api, text, `${failWords(e)} `);
    }
  }
  return byWords(api, text, '');
}
function byWords(api, text, why) {
  const t = tweakRecipe(C.recipe, text);
  if (!t.changed) {
    api.say(`${why}I couldn’t tell what to change from that without the helper. Try words like “more snow”, “no monsters”, “a colossal citadel”, “bigger cities” or “call it …”.`, { chips: CHANGE_EXAMPLES });
    C.stage = 'change';
    return;
  }
  C.recipe = t.recipe;
  card(api, `${why}Changed: ${t.notes.join(' ')}`);
}

export const WORLD_MODE = {
  id: 'world',
  label: 'Make a world',
  title: 'Make a world',
  placeholder: 'Describe a world…',
  when: () => S?.phase === 'title',
  intro(api) {
    Object.assign(C, { stage: 'idle', recipe: null, text: '', asked: false });
    const st = statusOf();
    const ready = st.state === 'ready';
    api.say(`Tell me about the world you’d like: the land, the places and people, the mood, how big things are. ${ready ? 'The helper on your phone writes it, offline, in a minute or two.' : `${whyNot(st)} Until it’s ready you’ll get the closest ready-made world, changed as you say.`} You’ll see it before it’s made.`,
      { chips: [...DESCRIBE_EXAMPLES.slice(0, 3), BIG_EXAMPLES[0]] });
    api.setPlaceholder('A misty coast of lighthouses and fishing villages…');
  },
  async reply(text, api) {
    if ((C.stage === 'ready' || C.stage === 'change') && C.recipe) return change(api, text);
    if (C.stage === 'ask') {
      C.stage = 'idle';
      const plain = /^(just make it|no|nothing|that'?s it|go|make it)\.?$/i.test(text.trim());
      return write(api, plain ? C.text : `${C.text}. ${text}`);
    }
    // a very short wish: one quick question (once), so the helper has more to go on
    if (!C.asked && text.trim().split(/\s+/).length < 4) {
      Object.assign(C, { stage: 'ask', text, asked: true });
      api.say('Anything else? Who lives there, how big things are, a story, the weather… or just make it.', { chips: ['Just make it', 'With a story', 'Huge castles and cities', 'No monsters'] });
      return;
    }
    return write(api, text);
  },
};

// Called from game.js init: the tab, while the title's menus are up.
export function registerWorldChat() {
  try { kk?.chat?.addMode?.(WORLD_MODE); } catch (e) { console.warn('chat world mode', e); }
}
// Create New World → Chat…: the chat on its world tab, maximized unless the player chose otherwise.
// False when there's no chat (then Describe… is the way).
export function openWorldChat() {
  if (!kk?.chat?.open) return false;
  kk.chat.menus = true;
  return kk.chat.open({ mode: 'world' }) !== false;
}
export const _chatWorld = C;     // for tests
