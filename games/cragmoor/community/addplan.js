// Community: adding to your world from the chat, the plan. The player says what they'd like near them ("a small
// fishing hut by this lake", "a ruined tower on that hill", "a village of 5 houses here") and the on-phone model
// writes a small plan, held to a schema: a name and a few pieces, each one of the building pieces the game
// already has (the towns' and community/pieces.js's: a house, hut, tower, ruin, well, farm, pen, garden,
// wall, bridge, harbour, lighthouse, hall, statue, lamp, stall, tavern, temple, library) at an offset from the
// spot the player looks at (dx right, dz ahead), turned a quarter at a time. The game repairs the answer
// (unknown pieces named the nearest kind, offsets clamped, pieces kept apart, the recipe's community.addPieces
// at most) and, without a model, makes a plan from the words itself. Pure: the world is only read for where
// the water is (said to the model as "water ahead/left/right/behind"). addplace.js turns a plan into blocks.
//
//   ADD_SYSTEM, addMessages(text, ctx), addSchema(max)   the model's prompt and schema (fits PROMPT_BUDGET)
//   repairPlan(raw, max)                                  anything in -> { name, pieces: [{ piece, dx, dz, turn }], notes }
//   wordsPlan(text, ctx)                                  the plan from the words alone (no model)

import { KINDS } from '../towns/plans.js';
import './pieces.js';

export const PIECES = ['house', 'hut', 'tower', 'ruin', 'well', 'farm', 'pen', 'garden', 'wall', 'bridge', 'harbour', 'lighthouse', 'hall', 'statue', 'lamp', 'stall', 'tavern', 'temple', 'library'];
const ALIAS = { cottage: 'house', home: 'house', cabin: 'hut', shack: 'hut', shed: 'hut', hovel: 'hut', watchtower: 'tower', keep: 'tower', ruins: 'ruin', ruined: 'ruin', field: 'farm', fields: 'farm', crops: 'farm', paddock: 'pen', fence: 'pen', flowers: 'garden', park: 'garden', dock: 'harbour', pier: 'harbour', jetty: 'harbour', wharf: 'harbour', port: 'harbour', harbor: 'harbour', beacon: 'lighthouse', townhall: 'hall', monument: 'statue', lantern: 'lamp', lamppost: 'lamp', market: 'stall', shop: 'stall', inn: 'tavern', pub: 'tavern', shrine: 'temple', church: 'temple', chapel: 'temple', books: 'library' };
export const SIZE = (p) => KINDS[p]?.size || [5, 5];
const SPAN = 28;                          // pieces stand within this of the spot (dx, dz)
const clampI = (v, lo, hi, d = 0) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
export function pieceOf(v) {
  const s = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (PIECES.includes(s)) return s;
  if (ALIAS[s]) return ALIAS[s];
  const hit = PIECES.find((p) => s.includes(p)) || Object.keys(ALIAS).find((a) => s.includes(a));
  return hit ? (PIECES.includes(hit) ? hit : ALIAS[hit]) : null;
}

export function addSchema(max = 8) {
  return { type: 'object', additionalProperties: false, required: ['name', 'pieces'], properties: {
    name: { type: 'string', maxLength: 40, description: 'a short name for what is built' },
    pieces: { type: 'array', minItems: 1, maxItems: max, items: { type: 'object', additionalProperties: false, required: ['piece', 'dx', 'dz'], properties: {
      piece: { enum: PIECES }, dx: { type: 'integer', minimum: -SPAN, maximum: SPAN }, dz: { type: 'integer', minimum: -SPAN, maximum: SPAN }, turn: { type: 'integer', minimum: 0, maximum: 3 },
    } } },
  } };
}
const SIZES = () => PIECES.map((p) => `${p} ${SIZE(p).join('x')}`).join(', ');
export const ADD_SYSTEM = () => `You plan small builds for a cosy block game, made only of the game's own pieces. The spot the player looks at is dx 0, dz 0; dx is to their right (negative: left), dz is ahead of them (negative: behind). A piece's dx, dz is its middle; keep pieces apart by their sizes (no overlaps) and within ${SPAN} blocks. turn 0-3 turns it a quarter each. A harbour and a bridge go out over the water, so put them on the water's side. Use as few pieces as the request needs. Answer JSON only: {"name": "...", "pieces": [{"piece": "...", "dx": 0, "dz": 0, "turn": 0}]}.
PIECES (width x depth): ${SIZES()}.`;
export const ADD_EXAMPLE = { ask: 'a little fishing spot by the lake', water: 'water ahead', plan: { name: 'Fishing spot', pieces: [{ piece: 'hut', dx: -4, dz: 0, turn: 0 }, { piece: 'harbour', dx: 1, dz: 8, turn: 0 }, { piece: 'lamp', dx: 2, dz: 2, turn: 0 }] } };
// ctx: { water: 'water ahead' | ... | 'no water near', ground: 'flat' | 'a hill' }
export function addMessages(text, ctx = {}, max = 8) {
  return [
    { role: 'system', content: `${ADD_SYSTEM()}\nAt most ${max} pieces.` },
    { role: 'user', content: `Here: ${ADD_EXAMPLE.water}. Build: ${ADD_EXAMPLE.ask}` },
    { role: 'assistant', content: JSON.stringify(ADD_EXAMPLE.plan) },
    { role: 'user', content: `Here: ${ctx.water || 'no water near'}${ctx.ground ? `, ${ctx.ground}` : ''}. Build: ${String(text).slice(0, 300)}` },
  ];
}

