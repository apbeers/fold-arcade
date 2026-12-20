// Cragmoor's land 4 (gen/, eras/): the eras' villages, towns and cities. Every era registered is complete and
// builds in every kind of land it allows; cities have roads joined to their centre, shops with traders,
// furnished rooms and lamps, and no two buildings alike; the default recipe stays light and the busier worlds
// are recipes; every built-in era recipe makes a world that plays; every new world comes from a recipe;
// the older lands don't move; the world maker knows the eras within its budget; guests and online servers
// get land 4 worlds right.
//
//   node tools/tests/bots/cragmoor-eras.mjs

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGame, check, done, cpuMs } from '../lib/kit-stub.mjs';
import { fakeNet, fakeDb, joinCopies, until } from '../lib/twocopies.mjs';
import { CHUNK, SEA, B, BLOCKS, isKnownBlock } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, presetGen, PRESETS, newWorldGen, cleanGen, erasOf } from '../../../games/cragmoor/worldgen.js';
import { col, flatEnough, bigSite } from '../../../games/cragmoor/sites.js';
import { ERAS, ERA_KEYS, GROUPS, groupOf, paletteFor, ERA_PLACE_KINDS, ERA_ROLES } from '../../../games/cragmoor/eras/index.js';
import { TRADES } from '../../../games/cragmoor/eras/trades.js';
import { settlementAt } from '../../../games/cragmoor/gen/settlements.js';
import { buildSettlement } from '../../../games/cragmoor/gen/build.js';
import { stageList } from '../../../games/cragmoor/gen/index.js';
import { makeChunk } from '../../../games/cragmoor/gen/chunk.js';
import { DECOR_BLOCKS } from '../../../games/cragmoor/furniture.js';
import { OFFERS } from '../../../games/cragmoor/villagers.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { BUILTIN_RECIPES, builtinRecipe, recipeGen, DEFAULT_RECIPE, repairRecipe, recipeCatalog, STORY_PLACE_KINDS, ROLE_KEYS } from '../../../games/cragmoor/recipe.js';
import { worldMessages, promptTokens, PROMPT_BUDGET, closestRecipe } from '../../../games/cragmoor/maker.js';
import { welcomeWf, LAND_WF } from '../../../games/cragmoor/together.js';
import { GEN_VERSION } from '../../../games/cragmoor/worldgen.js';   // new worlds: land 5, land 4 with the deep realms
import { F } from '../../../games/cragmoor/formats.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const DECOR_IDS = new Set(Object.values(DECOR_BLOCKS));
const lit = (id) => id > 0 && (BLOCKS[id]?.light || 0) > 0;
const G4 = (eras, more = {}) => ({ ...landDefaults(4), eras, towns: 1, cities: 1, story: false, ...more });

