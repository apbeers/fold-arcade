// Cragmoor's world recipes (games/cragmoor/recipe.js, recipes/), in plain Node: the format (its JSON Schema
// made from the game's own parts, the catalog for a model's prompt), repairRecipe fixing anything thrown at
// it, the default recipe making exactly plain land 3, every built-in recipe making a world that plays, a
// story written only as data played from its first letter to its ending (with a choice), and a world's
// recipe kept through saving, loading, a guest joining and an online server. Worlds from before recipes
// are checked unchanged too (their ground is bots/cragmoor-biomes.mjs's).
//
//   node tools/tests/bots/cragmoor-recipes.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { flatSpot } from '../lib/cragmoor.mjs';
import { fakeNet, fakeDb, joinCopies, until as until2 } from '../lib/twocopies.mjs';
import { Session, Smooth } from '../../../kit/session.js';
import { createWorldHost } from '../../../server/world/host.mjs';
import { I, CHUNK } from '../../../games/cragmoor/defs.js';
import { generateChunk, setGen } from '../../../games/cragmoor/gen.js';
import { presetGen, cleanGen, DEFAULT_GEN, PRESETS, genExtras } from '../../../games/cragmoor/worldgen.js';
import { smallSite } from '../../../games/cragmoor/sites.js';
import { welcomeWf, realWf, LAND_WF } from '../../../games/cragmoor/together.js';
import { F } from '../../../games/cragmoor/formats.js';
import { STEP_TYPES } from '../../../games/cragmoor/story.js';
import { STEP_DOCS, DATA_STEPS } from '../../../games/cragmoor/stories/steps.js';
import {
  RECIPE_SCHEMA, DEFAULT_RECIPE, repairRecipe, recipeCatalog, compactSchema, roughTokens, recipeGen, recipeFromGen,
  BUILTIN_RECIPES, builtinRecipe, BIOMES, PLACE_KINDS, ITEM_KEYS, recipeFile, recipeSeed, SECTIONS,
} from '../../../games/cragmoor/recipe.js';
import { MOBS, SPAWNABLE } from '../../../games/cragmoor/mobs.js';
import BASE from '../../../games/cragmoor/recipes/base.js';
import { DEFAULTS as TALK_D } from '../../../games/cragmoor/talk/store.js';
import { DEFAULTS as TOWNS_D } from '../../../games/cragmoor/towns/store.js';
import { DEFAULTS as COMM_D } from '../../../games/cragmoor/community/store.js';
import { DEFAULT_SKIES } from '../../../games/cragmoor/weather/sky.js';
import { DEFAULT_SEASONS } from '../../../games/cragmoor/climate.js';
import { readFileSync } from 'node:fs';

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = (v) => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------- a small JSON Schema checker
// Just the keywords RECIPE_SCHEMA uses (what a model's constrained output would be held to).
function valid(schema, v, path = '$', errs = [], root = schema) {
  if (schema.$ref) schema = { ...schema, ...schema.$ref.slice(2).split('/').reduce((o, k) => o[k], root), $ref: undefined };
  const sub = (s, x, p, e = errs) => valid(s, x, p, e, root);
  if (schema.oneOf) {
    const ok = schema.oneOf.filter((s) => !sub(s, v, path, []).length);
    if (ok.length !== 1) errs.push(`${path}: matches ${ok.length} of oneOf`);
    return errs;
  }
  if ('const' in schema && !same(schema.const, v)) errs.push(`${path}: not ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((e) => same(e, v))) errs.push(`${path}: ${JSON.stringify(v)} not in enum`);
  const t = schema.type, types = Array.isArray(t) ? t : t ? [t] : [];
  const typeOf = Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v;
  if (types.length && !types.some((x) => x === typeOf || (x === 'number' && typeOf === 'integer'))) { errs.push(`${path}: ${typeOf}, not ${types.join('/')}`); return errs; }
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
    v.forEach((x, i) => {
      const s = schema.prefixItems?.[i] ?? (schema.prefixItems && schema.items === false ? null : schema.items);
      if (s === null) errs.push(`${path}[${i}]: too many`);
      else if (s && typeof s === 'object') sub(s, x, `${path}[${i}]`);
    });
  }
  if (typeOf === 'object') {
    for (const r of schema.required || []) if (!(r in v)) errs.push(`${path}.${r}: missing`);
    for (const [k, x] of Object.entries(v)) {
      const s = schema.properties?.[k] ?? schema.additionalProperties;
      if (s === false) errs.push(`${path}.${k}: not allowed`);
      else if (s && typeof s === 'object') sub(s, x, `${path}.${k}`);
    }
  }
  return errs;
}

// ---------------------------------------------------------------- the format
{
  const text = JSON.stringify(RECIPE_SCHEMA);
  // (named in an enum, or as the properties of an object of weights)
  const enumsWith = (keys) => { let found = false; JSON.stringify(RECIPE_SCHEMA, (k, v) => { if (Array.isArray(v) && keys.every((x) => v.includes(x))) found = true; if (k === 'properties' && keys.every((x) => x in v)) found = true; return v; }); return found; };
  check('the schema is made from the game’s own parts: every kind of land, place, creature and item', enumsWith(BIOMES.map((b) => b.key)) && enumsWith(PLACE_KINDS) && enumsWith(ITEM_KEYS) && enumsWith(SPAWNABLE),
    `${BIOMES.length} lands, ${PLACE_KINDS.length} places, ${ITEM_KEYS.length} items`);
  check('…and every step type a story may use', enumsWith(DATA_STEPS) && DATA_STEPS.every((t) => STEP_DOCS[t]?.data) && Object.keys(STEP_TYPES).every((t) => STEP_DOCS[t]));
  check('the default recipe is valid by its own schema', !valid(RECIPE_SCHEMA, copy(DEFAULT_RECIPE)).length, valid(RECIPE_SCHEMA, copy(DEFAULT_RECIPE)).slice(0, 3).join('; '));
  check('an empty recipe is the default, with nothing to fix', same(repairRecipe({}).recipe, DEFAULT_RECIPE) && !repairRecipe({}).notes.length && same(repairRecipe('{}').recipe, DEFAULT_RECIPE));
  const bad = BUILTIN_RECIPES.filter(({ recipe }) => valid(RECIPE_SCHEMA, recipe).length || repairRecipe(recipe).notes.length || !same(repairRecipe(recipe).recipe, recipe));
  check(`all ${BUILTIN_RECIPES.length} built-in recipes are valid and need no fixing`, BUILTIN_RECIPES.length >= 11 && !bad.length, bad.map((b) => `${b.key}: ${valid(RECIPE_SCHEMA, b.recipe)[0] || repairRecipe(b.recipe).notes[0]}`).join(' / '));
  const presets = PRESETS.filter((p) => !same(recipeGen(builtinRecipe(p.key)), presetGen(p.key)));
  check('the land presets are built-in recipes that make exactly their land', !presets.length, presets.map((p) => p.key).join(' '));
  const cat = recipeCatalog(), small = recipeCatalog({ compact: true });
  check('the catalog names every part, one line each, for a model’s prompt', [...BIOMES.map((b) => b.key), ...PLACE_KINDS, ...DATA_STEPS].every((k) => cat.includes(k)) && cat.length > small.length && PLACE_KINDS.every((k) => small.includes(k)));
  const sizes = { schema: roughTokens(text), compactSchema: roughTokens(compactSchema()), catalog: roughTokens(cat), compactCatalog: roughTokens(small) };
  // A prompt carries only the sections a request is about (maker/route.js; bots/cragmoor-maker.mjs checks every
  // mode fits with 30 more sections), so the budget is each section's own share, not the whole recipe's.
  const cs = compactSchema(), big = SECTIONS.map((x) => ({ key: x.key, lines: roughTokens((x.makerLines?.() || []).join('\n')), schema: roughTokens(cs.properties[x.key] || '') })).filter((x) => x.lines > 500 || x.schema > 600);
  check('each section’s share of a small model’s prompt stays small (maker lines ≤ 500 tokens, compact schema ≤ 600)', !big.length && !valid(cs, copy(DEFAULT_RECIPE)).length, JSON.stringify(big.length ? big : sizes));
  // The base game (recipes/base.js): every setting's default in one file, none left in the sections.
  {
    const missing = [], stray = [], extra = [];
    const fieldsOf = (sc) => Object.keys(sc?.properties || {});
    for (const x of SECTIONS) {
      if (!(x.key in BASE)) { missing.push(x.key); continue; }
      if ('defaults' in x || /export\s+(const|function)\s+defaults\b/.test(readFileSync(new URL(`../../../games/cragmoor/recipe/sections/${x.key}.js`, import.meta.url), 'utf8'))) stray.push(x.key);
      if (x.top) continue;
      const sc = x.schema();
      for (const f of fieldsOf(sc)) if (!(f in BASE[x.key])) missing.push(`${x.key}.${f}`);
      for (const f of Object.keys(BASE[x.key])) if (!fieldsOf(sc).includes(f)) extra.push(`${x.key}.${f}`);
    }
    for (const k of Object.keys(BASE)) if (!['format', 'name', 'about'].includes(k) && !SECTIONS.some((x) => x.key === k)) extra.push(k);
    check('the base game is one file: every section field has its default in recipes/base.js', !missing.length && !extra.length, `missing ${missing.join(' ')} / not a setting ${extra.join(' ')}`);
    check('…and no section keeps a default of its own', !stray.length, stray.join(' '));
    check('…and the default recipe is the base game, untouched', SECTIONS.every((x) => same(DEFAULT_RECIPE[x.key], BASE[x.key])) && DEFAULT_RECIPE.name === BASE.name && DEFAULT_RECIPE.about === BASE.about && same(repairRecipe(copy(BASE)).recipe, DEFAULT_RECIPE) && !repairRecipe(copy(BASE)).notes.length);
    const genKeys = (o, keys) => keys.every((k) => o[k] === DEFAULT_GEN[k]);
    check('…its land is the default land exactly (worldgen DEFAULT_GEN)', genKeys(BASE.land, Object.keys(BASE.land).filter((k) => k !== 'biomes')) && same(recipeGen(DEFAULT_RECIPE), recipeGen(BASE)));
    check('…and the game\'s running parts read their defaults from it', same(TALK_D, BASE.talk) && same(TOWNS_D, BASE.towns) && same(COMM_D, BASE.community) && same(DEFAULT_SKIES, BASE.skies) && same(DEFAULT_SEASONS, BASE.seasons));
  }
  const f = recipeFile(builtinRecipe('frozen'));
  check('a recipe saves as a .cragmoor-recipe.json file that loads back the same', f.name === 'frozen-isles.cragmoor-recipe.json' && same(repairRecipe(f.text).recipe, builtinRecipe('frozen')), f.name);
}

// ---------------------------------------------------------------- repair: anything in, a recipe out
{
  const junk = [null, 7, 'not json at all', '[1,2,3]', [], true, { format: 'x' }, { land: 'big', places: 5, story: 12, rules: [], creatures: 'none' }];
  check('repair turns anything into a valid recipe', junk.every((j) => !valid(RECIPE_SCHEMA, repairRecipe(j).recipe).length));
  const r = repairRecipe({
    name: 42, banana: true, land: { size: '9', mountains: 'lots', ocean: -3, biomes: { Jungle: 5, 'Snowy peaks': 'more', marshmallow: 2 } },
    places: { villages: 'loads', kinds: ['castles', 'lighthouse', 'unicorn farm'], wonders: { geyser: 9 }, palette: { wall: 'diamond', roof: 'thatch', shape: 'dome' }, names: { first: 'Oak' } },
    creatures: { hostile: 'no', animals: 50, spawns: { dragon: 2, sheep: '3', cow: -1 } },
    rules: { mode: 'Creative', dayLength: 0, startKit: [['bread', 900], ['moon rock', 2], 'torch', { item: 'iron', n: 4 }], keepInventory: 'yes' },
    theme: { fog: 'blue', haze: 7 }, trees: 0.5, wonders: 0,
  });
  const R = r.recipe;
  check('wrong types are fixed: numbers from text and words, yes/no from words', R.land.size === 2.5 && R.land.mountains > 1 && R.places.villages > 1 && R.creatures.hostile === false && R.rules.keepInventory === true && R.rules.mode === 'creative', JSON.stringify([R.land.size, R.land.mountains, R.places.villages, R.creatures.hostile, R.rules.mode]));
  check('…numbers out of range are brought into it', R.land.ocean === 0 && R.rules.dayLength >= 0.25 && R.creatures.animals <= 3 && R.places.wonders.geyser <= 3 && R.theme.haze <= 1 && (R.places.kinds.castle ?? 1) === 1, JSON.stringify(R.places.kinds));
  check('…unknown kinds are left out and known ones matched by name', R.land.biomes && !('marshmallow' in R.land.biomes) && Object.keys(R.land.biomes).length === 2 && !('dragon' in R.creatures.spawns) && R.creatures.spawns.sheep === 3 && R.creatures.spawns.cow === 0 && R.places.kinds.lighthouse > 1,
    JSON.stringify([R.land.biomes, R.creatures.spawns, R.places.kinds]));
  check('…fields in the wrong place are moved to the right one', R.land.trees === 0.5 && R.land.wonders === 0);
  check('…a starting kit of any shape becomes items and counts', same(R.rules.startKit.map(([k]) => k), ['bread', 'torch', 'iron']) && R.rules.startKit[0][1] <= 64 && R.rules.startKit[2][1] === 4, JSON.stringify(R.rules.startKit));
  check('…and every fix is said in plain words', r.notes.length >= 8 && r.notes.every((n) => typeof n === 'string' && n.length < 200 && !/undefined|\[object/.test(n)), r.notes.slice(0, 4).join(' | '));
  check('…and the result is valid, and repairing it again changes nothing', !valid(RECIPE_SCHEMA, R).length && same(repairRecipe(R).recipe, R) && !repairRecipe(R).notes.length, valid(RECIPE_SCHEMA, R).slice(0, 3).join('; '));

  // a broken story: bad steps, unknown places, a character nobody can meet, a book that isn't there
  const st = copy(builtinRecipe('lantern').story);
  st.places.light.kinds = ['moonbase'];
  st.places.harbour = { kinds: 'village:fishing' };
  st.characters.bram.at = 'nowhere';
  st.chapters[0].steps.splice(1, 0, { id: 'c1.fly', type: 'teleport' }, { type: 'read', book: 'nope' }, { id: 'c1.siege', type: 'win' });
  st.chapters[1].steps[4].options.point.who = 'ghost';
  st.chapters.push({ id: 'c9', steps: 'lots' });
  st.books[0].pages = 'One page only';
  const rs = repairRecipe({ story: st });
  const S2 = rs.recipe.story, steps = S2.chapters?.flatMap((c) => c.steps) || [];
  check('a broken story is mended, not thrown away', typeof S2 === 'object' && steps.length >= 10 && steps.every((s) => DATA_STEPS.includes(s.type)) && !steps.some((s) => s.type === 'win'), `${steps.length} steps`);
  check('…places of kinds that don’t exist are given ones that do', S2.places.light.kinds.every((k) => !k.includes('moon')) && S2.places.light.kinds.length > 0 && Array.isArray(S2.places.harbour.kinds));
  check('…characters are put somewhere, choices point at people who are there, books have pages', !!S2.places[S2.characters.bram.at] && !!S2.characters[steps.find((s) => s.type === 'choose').options.point.who] && Array.isArray(S2.books[0].pages));
  check('…and the mending is said', rs.notes.length >= 5 && rs.notes.some((n) => /teleport/.test(n)) && rs.notes.some((n) => /moonbase/.test(n)), rs.notes.slice(0, 4).join(' | '));
  check('a story with no steps at all becomes no story', repairRecipe({ story: { title: 'Nothing', chapters: [] } }).recipe.story === 'none' && repairRecipe({ story: 'the moor one' }).recipe.story === 'moor');
}

// ---------------------------------------------------------------- the default recipe is plain land 3, byte for byte
{
  const g3 = presetGen('default');
  check('the default recipe’s land is land 3’s default settings', same(recipeGen(DEFAULT_RECIPE), g3) && same(cleanGen(DEFAULT_GEN), cleanGen({ ...g3 })) && !genExtras(recipeGen(DEFAULT_RECIPE)));
  check('…and the default recipe has no extras to send (a phone from before recipes can join its worlds)', welcomeWf(recipeGen(DEFAULT_RECIPE)) === welcomeWf(g3) && realWf(welcomeWf(g3)) === F.world);
  const hashOf = (seed, gen, keys) => {
    setGen(seed, gen);
    let h = 0;
    for (const [cx, cz] of keys) {
      const c = generateChunk(seed, cx, cz);
      for (let i = 0; i < c.blocks.length; i += 1) h = (h * 31 + c.blocks[i] + (c.meta?.[i] ?? 0) * 7919) | 0;
      h = (h * 31 + JSON.stringify(smallSite(seed, cx, cz) || null).length) | 0;
    }
    return h;
  };
  const keys = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) keys.push([i * 5, j * 5]);
  // new worlds are land 6 (gen/, eras/, the deep realms, the sweep's fixes); the default recipe's settings on land 3 are still exactly land 3's
  // (land 3's own ground is pinned by hash in cragmoor-biomes.mjs)
  const dg = recipeGen(DEFAULT_RECIPE);
  check('the default recipe makes a land 6 world (the newest land) with the light defaults', dg.v === 6 && dg.towns === 0 && dg.cities === 0 && !Object.keys(dg.eras).length && dg.villages === 1 && dg.realms === 1 && dg.realmFolk === 'deep' && !Object.keys(dg.realmKinds).length, JSON.stringify(dg));
  const diffs = [4242, 12345].filter((seed) => hashOf(seed, 3, keys) !== hashOf(seed, { ...dg, v: 3 }, keys));
  check(`the default recipe's settings on land 3 make exactly land 3’s ground and places (${keys.length} chunks, 2 seeds)`, !diffs.length, diffs.join(' '));
  const ex = recipeGen(builtinRecipe('lantern'));
  check('a recipe with weighed places or names is sent with a format phones from before recipes refuse', !!genExtras(ex) && realWf(welcomeWf(ex)) === F.world && welcomeWf(ex) % LAND_WF >= 50);
  const wild = { ...recipeFromGen(presetGen('wild')), story: 'none' };
  check('land settings turn back into a recipe with the same land', same(recipeGen(wild), presetGen('wild')), JSON.stringify(recipeGen(wild)));
}

// ---------------------------------------------------------------- every built-in recipe makes a world that plays
const g = await loadGame('cragmoor');
const d = g.debug;
g.k.db = fakeDb();
const tick = () => sleep(0);
async function play(secs) { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 6 === 0) await tick(); } }
async function untilOpen(max = 10) {
  for (let i = 0; i < max * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); if (d.S.phase === 'play' && d.world?.ready && !d.S.player.frozen) return true; }
  return false;
}
async function fromRecipe(recipe, opts = { seed: 4242 }) {
  if (d.S) await d.stashWorld();
  d.reset(g.k, opts.seed, 3);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  const out = d.createFromRecipe(recipe, opts);
  const open = await untilOpen();
  return { ...out, open };
}
{
  // old worlds: a world from before recipes has none, and today's rules
  d.reset(g.k, 4242, 3);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  d.S.startQueued = true;
  await untilOpen();
  check('a world made the old way has no recipe and today’s rules: three apples, a day as long as ever', d.S.recipe == null && d.dayLength() === d.DAY && d.S.player.inv.some((s) => s?.id === I.apple && s.n === 3), `${JSON.stringify(d.S.recipe)} ${d.dayLength()} ${JSON.stringify(d.S.player.inv.filter(Boolean))}`);
  const saved = g.game.save(g.k);
  check('…and its save has no recipe in it', saved.recipe == null);
}
const results = [];
for (const { key, recipe } of BUILTIN_RECIPES) {
  const r = await fromRecipe(recipe);
  await play(1);
  const S = d.S;
  const ok = r.open && S.recipe?.name === recipe.name && same(S.gen, recipeGen({ ...recipe, story: S.recipe.story })) && S.phase === 'play' && d.world.chunkAt(S.player.x, S.player.z)?.blocks;
  results.push([key, ok, S.recipe?.name]);
}
check(`every built-in recipe makes a world that plays (${results.length})`, results.every((x) => x[1]), results.filter((x) => !x[1]).map((x) => x[0]).join(' '));

