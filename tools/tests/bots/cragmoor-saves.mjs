// Cragmoor saves that survive updates (games/cragmoor/formats.js): old worlds and saves convert
// through a chain of conversions; a conversion that throws leaves the world exactly as it was
// (and it opens once the conversion is fixed); a damaged chunk is kept aside, never saved over.
// Runs with a stand-in for k.db (IndexedDB) so the real save paths run.
//
//   node tools/tests/bots/cragmoor-saves.mjs

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; },
};
Object.keys = ((orig) => (o) => (o === globalThis.localStorage ? [...mem.keys()] : orig(o)))(Object.keys);

const { loadGame, check, done } = await import('../lib/kit-stub.mjs');
const { makeSave } = await import('../../../kit/storage.js');
const defs = await import('../../../games/cragmoor/defs.js');
const { B, CHUNK, HEIGHT } = defs;
const { decodeChunk } = await import('../../../games/cragmoor/world.js');
const { meshChunk } = await import('../../../games/cragmoor/mesh.js');
const { SEED, flatSpot, LAND } = await import('../lib/cragmoor.mjs');
const { presetGen, landDefaults, GEN_VERSION } = await import('../../../games/cragmoor/worldgen.js');

// k.db in memory, with IndexedDB's async answers and copies
function fakeDB() {
  const m = new Map();
  return {
    m,
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
    set: async (k, v) => { m.set(k, structuredClone(v)); },
    del: async (k) => { m.delete(k); },
    keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
const db = fakeDB();
const tick = () => new Promise((r) => setTimeout(r, 0));
const g = await loadGame('cragmoor');
const d = g.debug, F = d.F;
g.k.db = db;
async function play(secs) { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 4 === 0) await tick(); } }
async function untilOpen(max = 10) {
  for (let i = 0; i < max * 60; i++) {
    g.game.update(1 / 60, g.k); await tick();
    if (d.S.phase === 'title' && d.S.notice) return false;
    if (d.S.phase !== 'title' && d.world?.ready && !d.S.player.frozen) return true;
  }
  return false;
}
// A new world (same ground, its own id), started and standing on flat ground; returns its id and a spot.
async function newWorld(land = LAND) {
  await d.stashWorld();
  d.reset(g.k, SEED, land);
  for (let i = 0; i < 20; i++) { g.game.update(1 / 60, g.k); await tick(); }
  d.S.startQueued = true;                                 // a new world (A on the menu would continue the last one)
  await untilOpen();
  const at = flatSpot(d);
  await play(0.3);
  return { id: d.S.worldId, at };
}
const keyOf = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
const blockIn = (rec, x, y, z) => { const { blocks } = decodeChunk(rec); return blocks[(x - Math.floor(x / CHUNK) * CHUNK) + (z - Math.floor(z / CHUNK) * CHUNK) * CHUNK + y * CHUNK * CHUNK]; };
const snapshot = (id) => JSON.stringify([...db.m].filter(([k]) => k.startsWith(`${id}:`) || k.startsWith(`save:${id}`)).sort().map(([k, v]) => [k, v && v.b ? [Array.from(v.b), Array.from(v.m)] : v]));

d.reset(g.k, SEED, LAND);
for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await tick(); }
// The steps below are pretend updates after this version: world formats W + 1, W + 2, ...
const W = F.world;

// Same values, whatever order their keys are in.
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
// How the code before format 2 saved a chunk: blocks and meta in byte arrays, each run-length coded
// into 16-bit numbers (a frozen copy of that code, so this check never changes with the game's).
function oldRle(a) {
  const out = [];
  for (let i = 0; i < a.length;) {
    const v = a[i]; let n = 1;
    while (i + n < a.length && a[i + n] === v && n < 65535) n++;
    out.push(v, n);
    i += n;
  }
  return Uint16Array.from(out);
}

