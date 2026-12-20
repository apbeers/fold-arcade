// Cragmoor's presets (games/cragmoor/recipes/presets/), in plain Node: every preset makes a valid world; Plain
// (what a new world starts as) really has the extras off, and its world runs none of their systems (no villager
// model, no story items, no dungeons, no living towns); presets stack (each has everything the one before has);
// themes build on a preset; the world maker and the chat start from the picked preset; a world moves up or down
// a preset keeping what the player changed; a world saved before presets keeps every feature; a preset is one
// file (the menus, the schema and the Change world row list whatever the folder holds).
//
//   node tools/tests/bots/cragmoor-presets.mjs

import { readdirSync } from 'node:fs';
import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { SEED, LAND } from '../lib/cragmoor.mjs';
import { I } from '../../../games/cragmoor/defs.js';
import { F, upgradeSave } from '../../../games/cragmoor/formats.js';
import { nearestStructure } from '../../../games/cragmoor/structures.js';
import { setGen } from '../../../games/cragmoor/gen.js';
import { makeRecipe, closestRecipe } from '../../../games/cragmoor/maker.js';
import { proposeChange } from '../../../games/cragmoor/edit/change.js';
import {
  PRESETS, PRESET_KEYS, DEFAULT_PRESET, presetLayer, repairRecipe, recipeGen, builtinRecipe, BUILTIN_RECIPES, movePreset,
  RECIPE_SCHEMA, DEFAULT_RECIPE, SECTIONS,
} from '../../../games/cragmoor/recipe.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const ofPreset = (key) => repairRecipe({ preset: key });

// ---------------------------------------------------------------- one file each
{
  const files = readdirSync(new URL('../../../games/cragmoor/recipes/presets/', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'index.js' && !f.startsWith('_'));
  check('every file in recipes/presets/ is a preset (adding one is adding a file)', files.length === PRESETS.length && files.length >= 5, `${files.length} files, ${PRESETS.length} presets`);
  check('the five planned presets, Plain first and the default, Everything last', same(PRESET_KEYS.slice(0, 5), ['plain', 'classic', 'explorer', 'living', 'everything']) && DEFAULT_PRESET === 'plain' && PRESET_KEYS[0] === DEFAULT_PRESET, PRESET_KEYS.join(' '));
  check('each has a name, a line on what playing it is like and a line on what it adds', PRESETS.every((p) => p.recipe.name && p.recipe.about && p.adds && p.adds.length < 120));
  check('the recipe format names them (its schema\'s `preset`)', same(RECIPE_SCHEMA.properties.preset?.enum, PRESET_KEYS));
}

// ---------------------------------------------------------------- each makes a valid world
for (const p of PRESETS) {
  const { recipe, notes } = ofPreset(p.key);
  const again = repairRecipe(recipe);
  check(`${p.recipe.name}: a valid recipe, nothing to fix, the same when repaired again`, !notes.length && same(again.recipe, recipe) && !again.notes.length && recipe.preset === p.key, notes.join('; '));
  check(`${p.recipe.name}: only settings the format has (no setting hard-coded outside the recipe)`, Object.keys(p.recipe).every((k) => k === 'format' || k === 'name' || k === 'about' || k === 'preset' || SECTIONS.some((s) => s.key === k)));
  const g = recipeGen(recipe);
  check(`${p.recipe.name}: its land settings are made`, g && g.v >= 6, JSON.stringify(g).slice(0, 80));
}

// ---------------------------------------------------------------- presets stack
// A setting's "how much is on": false 0 / true 1, a number as it is, the story none 0 / any 1, adding from the
// chat off 0 / creative 1 / on 2; a weighted map (kinds, spawns, weather) key by key, a key left out being 1.
const ADD = { off: 0, creative: 1, on: 2 };
function levels(r) {
  const out = {};
  const walk = (v, at) => {
    if (typeof v === 'boolean') out[at] = v ? 1 : 0;
    else if (typeof v === 'number') out[at] = v;
    else if (at === 'story') out[at] = v === 'none' ? 0 : 1;
    else if (at === 'community.addWorld') out[at] = ADD[v];
    else if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  };
  for (const s of SECTIONS) walk(r[s.key], s.key);
  return out;
}
const MAPS = /\.(kinds|wonders|spawns|frequency|eras|biomes)$/;
function fewer(a, b) {                  // the settings where b has less than a
  const A = levels(a), B = levels(b), bad = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const map = k.replace(/\.[^.]+$/, '');
    const x = A[k] ?? (MAPS.test(map) ? 1 : 0), y = B[k] ?? (MAPS.test(map) ? 1 : 0);
    if (k.startsWith('settlements.eras.') && !Object.keys(b.settlements.eras).length) continue;   // (none listed: the land's own)
    if (y < x) bad.push(`${k} ${x}→${y}`);
  }
  return bad;
}
for (let i = 1; i < PRESETS.length; i++) {
  const a = ofPreset(PRESETS[i - 1].key).recipe, b = ofPreset(PRESETS[i].key).recipe;
  const bad = fewer(a, b);
  check(`presets stack: ${a.name} → ${b.name} turns nothing off`, !bad.length, bad.slice(0, 6).join(', '));
}
for (const p of PRESETS) {
  if (!p.recipe.preset) continue;
  const bad = fewer(ofPreset(p.recipe.preset).recipe, ofPreset(p.key).recipe);
  check(`${p.recipe.name} has everything ${p.recipe.preset} has`, !bad.length, bad.join(', '));
}
{
  const bad = fewer(DEFAULT_RECIPE, ofPreset('everything').recipe);
  check('Everything has every system of the base game, at its amounts', !bad.length, bad.join(', '));
}

