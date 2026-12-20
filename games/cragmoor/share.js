// Sharing a world with a friend: as a file (the whole world: its save, its recipe and seed, and every block
// you changed), or as a short world code (the recipe and seed only: the same land, none of your builds),
// typed or shown as a QR code. Edit World → Share…, and Select World → Import….
//
// A world file is JSON: { kind: 'cragmoor-world', v: 1, name, at, gz } where gz is the gzip of the body (base64),
// or { ..., body } where the phone had no CompressionStream. The body: { save (game.save()'s JSON, any save
// version), records: [[key, value], ...] } (the world's k.db records without its id: 'format', 'changes' and
// chunks 'cx,cz'; typed arrays as { $ta, d: base64 }). Importing checks it all first, converts the save through
// the save-migration chain (formats.js) only to see that it can open, then writes it under a new id, the list
// entry last: a bad file never touches a world already on the phone.
// A world code: 'CRAG1.' + base64url of the deflated JSON { s: seed, k: built-in recipe key | r: recipe, n: name }
// ('CRAG0.' without compression).
import { S, kk, toast, newPlayer } from './state.js';
import { worldList, vault, memVault, landField } from './worlds.js';
import { F, upgradeSave, saveProblem } from './formats.js';
import { repairRecipe, recipeField, recipeFromGen, BUILTIN_RECIPES, DEFAULT_RECIPE } from './recipe.js';

export const WORLD_KIND = 'cragmoor-world';
const ALLOWED = /^(-?\d+,-?\d+|changes|format)$/;
export const MAX_FILE = 64 * 1024 * 1024;

// ---------------------------------------------------------------- bytes
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const TYPED = { Uint8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array };
export function encode(v) {
  if (ArrayBuffer.isView(v)) return { $ta: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]));
  return v;
}
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (typeof v.$ta === 'string' && typeof v.d === 'string') {
      const T = TYPED[v.$ta];
      if (!T) throw new Error('unknown data');
      const bytes = unb64(v.d);
      if (bytes.byteLength % T.BYTES_PER_ELEMENT) throw new Error('damaged data');
      return new T(bytes.buffer, 0, bytes.byteLength / T.BYTES_PER_ELEMENT);
    }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}
const canZip = () => typeof CompressionStream === 'function' && typeof Response === 'function';
async function zip(text, format = 'gzip') {
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
}
async function unzip(bytes, format = 'gzip') {
  if (typeof DecompressionStream !== 'function') throw new Error('This phone can’t open packed worlds');
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))).text();
}

// The phone's world storage (k.db; in Node the memory vault, keys included)
const db = () => kk?.db || { get: (k) => Promise.resolve(memVault.get(k)), set: (k, v) => Promise.resolve(memVault.set(k, structuredClone(v))), keys: (p) => Promise.resolve([...memVault.keys()].filter((k) => k.startsWith(p))) };