// ---------------------------------------------------------------- 0. worlds and saves from before format 2
{
  check('this version reads world format 2 (16-bit block ids)', W === 2 && F.worldSteps[2]?.same === true);
  const { id, at } = await newWorld();
  const [x, y, z] = at;
  const key = keyOf(x, z), cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  await d.stashWorld();
  await newWorld();
  // the chunk as format 1 wrote it, by hand: stone up to the ground, a lamp stone (block 125, meta 1)
  // and an Enchanting Table (124, the highest ids then) on it, air above
  const N = CHUNK * CHUNK * HEIGHT, at3 = (bx, by, bz) => (bx - cx * CHUNK) + (bz - cz * CHUNK) * CHUNK + by * CHUNK * CHUNK;
  const ob = new Uint8Array(N), om = new Uint8Array(N);
  ob.fill(B.stone, 0, (y + 1) * CHUNK * CHUNK);
  ob[at3(x, y + 1, z)] = B.glowcap; om[at3(x, y + 1, z)] = 1;
  ob[at3(x + 1, y + 1, z)] = B.enchanter;
  const oldRec = { b: oldRle(ob), m: oldRle(om) };
  const oldChanges = [x, y + 1, z, B.glowcap, 1, x + 1, y + 1, z, B.enchanter, 0];
  db.m.set(`${id}:${key}`, structuredClone(oldRec));
  db.m.set(`${id}:changes`, oldChanges.slice());
  db.m.delete(`${id}:format`);                           // format 1 worlds may have no format record
  // its JSON save as an older version wrote it, with every feature's field, and keys from a newer one
  const base = structuredClone(db.m.get(`save:${id}`));
  const FEATURES = {
    book: { got: { '250:3': 1, '189:0': 1 }, donated: { '189:0': 1 }, rewards: { fish: 1 } },
    quests: { list: [{ giver: 'v1#2', kind: 'bring', who: 'Ada', id: 135, n: 5, coins: 7 }], done: 2, asked: { 'v1#2': 3 } },
    goals: { wood: 1, bench: 1 }, seen: { 1: 1, 14: 1 }, placedKinds: { chair: 1 },
    seenVaults: ['3,4'], daily: { day: base.day, shaken: { '1,2,3': 1 }, gifts: { 'v1#2': 1 }, talked: { a: 1 } },
    friends: { 'v1#2': 3 }, bdays: { 'v1#2': 5 }, rating: { stars: 3, day: 7 },
    digSpots: [[1, 40, 2], [5, 41, 6]], weather: { kind: 'rain', t: 120, amt: 0.5, from: 'storm', wind: 0.4, windT: 0.6, dir: 1.5, next: 'storm', dirT: 1.7 }, snowed: { '1,41,2': 1 }, drifted: { '2,41,2': 1 }, rainedAt: 4321.5, weatherBody: false, frozen: { '5,40,6': 1 }, fires: { '1,40,2': 12.5 }, fireSpread: false,
    vaults: { '3,4': { dead: true } }, found: { 'village:1,2': { n: 'Amber Vale', x: 10, z: 20 } },
    trades: { 'v1#2': { 0: 2 } }, penned: { v1: 1 }, rebuilt: { v2: 1 }, villageGone: { v3: 1 }, crewed: { 'c1#0': 3 },
    goalHints: true, from: { kind: 'nearby', host: 'Amber Fox' }, gen: 1, biomesSeen: [7, 12, 25], wondersSeen: ['geyser', 'lush'],
    pmode: base.creative ? 'creative' : base.peaceful ? 'peaceful' : 'survival', guestCreative: true,
    story: { id: 'moor', off: false, on: true, done: false, step: 'c1.light', flags: { shard: 'monks' }, choices: [{ id: 'shard', opt: 'monks', by: 'Sam', day: 4 }], learned: ['p.wren', 'c1.read'],
      places: { home: { key: 'cottage:1,2', kind: 'cottage', n: 'Amber Cottage', x: 10, y: 60, z: 20, r: 7 } }, inked: { home: { n: 'Amber Cottage', k: 'cottage', x: 10, z: 20 } }, given: { 'c1.vol2': 1 }, v: 1 },
    shelves: { '1,2,3': 1 }, signs: { '4,5,6': 'Turnips for sale' }, reading: [1002, 3],
    aftermath: { done: 'quiet', day: 9, lanterns: { v1: [[1, 60, 2]] }, relit: { '3,4': 1 }, banners: false },
    recipe: d.recipes.builtinRecipe('default'),
    // the pastimes (pastimes/): waystones, a town's spots, bounties, fruit trees; the player's skills, attunements and recipes
    skills: { mining: 30, farming: 0, fishing: 12, cooking: 0, building: 0, combat: 0, exploring: 5, taming: 0 },
    stones: { '1,40,2': { n: 'Waystone by Amber Vale', t: 'own' }, '10,60,20': { n: 'Amber Vale waystone', t: 'town', town: 'v1' } },
    attuned: ['1,40,2', '10,60,20'], wayTo: '10,60,20', townSpots: { v1: { w: [10, 60, 20], b: [13, 60, 20], n: 0 } },
    recipesKnown: ['plumjam', 'tomatosoup'], cookedKinds: ['plumjam'], bountyDone: { 'v1|4|0': 'Sam' }, bountyKills: { 'v1|4|1': 2 },
    orchard: { '5,41,6': { k: 2, d: 3, g: 1, s: 2 }, '7,41,6': { k: 0, d: 8.5 } },
    edits: { revs: [{ n: 0, at: 0, how: 'made', r: null }], lands: [null], cur: 0, land: { '0,0': 0 }, old: [-8, -8, 8, 8] },
    talk: { n: 3, ev: [{ i: 2, k: 'fire', d: 4.5, x: 10, z: 20, p: '', w: 'me', a: '', imp: 3, tn: 'v1' }],
      towns: { v1: { n: 'Amber Vale', x: 10, z: 20, era: '', seen: 4, p: { 2: ['Ada', 'farmer'] }, k: { 2: [4.6, '2'] } } },
      bonds: { me: { 'v1#2': { f: 3, met: 1, n: 4, g: 1, h: 0, x: 0, t: 2, last: 4, gave: ['bread'] } } },
      clue: { step: 'c1.light', since: 3, town: 'v1', who: 'v1#2', ev: 2 }, gifts: { 'v1#2': 4 } },
    heard: [{ i: 2, s: 'c1.light', t: 'The old lamp on the cliff has gone dark.', from: 'Ada the farmer', at: 'Amber Vale', d: 4, ok: false, u: false }],
    marks: [{ n: 'Gull Light', k: 'lighthouse', x: 40, z: -12, by: 'Ada', d: 4 }],
    towns: { d: 4, n: 3, t: { 'village:1,2': { n: 'Amber Vale', x: 10, y: 60, z: 20, era: '', kind: 'village', d: 4, pop: 6, kids: [2], food: 1.2, safe: 0.9, rich: 1, stock: { food: 1.1, wood: 1, stone: 0.8, ore: 1, cloth: 1 }, sold: { food: 12 },
      adds: [{ k: 'well', x0: 14, z0: 22, x1: 18, z1: 26, y: 60, door: 2, done: true, prof: '', by: 'me' }], gone: [5], fallow: 0, want: ['house'], hist: [[0, 'Amber Vale stood here long before anyone remembers'], [3, 'Ada built a well for Sam']],
      dmg: { '11,61,20': [13, 0] }, board: [14, 61, 20], settled: -1, mend: 0, credit: 2.5, lt: 4.4 } },
      jobs: [{ i: 2, k: 'house', tn: 'village:1,2', w: '', by: '', nm: '', d: 4, what: '', o: [30, 60, 30], ops: [0, 0, 0, 13, 0, 1, 0, 0, 13, 0], n0: 2, add: 1 }] },
    own: { t: { 'own:80,90': { by: 'me', at: 3, lvl: 1, need: { food: 0.5, safety: 0.25, light: 1, decor: 0, jobs: 0.75 }, homes: 4, jobs: { smith: 1, farmer: 2 }, from: 3, paid: -1,
      r: [{ n: 'Ada', p: 'smith', h: 1000, from: 'Amber Vale', d: 3, bed: [81, 61, 95] }, { n: 'Sam', p: 'farmer', h: 1001, from: 'the road', d: 4, bed: null }] } } },
    projects: { n: 3, list: [{ i: 2, tn: 'village:1,2', k: 'statue', need: { stone: 40 }, got: { stone: 12 }, by: { me: 12 }, st: 'gather', d: 4, done: -1, L: { x0: 1, z0: 2, x1: 5, z1: 6, y: 60, door: 0 } }] },
    party: { roles: { me: 'builder' }, goals: [{ k: 'build', n: 12, need: 300, done: false, d: 4, base: { me: 100 }, cur: { me: 112 } }], hp: {}, d: 4 },
    added: { me: { ops: [1, 60, 2, 0, 0, 14], what: 'Watch', paid: {} } },
  };
  const old = { ...base, ...FEATURES, sv: 1, futureThing: { a: [1, 2] }, player: { ...base.player, futureStat: 9 } };
  db.m.set(`save:${id}`, structuredClone(old));
  check('every saved feature field is in this check', same(d.savedFields().map(([k]) => k).sort(), Object.keys(FEATURES).sort()), d.savedFields().map(([k]) => k).join(' '));
  check('the book, quests, your mode and what you’ve read are the player’s own (carried into shared worlds)', same(d.savedFields().filter(([, sc]) => sc === 'player').map(([k]) => k).sort(), ['attuned', 'biomesSeen', 'book', 'bountyKills', 'cookedKinds', 'heard', 'marks', 'pmode', 'quests', 'reading', 'recipesKnown', 'skills', 'wayTo', 'weatherBody', 'wondersSeen']));

  await d.switchWorld(id);
  const loaded = g.game.save(g.k);                     // straight after loading, before any play
  check('every feature field loads and saves back the same', Object.keys(FEATURES).every((k) => same(loaded[k], FEATURES[k])), Object.keys(FEATURES).filter((k) => !same(loaded[k], FEATURES[k])).join(' '));
  // the weather as saves before winds and seasons had it (kind, t, amt) loads into today's shape
  const { cleanWeather } = await import('../../../games/cragmoor/climate.js');
  const was = cleanWeather({ kind: 'rain', t: 120, amt: 0.5 });
  check('an older save\'s weather (no wind) loads, calm', was.kind === 'rain' && was.t === 120 && was.amt === 0.5 && was.wind === 0 && was.from === null && Number.isFinite(was.dir) && was.next === null && cleanWeather({ kind: 'frogs' }).kind === 'clear');
  check('keys from a newer version are kept, at the top and in the player', same(loaded.futureThing, { a: [1, 2] }) && loaded.player.futureStat === 9);
  const opened = await untilOpen();
  check('a format 1 world opens', opened && d.S.worldId === id);
  check('its blocks and meta read as before', d.world.get(x, y + 1, z) === B.glowcap && d.world.getMeta(x, y + 1, z) === 1 && d.world.get(x + 1, y + 1, z) === B.enchanter && d.world.get(x, y, z) === B.stone, `${d.world.get(x, y + 1, z)}/${d.world.getMeta(x, y + 1, z)} ${d.world.get(x + 1, y + 1, z)}`);
  check('chunks load as 16-bit blocks, 8-bit meta', d.world.chunkAt(x, z).blocks instanceof Uint16Array && d.world.chunkAt(x, z).meta instanceof Uint8Array);
  const fmt = db.m.get(`${id}:format`);
  check('the world records format 2, from 1', fmt?.v === 2 && fmt.from === 1);
  check('nothing needed converting: no copies, the chunk and change list untouched', ![...db.m.keys()].some((k) => k.startsWith(`${id}:was`)) && same(Array.from(db.m.get(`${id}:${key}`).b), Array.from(oldRec.b)) && same(Array.from(db.m.get(`${id}:${key}`).m), Array.from(oldRec.m)) && same(db.m.get(`${id}:changes`), oldChanges));
  check('the old change list is read', d.world.changes.get(`${x},${y + 1},${z}`)?.[0] === B.glowcap);
  // the same save through the kit's save slot (the world played last)
  const slot = structuredClone(old);
  makeSave('cragmoor', 1).write(slot);
  const up = makeSave('cragmoor', F.save, g.game.saveMigrations).read();
  await newWorld();
  g.game.load(up.data, g.k);
  check('the old save in the kit’s slot opens too', await untilOpen() && d.S.worldId === id && d.world.get(x + 1, y + 1, z) === B.enchanter && same(d.S.book, FEATURES.book));
  await play(0.5);
  const again = g.game.save(g.k);
  check('…and saving it after playing keeps the newer version’s keys', same(again.futureThing, { a: [1, 2] }) && again.player.futureStat === 9);
  // a world with a format record of 1
  await d.stashWorld();
  db.m.set(`${id}:format`, { v: 1 });
  await newWorld();
  await d.switchWorld(id);
  check('a world recorded as format 1 opens too', await untilOpen() && d.S.worldId === id && db.m.get(`${id}:format`)?.v === 2);
}

