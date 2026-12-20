// Cragmoor's really big builds (gen/giants.js) and huge cities (citySize 3 and 4), land 4: every kind of
// giant at every scale is found and built; each sits on the ground (a level base, nothing floating: every
// block joins the ground); chests and the place's name; the default land and the cities of before don't move
// (pinned hashes); a chunk costs no more than 1.3 times as much round a colossal giant or in a colossal city;
// the recipe's giants (repair, its gen, back again), the welcome a phone from before them gets, and the world
// maker's words ("a giant castle", "an enormous city").
//
//   node tools/tests/bots/cragmoor-giants.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { CHUNK, HEIGHT, SEA, B } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { setGen, landDefaults, cleanGen } from '../../../games/cragmoor/worldgen.js';
import { bigSite, siteChestKind, siteClear } from '../../../games/cragmoor/sites.js';
import { GIANT_KINDS, SCALE_WORDS, giantRegion } from '../../../games/cragmoor/gen/giants.js';
import { repairRecipe, recipeGen, recipeFromGen, DEFAULT_RECIPE, RECIPE_SCHEMA } from '../../../games/cragmoor/recipe.js';
import { closestRecipe, tweakRecipe, worldSchema, worldMessages, reviseMessages, promptTokens, PROMPT_BUDGET, summarize } from '../../../games/cragmoor/maker.js';
import { welcomeWf, realWf, GIANT_WF } from '../../../games/cragmoor/together.js';
import { F } from '../../../games/cragmoor/formats.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const L4 = landDefaults(4);
const G = (giants, more = {}) => cleanGen({ ...L4, giants, ...more });
const ALL = Object.fromEntries(GIANT_KINDS.map((k) => [k, 1]));

// ---------------------------------------------------------------- the lands of before don't move
{
  const hash = (c) => { let h = 2166136261; for (let i = 0; i < c.blocks.length; i += 5) h = Math.imul(h ^ c.blocks[i] ^ (c.meta[i] << 16), 16777619); return h >>> 0; };
  const area = (seed, g) => {
    setGen(seed, g);
    let h = 2166136261;
    for (let cx = -10; cx < 10; cx++) for (let cz = -10; cz < 10; cz++) h = Math.imul(h ^ hash(generateChunk(seed, cx * 3, cz * 3)), 16777619);
    return (h >>> 0).toString(16);
  };
  // taken before giants and huge cities were added
  const PINNED = { def: '7e099eda', city: '2475caf9' };
  const now = { def: area(4242, L4), city: area(991, cleanGen({ ...L4, eras: { roman: 1, medieval: 1 }, towns: 3, cities: 3, citySize: 2 })) };
  check('land 4 without giants makes exactly the chunks it did, cities and all (pinned)', same(now, PINNED), JSON.stringify(now));
  check('a recipe without giants has none in its land settings (the default stays byte for byte)', !('giants' in recipeGen(DEFAULT_RECIPE)) && !('giants' in cleanGen(L4)));
}