// ---------------------------------------------------------------- Plain: the extras off
const plain = ofPreset('plain').recipe;
{
  const off = [
    ['the story', plain.story === 'none'], ['eras, towns and cities', !Object.keys(plain.settlements.eras).length && plain.settlements.towns === 0 && plain.settlements.cities === 0],
    ['giant builds', plain.giants.amount === 0], ['deep realms', plain.realms.count === 0], ['dungeons and vaults (old structures)', plain.places.structures === 0],
    ['castles, Emberhold, the buried city, the Great Library, the museum', ['castle', 'emberhold', 'city', 'greatlib', 'museum'].every((k) => plain.places.kinds[k] === 0)],
    ['living towns', plain.towns.life === 0 && plain.towns.growth === 0 && !plain.towns.commissions && plain.towns.settlers === 0 && !plain.towns.festivals],
    ['villager talk and the on-phone model', plain.talk.model === false && plain.talk.chattiness === 0 && plain.talk.gossip === 0],
    ['community', !plain.community.charters && !plain.community.roles && plain.community.projects === 0 && plain.community.addWorld === 'off'],
    ['roads and waystones', !plain.pastimes.roads && !plain.pastimes.fastTravel], ['cooking buffs, skills, boards, orchards', !plain.pastimes.buffs && !plain.pastimes.skills && !plain.pastimes.boards && plain.pastimes.fruit === 0],
    ['sky events, weather that hurts', plain.skies.events === 0 && !plain.skies.weatherMatters], ['goal hints', !plain.rules.goalHints],
  ];
  for (const [what, ok] of off) check(`Plain: no ${what}`, ok);
  const on = [['monsters at night', plain.creatures.hostile && plain.creatures.monsters > 0], ['animals', plain.creatures.animals > 0], ['villages to trade with', plain.places.villages > 0],
    ['caves and ores', plain.land.caves > 0 && plain.land.ores > 0], ['rain, snow and storms', ['rain', 'snow', 'storm'].every((k) => (plain.weather.frequency[k] ?? 1) > 0)], ['day and night as designed', plain.rules.dayLength === 1]];
  for (const [what, ok] of on) check(`Plain: still ${what}`, ok);
}