// ---------------------------------------------------------------- 0b. a block and an item with high ids
{
  const HB = 4000, HI = 60000;            // free ids (256 up and 4096 up hold the game's own now)
  check('id ranges: blocks 1-127 and 256-4095, items 128-255 and 4096 up', defs.isBlock(1) && defs.isBlock(127) && !defs.isBlock(128) && !defs.isBlock(255) && defs.isBlock(256) && defs.isBlock(4095) && !defs.isBlock(4096)
    && defs.isItemOnly(128) && defs.isItemOnly(255) && defs.isItemOnly(4096) && !defs.isItemOnly(256) && !defs.isItemOnly(1));
  let refused = 0;
  for (const [fn, id] of [[d.addBlock, 200], [d.addBlock, 5000], [d.addBlock, 1], [d.addItem, 300], [d.addItem, 129]]) { try { fn(id, 'x' + id, 'X', {}); } catch { refused++; } }
  check('ids out of their range, or taken, are refused', refused === 5);
  for (const df of [defs]) df.addBlock(HB, 'testhigh', 'Test Block', { tex: 'stonebrick', light: 7 });   // the plain copy (for meshing below)
  d.addBlock(HB, 'testhigh', 'Test Block', { tex: 'stonebrick', light: 7 });                            // the game's copy
  d.addItem(HI, 'testitem', 'Test Item', { icon: 'stick' });
  check('the high block is a block and an item, with its own icon cell', defs.BLOCKS[HB]?.key === 'testhigh' && defs.ITEMS[HB]?.block === HB && defs.OPAQUE[HB] === 1 && defs.EMIT[HB] === 7
    && defs.iconCell({ id: HB }) >= 384 && defs.iconCell({ id: HB }) < defs.iconCells() && defs.modelOf(HB) === HB);
  const { id, at } = await newWorld();
  const [px, y, z] = at, x = px + 2;                   // beside the player
  const P = d.S.player;
  d.give(HB, 3); d.give(HI, 2);
  P.hand = P.inv.findIndex((sl) => sl?.id === HB);
  if (d.world.get(x, y + 1, z) > 0 && defs.BLOCKS[d.world.get(x, y + 1, z)].shape === 'cross') d.world.set(x, y + 1, z, 0);   // (a flower or bush there)
  const placed = P.hand >= 0 && P.hand < 9 && d.place({ x, y, z, id: d.world.get(x, y, z), face: [0, 1, 0] }, g.k);
  check('the high block is placed from the bag', placed && d.world.get(x, y + 1, z) === HB, `hand ${P.hand} got ${d.world.get(x, y + 1, z)}`);
  // a block id this version doesn't have (a newer phone's, in a shared world): kept, drawn, not mineable
  const NEWER = 2900;                                   // (an id no block has yet)
  d.world.set(x, y + 1, z + 2, NEWER, 0);
  check('a block from a newer version stands in as an unknown block', defs.BLOCKS[NEWER]?.name === 'Unknown Block' && defs.breakInfo(NEWER, null).time === Infinity && !defs.isKnownBlock(NEWER) && defs.isKnownBlock(HB));
  await play(0.5);
  const c = d.world.chunkAt(x, z);
  check('its chunk is meshed and lit by it', c.meshed === c.version && d.world.light(x, y + 2, z).blk >= 6, JSON.stringify(d.world.light(x, y + 2, z)));
  const nine = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) nine.push(d.world.chunks.get(`${c.cx + dx},${c.cz + dz}`).blocks.slice());
  const without = nine.map((b) => b.map((v) => (v === HB ? 0 : v)));
  const m1 = meshChunk(nine, c.meta.slice()), m0 = meshChunk(without, c.meta.slice());
  check('…with faces of its own', m1.solid.index.length > m0.solid.index.length, `${m0.solid.index.length} → ${m1.solid.index.length}`);
  await d.stashWorld(); await tick();
  const rec = db.m.get(`${id}:${keyOf(x, z)}`);
  check('it is saved as its full id', blockIn(rec, x, y + 1, z) === HB && blockIn(db.m.get(`${id}:${keyOf(x, z + 2)}`), x, y + 1, z + 2) === NEWER);
  const saved = db.m.get(`save:${id}`);
  check('the high item is saved in the bag', saved.player.inv.some((sl) => sl?.id === HI && sl.n === 2));
  await newWorld();
  await d.switchWorld(id);
  check('and loads again: the block in the world, the item in the bag', await untilOpen() && d.world.get(x, y + 1, z) === HB && d.world.get(x, y + 1, z + 2) === NEWER && d.S.player.inv.some((sl) => sl?.id === HI));
}