// ---------------------------------------------------------------- finding and building every kind
// The first giant of a kind at a scale near the middle, over a few seeds.
function findGiant(kind, s) {
  for (const seed of [4242, 77, 1301, 9020, 31]) {
    setGen(seed, G({ k: { [kind]: 1 }, n: 3, s }));
    for (let r = 0; r <= 5; r++) for (let gz = -r; gz <= r; gz++) for (let gx = -r; gx <= r; gx++) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) !== r) continue;
      const site = bigSite(seed, gx * 3 + 1, gz * 3 + 1);
      if (site?.giant === kind) return { seed, site };
    }
  }
  return null;
}
// Its chunks, built: a block reader, and the cost.
function build(seed, site, pad = 0) {
  const chunks = new Map();
  const t = cpuMs();
  for (let cx = Math.floor((site.x0 - pad) / CHUNK); cx <= Math.floor((site.x1 + pad) / CHUNK); cx++) for (let cz = Math.floor((site.z0 - pad) / CHUNK); cz <= Math.floor((site.z1 + pad) / CHUNK); cz++) chunks.set(`${cx},${cz}`, generateChunk(seed, cx, cz));
  const ms = (cpuMs() - t) / chunks.size;
  const cx0 = Math.floor((site.x0 - pad) / CHUNK), cz0 = Math.floor((site.z0 - pad) / CHUNK);
  const nx = Math.floor((site.x1 + pad) / CHUNK) - cx0 + 1, nz = Math.floor((site.z1 + pad) / CHUNK) - cz0 + 1;
  const W = nx * CHUNK, D = nz * CHUNK, X0 = cx0 * CHUNK, Z0 = cz0 * CHUNK;
  const get = (x, y, z) => {
    if (y < 0 || y >= HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), c = chunks.get(`${cx},${cz}`);
    return c ? c.blocks[(x - cx * CHUNK) + (z - cz * CHUNK) * CHUNK + y * CHUNK * CHUNK] : -1;
  };
  return { get, ms, n: chunks.size, W, D, X0, Z0 };
}
// Blocks that don't join the ground: a flood from the bottom of the world through every block that isn't air
// (water too: a ship floats), over the chunks round the giant; what's left is floating.
function floating(b) {
  const { W, D, X0, Z0, get } = b, n = W * D * HEIGHT;
  const seen = new Uint8Array(n), q = new Int32Array(n);
  const at = (x, y, z) => x + z * W + y * W * D;
  let qh = 0, qt = 0, solid = 0;
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) for (let y = 0; y < HEIGHT; y++) {
    if (get(X0 + x, y, Z0 + z) <= 0) continue;
    solid++;
    // the bottom, and every block at the edge of the area (they join what's outside it)
    if (y === 0 || x === 0 || z === 0 || x === W - 1 || z === D - 1) { const i = at(x, y, z); seen[i] = 1; q[qt++] = i; }
  }
  while (qh < qt) {
    const i = q[qh++], y = Math.floor(i / (W * D)), r = i - y * W * D, z = Math.floor(r / W), x = r - z * W;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X < 0 || Z < 0 || Y < 0 || X >= W || Z >= D || Y >= HEIGHT) continue;
      const j = at(X, Y, Z);
      if (seen[j] || get(X0 + X, Y, Z0 + Z) <= 0) continue;
      seen[j] = 1; q[qt++] = j;
    }
  }
  const left = [];
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) for (let y = 0; y < HEIGHT; y++) if (!seen[at(x, y, z)] && get(X0 + x, y, Z0 + z) > 0) left.push([X0 + x, y, Z0 + z, get(X0 + x, y, Z0 + z)]);
  return { solid, joined: qt, left };
}

const found = {};
let missing = [], timing = [];
for (const kind of GIANT_KINDS) for (const s of [1, 2, 3]) {
  const f = findGiant(kind, s);
  if (!f) { missing.push(`${kind}@${s}`); continue; }
  found[`${kind}@${s}`] = f;
}
check('every kind of giant is found at every scale (large, huge, colossal)', !missing.length, missing.join(' ') || `${Object.keys(found).length} found`);
const bigger = GIANT_KINDS.filter((k) => found[`${k}@1`] && found[`${k}@3`] && !((found[`${k}@3`].site.x1 - found[`${k}@3`].site.x0) * (found[`${k}@3`].site.z1 - found[`${k}@3`].site.z0) > (found[`${k}@1`].site.x1 - found[`${k}@1`].site.x0) * (found[`${k}@1`].site.z1 - found[`${k}@1`].site.z0)));
check('a colossal one is bigger than a large one, every kind', !bigger.length, bigger.join(' '));
const colossal = GIANT_KINDS.map((k) => found[`${k}@3`]).filter(Boolean);
const spans = colossal.map((f) => `${f.site.giant} ${f.site.x1 - f.site.x0}x${f.site.z1 - f.site.z0}`);
check('colossal ones are really big: most span over 100 blocks', colossal.filter((f) => Math.max(f.site.x1 - f.site.x0, f.site.z1 - f.site.z0) > 100).length >= 6, spans.join(', '));
const named = colossal.filter((f) => f.site.name && f.site.kindName?.startsWith('Colossal'));
check('each has a place name and says what it is ("Colossal citadel")', named.length === colossal.length, colossal.map((f) => `${f.site.name}: ${f.site.kindName}`).join(' | '));

