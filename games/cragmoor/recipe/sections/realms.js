// Recipe section 'realms': the deep realms, towns in huge caverns far under ground (land 5 and later).
// One section of the world recipe (recipe/sections/index.js gathers them; recipe.js builds the whole format
// from them): its defaults, schema, repair, catalog lines, the world maker's line, the land settings it
// makes, and `existing`: what changing it means for a world already made (recipe/sections/_example.js).

import { DEFAULT_GEN, RANGE5, REALM_KINDS } from '../../worldgen.js';
import { ERA_KEYS } from '../../eras/index.js';
import { num, weights, isObj, squash, toNum, toBool, numberIn } from '../util.js';
import { REALM_FOLK, REALM_NUMS, REALM_WORDS, REALM_ALIAS, ERA_ALIAS } from '../parts.js';

export const key = 'realms';
export const order = 50;
export const existing = 'locked';   // planned from the seed with the land
export const lockedWhy = 'The deep realms are planned from the seed with the land: changed, they would move under land already made.';
export const homes = ['realmSize', 'realmDepth', 'realmKinds', 'realmFolk', 'realmHidden', 'folk'];
export const defaults = () => ({ count: DEFAULT_GEN.realms, size: DEFAULT_GEN.realmSize, depth: DEFAULT_GEN.realmDepth, kinds: {}, folk: DEFAULT_GEN.realmFolk, hidden: DEFAULT_GEN.realmHidden });
export function before(r) { if (typeof r.realms === 'number' || typeof r.realms === 'boolean') r.realms = { count: typeof r.realms === 'boolean' ? (r.realms ? 1 : 0) : r.realms }; }   // ("realms": 2, how many)
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'deep realms: towns in huge caverns far under ground, homes cut into the walls (new worlds)', properties: {
  count: num(...RANGE5.realms, 'how many deep realms'), size: num(...RANGE5.realmSize, 'how big their caverns are, and how many'), depth: num(...RANGE5.realmDepth, 'how deep they lie (2: down near the lava)'),
  kinds: weights(REALM_KINDS, 3, `kind of realm -> weight: ${REALM_KINDS.map((k) => `${k} (${REALM_WORDS[k]})`).join('; ')}`),
  folk: { enum: REALM_FOLK, description: "who builds them: deep (the deep folk's own look), eras (the world's eras), mixed, or an era" },
  hidden: num(...RANGE5.realmHidden, 'how many have no way in from the surface, found only by digging'),
} });
export function repair(out, ctx) {
  const { sec, notes, D } = ctx;
  const Rm = sec.realms;
  for (const [k, gk] of Object.entries(REALM_NUMS)) out.realms[k] = numberIn(Rm[k] ?? Rm[gk], D.realms[k], RANGE5[gk], `realms.${k}`, notes);
  let rk = Rm.kinds ?? Rm.realmKinds ?? Rm.kind;
  if (typeof rk === 'string') rk = rk.split(/\s*(?:,|\band\b|&|\+)\s*/);
  if (Array.isArray(rk)) rk = Object.fromEntries(rk.map((k) => [k, 1]));
  if (isObj(rk)) {
    const named = {};
    const realmKey = (k) => { const w = String(k).toLowerCase().match(/[a-z]+/g) || []; return REALM_KINDS.includes(w.join('')) ? w.join('') : w.map((x) => (REALM_KINDS.includes(x) ? x : REALM_ALIAS[x])).find(Boolean); };
    for (const [k, v] of Object.entries(rk)) { const key = realmKey(k); if (key) named[key] = Math.max(named[key] || 0, toNum(v) ?? (toBool(v) ? 1 : 0)); else notes.push(`realms.kinds: "${k}" isn't a kind of realm (${REALM_KINDS.join(', ')}), so it was left out`); }
    for (const k of REALM_KINDS) if (named[k] != null) { const n = Math.max(0, Math.min(3, named[k])); if (n !== named[k]) notes.push(`realms.kinds: ${k} ${named[k]} is outside 0 to 3: set to ${n}`); out.realms.kinds[k] = Math.round(n * 100) / 100; }
  } else if (rk != null) notes.push('realms.kinds should be kinds of realm and their weights, like { "forge": 2 }: every kind alike');
  const folk = Rm.folk ?? Rm.realmFolk;
  if (folk != null) {
    const f = squash(folk), era = ERA_KEYS.includes(f) ? f : ERA_ALIAS[f] || ERA_KEYS.find((e) => String(folk).toLowerCase().includes(e));
    if (REALM_FOLK.includes(f)) out.realms.folk = f;
    else if (/dwar|deep|own|native|default|none/.test(f)) out.realms.folk = 'deep';
    else if (/mix|both|some/.test(f)) out.realms.folk = 'mixed';
    else if (era) out.realms.folk = era;
    else if (/era|age|settle|world/.test(f)) out.realms.folk = 'eras';
    else notes.push(`realms.folk is deep, eras, mixed or an era (${ERA_KEYS.join(', ')}): the deep folk`);
  }
  for (const k of Object.keys(Rm)) if (!['count', 'size', 'depth', 'hidden', 'kinds', 'kind', 'folk', ...Object.values(REALM_NUMS), 'realmKinds', 'realmFolk'].includes(k)) notes.push(`realms.${k} isn't a realms setting, so it was left out`);

}
export function catalog({ line }) {
  const out = ['', `## realms (deep towns in caverns under ground): count 0-3, size 0.5-2, depth 0.5-2, hidden 0-1, folk ${REALM_FOLK.slice(0, 3).join('|')}|an era, kinds { kind: 0-3 }`];
  for (const k of REALM_KINDS) line(out, k, REALM_WORDS[k]);
  return out;
}
export function compact(s) { s.properties.realms.properties.kinds = { type: 'object', propertyNames: { enum: REALM_KINDS }, additionalProperties: { type: 'number', minimum: 0, maximum: 3 } }; }
// (only in a land 5 world's settings)
export function gen(r, g, D) {
  const rm = r.realms || D.realms;
  if (g.v >= 5) { for (const [k, gk] of Object.entries(REALM_NUMS)) g[gk] = rm[k]; g.realmKinds = { ...rm.kinds }; g.realmFolk = rm.folk; }
}
export function fromGen(g, r) {
  if (g.v >= 5) r.realms = { count: g.realms, size: g.realmSize, depth: g.realmDepth, kinds: { ...g.realmKinds }, folk: g.realmFolk, hidden: g.realmHidden };   // (the defaults' order)
}
const REALM_HINT = { forge: 'smiths, dwarven halls', ruined: 'empty: loot and danger' };
export const makerLines = () => [`realms (towns in huge caverns deep under ground, homes cut into the walls): count 0-3, size 0.5-2, depth 0.5-2, hidden 0-1 (no way in from above), folk deep/eras/mixed or an era; kinds (0-3) ${REALM_KINDS.map((k) => `${k}${REALM_HINT[k] ? ` (${REALM_HINT[k]})` : ''}`).join(', ')}`];
// The world maker's router (maker/route.js): words that mean a request is about this section, besides its own.
export const words = 'dwarf dwarves dwarven underground beneath below delve cavern caves hall halls mine miner gem tunnel subterranean';
// Lines added to the maker's rules when this section is in its prompt.
export const makerHints = () => ['Dwarves, mines or folk living under ground: realms count 2-3, with their kinds.'];
