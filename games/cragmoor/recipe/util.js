// World recipes' small helpers (pure): reading loose values (numbers as words, yes/no), matching loosely named
// keys, weighing maps, clamping numbers with a note, and the JSON Schema shorthands the sections use.

export const copy = (v) => JSON.parse(JSON.stringify(v));
export const TOOL_TIERS = ['wood', 'stone', 'copper', 'iron', 'sunstone'];
export const num = (lo, hi, about) => ({ type: 'number', minimum: lo, maximum: hi, description: about });
export const str = (about, maxLength = 200) => ({ type: 'string', maxLength, description: about });
export const weights = (keys, hi, about) => ({ type: 'object', description: about, properties: Object.fromEntries(keys.map((k) => [k, { type: 'number', minimum: 0, maximum: hi }])), additionalProperties: false });
export const lines = (about) => ({ type: 'array', items: { type: 'string', maxLength: 400 }, description: about });
export const kit = (about) => ({ type: 'array', maxItems: 12, description: about, items: { type: 'array', prefixItems: [{ $ref: '#/$defs/item' }, { type: 'integer', minimum: 1, maximum: 64 }], minItems: 2, maxItems: 2 } });
export const flags = { type: 'object', additionalProperties: { type: 'string' }, description: '{ choiceId: optionId }' };
export const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const slug = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^\w:.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
export const squash = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9:]/g, '');
export const WORDS = { none: 0, off: 0, no: 0, zero: 0, never: 0, false: 0, few: 0.5, fewer: 0.6, less: 0.6, little: 0.4, some: 0.8, normal: 1, default: 1, on: 1, yes: 1, true: 1, more: 1.6, many: 2, lots: 2.2, loads: 3, max: 3, tons: 3, short: 0.6, shorter: 0.6, half: 0.5, long: 1.6, longer: 1.6, double: 2, twice: 2 };
export function toNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') { const t = v.trim().toLowerCase(); if (t !== '' && Number.isFinite(+t)) return +t; if (t in WORDS) return WORDS[t]; const p = t.match(/^(\d+(?:\.\d+)?)\s*%$/); if (p) return +p[1] / 100; }
  return null;
}
export function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') { const t = v.trim().toLowerCase(); if (['true', 'yes', 'on', '1'].includes(t)) return true; if (['false', 'no', 'off', '0', 'none'].includes(t)) return false; }
  return null;
}
export const text = (v, n) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join('\n') : '').replace(/\r/g, '').slice(0, n);
export function lineList(v, n = 40, len = 400) {
  if (typeof v === 'string') v = [v];
  return Array.isArray(v) ? v.map((x) => text(x, len)).filter((x) => x.trim()).slice(0, n) : [];
}
// a key named loosely ("Salt Flats", "salt_flats", "Witch hut") -> one of `keys`, by key or by name
export function matchKey(k, keys, names = {}) {
  if (keys.includes(k)) return k;
  const s = squash(k);
  for (const key of keys) if (squash(key) === s || squash(names[key]) === s) return key;
  for (const key of keys) if (s.length > 3 && (squash(names[key]).startsWith(s) || s.startsWith(squash(key)))) return key;
  return null;
}
export function weighMap(v, keys, names, hi, where, notes, clampBig = null) {
  const out = {};
  if (v == null) return out;
  if (Array.isArray(v)) {          // a list of kinds: those on (and nothing said of the rest)
    for (const k of v) { const key = matchKey(String(k), keys, names); if (key) { const w = Math.min(1.6, clampBig?.(key) ?? hi); if (w !== 1) out[key] = w; } else notes.push(`${where}: "${k}" isn't something the game has, so it was left out`); }
    return out;
  }
  if (!isObj(v)) { notes.push(`${where} should be a list of names and numbers: left as designed`); return out; }
  for (const [k, w] of Object.entries(v)) {
    const key = matchKey(k, keys, names);
    if (!key) { notes.push(`${where}: "${k}" isn't something the game has, so it was left out`); continue; }
    let n = toNum(w);
    if (n == null) { notes.push(`${where}: ${key} should be a number: left as designed`); continue; }
    const top = clampBig?.(key) ?? hi;
    if (n > top || n < 0) { notes.push(`${where}: ${key} ${n} is outside 0 to ${top}: set to ${Math.max(0, Math.min(top, n))}`); n = Math.max(0, Math.min(top, n)); }
    if (n !== 1) out[key] = Math.round(n * 100) / 100;
  }
  return out;
}
export function numberIn(v, d, [lo, hi], where, notes) {
  if (v === undefined) return d;
  const n = toNum(v);
  if (n == null) { notes.push(`${where} should be a number: set to ${d}`); return d; }
  if (n < lo || n > hi) { const c = Math.max(lo, Math.min(hi, n)); notes.push(`${where} ${n} is outside ${lo} to ${hi}: set to ${c}`); return Math.round(c * 100) / 100; }
  return Math.round(n * 100) / 100;
}
export function boolOf(v, d, where, notes) {
  if (v === undefined) return d;
  const b = toBool(v);
  if (b == null) { notes.push(`${where} should be true or false: set to ${d}`); return d; }
  return b;
}
export const colour = (v) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim()) ? `#${v.trim().replace('#', '').toLowerCase()}` : '');
export const SIZE_WORDS = { small: 0.6, tiny: 0.5, little: 0.6, normal: 1, medium: 1, big: 1.5, bigger: 1.5, large: 1.5, vast: 2, great: 2, grand: 2, huge: 3, giant: 3, gigantic: 3.5, massive: 3, enormous: 3.5, immense: 3.5, colossal: 4, titanic: 4, mega: 4, epic: 3.5 };
export const sizeWord = (t) => { let best = null; for (const w of String(t).toLowerCase().match(/[a-z]+/g) || []) if (SIZE_WORDS[w] != null) best = Math.max(best ?? 0, SIZE_WORDS[w]); return best; };
// A flat section of plain settings, repaired field by field from a spec: { field: [lo, hi] (a number), 'bool',
// or a list of words (one of them, matched loosely) }. Unknown fields are left out with a note; a field's
// default is the base game's (D[key]). The fields named in `skip` are the section's own to repair.
export function plainFields(out, ctx, key, spec, skip = []) {
  const { sec, notes, D } = ctx, given = sec[key], o = out[key], d = D[key];
  for (const [f, s] of Object.entries(spec)) {
    if (s === 'bool') o[f] = boolOf(given[f], d[f], `${key}.${f}`, notes);
    else if (typeof s[0] === 'number') o[f] = numberIn(given[f], d[f], s, `${key}.${f}`, notes);
    else if (given[f] !== undefined) {
      const m = matchKey(String(given[f]), s);
      if (m) o[f] = m; else notes.push(`${key}.${f} is one of ${s.join(', ')}: left as ${d[f]}`);
    }
  }
  for (const f of Object.keys(given)) if (!(f in spec) && !skip.includes(f)) notes.push(`${key}.${f} isn't a ${key} setting, so it was left out`);
}
// The JSON Schema of such a spec: number ranges, booleans and word lists, each with its words from `about`.
export const plainSchema = (spec, about) => Object.fromEntries(Object.entries(spec).map(([f, s]) => [f,
  s === 'bool' ? { type: 'boolean', description: about[f] } : typeof s[0] === 'number' ? num(s[0], s[1], about[f]) : { enum: s, description: about[f] }]));
