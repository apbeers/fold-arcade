// Changing a world already made, with the model (pure): the model writes only what changes (a patch), held to
// a schema of the parts that can change on that world (recipe.js existingClass through edit/change.js
// classOf: live, and new-land unless its land is from before land settings), from the sections' own compact
// schema, so it picks up any section added later; only the sections the change is about (maker/route.js), so
// patchPrompt fits PROMPT_BUDGET however many there are (bots/cragmoor-edit-world.mjs, cragmoor-maker.mjs).
// The answer is merged onto the world's recipe and goes through edit/change.js proposeChange (the sections'
// repair, locked parts refused) like any other change.

import { compactSchema, sectionOf, COMMON_ITEMS } from '../recipe.js';
import { classOf } from '../edit/change.js';
import { copy, isObj, clip, WORLD_TOKENS, promptTokens } from './prompts.js';
import { makerParts, pickParts } from './route.js';

// A field's class on world W (a made-up section in a test: its own `existing`).
const classIn = (p, f, W) => (sectionOf(p.key) ? classOf(p.key, f, W) : typeof p.existing === 'string' ? p.existing : p.existing?.[f] || 'locked');
// The parts that can change on world W: { section: [field, ...] } (in the recipe's order; keys: only those
// sections; parts: the maker's sections, route.js).
export function changeableParts(W, keys = null, parts = makerParts()) {
  const out = {};
  for (const p of parts) {
    const props = p.patch?.properties;
    if (!props || (keys && !keys.includes(p.key))) continue;
    const f = Object.keys(props).filter((k) => classIn(p, k, W) !== 'locked');
    if (f.length) out[p.key] = f;
  }
  return out;
}
const partSchema = (parts, key) => parts.find((p) => p.key === key)?.patch;
// The schema the model is held to: those parts only, none required (a patch says only what changes).
export function patchSchema(W, keys = null, parts = makerParts()) {
  const s = compactSchema(), props = {};
  for (const [sec, fields] of Object.entries(changeableParts(W, keys, parts))) {
    const S = partSchema(parts, sec);
    props[sec] = { type: 'object', additionalProperties: false, properties: Object.fromEntries(fields.map((f) => [f, S.properties[f]])) };
  }
  return { type: 'object', additionalProperties: false, properties: props, ...(s.$defs ? { $defs: s.$defs } : {}) };
}
// One line a part: what values it takes.
function valueHint(sc) {
  if (!sc) return '?';
  if (sc.enum) return sc.enum.map((v) => (v === null ? 'null' : v)).join('|');
  if (sc.type === 'boolean') return 'true/false';
  if (sc.type === 'number' || sc.type === 'integer') return `${sc.minimum}-${sc.maximum}`;
  if (sc.type === 'string') return sc.pattern ? '"#rrggbb" or ""' : 'text';
  if (sc.type === 'array') return `[[item, count]] items like ${COMMON_ITEMS.slice(0, 6).join(', ')}`;
  if (sc.type === 'object') {
    const keys = sc.properties ? Object.keys(sc.properties) : sc.propertyNames?.enum || [];
    const first = sc.properties ? Object.values(sc.properties)[0] : sc.additionalProperties;
    if (keys.length && Object.values(sc.properties || {}).every((v) => v.type === 'number')) return `{ ${keys.join('|')}: ${valueHint(first)} }`;
    if (sc.properties) return `{ ${Object.entries(sc.properties).map(([k, v]) => `${k} ${valueHint(v)}`).join(', ')} }`;
    return `{ ${keys.join('|')}: ${valueHint(first)} }`;
  }
  return '?';
}
export function patchCatalog(W, keys = null, parts = makerParts()) {
  const lines = ['PARTS YOU MAY CHANGE (anything else is fixed in this world):'];
  for (const [sec, fields] of Object.entries(changeableParts(W, keys, parts))) for (const f of fields) lines.push(`${sec}.${f}: ${valueHint(partSchema(parts, sec).properties[f])}`);
  return lines.join('\n');
}