// ---------------------------------------------------------------- themes on a preset
{
  const cozyPlain = builtinRecipe('cozy', 'plain'), cozyLiving = builtinRecipe('cozy', 'living');
  check('a theme builds on the preset picked: cozy Plain is cozy, and Plain underneath', cozyPlain.preset === 'plain' && cozyPlain.creatures.hostile === false && cozyPlain.towns.life === 0 && cozyPlain.talk.model === false && cozyPlain.story === 'none');
  check('…and cozy Living World is cozy with living towns', cozyLiving.preset === 'living' && cozyLiving.creatures.hostile === false && cozyLiving.towns.life === 1 && cozyLiving.talk.model === true);
  const roman = builtinRecipe('roman', 'plain');
  check('an era\'s world on Plain keeps its era and leaves the rest Plain', same(roman.settlements.eras, BUILTIN_RECIPES.find((b) => b.key === 'roman').recipe.settlements.eras) && roman.story === 'none' && roman.towns.life === 0);
  check('no theme on a preset is the preset itself', same(builtinRecipe('default', 'classic'), ofPreset('classic').recipe));
  check('the built-in recipes without a preset are as they always were (the base game)', BUILTIN_RECIPES.every((b) => !b.recipe.preset) && builtinRecipe('default').story === 'moor' && builtinRecipe('cozy').towns.life === 1);
}

// ---------------------------------------------------------------- the maker starts from the preset picked
{
  const asked = { name: 'Lamp Coast', about: 'Lighthouses.', places: { kinds: { lighthouse: 2 } }, creatures: { spawns: { fox: 2 } } };
  const m = makeRecipe(asked, null, { preset: 'plain' }).recipe;
  check('the maker starts from the preset picked: Plain, with only what was asked for added', m.preset === 'plain' && m.places.kinds.lighthouse === 2 && m.places.kinds.castle === 0 && m.places.structures === 0 && m.towns.life === 0 && m.talk.model === false && m.story === 'none', JSON.stringify(m.places.kinds));
  const l = makeRecipe(asked, null, { preset: 'living' }).recipe;
  check('…or Living World, with its towns and talk', l.preset === 'living' && l.towns.life === 1 && l.talk.model === true && l.places.kinds.lighthouse === 2);
  const c = closestRecipe('a cozy farming valley with no monsters', { preset: 'plain' });
  check('without the model, the closest ready-made world on the preset picked', c.recipe.preset === 'plain' && c.recipe.creatures.hostile === false && c.recipe.towns.life === 0, `${c.key} ${c.recipe.preset}`);
  const s = closestRecipe('a misty coast with a mystery story', { preset: 'plain' });
  check('…turning the story on only when asked for', typeof s.recipe.story === 'object' || s.recipe.story !== 'none', `${s.key} ${JSON.stringify(s.recipe.story).slice(0, 30)}`);
}

// ---------------------------------------------------------------- Change world: up or down a preset
{
  const mine = ofPreset('plain').recipe;
  mine.weather.wind = 2;                                    // a setting the player changed
  const up = movePreset(mine, 'living');
  check('moving a world up to Living World turns its systems on', up.preset === 'living' && up.towns.life === 1 && up.talk.model === true && up.pastimes.fastTravel === true);
  check('…keeping a setting the player changed', up.weather.wind === 2);
  const down = movePreset(up, 'plain');
  check('…and back down to Plain gives Plain again', same(down, mine));
  const W = { recipe: mine, gen: recipeGen(mine), edits: null, name: 'Mine' };
  const p = proposeChange(W, movePreset(mine, 'living'));
  check('on a made world, what runs as you play changes now; places planned with the land can\'t (it says why)', p.now.some((e) => e.sec === 'towns') && p.now.some((e) => e.sec === 'preset') && p.refused.some((e) => e.sec === 'story' || e.sec === 'realms' || e.sec === 'places') && p.refused.every((e) => e.why), `${p.now.length} now, ${p.refused.length} refused`);
}

// ---------------------------------------------------------------- an old save keeps all its features
{
  check('the save version went up for it', F.save >= 3 && typeof F.saveSteps[3] === 'function');
  const old = { sv: 2, seed: 777, player: { inv: [] }, gen: { v: 6, trees: 1.5, villages: 2, structures: 1, realms: 1, story: true }, story: { id: 'moor' }, goalHints: true };
  const up = upgradeSave(old);
  const r = repairRecipe(up.recipe).recipe;
  check('a world saved without settings of its own gets a copy of today\'s Everything', !!up.recipe && r.preset === 'everything' && r.towns.life === 1 && r.talk.model === true && r.community.charters === true && r.pastimes.skills === true && r.skies.weatherMatters === true && r.story === 'moor');
  check('…its land settings from its own land, and its goal hints', r.land.trees === 1.5 && r.places.villages === 2 && r.rules.goalHints === true);
  check('…which is the base game exactly, but for its own land', SECTIONS.filter((s) => !['land', 'places', 'settlements', 'realms', 'giants', 'world', 'story', 'rules'].includes(s.key)).every((s) => same(r[s.key], DEFAULT_RECIPE[s.key])));
  const kept = upgradeSave({ sv: 2, seed: 1, player: { inv: [] }, recipe: { ...DEFAULT_RECIPE, name: 'Mine', talk: { ...DEFAULT_RECIPE.talk, chattiness: 2 } } });
  check('a world with its own settings keeps exactly those', kept.recipe.name === 'Mine' && kept.recipe.talk.chattiness === 2 && !kept.recipe.preset);
}

