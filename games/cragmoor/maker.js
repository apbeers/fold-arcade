// Cragmoor: the world maker. A player describes a world in their own words ("a frozen archipelago of fishing
// villages with a ghost story"), and the helper's language model on the phone (k.helper, kit/helper.js:
// Qwen2.5 1.5B, offline once downloaded) writes a world recipe for it (recipe.js), in two passes because the
// model reads and writes at most 4,096 tokens at once:
//
//   1. the world: land, places, creatures, rules, theme, name and intro, held to worldSchema() (the recipe's
//      compact schema without the story) while it's written, with the parts listed in the prompt: only the
//      sections the description is about (maker/route.js), so the prompt fits however many sections there are;
//   2. a story, if the player asked for one: held to storySchema(), a simpler shape a small model writes well
//      (places by kinds the game has, 2-3 people, 4-10 steps of the kinds that work as data, a choice with an
//      ending for each option), turned into the stories/ format by draftToStory().
//
// Then repairRecipe() makes whatever came out into a recipe that works, and its notes say what it changed.
// Without the model (no WebGPU, not downloaded yet, a phone whose GPU can't hold it) closestRecipe() picks the
// built-in recipe nearest the description by its words, and tweaks it where the words are plain ("no monsters").
// The menus are title.js's (the Describe… pages); this file is pure (loads in Node, for bots/cragmoor-maker.mjs).

import { repairRecipe } from './recipe.js';
import { isObj, WORLD_TOKENS, STORY_TOKENS, storySchema, worldPrompt, storyMessages } from './maker/prompts.js';
import { wantsStory, makeRecipe } from './maker/draft.js';
export { CONTEXT, PROMPT_BUDGET, WORLD_TOKENS, STORY_TOKENS, orderLike, worldSchema, STORY_KINDS, BRING_ITEMS, STORY_STEP_TYPES, storySchema, worldCatalog, worldSystem, WORLD_SYSTEM, WORLD_EXAMPLE, WORLD_EXAMPLE2, worldPrompt, worldMessages, STORY_SYSTEM, storyCatalog, STORY_EXAMPLE, storyMessages, promptTokens } from './maker/prompts.js';
export { wantsStory, draftToStory, makeRecipe } from './maker/draft.js';
export { closestRecipe, THEMED } from './maker/closest.js';
export { summarize, storySteps, giantsLine, bigWishes } from './maker/summary.js';
export { recipeBrief, revisePrompt, reviseMessages, reviseWorld, tweakRecipe } from './maker/revise.js';
export { ROUTE_BUDGET, makerParts, routeParts, pickParts } from './maker/route.js';

// ---------------------------------------------------------------- the whole thing, with the model
// Writes a world from a description with helper (k.helper): pass 1, then pass 2 if story. onStep({ pass,
// of, phase, progress, tokens, text }) follows along; preset: the one New World has picked (recipes/presets/). Resolves to { recipe, notes, storyNote }; rejects
// like helper.generate (AbortError, HelperUnavailable, HelperJSONError: pass 1's answer unreadable).
export async function makeWorld(helper, { text, story = wantsStory(text), preset = null, signal = null, onStep = null } = {}) {
  const of = story ? 2 : 1;
  const { messages, schema } = worldPrompt(text);      // only the sections the words are about (maker/route.js)
  const world = await helper.generate({
    messages, schema, maxTokens: WORLD_TOKENS, temperature: 0.8, signal,
    onProgress: (p) => onStep?.({ pass: 1, of, ...p }),
  });
  let draft = null, storyNote = '';
  if (story) {
    try {
      draft = await helper.generate({
        messages: storyMessages(text, repairRecipe({ ...(isObj(world) ? world : {}), story: 'none' }).recipe), schema: storySchema(), maxTokens: STORY_TOKENS, temperature: 0.8, signal,
        onProgress: (p) => onStep?.({ pass: 2, of, ...p }),
      });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      storyNote = e?.name === 'HelperJSONError' ? 'The story came out garbled, so this world has none: Try again for another.' : `The story couldn’t be written (${e?.message || e}), so this world has none.`;
    }
  }
  const out = makeRecipe(world, draft, { preset });  // on the preset picked: only what was asked for is added
  if (story && draft && typeof out.recipe.story !== 'object') storyNote = 'The story had nothing the game could use, so this world has none: Try again for another.';
  return { ...out, storyNote };
}