// ---------------------------------------------------------------- 1. a chain of two conversions
{
  const { id, at } = await newWorld();
  check('a world opens with the k.db stand-in', !!at && d.world.ready, id);
  const [x, y, z] = at;
  d.world.track = true;                                   // a shared world's change list too
  d.world.set(x, y + 1, z, B.ashplanks);
  d.S.player.hp = 13;
  await d.stashWorld();
  await tick();
  const key = keyOf(x, z);
  check('its edited chunk and format are saved', !!db.m.get(`${id}:${key}`) && db.m.get(`${id}:format`)?.v === W);
  await newWorld();                                       // play somewhere else meanwhile

  // two updates later: planks became bricks (format W + 1), bricks became stone bricks (W + 2);
  // the save gained a field in each
  const order = [];
  F.world = W + 2;
  F.worldSteps[W + 1] = {
    chunk(blocks) { order.push(1); for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.ashplanks) blocks[i] = B.brick; },
    changes(list) { for (let i = 3; i < list.length; i += 5) if (list[i] === B.ashplanks) list[i] = B.brick; },
  };
  F.worldSteps[W + 2] = {
    chunk(blocks) { order.push(2); for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.brick) blocks[i] = B.stonebrick; },
    changes(list) { for (let i = 3; i < list.length; i += 5) if (list[i] === B.brick) list[i] = B.stonebrick; },
  };
  let converted = null;
  const SV = F.save;                                      // the save version today; two updates later:
  F.save = SV + 2;
  F.saveSteps[SV + 1] = (s) => ({ ...s, testA: 1 });
  F.saveSteps[SV + 2] = (s) => { converted = { ...s, testB: s.testA + 1 }; return converted; };

  await d.switchWorld(id);
  const opened = await untilOpen();
  check('the old world opens after two world conversions, in order', opened && d.S.worldId === id && order.join('') === '12', `order ${order.join('')}`);
  check('its block went planks → bricks → stone bricks', d.world.get(x, y + 1, z) === B.stonebrick, `block ${d.world.get(x, y + 1, z)}`);
  check('its save went through both save conversions', converted?.testB === 2 && converted.sv === SV + 2 && d.S.player.hp === 13);
  const ch = db.m.get(`${id}:changes`);
  check('the shared-world change list was converted too', Array.isArray(ch) && ch[3] === B.stonebrick, JSON.stringify(ch));
  const fmt = db.m.get(`${id}:format`);
  check('the world records its new format, not yet confirmed', fmt?.v === W + 2 && fmt.from === W && fmt.checked === false);
  check('the originals are kept while it is new', blockIn(db.m.get(`${id}:was${W}:${key}`), x, y + 1, z) === B.ashplanks && db.m.get(`${id}:was${W}:changes`)?.[3] === B.ashplanks && db.m.get(`save:${id}.v${SV}`)?.hp === undefined && !!db.m.get(`save:${id}.v${SV}`)?.player);
  await play(32);
  await tick(); await tick();
  check('after playing a while the old copies go', db.m.get(`${id}:format`)?.checked === true && ![...db.m.keys()].some((k) => k.startsWith(`${id}:was`)));

  // the kit's save slot uses the same conversions (game.saveMigrations)
  const slotSave = g.game.save(g.k);
  delete slotSave.sv;
  makeSave('cragmoor', SV).write(slotSave);
  const up = makeSave('cragmoor', F.save, g.game.saveMigrations).read();
  check('the kit converts the save slot with the same chain', up?.v === SV + 2 && up.data.testB === 2);
}