// recipes change the rules: Cozy has no monsters, a longer day, and you keep your things
{
  await fromRecipe(builtinRecipe('cozy'));
  const S = d.S;
  check('Cozy Village Life: no story, and a longer day', S.recipe.story === 'none' && d.ST.id === 'none' && d.dayLength() === d.DAY * 1.5);
  S.time = 0.75;
  let monsters = 0;
  for (let i = 0; i < 200; i++) { const n = S.mobs.length; const t = d.trySpawn(S.player); if (t && MOBS[t]?.hostile) monsters++; S.mobs.length = n; }
  check('…no monsters at night', monsters === 0);
  check('…its starting kit, not three apples', same(S.player.inv.filter(Boolean).map((s) => [s.id, s.n]).sort(), S.recipe.rules.startKit.map(([k, n]) => [I[k], n]).sort()), JSON.stringify(S.player.inv.filter(Boolean).map((s) => [s.id, s.n])));
  const had = S.player.inv.filter(Boolean).length;
  d.hurtPlayer(99, null, g.k, { armor: false });
  await play(0.2);
  check('…and you keep your things when you fall', S.player.inv.filter(Boolean).length === had);
  if (S.phase === 'dead') d.respawn();
}
{
  await fromRecipe(builtinRecipe('wild'));
  const S = d.S;
  S.time = 0.75;
  let monsters = 0;
  for (let i = 0; i < 300; i++) { const n = S.mobs.length; const t = d.trySpawn(S.player); if (t && MOBS[t]?.hostile) monsters++; S.mobs.length = n; }
  check('a recipe with monsters still has them at night', monsters > 0, `${monsters}`);
}
{
  // a place kind turned off is never made; one turned up is made more often
  const base = builtinRecipe('default');
  const none = await fromRecipe({ ...base, name: 'No villages', story: 'none', places: { ...base.places, storyPlaces: false, kinds: { camp: 0, stones: 2 } } }, { seed: 777 });
  const count = (kind, seed) => { let n = 0; for (let cz = -30; cz < 30; cz++) for (let cx = -30; cx < 30; cx++) if (smallSite(seed, cx, cz)?.kind === kind) n++; return n; };
  setGen(777, d.S.gen);
  const camps = count('camp', 777), stones = count('stones', 777);
  setGen(777, 3);
  const camps0 = count('camp', 777), stones0 = count('stones', 777);
  check('a kind of place turned off is never made, and one turned up is made more', none.open && camps === 0 && camps0 > 0 && stones > stones0, `camps ${camps} (${camps0}), stones ${stones} (${stones0})`);
}