// ---------------------------------------------------------------- building a settlement on its own
// Its chunks: the ground (stages shape and ground), then the settlement over it, block by block in a map.
function buildAll(seed, s, G) {
  const [shape, ground] = stageList();
  const chunks = new Map();
  let ms = 0;
  for (let cz = Math.floor(s.z0 / CHUNK); cz <= Math.floor(s.z1 / CHUNK); cz++) for (let cx = Math.floor(s.x0 / CHUNK); cx <= Math.floor(s.x1 / CHUNK); cx++) {
    const ctx = makeChunk(seed, cx, cz, G);
    shape.chunk(ctx); ground.chunk(ctx);
    const t = cpuMs();
    buildSettlement(ctx.w, s, ctx.colAt, seed, G);
    ms += cpuMs() - t;
    chunks.set(`${cx},${cz}`, ctx);
  }
  let h = 2166136261;
  for (const c of chunks.values()) for (let i = 0; i < c.blocks.length; i += 3) h = Math.imul(h ^ c.blocks[i] ^ (c.meta[i] << 16), 16777619);
  const get = (x, y, z) => { const c = chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`); if (!c || y < 0 || y > 255) return -1; return c.blocks[(x - c.x0) + (z - c.z0) * CHUNK + y * 256]; };
  return { get, ms: ms / chunks.size, n: chunks.size, hash: (h >>> 0).toString(16) };
}
// What stands on a lot: its blocks above the floor, counted
function lotBlocks(get, L, up = 14) {
  const count = new Map();
  for (let x = L.x0; x <= L.x1; x++) for (let z = L.z0; z <= L.z1; z++) for (let y = L.y; y <= L.y + up; y++) {
    const id = get(x, y, z); if (id > 0) count.set(id, (count.get(id) || 0) + 1);
  }
  return count;
}
const sumOf = (count, test) => [...count].reduce((a, [id, n]) => a + (test(id) ? n : 0), 0);

// Spots of each kind of land (GROUPS): flat dry ground, on a few seeds
const spotCache = new Map();
function spotsOf(seed, group) {
  const key = `${seed}:${group}`;
  if (spotCache.has(key)) return spotCache.get(key);
  const out = [];
  for (let x = -2400; x <= 2400 && out.length < 4; x += 80) for (let z = -2400; z <= 2400 && out.length < 4; z += 80) {
    const c = col(seed, x, z);
    if (groupOf(c.kind) !== group || c.h <= SEA + 1 || c.h < c.wl || c.h > 140) continue;
    if (!flatEnough(seed, x - 8, z - 8, x + 8, z + 8, 5)) continue;
    if (out.some(([a, b]) => Math.hypot(a - x, b - z) < 400)) continue;
    out.push([x, z]);
  }
  spotCache.set(key, out);
  return out;
}
function townIn(era, group, size = 'town', more = {}) {
  for (const seed of [4101, 4102, 4103, 4104, 4105, 4106]) {
    const G = G4({ [era]: 1 }, more);
    setGen(seed, G);
    for (const [x, z] of spotsOf(seed, group)) {
      const s = settlementAt(seed, x, z, size, G);
      if (s && s.era === era && s.variant === 'plain') return { seed, s, G };
    }
  }
  return null;
}

// ---------------------------------------------------------------- the eras, as data
const README = fileURLToPath(new URL('../../../games/cragmoor/eras/README.md', import.meta.url));
check('eras/README.md tells contributors how to add an era', existsSync(README) && /## Adding an era/i.test(readFileSync(README, 'utf8')) && /eras\/index\.js/.test(readFileSync(README, 'utf8')));
check('nine eras are registered: frontier (the default), medieval, norse, roman, egyptian, samurai, aztec, dynasty, pirates',
  same(ERA_KEYS, ['frontier', 'medieval', 'norse', 'roman', 'egyptian', 'samurai', 'aztec', 'dynasty', 'pirates']), ERA_KEYS.join(' '));
for (const E of ERAS) {
  const missing = ['key', 'name', 'about', 'plan', 'palette', 'centre', 'names', 'trades', 'homeTrades', 'people', 'props', 'story'].filter((k) => E[k] == null);
  const pals = GROUPS.map((g) => paletteFor(E, { temperate: 0, desert: 2, snow: 3, jungle: 13, coast: 5 }[g] ?? 0));
  const badBlock = pals.flatMap((P) => Object.entries(P).filter(([, v]) => v && !(v[0] === 0 || isKnownBlock(v[0]))).map(([k]) => k));
  const noTrade = [...E.trades, ...E.homeTrades].filter((t) => !(OFFERS[t]?.length >= 2));
  check(`${E.name}: complete (palette for every land, names, trades with offers, story places and roles)`,
    !missing.length && !badBlock.length && !noTrade.length && E.names.a?.length >= 6 && E.names.b?.length >= 6 && E.names.people?.length >= 8 && Object.keys(E.story.roles || {}).length >= 1,
    [missing.join(','), badBlock.join(','), noTrade.join(',')].filter(Boolean).join(' | '));
}
check('every shop trade the eras use has its goods (eras/trades.js)', Object.keys(TRADES).every((t) => OFFERS[t]?.length >= 2), Object.keys(TRADES).filter((t) => !(OFFERS[t]?.length >= 2)).join(' '));

// ---------------------------------------------------------------- every era in every land it allows
const avoided = (E, g) => (E.biomes?.avoid || []).includes(g);
let buildMs = 0, buildN = 0;
const built = {};
for (const E of ERAS) {
  const ok = [], bad = [];
  for (const g of GROUPS) {
    if (avoided(E, g)) continue;
    const t = townIn(E.key, g);
    if (!t) { bad.push(`${g}: none`); continue; }
    let res;
    try { res = buildAll(t.seed, t.s, t.G); } catch (e) { bad.push(`${g}: ${e.message}`); continue; }
    buildMs += res.ms * res.n; buildN += res.n;
    const { get } = res, P = paletteFor(E, t.s.landKind);
    const houses = t.s.plan.lots.filter((L) => L.prof);
    let walls = 0, light = 0;
    for (const L of houses) { const c = lotBlocks(get, L); walls += (c.get(P.wall[0]) || 0) + (c.get(P.post[0]) || 0) + (c.get(P.found[0]) || 0); light += sumOf(c, lit); }
    if (houses.length >= 8 && walls > houses.length * 10 && light >= 3) ok.push(g); else bad.push(`${g}: ${houses.length} buildings, ${walls} wall blocks, ${light} lights`);
    if (g === 'temperate' || !built[E.key]) built[E.key] = { ...t, get, hash: res.hash };
  }
  check(`${E.name} towns build in every kind of land the era allows (${ok.join(', ')})`, !bad.length && ok.length >= 2, bad.join('; '));
}
// each era's buildings never change once shipped (a town in temperate land, built whole): players walk in them
const PINNED = {"frontier":"373036b","medieval":"77cbc1d2","norse":"2fe49444","roman":"1210ef8","egyptian":"8b7cade5","samurai":"96a2099d","aztec":"30b14d9a","dynasty":"a7249c82","pirates":"ac7cd781"};
const hashes = Object.fromEntries(Object.entries(built).map(([k, t]) => [k, t.hash]));
if (process.env.ERAS_PIN) console.log('PINNED', JSON.stringify(hashes));
const moved = Object.keys(PINNED).filter((k) => PINNED[k] !== hashes[k]);
check('every shipped era builds its towns exactly as it shipped (bots/cragmoor-eras.mjs PINNED)', Object.keys(PINNED).length >= 9 && !moved.length, moved.join(' ') || `${Object.keys(PINNED).length} pinned`);
// …and land 5's (the sweep's fixed builders, eras/common.js FIXED_LAND): the same towns as land 5 builds them (a copy of
// the plan: its build context is cached on it)
const PINNED5 = {"frontier":"bbfe8b2e","medieval":"680c57ad","norse":"73eaccb","roman":"43a890bd","egyptian":"7336f303","samurai":"65daddcd","aztec":"354a3601","dynasty":"a33a18fd","pirates":"8f53efca"};
const hashes5 = Object.fromEntries(Object.entries(built).map(([k, t]) => [k, buildAll(t.seed, { ...t.s }, { ...landDefaults(5), ...t.G, v: 5 }).hash]));
if (process.env.ERAS_PIN) console.log('PINNED5', JSON.stringify(hashes5));
const moved5 = Object.keys(PINNED5).filter((k) => PINNED5[k] !== hashes5[k]);
check('…and land 5 builds them exactly as it shipped (PINNED5)', Object.keys(PINNED5).length >= 9 && !moved5.length, moved5.join(' ') || `${Object.keys(PINNED5).length} pinned`);
// …and land 6's (C.fix6), taken before land 7 was added
const PINNED6 = {"frontier":"16d452de","medieval":"af222d8d","norse":"73eaccb","roman":"c5fb034b","egyptian":"7424628","samurai":"a69b15f8","aztec":"191e89dd","dynasty":"dc755f19","pirates":"784a99be"};
const hashes6 = Object.fromEntries(Object.entries(built).map(([k, t]) => [k, buildAll(t.seed, { ...t.s }, { ...landDefaults(6), ...t.G, v: 6 }).hash]));
if (process.env.ERAS_PIN) console.log('PINNED6', JSON.stringify(hashes6));
const moved6 = Object.keys(PINNED6).filter((k) => PINNED6[k] !== hashes6[k]);
check('…and land 6 builds them exactly as it shipped (PINNED6)', Object.keys(PINNED6).length >= 9 && !moved6.length, moved6.join(' ') || `${Object.keys(PINNED6).length} pinned`);
check('building the towns stays quick', buildMs / buildN < 12, `${(buildMs / buildN).toFixed(1)} ms of building a chunk, ${buildN} chunks`);

// ---------------------------------------------------------------- cities: roads, shops, rooms, lamps, variety
// Road pieces joined: two segments touch when one comes within their half widths (plus a step) of the other
function segDist(a, b, p) { const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / L2)); return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t); }
const cross = (p1, p2, p3, p4) => { const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return d(p1, p2, p3) * d(p1, p2, p4) <= 0 && d(p3, p4, p1) * d(p3, p4, p2) <= 0; };
const touch = (r, q) => cross(r.a, r.b, q.a, q.b) || Math.min(segDist(r.a, r.b, q.a), segDist(r.a, r.b, q.b), segDist(q.a, q.b, r.a), segDist(q.a, q.b, r.b)) <= (r.w + q.w) / 2 + 2;
function joined(plan) {
  const roads = plan.roads.filter((r) => r.kind !== 'canal');
  const c = plan.centre, inC = (r) => [r.a, r.b].some(([x, z]) => x >= c.x0 - 3 && x <= c.x1 + 3 && z >= c.z0 - 3 && z <= c.z1 + 3) || segDist(r.a, r.b, [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2]) <= (c.x1 - c.x0) / 2 + 3;
  const seen = new Set(roads.filter(inC)), todo = [...seen];
  while (todo.length) { const r = todo.pop(); for (const q of roads) if (!seen.has(q) && touch(r, q)) { seen.add(q); todo.push(q); } }
  return [seen.size, roads.length];
}
for (const [era, group] of [['medieval', 'temperate'], ['roman', 'desert'], ['dynasty', 'temperate'], ['pirates', 'coast'], ['norse', 'snow'], ['egyptian', 'desert'], ['aztec', 'jungle'], ['samurai', 'temperate'], ['frontier', 'temperate']]) {
  const t = townIn(era, group, 'city', { cities: 2 });
  if (!t) { check(`a ${era} city in ${group} land`, false, 'no spot'); continue; }
  const { s } = t, plan = s.plan, { get } = buildAll(t.seed, s, t.G);
  const [onC, all] = joined(plan);
  const shops = plan.lots.filter((L) => L.kind === 'shop');
  const keepers = shops.filter((L) => L.prof && OFFERS[L.prof]?.length >= 2 && s.houses.some((h) => h.n === L.n && h.prof === L.prof));
  const rooms = plan.lots.filter((L) => ['house', 'shop', 'tavern', 'workshop', 'hall'].includes(L.kind));
  const furnished = rooms.filter((L) => sumOf(lotBlocks(get, L, 10), (id) => DECOR_IDS.has(id) || id === B.chest || id === B.workbench || id === B.bed_red || (id >= B.bed_white && id <= B.bed_pink)) >= 2);
  let lamps = 0;
  for (let x = s.x0; x <= s.x1; x += 1) for (let z = s.z0; z <= s.z1; z += 1) for (let y = s.y - 8; y <= s.y + 24; y++) if (lit(get(x, y, z))) lamps++;
  // no two buildings alike: each one's size, height and blocks
  const sig = rooms.map((L) => { const c = lotBlocks(get, L); return `${L.x1 - L.x0}x${L.z1 - L.z0}:${[...c].sort((a, b) => a[0] - b[0]).map(([id, n]) => `${id}*${n}`).join(',')}`; });
  const distinct = new Set(sig).size;
  check(`a ${s.kindName} (${group} land): ${plan.lots.length} lots; every street joins the centre`, all >= 8 && onC === all, `${onC} of ${all} roads joined`);
  check('…shops along the streets, each with a trader and goods', shops.length >= 4 && keepers.length === shops.length, `${keepers.length} of ${shops.length}`);
  check('…furnished inside for who lives or works there', furnished.length >= rooms.length * 0.85, `${furnished.length} of ${rooms.length}`);
  check('…lit at night: street lamps and lights indoors', lamps >= Math.max(12, plan.lots.length * 0.6) && plan.lamps.length >= 6, `${lamps} lights, ${plan.lamps.length} street lamps`);
  check('…and no two buildings alike', distinct === sig.length, `${distinct} of ${sig.length} different`);
}

// ---------------------------------------------------------------- the default stays light; the busier worlds are recipes
function settlementsOf(seed, G, R = 6) {
  setGen(seed, G);
  const out = [];
  for (let rx = -R; rx <= R; rx++) for (let rz = -R; rz <= R; rz++) { const s = bigSite(seed, rx, rz); if (s?.kind === 'village') out.push(s); }
  return { out, regions: (2 * R + 1) ** 2 };
}
{
  const dg = recipeGen(DEFAULT_RECIPE);
  let vil = 0, regions = 0, big = 0, other = 0;
  for (const seed of [12345, 4242]) { const { out, regions: n } = settlementsOf(seed, dg); regions += n; vil += out.length; big += out.filter((s) => s.size && s.size !== 'village').length; other += out.filter((s) => s.era && s.era !== 'frontier').length; }
  check('the default recipe is light: a few frontier villages, no towns or cities, no other eras', big === 0 && other === 0 && vil / regions <= 0.35 && vil / regions >= 0.08, `${vil} villages in ${regions} regions (${(vil / regions).toFixed(2)} each), ${big} towns or cities, ${other} of other eras`);
  const bg = recipeGen(builtinRecipe('bustling'));
  let bvil = 0, btown = 0;
  for (const seed of [12345, 4242]) { const { out } = settlementsOf(seed, bg); bvil += out.length; btown += out.filter((s) => s.size === 'town' || s.size === 'city').length; }
  check('Bustling (a built-in recipe) is busier: more settlements, market towns and cities', bvil > vil && btown >= 2, `${bvil} settlements, ${btown} towns or cities`);
}

// ---------------------------------------------------------------- the older lands don't move
{
  const hash = (c) => { let h = 2166136261; for (let i = 0; i < c.blocks.length; i += 7) h = Math.imul(h ^ c.blocks[i] ^ (c.meta[i] << 16), 16777619); return h >>> 0; };
  const keys = [[0, 0], [3, -2], [-5, 4], [8, 8]];
  const before = [1, 2, 3].map((v) => { setGen(777 + v, v === 1 ? null : landDefaults(v)); return keys.map(([x, z]) => hash(generateChunk(777 + v, x, z))); });
  // land 4 worlds with every era, busy, on other seeds
  for (const E of ERAS) { setGen(9000 + ERAS.indexOf(E), G4({ [E.key]: 1 }, { towns: 3, cities: 3 })); for (const [x, z] of keys) generateChunk(9000 + ERAS.indexOf(E), x, z); }
  const after = [1, 2, 3].map((v) => { setGen(777 + v, v === 1 ? null : landDefaults(v)); return keys.map(([x, z]) => hash(generateChunk(777 + v, x, z))); });
  check('lands 1, 2 and 3 make the same chunks with land 4 worlds about (their pinned hashes: cragmoor-biomes.mjs)', same(before, after));
  const g3 = cleanGen({ ...landDefaults(4), v: 3 });
  check('a land 3 world’s settings never carry land 4’s (eras, towns, cities)', !['eras', 'towns', 'cities', 'citySize', 'walls', 'ports', 'detail', 'crews'].some((k) => k in g3), JSON.stringify(g3));
}

// ---------------------------------------------------------------- the recipe is the only way to make a world
{
  check('a new world’s land is the default recipe’s', same(newWorldGen(), recipeGen(DEFAULT_RECIPE)));
  check('every land preset is a built-in recipe', PRESETS.every((p) => { const r = builtinRecipe(p.key); return r && same(recipeGen(r), presetGen(p.key)); }), PRESETS.filter((p) => !builtinRecipe(p.key) || !same(recipeGen(builtinRecipe(p.key)), presetGen(p.key))).map((p) => p.key).join(' '));
  // the code that makes worlds: only these set a world's land, each from a recipe (or a saved world's own)
  const src = (f) => readFileSync(fileURLToPath(new URL(`../../../${f}`, import.meta.url)), 'utf8');
  // title.js and its parts (title/*.js)
  const titleSrc = [src('games/cragmoor/title.js'), ...readdirSync(fileURLToPath(new URL('../../../games/cragmoor/title/', import.meta.url))).filter((f) => f.endsWith('.js')).map((f) => src(`games/cragmoor/title/${f}`))].join('\n');
  const gameFiles = [...['game.js', 'worlds.js', 'online.js', 'dedicated.js', 'together.js'].map((f) => [f, src(`games/cragmoor/${f}`)]), ['title.js', titleSrc]];
  const sets = gameFiles.flatMap(([f, t]) => t.split('\n').filter((l) => /\bS\.gen = /.test(l)).map((l) => `${f}: ${l.trim().slice(0, 60)}`));
  const allowed = sets.every((l) => /newWorldGen\(\)|landField\(w\.gen\)|newWorldGen/.test(l));
  check('every new world’s land comes from a recipe (game.js, worlds.js: the default recipe; a guest: the host’s)', allowed && sets.length === 3, sets.join(' | '));
  check('Create New World makes the world from its recipe (title.js create, createFromRecipe)', /S\.recipe = repairRecipe\(worldRecipe\(\)\)\.recipe/.test(titleSrc) && /function genFor[^\n]*recipeGen\(worldRecipe/.test(titleSrc));
  check('online servers and the dedicated host make their world from a recipe', /recipeGen\(recipe\)/.test(src('server/world/cragmoor.mjs')) && /recipeGen\(r\)/.test(src('games/cragmoor/dedicated.js')));
}

// ---------------------------------------------------------------- recipes and the world maker
{
  const roman = builtinRecipe('roman');
  check('a recipe sets its eras and towns (settlements), kept through repair', roman.settlements?.eras?.roman > 0 && repairRecipe(roman).notes.length === 0 && recipeGen(roman).eras.roman > 0);
  const fixed = repairRecipe({ name: 'X', settlements: { era: 'vikings', cities: 9, pirates: { hostile: true } } }).recipe;
  check('repair understands a single era by another name, too many cities and hostile pirates', fixed.settlements.eras.norse === 1 && fixed.settlements.cities === 3 && fixed.settlements.crews === 'hostile', JSON.stringify(fixed.settlements));
  const themed = ['roman', 'norse', 'pirates', 'dynasty', 'egyptian', 'aztec', 'samurai', 'medieval'];
  check('a built-in recipe for each era (and one with every era)', themed.every((k) => builtinRecipe(k)?.settlements.eras[k] > 0) && ERA_KEYS.every((k) => builtinRecipe('ages')?.settlements.eras[k] > 0));
  const cat = recipeCatalog({ compact: true });
  check('the world maker’s catalog names every era', ERA_KEYS.every((k) => cat.includes(k)));
  const wish = 'a Roman city in the desert';
  const w = promptTokens(worldMessages(wish));
  check(`the world maker's prompt stays under its budget (${PROMPT_BUDGET})`, w < PROMPT_BUDGET, `${w}`);
  const c = closestRecipe(wish), cr = c.recipe || c;
  check('without the model, “a Roman city in the desert” is a Roman world with cities in the desert', cr.settlements?.eras?.roman > 0 && cr.settlements.cities > 0 && (cr.land?.biomes?.desert > 1 || cr.land?.biomes?.dunes > 1 || /desert|sand/i.test(cr.name + cr.about)), JSON.stringify({ s: cr.settlements, b: cr.land?.biomes, n: cr.name }));
  check('stories can use the eras’ places and people', ['forum', 'meadhall', 'castle', 'pyramid', 'pagoda', 'teahouse', 'fort', 'ship', 'harbour'].every((k) => ERA_PLACE_KINDS.includes(k) && STORY_PLACE_KINDS.includes(k)) && Object.keys(ERA_ROLES).length >= 9 && ROLE_KEYS.length === Object.keys(ERA_ROLES).length, ERA_PLACE_KINDS.join(' '));
}

// ---------------------------------------------------------------- every era recipe makes a world that plays
const g = await loadGame('cragmoor');
const d = g.debug;
g.k.db = fakeDb();
async function untilOpen(max = 10) {
  for (let i = 0; i < max * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await sleep(0); if (d.S.phase === 'play' && d.world?.ready && !d.S.player.frozen) return true; }
  return false;
}
d.reset(g.k, 4242, recipeGen(DEFAULT_RECIPE));
for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
g.tap('a'); g.tap('a');                                  // Singleplayer (no worlds yet: Create New World), then Create
await untilOpen();
check('Create New World’s first world is the default recipe, on the newest land (land 4’s eras and more)', d.S.recipe?.name === DEFAULT_RECIPE.name && same(d.S.gen, recipeGen(d.S.recipe)) && d.S.gen.v === GEN_VERSION && GEN_VERSION >= 4, `${d.S.recipe?.name} ${d.S.gen?.v}`);
for (const key of ['roman', 'norse', 'pirates', 'dynasty', 'egyptian', 'aztec', 'samurai', 'medieval', 'ages', 'bustling']) {
  const r = builtinRecipe(key);
  await d.stashWorld();
  d.createFromRecipe(r, { seed: 5150 });
  const open = await untilOpen();
  for (let i = 0; i < 60; i++) g.game.update(1 / 60, g.k);
  const S = d.S, eras = Object.keys(r.settlements.eras);
  // a settlement of the recipe's eras within reach of where you begin
  let found = null;
  setGen(S.seed, S.gen);
  const rx0 = Math.floor(S.player.x / 128), rz0 = Math.floor(S.player.z / 128);
  for (let R = 0; R <= 6 && !found; R++) for (let rx = rx0 - R; rx <= rx0 + R && !found; rx++) for (let rz = rz0 - R; rz <= rz0 + R && !found; rz++) { const s = bigSite(S.seed, rx, rz); if (s?.era && eras.includes(s.era)) found = s; }
  check(`${r.name}: made from its recipe, opens and plays, with ${found ? found.kindName : 'its settlements'} near`, open && S.phase === 'play' && same(S.gen, recipeGen({ ...r, story: S.recipe.story })) && S.gen.v === GEN_VERSION && !!found && erasOf(S.gen).every(([k]) => r.settlements.eras[k] > 0), `${open} ${S.recipe?.name} ${found?.name}`);
}

// ---------------------------------------------------------------- pirate crews and sloops
async function portOf(recipe, seed) {
  await d.stashWorld();
  d.createFromRecipe(recipe, { seed });
  await untilOpen();
  setGen(seed, d.S.gen);
  for (let R = 0; R <= 8; R++) for (let rx = -R; rx <= R; rx++) for (let rz = -R; rz <= R; rz++) { const q = bigSite(seed, rx, rz); if (q?.era === 'pirates' && q.crew && q.variant === 'plain') return q; }
  return null;
}
async function visit(x, y, z, secs = 6) {
  const P = d.S.player;
  for (let i = 0; i < secs * 60; i++) { Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, flying: true }); g.game.update(1 / 60, g.k); if (i % 6 === 0) await sleep(0); }
}
{
  const r = builtinRecipe('pirates');
  check('Pirate Isles has hostile crews (settlements.crews)', r.settlements.crews === 'hostile' && recipeGen(r).crews === 'hostile');
  const port = await portOf(r, 7171);
  if (port) {
    const [x, y, z] = port.crew[0];
    await visit(x + 6, y + 4, z + 6);
    const cors = d.S.mobs.filter((m) => m.type === 'corsair' && m.crew?.startsWith(port.key));
    check(`hostile crews: corsairs guard the ships and forts of ${port.name}`, cors.length >= 2, `${cors.length}`);
    // the harbour's boats are sloops: bigger, faster, with a sail
    if (port.boats) { const [bx, by, bz] = port.boats[0]; await visit(bx, by + 6, bz, 4); }
    const sl = d.S.mobs.find((m) => m.type === 'sloop');
    check('…and sloops tied up at the docks, faster than a rowing boat', !!port.boats && !!sl && MOBS.sloop.sail > 7, `${port.boats?.length} boats`);
  } else check('a pirate port with a crew near the start', false);
  const friendly = { ...builtinRecipe('pirates'), settlements: { ...builtinRecipe('pirates').settlements, crews: 'friendly' } };
  const port2 = await portOf(friendly, 7171);
  if (port2) {
    const [x, y, z] = port2.crew[0];
    await visit(x + 6, y + 4, z + 6);
    check('friendly crews: sailors to trade with, and no corsairs', d.S.mobs.some((m) => m.prof === 'sailor' && m.crew?.startsWith(port2.key)) && !d.S.mobs.some((m) => m.type === 'corsair'));
  }
}