// ---------------------------------------------------------------- 2. a conversion that throws
{
  const { id, at } = await newWorld();
  const [x, y, z] = at;
  d.world.set(x, y + 1, z, B.stonebrick);
  await d.stashWorld();
  await newWorld();
  const before = snapshot(id);
  F.world = W + 3;
  F.worldSteps[W + 3] = { chunk() { throw new Error('a bug in the conversion'); } };

  const copy = await d.copyOf(id);
  check('a copy that can’t be converted isn’t shared with a host', !!copy?.kept, copy?.kept);
  check('…and is left exactly as it was', snapshot(id) === before);

  await d.switchWorld(id);
  const opened = await untilOpen();
  await play(0.2);
  const entry = d.worldList().find((w) => w.id === id);
  check('a failed conversion doesn’t open the world', !opened && d.S.worldId !== id && d.S.phase === 'title');
  check('…the player is told it is kept safe', /kept safe/.test(d.S.notice?.text || '') && /needs an update/.test(entry?.kept || ''), d.S.notice?.text);
  check('…and nothing of it changed', snapshot(id) === before && db.m.get(`${id}:format`)?.v === W + 2);
  // starting a new world from the title doesn't lose it either
  d.S.startQueued = true; await untilOpen(); await play(1);
  check('…not even after playing another world', snapshot(id) === before && d.worldList().some((w) => w.id === id));

  // the next update fixes the conversion: the world opens
  F.worldSteps[W + 3] = { chunk(blocks) { for (let i = 0; i < blocks.length; i++) if (blocks[i] === B.stonebrick) blocks[i] = B.rubble; } };
  await d.switchWorld(id);
  check('with the conversion fixed, it opens', await untilOpen() && d.S.worldId === id && d.world.get(x, y + 1, z) === B.rubble, `block ${d.world?.get(x, y + 1, z)}`);
  check('…and isn’t marked as needing an update any more', !d.worldList().find((w) => w.id === id)?.kept);

  // a world saved by a newer Cragmoor: kept, with its own message
  await d.stashWorld();
  db.m.set(`${id}:format`, { v: W + 9 });
  await newWorld();
  await d.switchWorld(id);
  await untilOpen();
  check('a world from a newer version is kept, not opened', d.S.worldId !== id && /newer Cragmoor/.test(d.S.notice?.text || ''));
  db.m.set(`${id}:format`, { v: W + 3 });
}

