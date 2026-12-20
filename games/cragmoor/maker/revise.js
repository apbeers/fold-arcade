// Changing a world already written (pure): with the model (recipeBrief, the recipe's differences from the default;
// revisePrompt, only the sections the change is about; reviseWorld) or by plain words without it (tweakRecipe: "more villages", "no monsters").

import { DEFAULT_RECIPE, repairRecipe, BIOMES, PLACE_KINDS, BIG_PLACES, giantKey } from '../recipe.js';
import { GIANT_KINDS, GIANT_NAMES, SCALE_WORDS } from '../gen/giants.js';
import { KIND_NAMES } from '../sites.js';
import { SPAWNABLE, MOBS } from '../mobs.js';
import { ERA, ERA_KEYS } from '../eras/index.js';
import { copy, isObj, orderLike, worldSchema, worldCatalog, worldSystem, onlyKeys, WORLD_EXAMPLE, clip, WORLD_TOKENS, promptTokens } from './prompts.js';
import { makerParts, pickParts, sectionKeys } from './route.js';
import { bigWishes, placeName, plural } from './summary.js';
import { MATCH_WORDS, words, skyWords } from './closest.js';

// ---------------------------------------------------------------- changing a world that's already written
// The parts of a recipe that differ from the default, for a prompt: what the world is, short (no story, no seed;
// keys: only those sections).
export function recipeBrief(r, keys = null) {
  const diff = (a, d) => {
    if (!isObj(a)) return JSON.stringify(a) === JSON.stringify(d) ? undefined : a;
    const out = {};
    for (const [k, v] of Object.entries(a)) { const x = diff(v, isObj(d) ? d[k] : undefined); if (x !== undefined && !(isObj(x) && !Object.keys(x).length)) out[k] = x; }
    return out;
  };
  const r2 = onlyKeys(copy(r || {}), keys);
  delete r2.story; delete r2.format;
  if (r2.world) delete r2.world.seed;
  const out = diff(r2, DEFAULT_RECIPE);
  for (const k of ['name', 'about']) if (r2[k]) out[k] = r2[k];
  return orderLike(worldSchema(), out);
}
// Changing a world: the rules and the parts of the sections the change is about (route.js: the required ones,
// then the asked-for ones while it fits), one example, the world as it is in those sections, and the change.
// { keys, messages, schema }: the sections left out stay as they are (reviseWorld).
export function revisePrompt(recipe, request, { parts = makerParts() } = {}) {
  const build = (keys) => [
    { role: 'system', content: `${worldSystem(keys, parts)}\n- When asked to change a world: write the whole world again with the change made, keeping everything else (its name too, unless asked).\n\n${worldCatalog(keys, parts)}` },
    { role: 'user', content: `Wish: ${WORLD_EXAMPLE.wish}` }, { role: 'assistant', content: JSON.stringify(orderLike(worldSchema(keys, parts), onlyKeys(WORLD_EXAMPLE.recipe, keys))) },
    { role: 'user', content: `The world now: ${JSON.stringify(recipeBrief(recipe, keys))}\nChange: ${clip(request, 400)}` },
  ];
  const keys = pickParts(request, { parts, size: (k) => promptTokens(build(k)) });
  return { keys, messages: build(keys), schema: worldSchema(keys, parts) };
}
export const reviseMessages = (recipe, request, opts) => revisePrompt(recipe, request, opts).messages;
// Changes a written world with the model: { recipe, notes } (the story, and the sections the change isn't
// about, are kept as they were). Rejects like helper.generate.
export async function reviseWorld(helper, recipe, request, { signal = null, onStep = null } = {}) {
  const { messages, schema, keys } = revisePrompt(recipe, request);
  const world = await helper.generate({
    messages, schema, maxTokens: WORLD_TOKENS, temperature: 0.6, signal,
    onProgress: (p) => onStep?.({ pass: 1, of: 1, ...p }),
  });
  const w = isObj(world) ? copy(world) : {};
  for (const k of sectionKeys()) if (!keys.includes(k) && !(k in w) && recipe?.[k] !== undefined) w[k] = copy(recipe[k]);
  w.story = recipe.story;
  if (recipe.world?.seed != null) w.world = { ...(isObj(w.world) ? w.world : {}), seed: recipe.world.seed };
  const out = repairRecipe({ ...w, format: 1 });
  // the plain words always count, whatever the model made of them
  const notes = [];
  bigWishes(out.recipe, String(request).toLowerCase(), notes);
  return notes.length ? { recipe: repairRecipe(out.recipe).recipe, notes: [...out.notes, ...notes] } : out;
}

