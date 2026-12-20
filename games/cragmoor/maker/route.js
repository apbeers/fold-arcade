// The world maker's sections, routed (pure): the on-phone model reads at most 4,096 tokens, too few for every
// recipe section's parts at once, so each prompt carries only the sections the player's words are about. A
// cheap keyword router (no model pass) scores each section by its words (its key, its `words`, the words of
// its maker line and its fields' names) against the request; the maker's required sections always come
// (`makerRequired`: what a world needs), then the asked-for ones by score while the prompt fits ROUTE_BUDGET.
// A section left out keeps its defaults (Make a world) or stays as it is (Change world): so prompts stay the
// same size however many sections the recipe grows. Used by maker/prompts.js, maker/revise.js, maker/patch.js;
// checked by bots/cragmoor-maker.mjs (30 more sections simulated, every mode still fits).

import { SECTIONS, compactSchema, makerSchemaRules, makerSections } from '../recipe.js';

// Prompts are fitted under this (rough tokens): PROMPT_BUDGET's headroom, and room for the model counting JSON
// as more tokens than four letters each (×1.3 + the answer stays under the context).
export const ROUTE_BUDGET = 2400;

const STOP = new Set(('the and for with from how many much more less few each into off only one its are what that this very all any '
  + 'null true false text item items count weight normal own big lots none like when their them they who per there not was '
  + 'make made world worlds wish want have has some than too just also').split(' '));
export const stem = (w) => w.replace(/(ies|es|s|y)$/, '');
// A text's words, as stems (camelCase split: dayLength → day, length).
export function wordsOf(text) {
  const out = new Set();
  for (const w of String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z]+/g) || []) if (w.length > 2 && !STOP.has(w)) out.add(stem(w));
  return out;
}

// The maker's whole schema (pass 1): the recipe's compact schema without the story or a seed, each section's
// own rules (makerSchema, makerRequired), name and about first.
export function fullWorldSchema() {
  const s = compactSchema();
  delete s.properties.story;
  delete s.properties.format;
  const { required, order } = makerSchemaRules(s);
  delete s.$defs;
  const p = s.properties;
  p.name = { type: 'string', maxLength: 32 };
  p.about = { type: 'string', maxLength: 120 };
  s.required = required;
  const props = {};
  for (const k of order) if (k in p) props[k] = p[k];
  for (const k of Object.keys(p)) if (!(k in props)) props[k] = p[k];
  s.properties = props;
  return s;
}

// The sections the maker can write, as parts: { key, core, lines, hints, words, schema (the maker's), patch
// (the compact schema, for changes), existing, at (place in the schema's order) }. A test may add made-up ones.
let PARTS = null;
export function makerParts() {
  if (PARTS) return PARTS;
  const ws = fullWorldSchema(), cs = compactSchema(), at = Object.keys(ws.properties);
  PARTS = makerSections().map((s) => {
    const lines = s.makerLines?.() || [];
    const fields = Object.keys(cs.properties[s.key]?.properties || {});
    return {
      key: s.key, core: ws.required.includes(s.key), lines, hints: s.makerHints?.() || [],
      words: wordsOf([s.key, s.words || '', ...lines, ...fields].join(' ')),
      schema: ws.properties[s.key], patch: cs.properties[s.key], existing: s.existing, at: at.indexOf(s.key),
    };
  });
  return PARTS;
}
export const sectionKeys = () => SECTIONS.map((s) => s.key);

// How much a request is about each part: [{ part, score }] for those it names, best first.
export function routeParts(text, parts = makerParts()) {
  const asked = wordsOf(text);
  const out = [];
  parts.forEach((part, i) => {
    let score = 0;
    for (const w of asked) if (part.words.has(w)) score += 1;
    if (asked.has(stem(part.key))) score += 3;
    if (score) out.push({ part, score, i });
  });
  return out.sort((a, b) => b.score - a.score || a.i - b.i);
}

// The parts a prompt carries: the core ones (if `core`), then the asked-for ones best first while
// `size(keys)` (the whole prompt's tokens) stays under budget; with `fill`, when nothing was asked for, the
// rest in order while they fit. Keys come back in the parts' order.
export function pickParts(text, { parts = makerParts(), core = true, fill = false, size, budget = ROUTE_BUDGET } = {}) {
  const keys = core ? parts.filter((p) => p.core).map((p) => p.key) : [];
  const asked = routeParts(text, parts).map((x) => x.part).filter((p) => !keys.includes(p.key));
  const more = asked.length || !fill ? asked : parts.filter((p) => !keys.includes(p.key));
  for (const p of more) if (size([...keys, p.key]) < budget) keys.push(p.key);
  return parts.filter((p) => keys.includes(p.key)).map((p) => p.key);
}