// ---------------------------------------------------------------- 3. a save conversion that throws
{
  const { id } = await newWorld();
  await d.stashWorld();
  await newWorld();
  const here = d.S.worldId;
  F.save += 1;
  F.saveSteps[F.save] = () => { throw new Error('bad save conversion'); };
  const raw = JSON.stringify(db.m.get(`save:${id}`));
  await d.switchWorld(id);
  check('a save whose conversion fails isn’t opened, and the game carries on', d.S.worldId === here && d.world && /kept safe/.test(d.worldList().find((w) => w.id === id)?.kept || ''));
  check('…its save is untouched', JSON.stringify(db.m.get(`save:${id}`)) === raw);
  F.saveSteps[F.save] = (s) => s;
  await d.switchWorld(id);
  check('…and opens once fixed', await untilOpen() && d.S.worldId === id);
}

// ---------------------------------------------------------------- 4. a damaged chunk
{
  const { id, at } = await newWorld();
  const [x, y, z] = at;
  let far = null;
  for (let dx = 20; dx < 40 && !far; dx++) { const s = d.world.surface(x + dx, z); if (s > 0 && keyOf(x + dx, z) !== keyOf(x, z)) far = [x + dx, s, z]; }
  d.world.set(x, y + 1, z, B.glass);
  d.world.set(far[0], far[1] + 1, far[2], B.glass);
  await d.stashWorld();
  await newWorld();
  const key = keyOf(x, z), farKey = keyOf(far[0], far[2]);
  const broken = { b: Uint16Array.from([B.stone, 40]), m: Uint16Array.from([0, 7]) };
  db.m.set(`${id}:${key}`, broken);
  await d.switchWorld(id);
  check('a world with a damaged chunk still opens', await untilOpen() && d.S.worldId === id);
  await play(0.5);
  check('the damaged chunk is made fresh, not read as empty', d.world.get(x, y, z) > 0 && d.world.get(x, y + 1, z) !== B.glass);
  check('the rest of the world is as it was', d.world.get(far[0], far[1] + 1, far[2]) === B.glass);
  check('the damaged record is kept aside', JSON.stringify(Array.from(db.m.get(`${id}:bad:${key}`)?.b || [])) === JSON.stringify(Array.from(broken.b)) && d.S.badNoted);
  d.world.set(x, y + 1, z, B.torch);
  d.world.flush();
  await tick(); await tick();
  check('building there saves the new chunk and still keeps the damaged one', blockIn(db.m.get(`${id}:${key}`), x, y + 1, z) === B.torch && !!db.m.get(`${id}:bad:${key}`) && blockIn(db.m.get(`${id}:${farKey}`), far[0], far[1] + 1, far[2]) === B.glass);
  // deleting the world removes its kept pieces too
  await newWorld();
  await d.deleteWorld(id);
  await tick(); await tick(); await tick();
  check('deleting a world removes everything it kept', ![...db.m.keys()].some((k) => k.startsWith(`${id}:`) || k.startsWith(`save:${id}`)));
}