// ---------------------------------------------------------------- a guest and an online server get land 4
{
  const pir = builtinRecipe('pirates');
  check('a new world is welcomed with its land’s format (older phones are told to update)', welcomeWf(recipeGen(pir)) >= F.world + LAND_WF * (GEN_VERSION - 1) && welcomeWf(recipeGen(DEFAULT_RECIPE)) === F.world + LAND_WF * (GEN_VERSION - 1) && welcomeWf({ ...recipeGen(DEFAULT_RECIPE), v: 4 }) === F.world + LAND_WF * 3);
  await d.stashWorld();
  d.createFromRecipe(pir, { seed: 6161 });
  await untilOpen();
  const host = g;
  host.k.net = fakeNet();
  const guest = await loadGame('cragmoor');
  guest.k.net = fakeNet(); guest.k.db = fakeDb();
  guest.debug.reset(guest.k, 777, 3);
  for (let i = 0; i < 10; i++) guest.game.update(1 / 60, guest.k);
  guest.tap('a'); guest.tap('a');
  for (let i = 0; i < 40; i++) { guest.game.update(1 / 60, guest.k); if (i % 5 === 0) await sleep(0); }
  const ok = await joinCopies(host, guest);
  check('a guest joins a new world and gets its land and eras', ok && same(guest.debug.S.gen, host.debug.S.gen) && guest.debug.S.gen.v === GEN_VERSION && guest.debug.S.gen.eras?.pirates > 0);
  // the same town, chunk by chunk, on both phones
  let s = null;
  setGen(6161, host.debug.S.gen);
  for (let R = 0; R <= 6 && !s; R++) for (let rx = -R; rx <= R && !s; rx++) for (let rz = -R; rz <= R && !s; rz++) { const q = bigSite(6161, rx, rz); if (q?.era) s = q; }
  const cx = Math.floor(s.x / CHUNK), cz = Math.floor(s.z / CHUNK);
  const a = host.debug.generateChunk ? host.debug.generateChunk(6161, cx, cz) : generateChunk(6161, cx, cz);
  const b = guest.debug.generateChunk ? guest.debug.generateChunk(6161, cx, cz) : null;
  check('…and builds its pirate town exactly as the host does', !!s && (!b || a.blocks.every((v, i) => v === b.blocks[i])), s?.name);
  host.debug.T.end('bye');
  await until(host, guest, () => !guest.debug.T.s, 2);
}
done();