// ---------------------------------------------------------------- a story written as data, played to its end
{
  const lantern = builtinRecipe('lantern');
  await fromRecipe(lantern, { seed: 4242 });
  const S = () => d.S, P = () => d.S.player, st = () => d.ST, story = d.story;
  const has = (id, dmg) => P().inv.some((s) => s && s.id === id && (dmg == null || s.dmg === dmg));
  const bookN = (id) => [...d.BOOKS.values()].find((b) => b.id === id && b.story === 'custom')?.n;
  check('a world from a recipe with its own story tells it, from its own letter', st().id === 'custom' && !!bookN('note') && has(I.book, bookN('note')), `${st().id} ${bookN('note')}`);
  check('…and the recipe’s words for a new world are said', /Fog rolls in/.test((S().reader?.lines || []).join(' ')) || /Fog rolls in/.test(JSON.stringify(S().readerQueue || '')));
  S().reader = null;
  await play(1.1);
  const home = story.placeOf('home');
  check('the story’s places are found by kind', !!home && ['light', 'wreck', 'harbour'].every((id) => story.placeOf(id)), `${JSON.stringify(Object.keys(st().places))} ${['light', 'wreck', 'harbour'].map((id) => story.placeOf(id)?.kind).join(' ')}`);
  const go = (x, z, y) => { Object.assign(P(), { x: x + 0.5, z: z + 0.5, y: y ?? 120, vx: 0, vy: 0, vz: 0, fallPeak: null }); };
  const charOf = (cid) => S().mobs.find((m) => m.prof === 'story' && m.house === cid);
  async function meet(cid, placeId) {
    const p = st().places[placeId] || story.placeOf(placeId);
    go(p.x + 3, p.z + 3, p.y + 3);
    for (let i = 0; i < 20 && !charOf(cid); i++) await play(0.5);
    return charOf(cid);
  }
  const visit = (id) => { const p = st().places[id] || story.placeOf(id); go(p.x, p.z, p.y + 1); story.resetTimers(); story.tickStory(1); };
  const ada = await meet('ada', 'home');
  check('its own character is at her cottage, by her own name', ada?.name === 'Ada Fenwick');
  story.talkStory(ada, g.k);
  check('talk: she says her lines and gives the journal and map', S().reader?.title === 'Ada Fenwick' && has(I.journal) && has(I.chronmap) && st().step === 'c1.light');
  S().reader = null;
  visit('light');
  check('visit: reaching the lighthouse says what’s found', st().step === 'c1.coal' && /cracked/.test(S().reader?.lines?.join(' ')));
  S().reader = null;
  story.talkStory(ada, g.k);
  check('bring: without the coal she asks for it', st().step === 'c1.coal' && /coal/i.test(S().reader.lines.join(' ')));
  d.give(I.coal, 5);
  story.talkStory(ada, g.k);
  check('…with it, the step is done and the coal taken', st().step === 'c2.wreck' && P().inv.reduce((n, s) => n + (s?.id === I.coal ? s.n : 0), 0) === 1);
  S().reader = null;
  visit('wreck');
  check('a visit gives the recipe’s own book and an item', st().step === 'c2.log' && has(I.book, bookN('log')) && has(I.glass));
  S().reader = null;
  story.readBook(bookN('log'));
  check('read: reading its own book does the step', st().step === 'c2.harbour' && S().reader?.mode === 'book');
  S().reader = null;
  visit('harbour');
  const bram = await meet('bram', 'harbour');
  check('a character who arrives later in the story is there once it gets there', bram?.name === 'Bram Saltash');
  story.talkStory(bram, g.k);
  check('…and talking to him leads to the choice', st().step === 'c2.lens');
  S().reader = null;
  story.talkStory(ada, g.k);
  const opt = S().reader?.options?.find((o) => /Ada/.test(o.label));
  check('choose: the choice is offered by the person it’s for', !!opt && !opt.off, JSON.stringify(S().reader?.options?.map((o) => o.label)));
  opt.go();
  check('…asked first', S().reader?.mode === 'confirm');
  S().reader.go();
  check('…and made: the flag set, the lens given', st().flags.lens === 'point' && !has(I.glass) && st().step === 'c3.point', `${JSON.stringify(st().flags)} ${st().step}`);
  check('…and the journal says what I chose', story.journalChoices()[0]?.text?.startsWith('I gave the lens to Ada'));
  S().reader = null;
  story.talkStory(ada, g.k);
  check('the step for the other choice is skipped, and the story ends', st().done === true || st().step == null || !st().on, `${st().step} done ${st().done}`);
  check('…with the ending for the choice made', /point light shines again/.test((S().reader?.lines || []).join(' ')) && /point light shines again/.test(story.journalNow().lines.join(' ')), (S().reader?.lines || []).join(' / '));
  S().reader = null;

  // the story and recipe are kept with the world: saved, and loaded again
  const id = d.S.worldId;
  const saved = g.game.save(g.k);
  check('the world’s save keeps its recipe whole', same(saved.recipe, lantern), JSON.stringify(saved.recipe)?.slice(0, 80));
  await d.stashWorld();
  await fromRecipe(builtinRecipe('empty'));
  check('another world from another recipe has that one', d.S.recipe.name === 'Empty' && d.ST.id === 'none');
  await d.stashWorld();
  await d.switchWorld(id);
  await untilOpen();
  check('opening the first world again brings back its recipe, land and story', d.S.recipe?.name === 'Lantern Coast' && same(d.S.gen, recipeGen(lantern)) && d.ST.id === 'custom' && d.ST.flags.lens === 'point' && !!bookN('log'));

  // a guest who joins gets the recipe, the story's books and its rules
  const host = g;
  host.k.net = fakeNet();
  const guest = await loadGame('cragmoor');
  guest.k.net = fakeNet(); guest.k.db = fakeDb();
  guest.debug.reset(guest.k, 777, 3);
  for (let i = 0; i < 10; i++) guest.game.update(1 / 60, guest.k);
  guest.tap('a'); guest.tap('a');
  for (let i = 0; i < 40; i++) { guest.game.update(1 / 60, guest.k); if (i % 5 === 0) await tick(); }
  const joined = await joinCopies(host, guest);
  check('a guest joins a world made from a recipe', joined);
  check('…and gets its recipe in the welcome', same(guest.debug.S.recipe, lantern) && same(guest.debug.S.gen, recipeGen(lantern)));
  await until2(host, guest, () => guest.debug.ST?.id === 'custom' && [...guest.debug.BOOKS.values()].some((b) => b.story === 'custom'), 6);
  check('…and its story, with the recipe’s own books', guest.debug.ST?.id === 'custom' && [...guest.debug.BOOKS.values()].some((b) => b.story === 'custom' && b.id === 'log'), `${guest.debug.ST?.id} ${[...guest.debug.BOOKS.values()].filter((b) => b.story === 'custom').map((b) => b.id)}`);
  host.debug.T.end('bye');
  await until2(host, guest, () => !guest.debug.T.s, 2);
}