// ---------------------------------------------------------------- lands (worldgen.js): a world keeps its land
{
  // a new world with chosen land settings saves them, and opens with them again
  const wild = presetGen('wild');
  const { id } = await newWorld(wild);
  const saved = g.game.save(g.k);
  check('a new world saves its land settings (the newest land)', same(saved.gen, wild) && saved.gen.v === GEN_VERSION && GEN_VERSION === 5, JSON.stringify(saved.gen));
  await d.stashWorld();
  await newWorld(1);
  check('…and another world with land 1 sets the seed back to land 1', d.landOf(SEED) === 1 && d.genOf(SEED) === null);
  await d.switchWorld(id);
  await untilOpen();
  check('opening it again brings its land back', same(d.S.gen, wild) && d.landOf(SEED) === GEN_VERSION && d.genOf(SEED).trees === wild.trees, JSON.stringify(d.S.gen));
  // a land 2 world (made before land 3) stays land 2 through a save and back
  {
    const two = { ...wild, v: 2 };
    const { id: id2 } = await newWorld(two);
    const saved2 = g.game.save(g.k);
    await d.stashWorld();
    await d.switchWorld(id);
    await untilOpen();
    await d.switchWorld(id2);
    await untilOpen();
    check('a land 2 world saves and opens again as land 2', saved2.gen.v === 2 && d.landOf(SEED) === 2 && d.S.gen.v === 2, JSON.stringify(d.S.gen));
    await d.stashWorld();
    await d.switchWorld(id);
    await untilOpen();
  }
  // a land 3 world (made before land 4) stays land 3, without land 4's settings
  {
    const three = landDefaults(3);
    const { id: id3 } = await newWorld(three);
    const saved3 = g.game.save(g.k);
    await d.stashWorld();
    await d.switchWorld(id3);
    await untilOpen();
    check('a land 3 world saves and opens again as land 3, without land 4’s settings', saved3.gen.v === 3 && d.landOf(SEED) === 3 && same(d.S.gen, three) && !('eras' in d.S.gen), JSON.stringify(d.S.gen));
    await d.stashWorld();
    await d.switchWorld(id);
    await untilOpen();
  }
  // a save from before lands (no gen) is land 1, and is written back as land 1
  const old = structuredClone(g.game.save(g.k));
  delete old.gen;
  const oldId = 'wbeforelands';
  old.worldId = oldId; old.sv = 1;
  db.m.set(`save:${oldId}`, old);
  g.k.store.set('worlds', [...(g.k.store.get('worlds', []) || []), { id: oldId, name: 'Before Lands', seed: SEED, at: Date.now() }]);
  await d.stashWorld();
  await d.switchWorld(oldId);
  await untilOpen();
  const back = g.game.save(g.k);
  check('a save from before lands opens as land 1', d.S.worldId === oldId && d.S.gen === 1 && d.landOf(SEED) === 1 && d.genOf(SEED) === null, `${d.S.worldId} ${JSON.stringify(d.S.gen)}`);
  check('…and saves as land 1, never becoming land 2', back.gen === 1);
  // a damaged land setting doesn't stop a world opening: numbers out of range are brought into it
  const bad = { ...structuredClone(back), worldId: 'wbadland', gen: { v: 2, size: 99, trees: 'lots', biomes: { jungle: 7, nowhere: 2 } } };
  db.m.set('save:wbadland', bad);
  g.k.store.set('worlds', [...(g.k.store.get('worlds', []) || []), { id: 'wbadland', name: 'Bad Land', seed: SEED, at: Date.now() }]);
  await d.stashWorld();
  await d.switchWorld('wbadland');
  await untilOpen();
  check('damaged land settings are cleaned, not refused', d.S.worldId === 'wbadland' && d.S.gen.size === 2.5 && d.S.gen.trees === 1 && d.S.gen.biomes.jungle === 3 && !('nowhere' in d.S.gen.biomes), JSON.stringify(d.S.gen));
}

done();
