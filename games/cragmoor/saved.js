// Cragmoor: the features' saved data, declared where each feature lives. game.js's save() and load()
// walk this list, so a feature adds saved data without touching game.js:
//
//   saved('book', { fresh: () => cleanBook(), clean: cleanBook, scope: 'player' });
//
//   key     the name in the save's JSON (and on S: S.book). Never rename one: saves keep the name.
//   fresh() the value for a world that never had it (older saves, new worlds)
//   clean(v, save)  the saved value (anything, maybe missing or damaged) to what the game uses; save
//           is the whole JSON save, for a field that depends on another (daily needs the day)
//   out(v)  optional: what to write, when it isn't the value itself (default: v ?? fresh())
//   scope   'world' (default): it belongs to the world. 'player': it's the player's own and goes with
//           them into shared worlds: their copy, or what the host kept for them (worlds.js playerState).
//
// The same field from an older save, with fresh()'s default or clean()ing whatever it held, needs no
// save version: only a change to what an existing field means does (formats.js F.saveSteps). Keys this
// version doesn't know (saved by a newer one) are kept and written back as they were (keepUnknown).
// Pure: no imports, so any module can declare its fields.

export const SAVED = new Map();     // key -> { key, fresh, clean, out, scope }

export function saved(key, { fresh = () => null, clean = (v) => v ?? fresh(), out = null, scope = 'world' } = {}) {
  if (SAVED.has(key)) throw new Error(`saved field ${key} is declared twice`);
  if (scope !== 'world' && scope !== 'player') throw new Error(`saved field ${key}: scope is 'world' or 'player'`);
  const f = { key, fresh, clean, out, scope };
  SAVED.set(key, f);
  return f;
}

// Each field's value as it goes into the save.
export function saveFields(S, only = null) {
  const d = {};
  for (const f of SAVED.values()) {
    if (only && f.scope !== only) continue;
    const v = S[f.key] ?? f.fresh();
    d[f.key] = f.out ? f.out(v) : v;
  }
  return d;
}

// Each field from a save (or a player's state) onto S; a field that isn't there gets clean(undefined).
// A field that can't be read starts fresh rather than stopping the world from opening.
export function loadFields(S, d, only = null) {
  for (const f of SAVED.values()) {
    if (only && f.scope !== only) continue;
    try { S[f.key] = f.clean(d?.[f.key], d || {}); } catch (e) { console.warn(`Cragmoor: saved ${f.key} not read`, e); S[f.key] = f.fresh(); }
  }
}

// The keys of `d` this version doesn't know (`known`: the keys it writes itself, besides the
// fields above), to be written back untouched: a phone a version behind keeps what a newer one saved.
export function keepUnknown(d, known) {
  const out = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const k of Object.keys(d)) if (!known.includes(k) && !SAVED.has(k)) out[k] = d[k];
  return out;
}