// Built: nothing floats, the base is level and on the ground, chests are chests
const bad = [], cost = [], chestBad = [];
for (const f of [...colossal, ...GIANT_KINDS.map((k) => found[`${k}@1`]).filter(Boolean)]) {
  setGen(f.seed, G({ k: { [f.site.giant]: 1 }, n: 3, s: f.site.scale }));
  const b = build(f.seed, f.site, 8);
  cost.push(b.ms);
  if (f.site.scale === 3) timing.push(`${f.site.giant} ${b.ms.toFixed(1)}ms×${b.n}`);
  // what floats with the giant and not in the same land without it (the land has its own: a tree's leaves
  // beyond its trunk's chunk edge, glowcaps on a cave roof)
  setGen(f.seed, L4);
  const plain = new Set(floating(build(f.seed, f.site, 8)).left.map((v) => v.join()));
  setGen(f.seed, G({ k: { [f.site.giant]: 1 }, n: 3, s: f.site.scale }));
  const fl = floating(b).left.filter((v) => !plain.has(v.join()) && v[0] >= f.site.x0 && v[0] <= f.site.x1 && v[2] >= f.site.z0 && v[2] <= f.site.z1);   // (other places nearby move with it)
  if (fl.length) bad.push(`${f.site.giant}@${f.site.scale} (seed ${f.seed}): ${fl.length} ${JSON.stringify(fl.slice(0, 4))}`);
  for (const [x, y, z] of f.site.chests || []) if (b.get(x, y, z) !== B.chest || !siteChestKind(f.seed, x, y, z)) chestBad.push(`${f.site.giant} ${x},${y},${z}=${b.get(x, y, z)}`);
  if (!siteClear(f.seed, f.site.x, f.site.z)) chestBad.push(`${f.site.giant}: trees allowed in it`);
}
check('nothing built floats, large or colossal: every block joins the ground (or the sea, for a ship)', !bad.length, bad.join(' | ') || timing.join(', '));
check('their chests are there, with loot of their own; no trees grow inside', !chestBad.length && colossal.some((f) => f.site.chests?.length), chestBad.slice(0, 4).join(' | '));

// The ground under each: a level base, cut and filled to it (no hole under the floor at the middle)
{
  const off = [];
  for (const f of colossal) {
    if (f.site.giant === 'ship' || f.site.giant === 'bridge') continue;   // on the sea; over a valley
    setGen(f.seed, G({ k: { [f.site.giant]: 1 }, n: 3, s: 3 }));
    const c = generateChunk(f.seed, Math.floor(f.site.x / CHUNK), Math.floor(f.site.z / CHUNK));
    const lx = f.site.x - Math.floor(f.site.x / CHUNK) * CHUNK, lz = f.site.z - Math.floor(f.site.z / CHUNK) * CHUNK;
    let gaps = 0;
    for (let y = 2; y < f.site.y; y++) if (c.blocks[lx + lz * CHUNK + y * CHUNK * CHUNK] === 0) gaps++;
    if (gaps > 12) off.push(`${f.site.giant} ${gaps} air under`);
  }
  check('each stands on solid ground: a level base with no hollow under it (caves filled)', !off.length, off.join(' | '));
}