// Without the model: a change in plain words, made to the recipe as far as the words go. { recipe, notes, changed }.
const MORE = /^(more|lots|plenty|add|extra|many|loads)$/, LESS = /^(less|fewer|smaller)$/, NONE = /^(no|without|remove|drop)$/;
export function tweakRecipe(recipe0, text) {
  const r = copy(recipe0), t = String(text || '').toLowerCase(), notes = [];
  const ws = t.match(/[a-z]+/g) || [];
  const set = (obj, k, v, what) => { obj[k] = v; notes.push(what); };
  // more / less / no + a thing the recipe weighs
  ws.forEach((w, i) => {
    const how = MORE.test(w) ? 'more' : LESS.test(w) ? 'less' : NONE.test(w) ? 'none' : null;
    if (!how) return;
    for (let j = i + 1; j <= i + 2 && j < ws.length; j++) {
      const nn = ws[j], n = nn.replace(/ves$/, 'f').replace(/ies$/, 'y').replace(/(ches|shes|xes)$/, (m) => m.slice(0, -2)).replace(/s$/, '');
      const val = (old, top = 3) => (how === 'none' ? 0 : how === 'more' ? Math.min(top, Math.max(2, (old ?? 1) + 1)) : Math.max(0.2, (old ?? 1) / 2));
      const say = (name) => `${how === 'none' ? 'No' : how === 'more' ? 'More' : 'Fewer'} ${name}.`;
      const biome = BIOMES.filter((b) => [b.key, b.name.toLowerCase()].some((x) => x === n || x === nn || x.startsWith(n)) || (n === 'snow' && /snow|tundra|ice|glacier/.test(b.key)) || (n === 'sand' && /desert|dunes/.test(b.key)));
      if (biome.length) { for (const b of biome) r.land.biomes[b.key] = val(r.land.biomes[b.key]); notes.push(say(biome.map((b) => b.name.toLowerCase()).join(', '))); return; }
      const landKey = { mountain: 'mountains', river: 'rivers', lake: 'lakes', tree: 'trees', forest: 'trees', plant: 'plants', flower: 'plants', cave: 'caves', ore: 'ores', volcano: 'volcanic', wonder: 'wonders', sea: 'ocean', ocean: 'ocean', water: 'ocean', island: 'ocean' }[n];
      if (landKey) return set(r.land, landKey, val(r.land[landKey], landKey === 'lakes' || landKey === 'ores' || landKey === 'volcanic' || landKey === 'wonders' ? 3 : 2), say(nn));
      if (n === 'monster' || n === 'enemy') { if (how === 'none') { r.creatures.hostile = false; notes.push('No monsters.'); } else { r.creatures.hostile = true; r.creatures.monsters = val(r.creatures.monsters); notes.push(say('monsters')); } return; }
      if (n === 'animal') return set(r.creatures, 'animals', val(r.creatures.animals), say('animals'));
      if (n === 'realm' || n === 'dwarf' || n === 'dwarve' || n === 'underground' || n === 'cavern') { r.realms = { ...copy(DEFAULT_RECIPE.realms), ...r.realms }; return set(r.realms, 'count', val(r.realms.count), say('deep realms')); }
      if (n === 'village') return set(r.places, 'villages', val(r.places.villages), say('villages'));
      if (n === 'town') return set(r.settlements, 'towns', val(r.settlements.towns), say('towns'));
      if (n === 'city' || nn === 'cities') return set(r.settlements, 'cities', val(r.settlements.cities), say('cities'));
      if (n === 'place') return set(r.places, 'places', val(r.places.places), say('places'));
      const mob = Object.keys(r.creatures.spawns || {}).concat(SPAWNABLE).find((k) => k === n || (MOBS[k]?.name || '').toLowerCase() === n);
      if (mob) { r.creatures.spawns = { ...r.creatures.spawns, [mob]: val(r.creatures.spawns?.[mob]) }; notes.push(say(`${(MOBS[mob]?.name || mob).toLowerCase()}s`)); return; }
      const gk = giantKey(n) || giantKey(nn);
      if (gk && (r.giants?.kinds?.[gk] || how === 'more')) {
        const g = r.giants = { ...copy(DEFAULT_RECIPE.giants), ...r.giants };
        g.kinds = { ...g.kinds, [gk]: val(g.kinds[gk]) };
        if (how === 'more') g.amount = Math.max(1, g.amount);
        notes.push(say(plural(GIANT_NAMES[gk])));
        return;
      }
      const kind = PLACE_KINDS.find((k) => k === n || (KIND_NAMES[k] || '').toLowerCase().startsWith(n));
      if (kind) { r.places.kinds = { ...r.places.kinds, [kind]: val(r.places.kinds?.[kind], BIG_PLACES.has(kind) ? 1 : 2) }; notes.push(say(placeName(kind))); return; }
    }
  });
  // bigger / smaller things
  const bigger = t.match(/\b(bigger|larger|taller|grander)\s+(\w+)/);
  if (bigger) {
    const gk = giantKey(bigger[2]);
    if (/^(city|cities|towns?)$/.test(bigger[2])) set(r.settlements, 'citySize', Math.min(4, (r.settlements.citySize || 1) + 1), 'Bigger cities.');
    else if (/^(realms?|caverns?|caves?)$/.test(bigger[2])) { r.realms = { ...copy(DEFAULT_RECIPE.realms), ...r.realms }; set(r.realms, 'size', Math.min(2, (r.realms.size || 1) + 0.5), 'Bigger deep realms.'); }
    else if (gk || /^(castles?|builds?|buildings?|structures?|things?)$/.test(bigger[2])) {
      const g = r.giants = { ...copy(DEFAULT_RECIPE.giants), ...r.giants };
      if (gk) g.kinds = { ...g.kinds, [gk]: Math.max(1, g.kinds[gk] || 0) };
      if (!Object.keys(g.kinds).length) for (const k of GIANT_KINDS) g.kinds[k] = 1;
      g.amount = Math.max(1, g.amount); g.scale = Math.min(3, (recipe0.giants?.amount > 0 ? g.scale : 1) + 1);
      notes.push(`${SCALE_WORDS[g.scale]} ${gk ? plural(GIANT_NAMES[gk]) : 'builds'}.`);
    }
  }
  bigWishes(r, t, notes);
  // plain wishes, as closestRecipe reads them
  if (/\b(no|without) (monsters|enemies|mobs)\b|\bpeaceful\b/.test(t) && r.creatures.hostile !== false) { r.creatures.hostile = false; notes.push('No monsters.'); }
  if (/\bcreative\b/.test(t) && r.rules.mode !== 'creative') { r.rules.mode = 'creative'; notes.push('Creative mode.'); }
  else if (/\bsurvival\b/.test(t) && r.rules.mode !== 'survival') { r.rules.mode = 'survival'; notes.push('Survival mode.'); }
  const ever = t.match(/\b(?:always|endless|eternal|forever) (winter|summer|spring|autumn|fall)\b/);
  if (ever) { r.seasons = { ...r.seasons, fixed: ever[1] === 'fall' ? 'autumn' : ever[1] }; notes.push(`Always ${r.seasons.fixed}.`); }
  if (/\b(stormy|storms|rainy|more rain)\b/.test(t)) { r.weather = { ...r.weather, frequency: { ...r.weather?.frequency, rain: 2, storm: 2 } }; notes.push('More rain and storms.'); }
  if (/\b(sunny|no rain)\b/.test(t)) { r.weather = { ...r.weather, frequency: { ...r.weather?.frequency, clear: 2.5, rain: 0.2, storm: 0.2 } }; notes.push('Mostly sunny.'); }
  for (const n of skyWords(t, r)) notes.push(`${n}.`);
  if (/\b(no|without) (story|quest)\b/.test(t) && r.story !== 'none') { r.story = 'none'; notes.push('No story.'); }
  const era = ERA_KEYS.find((k) => k !== 'frontier' && words(MATCH_WORDS[k]).slice(0, 4).filter((w) => !giantKey(w)).some((w) => new RegExp(`\\b${w}\\b`).test(t)));
  if (era && !r.settlements.eras?.[era]) { r.settlements.eras = { ...r.settlements.eras, [era]: 1.5 }; notes.push(`${ERA[era].name} settlements.`); }
  const name = String(text || '').match(/\b(?:call(?:ed)? it|name(?:d)? it|rename it(?: to)?)\s+["“]?([^"”.!,;]{2,32}?)(?=\s+(?:and|with|but|please)\b|["”.!,;]|$)/i);
  if (name) { r.name = name[1].trim(); r.world = { ...r.world, name: r.name }; notes.push(`Named ${r.name}.`); }
  const out = repairRecipe(r);
  return { recipe: out.recipe, notes, changed: notes.length > 0 };
}