// Anything in, a plan out: pieces the game has, in range, apart, at most max
export function repairPlan(raw, max = 8) {
  const notes = [];
  let o = raw;
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { o = {}; } }
  if (Array.isArray(o)) o = { pieces: o };
  if (!o || typeof o !== 'object') o = {};
  const list = Array.isArray(o.pieces) ? o.pieces : Array.isArray(o.items) ? o.items : [];
  const out = [];
  for (const q of list) {
    if (!q || typeof q !== 'object') continue;
    const p = pieceOf(q.piece ?? q.kind ?? q.type);
    if (!p) { notes.push(`"${String(q.piece ?? '').slice(0, 20)}" isn't a piece the game has, so it was left out`); continue; }
    if (out.length >= max) { notes.push(`only ${max} pieces at once`); break; }
    out.push({ piece: p, dx: clampI(q.dx ?? q.x, -SPAN, SPAN), dz: clampI(q.dz ?? q.z, -SPAN, SPAN), turn: clampI(q.turn ?? q.rot, 0, 3) & 3 });
  }
  if (!out.length) { out.push({ piece: 'hut', dx: 0, dz: 0, turn: 0 }); notes.push('nothing the game could build was asked for, so it’s a hut'); }
  spread(out);
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 40) : nameOf(out);
  return { name, pieces: out, notes };
}
// pieces pushed apart until no two footprints overlap (with a block's gap)
export function spread(ps) {
  const box = (q) => { const [w, d] = SIZE(q.piece), r = q.turn & 1; const hw = (r ? d : w) / 2 + 1, hd = (r ? w : d) / 2 + 1; return [q.dx - hw, q.dz - hd, q.dx + hw, q.dz + hd]; };
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 1; i < ps.length; i++) for (let j = 0; j < i; j++) {
      const a = box(ps[i]), b = box(ps[j]);
      if (a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1]) continue;
      const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (ox < oz) ps[i].dx += Math.ceil(ox) * (ps[i].dx >= ps[j].dx ? 1 : -1); else ps[i].dz += Math.ceil(oz) * (ps[i].dz >= ps[j].dz ? 1 : -1);
      moved = true;
    }
    if (!moved) break;
  }
  for (const q of ps) { q.dx = Math.max(-SPAN - 8, Math.min(SPAN + 8, q.dx)); q.dz = Math.max(-SPAN - 8, Math.min(SPAN + 8, q.dz)); }
  return ps;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export function nameOf(ps) {
  const n = ps.filter((q) => q.piece === 'house').length;
  if (n >= 3) return `A hamlet of ${n} houses`;
  return cap(KINDS[ps[0].piece]?.name.replace(/^an? /, '') || 'Something new');
}

// ---- without a model: the words alone
const NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3, several: 4 };
export function wordsPlan(text, ctx = {}, max = 8) {
  const s = String(text || '').toLowerCase();
  const wet = /water|lake|sea|river|shore|coast|beach|pond/.test(s) || (ctx.waterDir != null && /fish|boat|harbou?r|pier|dock/.test(s));
  const wd = ctx.waterDir ?? 1;                           // 0 ahead, 1 right, 2 behind, 3 left
  const toward = (n) => [[0, n], [n, 0], [0, -n], [-n, 0]][wd];
  const ps = [];
  const countOf = (word) => { const m = new RegExp(`(\\d+|${Object.keys(NUMS).join('|')})\\s+(?:\\w+\\s+)?${word}`).exec(s); return m ? (+m[1] || NUMS[m[1]] || 1) : 0; };
  if (/village|hamlet|settlement|houses/.test(s)) {
    const n = Math.max(2, Math.min(max - 1, countOf('house') || countOf('home') || countOf('cottage') || 4));
    ps.push({ piece: 'well', dx: 0, dz: 0, turn: 0 });
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ps.push({ piece: 'house', dx: Math.round(Math.cos(a) * 11), dz: Math.round(Math.sin(a) * 11), turn: i & 3 }); }
  } else {
    const words = s.split(/[^a-z]+/).filter(Boolean);
    const seen = new Set();
    for (let i = 0; i < words.length; i++) {
      let p = pieceOf(words[i]);
      if (words[i] === 'ruined' || words[i] === 'ruin') { p = 'ruin'; if (words[i + 1] === 'tower') i++; }
      if (!p || (seen.has(p) && p !== 'house')) continue;
      seen.add(p);
      const n = Math.min(max - ps.length, Math.max(1, countOf(words[i]) || 1));
      for (let k = 0; k < n; k++) ps.push({ piece: p, dx: k * 9, dz: 0, turn: 0 });
    }
    if (/fish/.test(s) && !ps.length) ps.push({ piece: 'hut', dx: 0, dz: 0, turn: 0 });
    if (/fish/.test(s) && wet && !ps.some((q) => q.piece === 'harbour')) { const [dx, dz] = toward(9); ps.push({ piece: 'harbour', dx, dz, turn: 0 }); }
  }
  for (const q of ps) if (q.piece === 'harbour' || q.piece === 'bridge') { const [dx, dz] = toward(8); q.dx = dx; q.dz = dz; }
  return repairPlan({ pieces: ps.slice(0, max) }, max);
}
