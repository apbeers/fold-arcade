// Cragmoor's world maker (games/cragmoor/maker.js), in plain Node: the prompts fit the helper model's 4,096
// tokens with room to write; the schemas the model is held to (the world without a story; a story of
// data-only steps, places by kinds the game has, a choice); the worked examples follow their own schemas and
// need no fixing; a story draft (good, and broken) becomes a story the game can run; a world written by a
// stand-in for the model (good, garbled, cut off, cancelled, a story that fails) becomes a recipe; the closest
// ready-made world by the words of a description; the summary; and a written story played to its ending.
// The real model isn't run here (no GPU): browser/cragmoor-maker.cjs drives the pages with a fake engine.
//
//   node tools/tests/bots/cragmoor-maker.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { fakeDb } from '../lib/twocopies.mjs';
import { parseLooseJSON } from '../../../kit/helper.js';
import { DATA_STEPS } from '../../../games/cragmoor/stories/steps.js';
import { repairRecipe, roughTokens, ITEM_KEYS, STORY_PLACE_KINDS, BUILTIN_RECIPES, builtinRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import {
  worldSchema, storySchema, worldMessages, storyMessages, promptTokens, draftToStory, makeRecipe, makeWorld, closestRecipe, summarize,
  wantsStory, orderLike, tweakRecipe, WORLD_EXAMPLE, WORLD_EXAMPLE2, STORY_EXAMPLE, STORY_KINDS, STORY_STEP_TYPES, BRING_ITEMS, PROMPT_BUDGET, CONTEXT, WORLD_TOKENS, STORY_TOKENS, storySteps,
  worldPrompt, revisePrompt, reviseWorld, makerParts, ROUTE_BUDGET,
} from '../../../games/cragmoor/maker.js';
import { patchPrompt } from '../../../games/cragmoor/maker/patch.js';
import { I } from '../../../games/cragmoor/defs.js';

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const copy = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// A small JSON Schema checker: the keywords these schemas use (what the model's constrained output is held to).
function valid(schema, v, path = '$', errs = []) {
  if (schema.anyOf) { if (!schema.anyOf.some((s) => !valid(s, v, path, []).length)) errs.push(`${path}: matches none of anyOf`); return errs; }
  if ('const' in schema && !same(schema.const, v)) errs.push(`${path}: not ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((e) => same(e, v))) errs.push(`${path}: ${JSON.stringify(v)} not in enum`);
  const t = schema.type, typeOf = Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v;
  if (t && !(t === typeOf || (t === 'number' && typeOf === 'integer'))) { errs.push(`${path}: ${typeOf}, not ${t}`); return errs; }
  if (typeof v === 'number') {
    if (schema.minimum != null && v < schema.minimum) errs.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum != null && v > schema.maximum) errs.push(`${path}: above ${schema.maximum}`);
  }
  if (typeof v === 'string') {
    if (schema.maxLength != null && v.length > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(`${path}: doesn't match ${schema.pattern}`);
  }
  if (Array.isArray(v)) {
    if (schema.minItems != null && v.length < schema.minItems) errs.push(`${path}: fewer than ${schema.minItems}`);
    if (schema.maxItems != null && v.length > schema.maxItems) errs.push(`${path}: more than ${schema.maxItems}`);
    v.forEach((x, i) => { const s = schema.prefixItems?.[i] ?? schema.items; if (s) valid(s, x, `${path}[${i}]`, errs); });
  }
  if (typeOf === 'object') {
    for (const r of schema.required || []) if (!(r in v)) errs.push(`${path}.${r}: missing`);
    for (const [k, x] of Object.entries(v)) {
      const s = schema.properties?.[k] ?? schema.additionalProperties;
      if (s === false || (s === undefined && schema.properties)) errs.push(`${path}.${k}: not allowed`);
      else if (s && typeof s === 'object') valid(s, x, `${path}.${k}`, errs);
    }
  }
  return errs;
}

// ---------------------------------------------------------------- the prompts fit
{
  const long = 'A vast frozen archipelago of fishing villages and lighthouses, with ice caves, geysers, a shipwreck or two, foxes and goats, long dark nights, wooden houses of pine with dark roofs, and a ghost story about a keeper who never came home from the sea, where you must find out what happened. '.slice(0, 400);
  const w = promptTokens(worldMessages(long));
  const worst = [...BUILTIN_RECIPES.map((b) => b.recipe), makeRecipe(WORLD_EXAMPLE.recipe).recipe].map((r) => promptTokens(storyMessages(long, r)));
  const s = Math.max(...worst);
  check(`pass 1's prompt (the world) is under ${PROMPT_BUDGET} tokens, with room to write`, w < PROMPT_BUDGET && w + WORLD_TOKENS < CONTEXT - 300, `${w} + ${WORLD_TOKENS} of ${CONTEXT}`);
  check(`pass 2's prompt (the story) is under ${PROMPT_BUDGET} tokens for any world, with room to write`, s < PROMPT_BUDGET && s + STORY_TOKENS < CONTEXT - 300, `${s} + ${STORY_TOKENS} of ${CONTEXT}`);
  // (rough tokens are four letters each; the model's own count runs higher on JSON: keep a margin)
  check('…with a margin for the model counting JSON as more tokens (×1.3)', w * 1.3 + WORLD_TOKENS < CONTEXT && s * 1.3 + STORY_TOKENS < CONTEXT, `${Math.round(w * 1.3)} / ${Math.round(s * 1.3)}`);
  const msgs = worldMessages('a world');
  check('pass 1 is the rules and parts, two worked examples, then the wish', msgs.length === 6 && msgs[0].role === 'system' && msgs.at(-1).content.includes('a world') && msgs.filter((m) => m.role === 'assistant').length === 2);
  check('…and every land, place, wonder and creature is named in it', ['glacier', 'icespikes', 'lighthouse', 'temple', 'skyisle', 'geyser', 'stack', 'shambler', 'goat', 'village:fishing'].every((k) => msgs[0].content.includes(k)));
  const sm = storyMessages('a ghost story', makeRecipe(WORLD_EXAMPLE.recipe).recipe);
  check('pass 2 tells the model about the world it\'s writing for', /Rustwater Reach/.test(sm.at(-1).content) && /Badlands|Desert/.test(sm.at(-1).content) && /No monsters/.test(sm.at(-1).content), sm.at(-1).content);
}

// ---------------------------------------------------------------- prompts carry only the sections asked about
// (maker/route.js): the required ones always, the rest by the request's words, so they fit however many
// sections the recipe grows
{
  const core = makerParts().filter((p) => p.core).map((p) => p.key);
  const plain = worldPrompt('a quiet meadow world');
  check('a plain wish: the required sections only (the rest keep their defaults)', same(plain.keys, core) && same(Object.keys(plain.schema.properties), ['name', 'about', ...core.filter((k) => k in plain.schema.properties)]) && !/^weather:/m.test(plain.messages[0].content), plain.keys.join(' '));
  const asks = { 'a windy coast where it is always winter': ['weather', 'seasons'], 'dwarves': ['realms'], 'a Roman city': ['settlements'], 'colossal statues': ['giants'], 'chatty villagers who gossip': ['talk'], 'towns with festivals and bandits': ['towns'] };
  const missed = Object.entries(asks).filter(([w, ks]) => !ks.every((k) => worldPrompt(w).keys.includes(k)));
  check('…a wish that speaks of a section brings it in, with its schema and its rules', !missed.length && !!worldPrompt('dwarves').schema.properties.realms && /realms count 2-3/.test(worldPrompt('dwarves').messages[0].content), missed.map(([w]) => w).join(' | '));
  const ex = worldPrompt('a world').messages[2].content;
  check('…and the worked examples show only the sections in the prompt', !/"weather"|"settlements"/.test(ex) && /"land"/.test(ex));
  // 30 more sections, made up: every mode's prompt still fits, and a request names the ones it's about
  const name = (i) => `extra${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`;
  const fake = Array.from({ length: 30 }, (_, i) => ({
    key: name(i), core: false, existing: 'live', at: 999 + i, hints: [`${name(i)} only when asked for.`],
    lines: [`${name(i)}: ${Array.from({ length: 8 }, (_, j) => `setting${j} 0-3 (what part ${j} of extra feature number ${i} does)`).join(', ')}`],
    words: new Set([name(i), 'magic', 'setting']),
    schema: { type: 'object', additionalProperties: false, properties: Object.fromEntries(Array.from({ length: 8 }, (_, j) => [`setting${j}`, { type: 'number', minimum: 0, maximum: 3 }])) },
  })).map((p) => ({ ...p, patch: p.schema }));
  const parts = [...makerParts(), ...fake];
  const all = `${parts.map((p) => p.key).join(' ')} magic everywhere: ${'more magic, '.repeat(40)}`;
  const W = { gen: 4 }, r = builtinRecipe('frozen');
  const sizes = {
    make: promptTokens(worldPrompt(all, { parts }).messages), revise: promptTokens(revisePrompt(r, all, { parts }).messages),
    change: promptTokens(patchPrompt(W, r, all, { parts }).messages), changeNone: promptTokens(patchPrompt(W, r, 'x'.repeat(400), { parts }).messages),
  };
  check(`with 30 more sections, every mode's prompt asking for all of them stays under ${ROUTE_BUDGET} (${PROMPT_BUDGET} with headroom)`, Object.values(sizes).every((n) => n < ROUTE_BUDGET && n * 1.3 + WORLD_TOKENS < CONTEXT), JSON.stringify(sizes));
  const k7 = name(7), one = worldPrompt(`a world with ${k7} in it`, { parts }), oneR = revisePrompt(r, `more ${k7}`, { parts }), oneC = patchPrompt(W, r, `more ${k7}`, { parts });
  check('…a request naming one of them gets it (and no other made-up one) in every mode', [one, oneR, oneC].every((x) => x.keys.includes(k7) && x.keys.filter((k) => k.startsWith('extra')).length === 1 && !!x.schema.properties[k7]) && one.messages[0].content.includes(`${k7} only when asked for.`), `${one.keys} / ${oneR.keys} / ${oneC.keys}`);
  check('…and Make a world and Change world still always carry the required sections', core.every((k) => worldPrompt(all, { parts }).keys.includes(k) && revisePrompt(r, all, { parts }).keys.includes(k)));
  // Change world: a section the change isn't about stays as it was
  const changed = await reviseWorld({ async generate(o) { return { ...onlyOf(o.schema, builtinRecipe('volcanic')), name: r.name }; } }, r, 'more lava');
  check('changing a written world keeps the sections the change isn\'t about', same(changed.recipe.weather, r.weather) && same(changed.recipe.seasons, r.seasons) && changed.recipe.land.volcanic === builtinRecipe('volcanic').land.volcanic, JSON.stringify(changed.recipe.weather));
}
function onlyOf(schema, r) { return Object.fromEntries(Object.entries(r).filter(([k]) => k in schema.properties)); }

// ---------------------------------------------------------------- the schemas
{
  const ws = worldSchema();
  check('pass 1\'s schema has no story (that is pass 2) and no seed', !ws.properties.story && !ws.properties.world.properties.seed && !JSON.stringify(ws).includes('$ref'));
  check('…and needs the parts that make a world: its name, intro, lands, places, life, rules and air', ['name', 'about', 'world', 'land', 'places', 'creatures', 'rules', 'theme'].every((k) => ws.required.includes(k)) && ws.properties.world.required.includes('intro') && Object.keys(ws.properties)[0] === 'name');
  check('…and one-a-region places and villages can only be thinned out', ws.properties.places.properties.kinds.properties.castle.maximum === 1 && ws.properties.places.properties.kinds.properties['village:snowy'].maximum === 1 && ws.properties.places.properties.kinds.properties.lighthouse.maximum === 2);
  const ss = storySchema(), branches = ss.properties.steps.items.anyOf;
  const types = branches.map((b) => b.properties.type.const);
  check('the story schema only allows data-only steps', types.length >= 4 && types.every((t) => DATA_STEPS.includes(t)) && !types.includes('win') && !types.includes('todo') && same(types, STORY_STEP_TYPES), types.join(' '));
  check('…each with its own fields required, and 4 to 10 of them', branches.every((b) => b.required.includes('type') && b.required.includes('journal') && b.required.length >= 4) && ss.properties.steps.minItems === 4 && ss.properties.steps.maxItems === 10);
  check('…places only of kinds the game has (no Emberhold), and the cottage as home', STORY_KINDS.every((k) => k === 'home' || STORY_PLACE_KINDS.includes(k)) && !STORY_KINDS.includes('emberhold') && same(ss.properties.places.items.properties.kind.enum, STORY_KINDS));
  check('…things to bring the game has', BRING_ITEMS.length > 20 && BRING_ITEMS.every((k) => ITEM_KEYS.includes(k)));
  check('…and an optional choice with 2 or 3 options, each with an ending', !ss.required.includes('choice') && ss.properties.choice.properties.options.minItems === 2 && ss.properties.choice.properties.options.items.required.includes('ending'));
  for (const [name, ex] of [['the first', WORLD_EXAMPLE], ['the second', WORLD_EXAMPLE2]]) {
    const e = valid(ws, orderLike(ws, ex.recipe));
    const r = repairRecipe(ex.recipe);
    check(`${name} worked world example follows pass 1's schema and needs no fixing`, !e.length && !r.notes.length, [...e, ...r.notes].slice(0, 3).join('; '));
  }
  check('…and they differ (so the model doesn\'t copy one shape)', WORLD_EXAMPLE.recipe.rules.mode !== WORLD_EXAMPLE2.recipe.rules.mode && WORLD_EXAMPLE.recipe.creatures.hostile !== WORLD_EXAMPLE2.recipe.creatures.hostile);
  const se = valid(ss, STORY_EXAMPLE.story);
  check('the worked story example follows the story schema', !se.length, se.slice(0, 3).join('; '));
}

// ---------------------------------------------------------------- a story draft becomes a story
{
  const r = makeRecipe(WORLD_EXAMPLE.recipe, STORY_EXAMPLE.story);
  const st = r.recipe.story, steps = st.chapters.flatMap((c) => c.steps);
  check('the example story becomes a story the game runs, with nothing to fix', typeof st === 'object' && !r.notes.length && steps.length === 6 && st.endings.length === 2, r.notes.join(' | '));
  check('…its letter starts it, its note is given the step before it\'s read', st.start.letter === 'letter' && steps.find((s) => s.type === 'read') && steps[steps.findIndex((s) => s.type === 'read') - 1].give?.some(([k]) => k.startsWith('book:')));
  check('…the first step gives the journal and the map, and inks the places', same(steps[0].give.slice(0, 2), [['journal', 1], ['chronmap', 1]]) && steps[0].ink.includes('ring'));
  check('…and the choice is a choose step, an ending for each option', steps.at(-1).type === 'choose' && Object.keys(steps.at(-1).options).length === 2 && st.endings.every((e, i) => e.requires.choice === `o${i + 1}`));
  // a draft as a small model might really write it: wrong ids, a step type it made up, odd counts
  const bad = copy(STORY_EXAMPLE.story);
  bad.people[1].place = 'the old stones';
  bad.steps[0].who = 'Tamsin';
  bad.steps[1].place = 'ringstones';
  bad.steps.splice(2, 0, { type: 'fly', journal: 'I should fly.' }, { type: 'bring', who: 'nobody', item: 'iron', count: 900, journal: 'x', learned: 'y' });
  bad.choice.options = [bad.choice.options[0]];
  bad.places.push({ id: 'moon', kind: 'moonbase' });
  const rb = makeRecipe(WORLD_EXAMPLE.recipe, bad), sb = rb.recipe.story, bsteps = typeof sb === 'object' ? sb.chapters.flatMap((c) => c.steps) : [];
  check('a broken draft is mended: names and places matched loosely, a made-up step left out', typeof sb === 'object' && bsteps[0].who === 'tamsin' && bsteps[1].place === 'ring' && !bsteps.some((s) => s.type === 'fly') && sb.characters.oswin.at === 'ring', JSON.stringify(bsteps.slice(0, 2)));
  check('…a count brought into range, a choice with one option left out, a place of a kind the game hasn\'t is a village', bsteps.some((s) => s.type === 'bring' && s.items[0][1] <= 16) && !bsteps.some((s) => s.type === 'choose') && sb.places.moon?.kinds?.[0]?.startsWith('village'), JSON.stringify(sb.places?.moon));
  check('…and what was fixed is said', rb.notes.some((n) => /moonbase/.test(n)), rb.notes.join(' | '));
  check('a draft with no steps the game can run is no story', makeRecipe({}, { title: 'Empty', steps: [{ type: 'dance' }] }).recipe.story === 'none' && makeRecipe({}, null).recipe.story === 'none');
  check('a book read first goes in the bag when there\'s no letter', draftToStory({ places: [], people: [{ id: 'a', name: 'A' }], steps: [{ type: 'read', title: 'Map', text: 'Go north.' }, { type: 'talk', who: 'a' }] }).start.letter === 'book1');
}

// ---------------------------------------------------------------- answers read forgivingly (kit/helper.js)
{
  const full = JSON.stringify(orderLike(worldSchema(), WORLD_EXAMPLE.recipe));
  check('an answer in a code fence with words around it is read', same(parseLooseJSON(`Here you go!\n\`\`\`json\n${full}\n\`\`\`\nEnjoy.`), JSON.parse(full)));
  const cut = parseLooseJSON(full.slice(0, Math.floor(full.length * 0.7)));
  check('an answer cut off part way is read up to where it stopped', cut && cut.name === 'Rustwater Reach' && cut.world?.intro && repairRecipe(cut).recipe.name === 'Rustwater Reach');
  check('trailing commas are forgiven, and nothing at all is undefined', same(parseLooseJSON('{"a":[1,2,],}'), { a: [1, 2] }) && parseLooseJSON('no json here') === undefined);
}

// ---------------------------------------------------------------- makeWorld with a stand-in for the model
{
  // a helper that answers each pass from a list (as k.helper.generate does: parsed JSON, or the errors)
  const fake = (answers) => {
    const calls = [];
    return { calls, async generate(o) { calls.push(o); const a = answers.shift(); o.onProgress?.({ phase: 'writing', tokens: 3, text: '{"na' }); if (o.signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); if (a instanceof Error) throw a; return typeof a === 'string' ? parseLooseJSON(a) : a; } };
  };
  const steps = [];
  const h1 = fake([copy(WORLD_EXAMPLE.recipe), copy(STORY_EXAMPLE.story)]);
  const out = await makeWorld(h1, { text: 'red canyons with a mystery', onStep: (s) => steps.push(s) });
  check('makeWorld: two passes for a description that asks for a story, held to their schemas', h1.calls.length === 2 && h1.calls[0].schema === undefined ? false : h1.calls.length === 2 && !!h1.calls[0].schema.properties.land && !!h1.calls[1].schema.properties.steps && h1.calls[0].maxTokens === WORLD_TOKENS);
  check('…the result is a world with its story', out.recipe.name === 'Rustwater Reach' && typeof out.recipe.story === 'object' && storySteps(out.recipe) === 6 && !out.storyNote);
  check('…and its progress says which pass', steps.some((s) => s.pass === 1 && s.of === 2) && steps.some((s) => s.pass === 2));
  const h2 = fake([copy(WORLD_EXAMPLE.recipe)]);
  const out2 = await makeWorld(h2, { text: 'red canyons and dunes' });
  check('one pass when no story is asked for: free play', h2.calls.length === 1 && out2.recipe.story === 'none');
  check('the words that ask for a story', wantsStory('a ghost story') && wantsStory('with a quest') && wantsStory('a mystery on the coast') && !wantsStory('snowy islands'));
  const h3 = fake([copy(WORLD_EXAMPLE.recipe), Object.assign(new Error('bad'), { name: 'HelperJSONError', text: '{{' })]);
  const out3 = await makeWorld(h3, { text: 'canyons', story: true });
  check('a story that comes out garbled: the world without one, and a note saying so', out3.recipe.name === 'Rustwater Reach' && out3.recipe.story === 'none' && /garbled/.test(out3.storyNote));
  let err = null;
  await makeWorld(fake([Object.assign(new Error('bad'), { name: 'HelperJSONError', text: 'zzz' })]), { text: 'x' }).catch((e) => { err = e; });
  check('a world that comes out garbled is an error the menu can explain', err?.name === 'HelperJSONError');
  // the model writing junk that's still JSON: repaired into a working world, the fixes said
  const out4 = await makeWorld(fake([{ name: 'Odd', trees: 'lots', land: { biomes: { Jungle: 9, moon: 2 } }, rules: { mode: 'flying' }, theme: { fog: 'green' } }]), { text: 'x' });
  check('a world with things the game doesn\'t have is fixed to fit, the fixes said', out4.recipe.land.trees > 1 && out4.recipe.land.biomes.jungle === 3 && out4.notes.length >= 3, out4.notes.join(' | '));
  const ctl = new AbortController(); ctl.abort();
  let stop = null;
  await makeWorld(fake([copy(WORLD_EXAMPLE.recipe)]), { text: 'x', signal: ctl.signal }).catch((e) => { stop = e; });
  check('Cancel stops it', stop?.name === 'AbortError');
}

// ---------------------------------------------------------------- without the model: the closest ready-made world
{
  const cases = [['a frozen archipelago of ice and snow', 'frozen'], ['lava, ash and volcanoes everywhere', 'volcanic'], ['a cozy farming village', 'cozy'], ['a foggy coast of lighthouses and a mystery', 'lantern'],
    ['tall mountain peaks and valleys', 'mountains'], ['tropical islands and beaches', 'islands'], ['nothing at all, an empty land', 'empty'], ['busy towns and lots of villages', 'bustling'], ['xyzzy plugh', 'default']];
  const got = cases.map(([t, k]) => [t, k, closestRecipe(t).key]);
  check('the closest ready-made world by the words of a description', got.every(([, k, g]) => k === g), got.filter(([, k, g]) => k !== g).map(([t, k, g]) => `${t}: ${g} not ${k}`).join(' | '));
  const m = closestRecipe('snowy islands with no monsters, creative');
  check('…with plain wishes applied: no monsters, creative', m.key === 'frozen' && m.recipe.creatures.hostile === false && m.recipe.rules.mode === 'creative' && m.notes.length === 2, m.notes.join(' | '));
  // the deep realms (land 5): a wish for folk under ground finds them, and the parts list has them
  const dw = closestRecipe('a dwarven world where everyone lives underground');
  check('"a dwarven world where everyone lives underground": the deep realms world', dw.key === 'deep' && dw.recipe.realms.count >= 2 && Object.keys(dw.recipe.realms.kinds).length >= 3, `${dw.key} ${JSON.stringify(dw.recipe.realms)}`);
  const ug = closestRecipe('snowy islands with towns underground');
  check('…and "underground" on another world adds deep realms to it, said', ug.key === 'frozen' && ug.recipe.realms.count >= 2 && ug.notes.some((n) => /deep realms/i.test(n)), `${ug.key} ${ug.notes.join(' | ')}`);
  const wm = worldMessages('dwarves')[0].content;
  check('pass 1 lists the realms and their kinds', /realms \(/.test(wm) && ['miners', 'mushroom', 'crystal', 'forge', 'ruined'].every((k) => wm.includes(k)) && worldSchema().properties.realms?.properties?.kinds);
  const tw = tweakRecipe(DEFAULT_RECIPE, 'more dwarves and bigger caverns'), tw0 = tweakRecipe(DEFAULT_RECIPE, 'no realms');
  check('changing a written world in plain words: "more dwarves and bigger caverns", "no realms"', tw.recipe.realms.count >= 2 && tw.recipe.realms.size > DEFAULT_RECIPE.realms.size && tw0.recipe.realms.count === 0, `${JSON.stringify(tw.recipe.realms)} ${tw0.recipe.realms.count}`);
  const out5 = repairRecipe({ realms: { count: 9, kinds: ['dwarven', 'gems', 'ruins'], folk: 'vikings' } });
  check('…and a realms part the model writes loosely is fixed to fit', out5.recipe.realms.count === 3 && out5.recipe.realms.kinds.forge === 1 && out5.recipe.realms.kinds.crystal === 1 && out5.recipe.realms.kinds.ruined === 1 && out5.recipe.realms.folk === 'norse', JSON.stringify(out5.recipe.realms));
  const s = summarize(builtinRecipe('frozen'));
  check('a recipe in a few plain lines: land, places, life, story', /Ice Spikes|Snowy/.test(s.land) && /lighthouses|ice caves/.test(s.places) && /survival/.test(s.life) && s.story === 'The Moor Chronicle', JSON.stringify(s));
  check('…every built-in recipe sums up without gaps', BUILTIN_RECIPES.every(({ recipe }) => Object.values(summarize(recipe)).every((v) => typeof v === 'string' && v.length > 3 && !/undefined|NaN|\[object/.test(v))));
}

// ---------------------------------------------------------------- a written story, played to its ending
{
  const g = await loadGame('cragmoor');
  const d = g.debug;
  g.k.db = fakeDb();
  const tick = () => sleep(0);
  const play = async (secs) => { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 6 === 0) await tick(); } };
  d.reset(g.k, 4242, 3);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  const { recipe } = makeRecipe(WORLD_EXAMPLE.recipe, STORY_EXAMPLE.story);
  d.createFromRecipe(recipe, { seed: 4242 });
  for (let i = 0; i < 600 && !(d.S.phase === 'play' && d.world?.ready && !d.S.player.frozen); i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); }
  const S = () => d.S, P = () => d.S.player, st = () => d.ST, story = d.story;
  check('a world made from a written world and story opens, telling it', S().phase === 'play' && st().id === 'custom' && S().recipe.name === 'Rustwater Reach');
  S().reader = null;
  await play(1.1);
  const go = (x, z, y) => Object.assign(P(), { x: x + 0.5, z: z + 0.5, y: y ?? 120, vx: 0, vy: 0, vz: 0, fallPeak: null });
  const placeOf = (id) => st().places[id] || story.placeOf(id);
  const charOf = (cid) => S().mobs.find((m) => m.prof === 'story' && m.house === cid);
  async function meet(cid) {
    const p = placeOf(recipe.story.characters[cid].at);
    if (!p) return null;
    go(p.x + 3, p.z + 3, p.y + 3);
    for (let i = 0; i < 20 && !charOf(cid); i++) await play(0.5);
    return charOf(cid);
  }
  const all = recipe.story.chapters.flatMap((c) => c.steps), done1 = [];
  const cur = () => st().step || all[0].id;      // (null: the first step)
  for (let n = 0; n < 12 && !st().done; n++) {
    const s = all.find((x) => x.id === cur());
    if (!s) break;
    S().reader = null;
    if (s.type === 'talk') { const c = await meet(s.who); if (c) story.talkStory(c, g.k); }
    else if (s.type === 'visit') { const p = placeOf(s.place); go(p.x, p.z, p.y + 1); story.resetTimers(); story.tickStory(1); }
    else if (s.type === 'bring') { for (const [k, c] of s.items) d.give(I[k], c); const c = await meet(s.who); if (c) story.talkStory(c, g.k); }
    else if (s.type === 'read') { const b = [...d.BOOKS.values()].find((x) => x.id === s.book && x.story === 'custom'); story.readBook(b?.n); }
    else if (s.type === 'choose') {
      const c = await meet(Object.values(s.options)[0].who);
      if (c) story.talkStory(c, g.k);
      const opt = S().reader?.options?.find((o) => /Bring the bell/.test(o.label));
      opt?.go(); if (S().reader?.mode === 'confirm') S().reader.go();
    }
    if (st().done || (st().step && st().step !== s.id)) done1.push(s.type);
    else break;
  }
  check('every step of the written story can be done: talk, visit, read, bring and the choice', same(done1, ['talk', 'visit', 'talk', 'read', 'bring', 'choose']), done1.join(' '));
  check('…and it ends with the ending for the choice made', (st().done === true || !st().step) && st().flags.choice === 'o2' && /rang over the green/.test(story.journalNow().lines.join(' ')), `${st().step} ${JSON.stringify(st().flags)} ${story.journalNow().lines.join(' ').slice(0, 80)}`);
}

done();