// ---------------------------------------------------------------- a world as a file
// Pack a world on this phone (not the one being played: it's on the title then). fresh: the sharer's things
// left behind (an empty bag, back at the start, full health). onProgress(0..1). Resolves { name, text, bytes }.
export async function packWorld(id, { fresh = false, onProgress = () => {} } = {}) {
  const save = await vault.get(`save:${id}`);
  if (!save || typeof save.seed !== 'number') throw new Error('That world isn’t on this phone any more');
  const out = structuredClone(save);
  if (fresh && out.player) {
    const np = newPlayer(), sp = Array.isArray(out.spawn) ? out.spawn : [out.player.x, out.player.y, out.player.z];
    Object.assign(out.player, { inv: np.inv, armor: np.armor, hand: 0, hp: np.hp, food: np.food, exhaust: 0, air: np.air, fx: {}, x: sp[0] + 0.5, y: sp[1], z: sp[2] + 0.5 });
    out.bed = null; out.dead = false;
  }
  const D = db(), keys = (await D.keys(`${id}:`)).map((k) => k.slice(id.length + 1)).filter((k) => ALLOWED.test(k));
  const records = [];
  for (let i = 0; i < keys.length; i++) {
    const v = await D.get(`${id}:${keys[i]}`);
    if (v != null) records.push([keys[i], encode(v)]);
    if (i % 32 === 0) { onProgress(0.8 * i / keys.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  const name = String(out.name || 'World').slice(0, 40);
  const bodyText = JSON.stringify({ save: out, records });
  onProgress(0.85);
  const head = { kind: WORLD_KIND, v: 1, name, at: new Date().toISOString(), seed: out.seed, chunks: records.filter(([k]) => k.includes(',')).length };
  const text = canZip() ? JSON.stringify({ ...head, gz: b64(await zip(bodyText)) }) : JSON.stringify({ ...head, body: JSON.parse(bodyText) });
  onProgress(1);
  return { name: `${name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'world'}.cragworld.json`, text, bytes: text.length };
}

// Read a world file: { name, save, records } or throws Error (in words for players). Nothing is written.
export async function readWorldFile(text) {
  let f;
  try { f = typeof text === 'string' ? JSON.parse(text) : null; } catch { f = null; }
  if (!f || f.kind !== WORLD_KIND) throw new Error('That file isn’t a shared Cragmoor world');
  if (!(f.v >= 1)) throw new Error('That world file is damaged');
  if (f.v > 1) throw new Error('That world was shared by a newer Cragmoor: update the game to open it');
  let body;
  try { body = f.gz ? JSON.parse(await unzip(unb64(f.gz))) : f.body; } catch (e) { throw new Error(e.message?.startsWith('This phone') ? e.message : 'That world file is damaged'); }
  if (!body || typeof body !== 'object' || !body.save || !Array.isArray(body.records)) throw new Error('That world file is damaged');
  // the save must open here (converted through every save version since), and its blocks be a format we know
  try {
    const d = upgradeSave(structuredClone(body.save));
    const bad = saveProblem(d);
    if (bad) throw new Error(bad);
  } catch (e) { throw new Error(e?.newer ? 'That world was saved by a newer Cragmoor: update the game to open it' : 'That world file is damaged'); }
  const records = [];
  let format = null;
  for (const r of body.records) {
    if (!Array.isArray(r) || typeof r[0] !== 'string' || !ALLOWED.test(r[0])) continue;
    let v;
    try { v = decode(r[1]); } catch { continue; }                 // a damaged record is left out (that ground is made fresh)
    if (r[0] === 'format') { format = v; continue; }
    if (r[0].includes(',') && !(v && ArrayBuffer.isView(v.b) && ArrayBuffer.isView(v.m))) continue;
    records.push([r[0], v]);
  }
  if (format && (typeof format !== 'object' || !(format.v >= 1))) format = null;
  if (format && format.v > F.world) throw new Error('That world was saved by a newer Cragmoor: update the game to open it');
  return { name: String(f.name || body.save.name || 'World').slice(0, 32), save: body.save, records, format };
}

// Add a read world file to this phone as a new world. Resolves its list entry.
export async function addSharedWorld(w, { name = null, onProgress = () => {} } = {}) {
  const have = new Set(worldList().map((e) => e.id));
  let id;
  do id = 'w' + Math.floor(Math.random() * 36 ** 6).toString(36); while (have.has(id) || id === S?.worldId);
  const D = db();
  for (let i = 0; i < w.records.length; i++) {
    await D.set(`${id}:${w.records[i][0]}`, w.records[i][1]);
    if (i % 32 === 0) { onProgress(i / w.records.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  if (w.format) await D.set(`${id}:format`, { v: w.format.v });
  const nm = String(name || `${w.name} (shared)`).slice(0, 32);
  const save = { ...structuredClone(w.save), worldId: id, name: nm, shared: false, chestChanged: {} };
  delete save.from;
  await vault.set(`save:${id}`, save);
  const entry = { id, name: nm, seed: save.seed, shared: false, mode: save.creative ? 'creative' : save.peaceful ? 'peaceful' : 'survival', day: (save.day || 0) + 1, at: Date.now() };
  kk.store.set('worlds', [entry, ...worldList().filter((e) => e.id !== id)]);
  onProgress(1);
  return entry;
}

// ---------------------------------------------------------------- world codes
const CODE = /CRAG([01])\.([A-Za-z0-9_-]{4,})/;
export async function worldCode(save) {
  // its recipe, or one made from its land (a world from before recipes)
  // (a world changed for land not made yet: the code makes the land as it was first made, edit/history.js,
  // so the friend's land round the start is this one's)
  const kept = recipeField(save?.recipe), g0 = landField(save?.gen);
  const recipe = (kept && save?.edits?.lands?.length > 1 && g0 && typeof g0 === 'object' ? repairRecipe(recipeFromGen(g0, kept)).recipe : kept) || (() => { const g = landField(save?.gen); return g && typeof g === 'object' ? repairRecipe(recipeFromGen(g, DEFAULT_RECIPE)).recipe : null; })();
  const bare = (r) => JSON.stringify({ ...r, world: { ...r.world, name: '', seed: '' } });   // (its name and seed aside)
  const same = recipe && BUILTIN_RECIPES.find((b) => bare(b.recipe) === bare(recipe));
  const data = { s: save.seed, ...(same ? { k: same.key } : recipe ? { r: recipe } : {}), n: String(save.name || '').slice(0, 32) };
  const text = JSON.stringify(data);
  if (canZip()) { try { return 'CRAG1.' + b64url(await zip(text, 'deflate-raw')); } catch { /* the plain one */ } }
  return 'CRAG0.' + b64url(new TextEncoder().encode(text));
}
export const findCode = (t) => CODE.exec(String(t || '').replace(/\s+/g, ''))?.[0] || null;
// A code back to { seed, recipe, name }, or null.
export async function readCode(t) {
  const m = CODE.exec(String(t || '').replace(/\s+/g, ''));
  if (!m) return null;
  try {
    const bytes = unb64url(m[2]);
    const d = JSON.parse(m[1] === '1' ? await unzip(bytes, 'deflate-raw') : new TextDecoder().decode(bytes));
    if (!Number.isFinite(d?.s)) return null;
    const recipe = d.k ? BUILTIN_RECIPES.find((b) => b.key === d.k)?.recipe : d.r;
    return { seed: Math.abs(Math.floor(d.s)) % 2 ** 31, recipe: recipe ? repairRecipe(recipe).recipe : null, name: typeof d.n === 'string' ? d.n.slice(0, 32) : '' };
  } catch { return null; }
}

// ---------------------------------------------------------------- the screens (kit/online.js's)
const ui = () => kk?.online?.ui;
const note = (text) => { if (S) S.notice = { text, t: 4 }; };
const pct = (f) => `${Math.round(f * 100)}%`;
const busy = { on: false };

export async function shareFile(id, { fresh = false } = {}) {
  if (!ui()?.saveFile) { toast('Sharing needs the app on a phone or computer', '#ffd08a'); return null; }
  if (busy.on) return null;
  busy.on = true;
  try {
    note('Packing the world… 0%');
    const f = await packWorld(id, { fresh, onProgress: (p) => note(`Packing the world… ${pct(p)}`) });
    S.notice = null;
    const mb = f.bytes > 1e6 ? `${(f.bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.bytes / 1e3))} KB`;
    const how = await ui().saveFile({ title: 'Share this world', help: `${f.name} (${mb}): your friend picks Import… → From a file on Select World to play it, with everything you built.`, name: f.name, text: f.text, type: 'application/json' });
    if (how) toast('World shared');
    return how;
  } catch (e) { S.notice = null; toast(e.message || 'The world couldn’t be packed', '#ff9a8a'); return null; } finally { busy.on = false; }
}

export async function importFile(done = () => {}) {
  if (!ui()?.openFile) { toast('Importing needs the app on a phone or computer', '#ffd08a'); return null; }
  const f = await ui().openFile({ title: 'Import a world', help: 'A .cragworld.json file a friend shared (Edit World → Share…). It’s added as a new world; your worlds stay as they are.', accept: '.json,application/json,text/plain', maxBytes: MAX_FILE }).catch(() => null);
  if (!f) return null;
  try {
    note('Opening the world…');
    const w = await readWorldFile(f.text);
    const name = await ui().askName?.({ title: 'Name the world', value: `${w.name} (shared)`, help: 'What to call it on this phone.', button: 'Import', placeholder: 'World name' }).catch(() => null);
    if (name === null) { S.notice = null; return null; }
    const e = await addSharedWorld(w, { name: name?.trim() || null, onProgress: (p) => note(`Importing… ${pct(p)}`) });
    S.notice = null;
    toast(`${e.name} imported`, '#c8f0a0');
    done(e);
    return e;
  } catch (e) { S.notice = null; toast(e.message || 'That world couldn’t be imported', '#ff9a8a'); return null; }
}

export async function shareCode(id) {
  if (!ui()?.showCode) { toast('Codes need the app on a phone or computer', '#ffd08a'); return; }
  const save = await vault.get(`save:${id}`);
  if (!save) return;
  const code = await worldCode(save);
  await ui().showCode({ title: `World code: ${save.name || 'World'}`, code, help: 'The same land and recipe from this seed, without your builds. Your friend picks Import… → From a code and scans it or types it.' });
}

export async function importCode(create) {
  if (!ui()?.scanCode) { toast('Codes need the app on a phone or computer', '#ffd08a'); return null; }
  const t = await ui().scanCode({ title: 'Enter a world code', help: 'Scan a friend’s world code, or type or paste it (it starts CRAG).', placeholder: 'CRAG1.…', button: 'Make world', check: findCode }).catch(() => null);
  if (!t) return null;
  const c = await readCode(t);
  if (!c) { toast('That world code isn’t right: check it and try again', '#ff9a8a'); return null; }
  create(c);
  return c;
}