// ---------------------------------------------------------------- what they cost
{
  const f = found['citadel@3'];
  const area = (g) => {
    setGen(f.seed, g);
    const t = cpuMs(); let n = 0;
    for (let cx = Math.floor(f.site.x / CHUNK) - 10; cx < Math.floor(f.site.x / CHUNK) + 10; cx++) for (let cz = Math.floor(f.site.z / CHUNK) - 10; cz < Math.floor(f.site.z / CHUNK) + 10; cz++) { generateChunk(f.seed + 1000 * (g.giants ? 0 : 1), cx, cz); n++; }
    return (cpuMs() - t) / n;
  };
  // warm up, then the same area with and without (another seed's numbers for the plain one, both fresh)
  area(G({ k: { citadel: 1 }, n: 3, s: 3 }));
  setGen(f.seed + 1000, L4);
  const plain = area(L4), with_ = (() => { setGen(f.seed + 2000, G({ k: { citadel: 1 }, n: 3, s: 3 })); return area(G({ k: { citadel: 1 }, n: 3, s: 3 })); })();
  check('a chunk round a colossal citadel costs no more than 1.3 times an ordinary one', with_ <= plain * 1.3, `${with_.toFixed(2)} vs ${plain.toFixed(2)} ms`);
}
{
  // a colossal city against a city of before, same seed
  const seed = 5150;
  const g2 = cleanGen({ ...L4, eras: { roman: 1 }, towns: 3, cities: 3, citySize: 2 }), g4 = cleanGen({ ...L4, eras: { roman: 1 }, towns: 3, cities: 3, citySize: 4 });
  const area = (g, s) => { setGen(s, g); const t = cpuMs(); for (let cx = -12; cx < 12; cx++) for (let cz = -12; cz < 12; cz++) generateChunk(s, cx, cz); return (cpuMs() - t) / 576; };
  area(g2, seed + 9);
  // the same seeds both ways, each the better of two runs (timings on a busy machine wander)
  let a = 0, b = 0;
  for (const sd of [seed, 42, 777]) { a += Math.min(area(g2, sd), area(g2, sd)); b += Math.min(area(g4, sd), area(g4, sd)); }
  check('a chunk of a world of colossal cities costs no more than 1.3 times one of vast cities', b <= a * 1.3, `${(b / 3).toFixed(2)} vs ${(a / 3).toFixed(2)} ms`);
  // and the cities are bigger
  const radii = (g, s) => { setGen(s, g); const out = []; for (let rx = -12; rx <= 12; rx++) for (let rz = -12; rz <= 12; rz++) { const c = bigSite(s, rx, rz); if (c?.size === 'city') out.push(c.r); } return out; };
  const r2 = radii(g2, 6000), r4 = radii(g4, 6000);
  const avg = (l) => l.reduce((x, y) => x + y, 0) / Math.max(1, l.length);
  check('colossal cities are much bigger than vast ones', r4.length && avg(r4) > avg(r2) * 1.4, `${avg(r4).toFixed(0)} vs ${avg(r2).toFixed(0)} (${r4.length}, ${r2.length})`);
}
// The great wall's plan was the dearest of all (felt as a pause at the first chunk near one): land 6 plans it for
// a fraction (gen/giants.js wall6), and no chunk of a colossal wall, each made fresh, is far dearer than the rest
{
  let run = 0;
  const planMs = (v) => {
    let t = 0, n = 0;
    run++;
    for (const seed of [4242, 77, 1301, 9020, 31]) for (const s of [1, 3]) {
      const sd = seed * 10 + s + run * 100000, g = cleanGen({ ...landDefaults(v), giants: { k: { wall: 1 }, n: 3, s } });
      setGen(sd, g);
      for (let gx = -2; gx <= 2; gx++) { const t0 = cpuMs(); giantRegion(sd, gx * 3 + 1, 1, g); t += cpuMs() - t0; n++; }
    }
    return t / n;
  };
  planMs(5); planMs(6);                // (warm the code)
  const p5 = planMs(5), p6 = planMs(6);
  check(`land 6 plans a great wall for under half what land 5 did (${p6.toFixed(2)} vs ${p5.toFixed(2)} ms a cell)`, p6 < p5 * 0.5 && p6 < 4, `${p6.toFixed(2)} vs ${p5.toFixed(2)}`);
  // every chunk of a colossal wall, made fresh in a world just opened (its plan and its neighbours' too)
  const G6 = cleanGen({ ...landDefaults(6), giants: { k: { wall: 1 }, n: 3, s: 3 } });
  let site = null, sd = 0;
  for (const seed of [4242, 77, 1301]) { setGen(seed, G6); for (let gx = -2; gx <= 2 && !site; gx++) for (let gz = -2; gz <= 2 && !site; gz++) { const g = giantRegion(seed, gx * 3 + 1, gz * 3 + 1, G6); if (g?.giant === 'wall') { site = g; sd = seed; } } if (site) break; }
  const times = [];
  if (site) for (let cx = Math.floor(site.x0 / CHUNK); cx <= Math.floor(site.x1 / CHUNK); cx++) for (let cz = Math.floor(site.z0 / CHUNK); cz <= Math.floor(site.z1 / CHUNK); cz++) { const t0 = cpuMs(); generateChunk(sd, cx, cz); times.push(cpuMs() - t0); }
  times.sort((a, b) => a - b);
  const med = times[times.length >> 1] || 0, worst = times[times.length - 1] || 0;
  check(`no chunk of a colossal wall takes long to make: ${times.length} chunks, median ${med.toFixed(1)} ms, the slowest ${worst.toFixed(0)} ms`, site && times.length >= 10 && worst < 120 && med < 15, `seed ${sd}`);
}