// ---------------------------------------------------------------- an online server made from a recipe
{
  const ROOM = '7d1c2a40-0b6e-4c47-9a35-6c2f0e8d1a12';
  const wire = (v) => JSON.parse(JSON.stringify(v));
  const store = new Map(), players = new Map();
  let ready = 0, failed = null, nextPlayer = 1;
  let host;
  const relay = {
    send(op) {
      op = wire(op);
      setImmediate(() => {
        if (op.op === 'ready') ready++;
        else if (op.op === 'failed') failed = op.reason;
        else if (op.op === 'msg') { const p = players.get(op.player); if (p && !p.closed) p.queue.push(op.m); }
        else if (op.op === 'kick') { const p = players.get(op.player); if (p) { p.closed = true; p.open = false; players.delete(op.player); } }
        else if (op.op === 'db') {
          const db = store.get(op.room) || store.set(op.room, new Map()).get(op.room);
          let value = null;
          if (op.act === 'get') value = db.has(op.key) ? JSON.parse(db.get(op.key)) : null;
          else if (op.act === 'set') db.set(op.key, JSON.stringify(op.value));
          else if (op.act === 'del') db.delete(op.key);
          else if (op.act === 'keys') value = [...db.keys()].filter((k) => k.startsWith(op.prefix || ''));
          host.handle({ op: 'dbr', rid: op.rid, value });
        }
      });
    },
  };
  host = createWorldHost({ send: (op) => relay.send(op), hz: 30, saveSecs: 1e9, log: () => {} });
  // what the app sends (title.js Add Server → k.online.createServer(name, { seed, mode, recipe })), as the
  // server stores it: a recipe in its own words, with a mistake or two that the world fixes
  const cozy = builtinRecipe('cozy');
  const sent = { ...copy(cozy), rules: { ...cozy.rules, dayLength: 'long' }, world: { ...cozy.world, seed: 'hearth' } };
  const open = () => host.handle({ op: 'open', room: ROOM, game: 'cragmoor', name: 'Hearthside', settings: { seed: recipeSeed(sent), mode: 'survival', recipe: sent } });
  open();
  for (let i = 0; i < 400 && !ready && !failed; i++) await sleep(25);
  const W = host.rooms.get(ROOM)?.world;
  const meta = JSON.parse(store.get(ROOM)?.get('server:meta') || 'null');
  check('an online server opens a world made from a recipe', ready === 1 && !failed && W?.S.recipe?.name === 'Cozy Village Life', failed || '');
  check('…keeping the recipe, repaired, with the world’s settings', meta?.recipe?.name === 'Cozy Village Life' && meta.recipe.rules.dayLength > 1 && meta.seed === recipeSeed(sent) && same(meta.gen, recipeGen(meta.recipe)), JSON.stringify(meta)?.slice(0, 300));
  check('…and its rules: no story, no monsters', W.debug.ST?.id === 'none' && W.S.recipe.creatures.hostile === false, `${W.debug.ST?.id}`);
  // a guest joins it through k.online
  const guest = await loadGame('cragmoor');
  guest.k.db = fakeDb();
  const net = {
    pairing: false,
    pair: () => {
      const player = nextPlayer++;
      const link = {
        queue: [], open: true, closed: false, isHost: false, buffered: 0,
        send(m) { if (this.closed) return false; host.handle(wire({ op: 'msg', room: ROOM, player, m })); return true; },
        receive() { const q = this.queue; this.queue = []; return q; },
        close() { if (this.closed) return; this.closed = true; this.open = false; players.delete(player); host.handle({ op: 'leave', room: ROOM, player }); },
      };
      players.set(player, link);
      host.handle({ op: 'join', room: ROOM, player, device: 'dddddddd-0000-4000-8000-000000000004', name: 'Fern' });
      return Promise.resolve(link);
    },
  };
  guest.k.net = { pairing: false, Smooth, session: (o) => new Session(guest.k.net, o) };
  guest.k.online = { name: 'Fern', account: () => ({ id: 'd', name: 'Fern' }), ensureAccount: async () => ({ id: 'd', name: 'Fern' }), session: (id, opts) => new Session(net, opts), remember() {}, myServers: async () => [], serverInfo: async () => ({ id: ROOM, name: 'Hearthside', game: 'cragmoor' }) };
  guest.debug.reset(guest.k, 5, 3);
  for (let i = 0; i < 10; i++) { guest.game.update(1 / 60, guest.k); await sleep(); }
  guest.tap('a'); guest.tap('a');
  for (let i = 0; i < 30; i++) { guest.game.update(1 / 60, guest.k); if (i % 5 === 0) await sleep(); }
  const joining = guest.debug.T.joinOnline({ id: ROOM, name: 'Hearthside' });
  const stepFor = async (secs, cond) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < secs * 1000) { guest.game.update(1 / 60, guest.k); await sleep(16); } return cond(); };
  await stepFor(0.3, () => false);
  await joining;
  const welcomed = await stepFor(20, () => guest.debug.T.welcomed && !guest.debug.S.player.frozen);
  check('a guest on the server gets the world’s recipe', welcomed && guest.debug.S.recipe?.name === 'Cozy Village Life' && same(guest.debug.S.recipe, meta.recipe));
  guest.debug.T.end('bye');
  await stepFor(0.3, () => false);
  host.handle({ op: 'close', room: ROOM });
  for (let i = 0; i < 200 && host.rooms.has(ROOM); i++) await sleep(25);
  ready = 0;
  open();
  for (let i = 0; i < 400 && !ready && !failed; i++) await sleep(25);
  check('closed and opened again, the server’s world keeps its recipe', host.rooms.get(ROOM)?.world?.S.recipe?.name === 'Cozy Village Life');
  host.handle({ op: 'close', room: ROOM });
  for (let i = 0; i < 200 && host.rooms.has(ROOM); i++) await sleep(25);
  // an old server's settings (no recipe) make a world with none
  const ROOM2 = '7d1c2a40-0b6e-4c47-9a35-6c2f0e8d1a13';
  ready = 0;
  host.handle({ op: 'open', room: ROOM2, game: 'cragmoor', name: 'Old', settings: { seed: 4242, mode: 'survival' } });
  for (let i = 0; i < 400 && !ready && !failed; i++) await sleep(25);
  const meta2 = JSON.parse(store.get(ROOM2)?.get('server:meta') || 'null');
  // every world is made from a recipe: a server sent none is made from the default one (land 6, the Moor Chronicle)
  check('a server made without a recipe is made from the default recipe', !!meta2 && meta2.recipe?.name === DEFAULT_RECIPE.name && same(meta2.gen, recipeGen(DEFAULT_RECIPE)) && meta2.gen.v === 6 && host.rooms.get(ROOM2)?.world?.S.recipe?.name === DEFAULT_RECIPE.name && host.rooms.get(ROOM2)?.world?.debug.ST?.id === 'moor', JSON.stringify(meta2)?.slice(0, 200));
  host.handle({ op: 'close', room: ROOM2 });
  for (let i = 0; i < 200 && host.rooms.has(ROOM2); i++) await sleep(25);
}

// ---------------------------------------------------------------- a recipe loaded from a file
{
  const before = d.recipes.BUILTIN_RECIPES.length;
  const { recipe, notes } = d.addRecipe(JSON.stringify({ name: 'Mossy Hollows', land: { trees: 2, biomes: { swamp: 3 } }, creatures: { monsters: 0.5 } }), { pick: false });
  check('a recipe from a file is kept on the phone, fixed if it needs it', recipe.name === 'Mossy Hollows' && !notes.length && g.store.recipes?.[0]?.name === 'Mossy Hollows' && d.recipes.BUILTIN_RECIPES.length === before, `${notes.join('; ')} ${Object.keys(g.store)}`);
  const r = await fromRecipe(g.store.recipes[0], { seed: 99 });
  check('…and a world can be made from it', r.open && d.S.recipe.name === 'Mossy Hollows' && d.S.gen.trees === 2);
}

done();
process.exit(0);
