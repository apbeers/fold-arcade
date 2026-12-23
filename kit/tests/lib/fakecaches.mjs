// A stand-in for the browser's Cache Storage, for bots in plain Node: fakeCaches() → { open, keys, delete, match }
// with `all`, a Map of cache name → Map of URL → Response, to look inside.
export function fakeCaches() {
  const all = new Map();
  const urlOf = (r) => (typeof r === 'string' ? r : r.url || String(r));
  const wrap = (m) => ({
    match: async (r) => m.get(urlOf(r))?.clone(),
    put: async (r, res) => { m.set(urlOf(r), res); },
    delete: async (r) => m.delete(urlOf(r)),
    keys: async () => [...m.keys()].map((url) => ({ url })),
  });
  return {
    all,
    open: async (name) => { if (!all.has(name)) all.set(name, new Map()); return wrap(all.get(name)); },
    keys: async () => [...all.keys()],
    has: async (name) => all.has(name),
    delete: async (name) => all.delete(name),
  };
}
