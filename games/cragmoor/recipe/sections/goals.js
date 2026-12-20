// Recipe section 'goals': the goals a world sets its players (goals.js). On or off, built-in goals hidden or
// put first, and goals of the world's own: a name, a hint, and a check from a fixed set (has an item, placed
// a block, a count such as fish caught, found places, kinds of land, wonders, days lived, built-in goals done).
// Read as the game runs, so a change applies at once (a goal already done stays done). Its default is in
// recipes/base.js; a recipe without it has the goals as designed.

import { isObj, boolOf, text, slug, matchKey } from '../util.js';

export const key = 'goals';
export const order = 82;
export const existing = 'live';
// the built-in goals' ids (goals.js GOALS) and the checks a goal of the world's own may use (goals.js CHECKS)
export const BUILTIN = ['wood', 'planks', 'bench', 'pick', 'stone', 'torch', 'eat', 'bed', 'forge', 'iron', 'farm', 'animal', 'fish', 'map', 'village', 'home', 'bug', 'quest', 'enchant', 'lands', 'wonder', 'heart'];
export const CHECKS = ['has', 'placed', 'stat', 'found', 'lands', 'wonders', 'day', 'goals'];
export const MAX_OWN = 8;
const OWN = { type: 'object', additionalProperties: false, required: ['id', 'name', 'check'], properties: {
  id: { type: 'string', pattern: '^[a-z0-9_]{1,24}$' }, name: { type: 'string', maxLength: 40 }, how: { type: 'string', maxLength: 120, description: 'a hint' },
  check: { enum: CHECKS, description: 'has an item, placed a block, a stat count (eaten, planted, fish, bugs, decor, enchanted, harvested), found places (of a kind), kinds of land seen, wonders found, days lived, built-in goals done' },
  what: { type: 'string', maxLength: 40, description: 'the item, block, stat or place kind it names (empty: any)' }, n: { type: 'integer', minimum: 1, maximum: 999, description: 'how many' },
} };
export const schema = () => ({ type: 'object', additionalProperties: false, description: 'the goals players are set', properties: {
  on: { type: 'boolean', description: 'goals at all (false: none)' },
  hide: { type: 'array', maxItems: BUILTIN.length, items: { enum: BUILTIN }, description: 'built-in goals left out' },
  first: { type: 'array', maxItems: BUILTIN.length, items: { enum: BUILTIN }, description: 'built-in goals put first, in this order' },
  custom: { type: 'array', maxItems: MAX_OWN, items: OWN, description: 'the world\'s own goals, after the built-in ones' },
} });
const ids = (v, where, notes) => {
  const out = [];
  for (const k of Array.isArray(v) ? v : v == null ? [] : [v]) { const m = matchKey(String(k), BUILTIN); if (m && !out.includes(m)) out.push(m); else if (!m) notes.push(`${where}: "${k}" isn't a goal, so it was left out`); }
  return out;
};
export function before(r) { if (typeof r.goals === 'boolean') r.goals = { on: r.goals }; }
export function repair(out, ctx) {
  const { sec, notes, D } = ctx, G = sec.goals;
  out.goals.on = boolOf(G.on, D.goals.on, 'goals.on', notes);
  out.goals.hide = ids(G.hide, 'goals.hide', notes);
  out.goals.first = ids(G.first, 'goals.first', notes).filter((k) => !out.goals.hide.includes(k));
  out.goals.custom = [];
  for (const c of Array.isArray(G.custom) ? G.custom : G.custom == null ? [] : [G.custom]) {
    if (out.goals.custom.length >= MAX_OWN) { notes.push(`goals.custom: only ${MAX_OWN} goals are kept`); break; }
    const name = isObj(c) ? text(c.name, 40).trim() : '';
    const check = isObj(c) ? matchKey(String(c.check ?? ''), CHECKS) : null;
    if (!name || !check) { notes.push('goals.custom: a goal needs a name and a check (has, placed, stat, found, lands, wonders, day, goals): left out'); continue; }
    let id = slug(c.id || name).replace(/[^a-z0-9_]/g, '_').slice(0, 24) || 'goal';
    while (out.goals.custom.some((x) => x.id === id)) id = `${id.slice(0, 21)}_${out.goals.custom.length}`;
    const g = { id, name, check };
    const how = text(c.how, 120).trim(); if (how) g.how = how;
    const what = slug(c.what ?? '').replace(/[^a-z0-9_]/g, '_').slice(0, 40); if (what) g.what = what;
    const n = Math.round(Number(c.n)); g.n = Number.isFinite(n) ? Math.max(1, Math.min(999, n)) : 1;
    out.goals.custom.push(g);
  }
  for (const k of Object.keys(G)) if (!['on', 'hide', 'first', 'custom'].includes(k)) notes.push(`goals.${k} isn't a goals setting, so it was left out`);
}
export const catalog = ({ compact }) => [`## goals: on true/false, hide [goal ids], first [goal ids], custom [{ id, name, how, check ${CHECKS.join('|')}, what, n }]${compact ? '' : `; goal ids: ${BUILTIN.join(', ')}`}`];
export const makerLines = () => [`goals: on true/false, hide/first [${BUILTIN.join(', ')}], custom [{id, name, how, check ${CHECKS.join('/')}, what (item, block, stat or place kind), n}]`];
export const words = 'goal goals objective objectives quest quests task tasks challenge challenges achievement achievements aim aims milestone checklist';