export const PATCH_SYSTEM = `You change a Cragmoor world that already exists (a block game of exploring, building, farming and village life). Write ONLY the parts that change, as JSON, nothing else.
- Amounts: 0 none, 0.5 few, 1 normal, 2 more, 3 lots.
- "More" of something: about 2; "lots": 3; "less" or "fewer": about 0.5; "no" or "none": 0.
- Land parts (trees, plants, ores, caves, underground) only change land not made yet.
- Keep the world's name unless asked. Leave out anything not asked for.`;

export const PATCH_EXAMPLE = {
  now: { weather: { climate: 'normal' }, creatures: { monsters: 1 } },
  change: 'More rain and storms, fewer monsters, and more trees in new land',
  patch: { land: { trees: 2 }, creatures: { monsters: 0.5 }, weather: { frequency: { rain: 2, storm: 2 } } },
};

// What the world is now, in the parts that can change (only those not as designed would be shorter, but a
// small model changes numbers better when it sees them).
export function patchBrief(W, recipe, keys = null, parts = makerParts()) {
  const out = {};
  for (const [sec, fields] of Object.entries(changeableParts(W, keys, parts))) {
    const v = recipe?.[sec];
    if (!isObj(v)) continue;
    const o = {};
    for (const f of fields) {
      const x = v[f];
      if (x === undefined || (isObj(x) && !Object.keys(x).length) || (Array.isArray(x) && !x.length) || x === '') continue;
      o[f] = f === 'intro' ? clip(x, 80) : x;
    }
    if (Object.keys(o).length) out[sec] = o;
  }
  return out;
}
// The prompt: the rules, the parts of the sections the change is about that can change on this world (route.js:
// the asked-for ones while it fits; if none is named, as many as fit, in order), an example, the world now in
// those parts, and the change. { keys, messages, schema }.
export function patchPrompt(W, recipe, request, { parts = makerParts() } = {}) {
  const build = (keys) => [
    { role: 'system', content: `${PATCH_SYSTEM}\n\n${patchCatalog(W, keys, parts)}` },
    { role: 'user', content: `The world now: ${JSON.stringify(PATCH_EXAMPLE.now)}\nChange: ${PATCH_EXAMPLE.change}` },
    { role: 'assistant', content: JSON.stringify(PATCH_EXAMPLE.patch) },
    { role: 'user', content: `The world now: ${JSON.stringify(patchBrief(W, recipe, keys, parts))}\nChange: ${clip(request, 400)}` },
  ];
  const open = parts.filter((p) => changeableParts(W, [p.key], parts)[p.key]);
  const keys = pickParts(request, { parts: open, core: false, fill: true, size: (k) => promptTokens(build(k)) });
  return { keys, messages: build(keys), schema: patchSchema(W, keys, parts) };
}
export const patchMessages = (W, recipe, request, opts) => patchPrompt(W, recipe, request, opts).messages;
// A patch onto a recipe: groups merged, values replaced.
export function mergePatch(recipe, patch) {
  const out = copy(recipe);
  const merge = (a, b) => { for (const [k, v] of Object.entries(b)) { if (isObj(v) && isObj(a[k])) merge(a[k], v); else a[k] = copy(v); } };
  if (isObj(patch)) merge(out, patch);
  return out;
}
// The model's change to world W (recipe: as it is now): the recipe it wants, before proposeChange. Rejects
// like helper.generate.
export async function patchWorld(helper, W, recipe, request, { signal = null, onStep = null } = {}) {
  const { messages, schema } = patchPrompt(W, recipe, request);
  const patch = await helper.generate({
    messages, schema, maxTokens: Math.min(400, WORLD_TOKENS), temperature: 0.4, signal,
    onProgress: (p) => onStep?.({ pass: 1, of: 1, ...p }),
  });
  return { wanted: mergePatch(recipe, isObj(patch) ? patch : {}), patch: isObj(patch) ? patch : {} };
}