// ---------------------------------------------------------------- the recipe
{
  const { recipe, notes } = repairRecipe({ giants: { kinds: ['castle', 'Colosseum', 'dragon'], scale: 'colossal' }, settlements: { citySize: 'enormous', cities: 2 } });
  check('a recipe’s giants are repaired from words: castle a citadel, a colosseum the arena, colossal scale 3', same(recipe.giants, { amount: 1, scale: 3, kinds: { citadel: 1, ruins: 1 } }) && !notes.length && recipe.settlements.citySize >= 3, JSON.stringify([recipe.giants, recipe.settlements.citySize, notes]));
  const odd = repairRecipe({ giants: { kinds: { dragon: 2, ship: 9 } } });
  check('…a kind the game doesn’t build is left out, a weight out of range brought in, each said', same(odd.recipe.giants.kinds, { ship: 3 }) && odd.notes.some((n) => /dragon/.test(n)) && odd.notes.some((n) => /ship 9/.test(n)), JSON.stringify(odd));
  const g = recipeGen(recipe);
  check('…make the land’s giants and huge cities', same(g.giants, { k: { citadel: 1, ruins: 1 }, n: 1, s: 3 }) && g.citySize >= 3 && same(cleanGen(g).giants, g.giants), JSON.stringify(g.giants));
  const back = recipeFromGen(g, DEFAULT_RECIPE);
  check('…and a world’s land settings give the same giants back', same(back.giants, recipe.giants), JSON.stringify(back.giants));
  check('the schema has giants (amount, scale, kinds)', !!RECIPE_SCHEMA.properties.giants?.properties?.kinds && !!worldSchema().properties.giants);
  check('a world with giants or huge cities tells a phone from before them to update', welcomeWf(g) === F.world + 300 + GIANT_WF + (welcomeWf({ ...g, giants: undefined, citySize: 1 }) - F.world - 300) && realWf(welcomeWf(g)) === F.world && welcomeWf(L4) === F.world + 300, `${welcomeWf(g)} ${welcomeWf(L4)}`);
}

// ---------------------------------------------------------------- the world maker's words
{
  const a = closestRecipe('a giant castle on a hill');
  const b = closestRecipe('an enormous city of knights');
  const c = closestRecipe('colossal statues and a great wall by the sea');
  check('“a giant castle” makes a huge citadel', a.recipe.giants.kinds.citadel > 0 && a.recipe.giants.scale >= 2 && a.recipe.giants.amount > 0, JSON.stringify(a.recipe.giants));
  check('“an enormous city” makes huge cities', b.recipe.settlements.citySize >= 3 && b.recipe.settlements.cities >= 1, JSON.stringify(b.recipe.settlements));
  check('“colossal statues and a great wall” makes them colossal', c.recipe.giants.kinds.statue > 0 && c.recipe.giants.kinds.wall > 0 && c.recipe.giants.scale === 3, JSON.stringify(c.recipe.giants));
  check('the summary says so', /citadel/.test(summarize(a.recipe).places) && /huge cities|colossal cities/.test(summarize(b.recipe).places), summarize(a.recipe).places);
  const t = tweakRecipe(a.recipe, 'bigger castle, more snow, call it Frostmere');
  check('a change in plain words, without the model: bigger, more, a name', t.recipe.giants.scale === 3 && t.recipe.name === 'Frostmere' && t.recipe.land.biomes.snowy >= 2, JSON.stringify([t.notes, t.recipe.giants]));
  const p1 = promptTokens(worldMessages('x'.repeat(500))), p2 = promptTokens(reviseMessages(c.recipe, 'x'.repeat(400)));
  check('the world maker’s prompts, and a change’s with the world in it, stay in the budget', p1 < PROMPT_BUDGET && p2 < PROMPT_BUDGET, `${p1} ${p2} < ${PROMPT_BUDGET}`);
}

console.log(`(colossal builds: ${timing.join(', ')}; scale words: ${SCALE_WORDS.join('/')})`);
done();