// ---------------------------------------------------------------- a Plain world, played
{
  const g = await loadGame('cragmoor');
  const d = g.debug;
  g.game.init(g.k);                                      // (the title, as the app opens it: the world behind follows the menu)
  d.reset(g.k, SEED, LAND);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  const calls = [];
  g.k.helper = { status: () => ({ state: 'ready' }), async generate(o) { calls.push(o); return { say: 'Hello.', suggestions: [], actions: [] }; } };
  g.tap('a');                                            // Singleplayer: no worlds yet, so a new world: its preset first
  const page = d.home.page, focus = d.home.focus, first = d.titlePage().items[focus];
  g.tap('a');                                            // A: Plain (picked first)
  const onCreate = d.home.page, preset = d.home.preset;
  g.tap('a');                                            // Create New World → Create
  for (let i = 0; i < 60; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
  const S = d.S;
  check('a new world: the preset page first, Plain picked, then Create New World on Plain', page === 'preset' && first?.key === 'plain' && onCreate === 'create' && preset === 'plain', `${page} ${first?.key} ${onCreate} ${preset}`);
  check('the world made is Plain', S.phase === 'play' && S.recipe?.preset === 'plain' && same(S.gen, recipeGen(S.recipe)), `${S.phase} ${S.recipe?.preset}`);
  const inv = S.player.inv.filter(Boolean).map((s) => s.id);
  check('Plain: no story, and no story items in your bag', S.story?.id === 'none' || S.story?.off, JSON.stringify(S.story).slice(0, 60));
  check('…no letter, journal or chronicle map', ![I.book, I.journal, I.chronmap].some((id) => inv.includes(id)), inv.join(','));
  setGen(SEED, S.gen);
  const dungeons = nearestStructure(S.seed, S.player.x, S.player.z, 'dungeon', 24), vaults = nearestStructure(S.seed, S.player.x, S.player.z, 'vault', 24);
  check('…no dungeons or sunken vaults on the map', !dungeons.length && !vaults.length, `${dungeons.length} dungeons, ${vaults.length} vaults`);
  const sys = Object.fromEntries([...d.sched.systems('host'), ...d.sched.systems('frame')].map((s) => [s.name, s]));
  const offNames = ['towns', 'townWork', 'townRoads', 'gossip', 'talkWatch', 'clues', 'barks', 'ownTowns', 'projects', 'party'];
  const running = offNames.filter((n) => !sys[n] || !sys[n].when || sys[n].when());
  check('…living towns, villager talk and community don\'t run at all', !running.length, running.join(', '));
  // talking to a villager: the game's own words, never the model
  const v = { ...S.mobs.find((m) => m.type === 'villager') || { type: 'villager', name: 'Ash', prof: 'farmer', village: 'x', home: 1, x: S.player.x + 1, y: S.player.y, z: S.player.z, id: 1 } };
  try { d.talk.openChat?.(v, g.k); } catch { /* (a made-up villager may not open a chat) */ }
  for (let i = 0; i < 120; i++) { g.game.update(1 / 60, g.k); if (i % 10 === 0) await sleep(); }
  check('…and no calls to the on-phone model', calls.length === 0, `${calls.length} calls`);
  // a world from before presets (no preset in its recipe, or a save without one): every system runs
  S.recipe = repairRecipe({}).recipe;
  const runningAll = offNames.filter((n) => sys[n] && (!sys[n].when || sys[n].when()));
  check('a world with the base game\'s settings runs them all', runningAll.length === offNames.filter((n) => sys[n]).length, runningAll.join(', '));
}

done();
