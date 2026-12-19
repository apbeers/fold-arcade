// Cragmoor checks, in plain Node: the fourth batch of places (explore.js) and what comes with them. Ancient
// temples (forest and desert) whose vault opens only when the puzzle is solved; buried cities and mushroom
// caverns deep underground, lit by their own glow; wizards' towers with the Enchanting Table; witch huts,
// hot springs that heal, island hermits with their own trades, sky islands, rooms behind waterfalls.
// Each turns up for some seed and is built the same every time; enchanting changes an item and the
// enchantment survives saving, chests and the ground; brews; villager quests are given, done, rewarded
// and saved; chunk generation stays quick.
//
//   node tools/tests/bots/cragmoor-explore.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { B, I, CHUNK, SEA, BLOCKS, ITEMS, GLOW, CARVING, breakInfo, toolId, armorId } from '../../../games/cragmoor/defs.js';
import { generateChunk } from '../../../games/cragmoor/gen.js';
import { bigSite, smallSite, siteChestKind } from '../../../games/cragmoor/sites.js';
import { frame } from '../../../games/cragmoor/landmarks.js';
import { chestLoot } from '../../../games/cragmoor/structures.js';
import { BREWS, SPECIMEN, CURIO } from '../../../games/cragmoor/collect.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

// ---- where things are, for a seed
const SEEDS = [SEED, 777, 4242, 99, 31337];
function findBig(seed, test, rad = 7) {
  let best = null;
  for (let rz = -rad; rz <= rad; rz++) for (let rx = -rad; rx <= rad; rx++) {
    const s = bigSite(seed, rx, rz);
    if (s && test(s) && (!best || Math.hypot(s.x, s.z) < Math.hypot(best.x, best.z))) best = s;
  }
  return best;
}
function findSmall(seed, test, rad = 60) {
  for (let r = 0; r <= rad; r++) for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) {
    if (Math.max(Math.abs(cx), Math.abs(cz)) !== r) continue;
    const s = smallSite(seed, cx, cz);
    if (s && test(s)) return s;
  }
  return null;
}
const anySeed = (fn) => SEEDS.map((seed) => [seed, fn(seed)]).find(([, s]) => s) || [null, null];
const kind = (k, v) => (s) => s.kind === k && (!v || s.variant === v);
const want = {
  'buried city': (seed) => findBig(seed, kind('city')), 'mushroom cavern': (seed) => findBig(seed, kind('caverns')),
  'forest temple': (seed) => findSmall(seed, kind('temple', 'jungle')), 'desert pyramid': (seed) => findSmall(seed, kind('temple', 'desert')),
  'witch hut': (seed) => findSmall(seed, kind('witch')), 'hot spring': (seed) => findSmall(seed, kind('spring')),
  "hermit's isle": (seed) => findSmall(seed, kind('hermit')), 'sky island': (seed) => findSmall(seed, kind('skyisle')),
  'hidden falls': (seed) => findSmall(seed, kind('falls')), "wizard's tower": (seed) => findSmall(seed, kind('wizard')),
};
const at = {};
for (const [name, fn] of Object.entries(want)) {
  const [seed, s] = anySeed(fn);
  check(`a ${name} turns up for some seed`, !!s, s ? `seed ${seed}: ${s.name} at ${s.x},${s.y},${s.z}` : 'none');
  if (s) at[name] = [seed, s];
}

// A block of the generated world (chunks cached).
const chunkCache = new Map();
function blockAt(seed, x, y, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = `${seed}:${cx},${cz}`;
  if (!chunkCache.has(key)) chunkCache.set(key, generateChunk(seed, cx, cz));
  const c = chunkCache.get(key), i = (x - cx * CHUNK) + (z - cz * CHUNK) * CHUNK + y * CHUNK * CHUNK;
  return [c.blocks[i], c.meta[i]];
}
const countIn = (seed, x0, z0, x1, z1, y0, y1, test) => {
  let n = 0;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) if (test(...blockAt(seed, x, y, z))) n++;
  return n;
};
const is = (...ids) => (b) => ids.includes(b);

// ---- the buried city: deep down, streets, houses, lamps of its own, a stair up, the richest chests in its hall
const [cs, city] = at['buried city'] || [];
if (city) {
  const top = generateChunk(cs, Math.floor(city.x / CHUNK), Math.floor(city.z / CHUNK)).blocks;
  check('a buried city is deep under the ground', city.floor < 30 && blockAt(cs, city.x + 3, city.floor + 20, city.z + 3)[0] !== 0 && !!top);
  const lamps = countIn(cs, city.x - 22, city.z - 22, city.x + 22, city.z + 22, city.floor + 1, city.floor + 8, (b, m) => b === B.glowcap && (m & 3) === GLOW.lamp);
  check('it is lit by its own lamp stones', lamps >= 20, `${lamps} lamps`);
  const air = countIn(cs, city.x - 10, city.z - 10, city.x + 10, city.z + 10, city.floor + 1, city.floor + 3, (b) => b === 0);
  check('with open streets and a plaza', air > 600, `${air} open blocks`);
  const chests = countIn(cs, city.hall.x0, city.hall.z0, city.hall.x1, city.hall.z1, city.floor + 1, city.floor + 1, is(B.chest));
  check('its hall of records has chests', chests === 2 && siteChestKind(cs, city.x - 1, city.floor + 1, city.hall.z0 + 1) === 'city_vault');
  const st = city.stair;
  const steps = countIn(cs, st.x - 2, st.z - 2, st.x + 2, st.z + 2, city.floor + 1, city.top, is(B.stonebrick, B.stoneslab));
  check('a spiral stair climbs from it to a marked ruin on the surface', steps > 30 && blockAt(cs, st.x - 4, city.top + 5, st.z - 4)[0] === B.glowcap);
  // the small places above it are still there (deep places don't push them out)
  let above = 0;
  for (let cx = Math.floor(city.x0 / CHUNK); cx <= Math.floor(city.x1 / CHUNK); cx++) for (let cz = Math.floor(city.z0 / CHUNK); cz <= Math.floor(city.z1 / CHUNK); cz++) if (smallSite(cs, cx, cz)) above++;
  const others = [];
  for (const s of SEEDS) { const c = findBig(s, kind('city')); if (c) for (let cx = Math.floor(c.x0 / CHUNK); cx <= Math.floor(c.x1 / CHUNK); cx++) for (let cz = Math.floor(c.z0 / CHUNK); cz <= Math.floor(c.z1 / CHUNK); cz++) if (smallSite(s, cx, cz)) others.push(s); }
  check('small places on the surface over deep places stay where they were', others.length > 0, `${above} over this one, ${others.length} over the five seeds' nearest`);
}
const [ms, cave] = at['mushroom cavern'] || [];
if (cave) {
  const R = cave.R;
  const stems = countIn(ms, cave.x - R, cave.z - R, cave.x + R, cave.z + R, cave.floor, cave.floor + 16, is(B.mushstem));
  const glow = countIn(ms, cave.x - R, cave.z - R, cave.x + R, cave.z + R, cave.floor, cave.floor + 16, is(B.glowcap));
  const moss = countIn(ms, cave.x - R, cave.z - R, cave.x + R, cave.z + R, cave.floor, cave.floor + 2, is(B.turf, B.mossrubble));
  check('mushroom caverns have giant toadstools, glowing fungi and mossy floors', stems > 20 && glow > 30 && moss > 300, `${stems} stem, ${glow} glow, ${moss} moss`);
  const [tx, ty, tz] = cave.tunnel[cave.tunnel.length - 1];
  check('a tunnel climbs from the cavern to the surface', ty >= cave.floor + 15 && blockAt(ms, tx, ty, tz)[0] === 0);
}

// ---- temples: levers, carvings that tell how to set them, the vault door, the vault chests
const [ts, temple] = at['forest temple'] || [];
if (temple) {
  const F = frame(temple.x, temple.z, temple.d), y = temple.y;
  const L = (a, yy, b) => { const [x, z] = F.R(a, b); return blockAt(ts, x, yy, z); };
  check('a forest temple has three levers', temple.levers.every(([x, yy, z]) => blockAt(ts, x, yy, z)[0] === B.lever) && temple.levers.length === 3);
  check('a carving over each says how to set it', [5, 3, 1].every((b, i) => { const [id, m] = L(-6, y + 3, b); return id === B.carving && m === (temple.pattern[i] ? CARVING.sun : CARVING.moon); }));
  check('the vault door is shut', blockAt(ts, ...temple.door)[0] === B.doorlo && !(blockAt(ts, ...temple.door)[1] & 4));
  const [vx, vz] = F.R(-3, -5);
  check('the vault has chests of its own kind', blockAt(ts, vx, y + 1, vz)[0] === B.chest && siteChestKind(ts, vx, y + 1, vz) === 'temple_vault');
  const [px, pz] = F.R(0, 2);
  check('a pit of water waits in the floor (a mild trap)', blockAt(ts, px, y, pz)[0] === B.ladder && blockAt(ts, px + (F.R(1, 2)[0] - px), y - 2, pz + (F.R(1, 2)[1] - pz))[0] === B.water);
  check('the same temple is built the same every time', JSON.stringify(generateChunk(ts, temple.cx, temple.cz).blocks.slice(0, 40000)) === JSON.stringify(chunkCache.get(`${ts}:${temple.cx},${temple.cz}`).blocks.slice(0, 40000)));
}
const [ps, pyr] = at['desert pyramid'] || [];
if (pyr) {
  const F = frame(pyr.x, pyr.z, pyr.d), y = pyr.y;
  const [lx, ly, lz] = pyr.levers[0];
  const [bx, bz] = F.R(-4, pyr.shelf);
  check('a pyramid hides its lever behind a bookshelf', blockAt(ps, lx, ly, lz)[0] === B.lever && BLOCKS[blockAt(ps, bx, y + 1, bz)[0]].shape === 'decor');
  check('with a sun carved over it', blockAt(ps, lx, y + 3, lz)[0] === B.carving && blockAt(ps, lx, y + 3, lz)[1] === CARVING.sandSun);
}

// ---- the rest
const [wzs, wiz] = at["wizard's tower"] || [];
if (wiz) {
  const table = countIn(wzs, wiz.x - 3, wiz.z - 3, wiz.x + 3, wiz.z + 3, wiz.y + 20, wiz.y + 30, is(B.enchanter));
  const books = countIn(wzs, wiz.x - 3, wiz.z - 3, wiz.x + 3, wiz.z + 3, wiz.y + 8, wiz.y + 10, (b, m) => b === B.decor && (m >> 2) === 3);
  const stair = countIn(wzs, wiz.x - 3, wiz.z - 3, wiz.x + 3, wiz.z + 3, wiz.y + 1, wiz.y + 24, is(B.stoneslab));
  check("a wizard's tower has a spiral stair, a library and the Enchanting Table at the top", table === 1 && stair >= 20 && books >= 4, `${stair} steps, ${books} shelves`);
}
const [ws, witch] = at['witch hut'] || [];
if (witch) {
  const near = countIn(ws, witch.x - 10, witch.z - 10, witch.x + 10, witch.z + 10, SEA, SEA + 5, (b, m) => b === B.decorlit && (m >> 2) === 32 + 10);
  const stilts = countIn(ws, witch.x - 10, witch.z - 10, witch.x + 10, witch.z + 10, SEA - 3, SEA + 1, is(B.pinelog));
  check('a witch hut stands on stilts with a bubbling cauldron', near === 1 && stilts >= 4, `${stilts} stilt blocks`);
}
const [ss, spring] = at['hot spring'] || [];
if (spring) check('a hot spring is a pool of water in the hills', blockAt(ss, spring.x, spring.y, spring.z)[0] === B.water && spring.y > SEA + 5);
const [hs, hermit] = at["hermit's isle"] || [];
if (hermit) check("a hermit's isle is land in the middle of a lake, with a hut", blockAt(hs, hermit.x, SEA + 2, hermit.z)[0] === B.oldplanks && blockAt(hs, hermit.x + 12, SEA - 1, hermit.z)[0] === B.water);
const [ks, sky] = at['sky island'] || [];
if (sky) {
  const below = countIn(ks, sky.x - 1, sky.z - 1, sky.x + 1, sky.z + 1, sky.y - 14, sky.y - 11, (b) => b !== 0);
  const falls = countIn(ks, sky.x - 8, sky.z - 8, sky.x + 8, sky.z + 8, sky.y - 10, sky.y - 2, (b, m) => b === B.water && m === 8);
  check('a sky island floats high above the ground, with a waterfall off its edge', blockAt(ks, sky.x, sky.y, sky.z)[0] === B.turf && below === 0 && falls >= 8 && sky.y - sky.ground > 25);
  check('and a chest', countIn(ks, sky.x - 3, sky.z - 3, sky.x + 3, sky.z + 3, sky.y + 1, sky.y + 1, is(B.chest)) === 1);
}
const [fs, falls] = at['hidden falls'] || [];
if (falls) {
  check('behind a waterfall a small room hides a chest', countIn(fs, falls.x - 4, falls.z - 4, falls.x + 4, falls.z + 4, falls.y, falls.y, is(B.chest)) === 1
    && countIn(fs, falls.x - 6, falls.z - 6, falls.x + 6, falls.z + 6, falls.lo + 1, falls.hi, (b, m) => b === B.water && m === 8) >= 6);
}

// ---- loot
const lootOf = (k) => { const all = []; for (let i = 0; i < 20; i++) all.push(...chestLoot(SEED, i * 13, 60, i * 7, k).filter(Boolean)); return all; };
for (const k of ['temple', 'temple_vault', 'witch', 'hermit', 'skyisle', 'falls', 'wizard', 'city', 'city_vault', 'caverns']) {
  const l = lootOf(k);
  check(`${k} chests hold things`, l.length >= 40 && l.every((s) => s.id > 0 && s.n > 0 && ITEMS[s.id]));
}
check('the vaults hold enchanted things', lootOf('temple_vault').some((s) => s.ench) && lootOf('city_vault').some((s) => s.ench));
check('witches keep brews', lootOf('witch').some((s) => s.id === I.brew));

// ---- generation stays quick round the new places
const t0 = performance.now();
let n = 0;
for (const [seed, s] of Object.values(at)) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { generateChunk(seed, Math.floor(s.x / CHUNK) + dx, Math.floor(s.z / CHUNK) + dz); n++; }
const per = (performance.now() - t0) / n;
check('chunks round the new places still generate quickly', per < 25, `${per.toFixed(1)} ms a chunk`);

// ================================================================ in the game
const g = await startGame();
const d = g.debug;
let S = d.S, P = S.player;
const got = new Set();
g.k.achieve = (id) => got.add(id);
d.setTime(0.3); S.timeLock = true;
run(g, 1);
const goTo = (x, y, z) => {
  Object.assign(P, { x, y, z, vx: 0, vy: 0, vz: 0, flying: true, fallPeak: null });
  S.creative = true;
  for (let i = 0; i < 40 && d.world.get(Math.floor(x), Math.floor(y) - 3, Math.floor(z)) < 0; i++) { run(g, 0.5); Object.assign(P, { x, y, z, vy: 0 }); }
};
const count = (id) => P.inv.reduce((t, s) => t + (s?.id === id ? s.n : 0), 0);
const reload = () => { const saved = JSON.parse(JSON.stringify(g.game.save(g.k))); g.game.load(saved, g.k); S = d.S; P = S.player; return saved; };

// ---- a temple's puzzle opens the vault only when solved
const gTemple = findSmall(SEED, kind('temple', 'jungle'));
check('the test world has a forest temple', !!gTemple);
if (gTemple) {
  goTo(gTemple.x + 0.5, gTemple.y + 2, gTemple.z + 0.5);
  run(g, 1);
  check('coming near names it', S.found?.[gTemple.key]?.n === gTemple.name && /^Temple of/.test(gTemple.name));
  const [dx, dy, dz] = gTemple.door;
  const open = () => !!(d.world.getMeta(dx, dy, dz) & 4);
  d.interact({ id: B.doorlo, x: dx, y: dy, z: dz }, g.k);
  check('the vault door won’t open by hand', !open() && d.world.get(dx, dy, dz) === B.doorlo);
  const F = frame(gTemple.x, gTemple.z, gTemple.d), [vx, vz] = F.R(-3, -5), vy = gTemple.y + 1;
  d.interact({ id: B.chest, x: vx, y: vy, z: vz }, g.k);
  check('its chests are sealed until the puzzle is solved', !S.chests[`${vx},${vy},${vz}`] && S.ui?.screen !== 'chest');
  const lever = (i) => { const [x, y, z] = gTemple.levers[i]; d.interact({ id: B.lever, x, y, z }, g.k); };
  const isOn = (i) => !!(d.world.getMeta(...gTemple.levers[i]) & 8);
  // set them wrong first: every lever the other way round from the carvings
  for (let i = 0; i < 3; i++) if (isOn(i) === !gTemple.pattern[i]) lever(i);
  for (let i = 0; i < 3; i++) if (isOn(i) !== !gTemple.pattern[i]) lever(i);
  check('set wrong, the door stays shut', !open() && !d.templeSolved(gTemple));
  for (let i = 0; i < 3; i++) if (isOn(i) !== !!gTemple.pattern[i]) lever(i);
  check('set as the carvings say, the vault door opens', open() && d.templeSolved(gTemple));
  check('opening a vault earns Puzzler', got.has('puzzler'));
  d.interact({ id: B.chest, x: vx, y: vy, z: vz }, g.k);
  check('and its chest opens with vault treasure', S.ui?.screen === 'chest' && S.chests[`${vx},${vy},${vz}`].some(Boolean));
  S.ui = null;
  const on = gTemple.pattern.findIndex(Boolean);
  lever(on);
  check('moving a lever again shuts the door', !open());
}
const gPyr = findSmall(SEED, kind('temple', 'desert')) || findSmall(99, kind('temple', 'desert'));
if (gPyr && gPyr === findSmall(SEED, kind('temple', 'desert'))) {
  goTo(gPyr.x + 0.5, gPyr.y + 12, gPyr.z + 0.5);
  run(g, 1);
  const [lx, ly, lz] = gPyr.levers[0];
  d.interact({ id: B.lever, x: lx, y: ly, z: lz }, g.k);
  check("pulling a pyramid's hidden lever opens its vault", !!(d.world.getMeta(...gPyr.door) & 4));
}

// ---- enchanting
S.creative = false;
P.inv.fill(null);
const pick = toolId('pick', 4);
P.inv[0] = { id: pick, n: 1 };
P.inv[1] = { id: I.coin, n: 10 };
P.inv[2] = { id: I.shard, n: 3 };
P.inv[3] = { id: armorId('coat', 'iron'), n: 1 };
const [ex, ey, ez] = [Math.floor(P.x) + 2, Math.floor(P.y), Math.floor(P.z)];
d.world.set(ex, ey, ez, B.enchanter);
d.interact({ id: B.enchanter, x: ex, y: ey, z: ez }, g.k);
check('using an Enchanting Table opens it', S.ui?.screen === 'trade' && S.ui.trader?.table);
const rows = d.tradeRows();
check('it lists what in your bag can take the upgrade', rows.length === 2 && /Keen/.test(rows[1].text));
rows[1].change(1);
check('enchanting puts one upgrade on the item and names it', P.inv[0].ench === 'keen' && d.slotName(P.inv[0]) === 'Keen Iron Pickaxe');
check('it costs Moorcoins and Crystal Shards', count(I.coin) === 4 && count(I.shard) === 1);
check('enchanting earns Enchanter', got.has('enchanter'));
check('a Keen pick mines faster', breakInfo(B.stone, pick, 'keen').time < breakInfo(B.stone, pick).time);
check('an item takes only one upgrade', !d.canEnchant(P.inv[0], 'sturdy') && d.canEnchant(P.inv[3], 'warded') && !d.canEnchant(P.inv[3], 'sharp'));
check('without enough to pay, nothing changes', !d.enchant(3, 'warded') && !P.inv[3].ench);
S.ui = null;
reload();
check('the enchantment survives saving and loading', P.inv[0]?.ench === 'keen' && P.inv[0].id === pick);
// enchanted things never stack, and keep their enchantment in chests and on the ground
d.give(pick, 1, 0, 'keen');
check('two enchanted picks stay in their own slots', P.inv.filter((s) => s?.id === pick && s.ench === 'keen').length === 2);
const ck = `${ex},${ey + 1},${ez}`;
d.world.set(ex, ey + 1, ez, B.chest);
S.chests[ck] = new Array(27).fill(null);
d.interact({ id: B.chest, x: ex, y: ey + 1, z: ez }, g.k);
S.ui.chest.slots[0] = P.inv[0]; P.inv[0] = null;
S.ui = null;
const saved = reload();
check('in a chest too', S.chests[ck][0]?.ench === 'keen' && saved.chests[ck][0].ench === 'keen');
P.inv[0] = S.chests[ck][0]; S.chests[ck][0] = null;
d.dropLoose(pick, P.x, P.y + 0.5, P.z, 1, { ench: 'sturdy' });
reload();
check('and on the ground', S.loose.some((l) => l.item === pick && l.ench === 'sturdy'));
run(g, 2);
check('picked up, it is still Sturdy', P.inv.some((s) => s?.id === pick && s.ench === 'sturdy'));

// ---- brews
P.inv.fill(null);
P.inv[0] = { id: I.brew, n: 2, dmg: 1 };
P.hand = 0;
P.hp = 20; P.food = 20;
d.drinkBrew(P.inv[0], g.k);
check('a Glowsight Brew works even when you are full, and lasts', P.fx.sight > 170 && P.inv[0].n === 1 && /Glowsight/.test(d.fxLine()));
P.inv[1] = { id: I.brew, n: 1, dmg: 0 };
P.hp = 8;
d.drinkBrew(P.inv[1], g.k);
check('a Mending Brew heals 8', P.hp === 16 && !P.inv[1]);
reload();
check('brew effects are saved', P.fx.sight > 160);
check('a brew is named by its kind', d.slotName({ id: I.brew, dmg: 2 }) === BREWS[2].name);

// ---- hot springs heal and warm you
const gSpring = findSmall(SEED, kind('spring'));
check('the test world has a hot spring', !!gSpring);
if (gSpring) {
  goTo(gSpring.x + 0.5, gSpring.y + 3, gSpring.z + 0.5);
  run(g, 1);
  S.creative = false;
  Object.assign(P, { x: gSpring.x + 0.5, y: gSpring.y - 0.9, z: gSpring.z + 0.5, flying: false, vx: 0, vy: 0, vz: 0, hp: 10, food: 20 });
  run(g, 0.2);
  check('standing in one finds it', !!d.springAt(P.x, P.y, P.z));
  run(g, 6);
  check('it heals you slowly', P.hp >= 12 && P.hp <= 16, `${P.hp} health after 6 s`);
  check('and warms you', P.fx.warm > 0);
  Object.assign(P, { x: gSpring.x + 0.5 + 20, z: gSpring.z + 0.5, y: P.y + 10, flying: true });
  check('away from it, no healing', !d.springAt(P.x, P.y, P.z));
}

// ---- the island hermit trades rare things
const gHermit = findSmall(SEED, kind('hermit'));
check('the test world has a hermit', !!gHermit);
if (gHermit) {
  goTo(gHermit.x + 0.5, SEA + 4, gHermit.z + 0.5);
  for (let i = 0; i < 10 && !S.mobs.some((m) => m.prof === 'hermit'); i++) run(g, 1);
  const h = S.mobs.find((m) => m.prof === 'hermit');
  check('a hermit lives on the isle', !!h && h.village === gHermit.key);
  if (h) {
    const offers = d.offersOf(h);
    check('the hermit sells treasure maps, rare curios and enchanted tools', offers.some((o) => o[2] === I.tmap) && offers.some((o) => o[2] === CURIO && o[4] === 12) && offers.some((o) => o[5] === 'keen'));
    P.inv.fill(null);
    P.inv[0] = { id: I.coin, n: 30 };
    d.tradeWith(h, g.k);
    if (S.ui?.screen !== 'trade') d.tradeWith(h, g.k);     // a greeting first some days
    const row = d.tradeRows().findIndex((r) => r.get?.[3] === 'keen');
    d.tradeRows()[row].change(1);
    check('buying from the hermit gives the enchanted tool', P.inv.some((s) => s?.ench === 'keen' && ITEMS[s.id].tool?.kind === 'pick') && count(I.coin) === 16);
    S.ui = null;
  }
}

// ---- villager quests
const gVillage = findBig(SEED, (s) => s.kind === 'village' && s.variant === 'plain', 9);
check('the test world has a village', !!gVillage);
if (gVillage) {
  goTo(gVillage.x + 0.5, gVillage.y + 6, gVillage.z + 0.5);
  for (let i = 0; i < 10 && !S.mobs.some((m) => m.village === gVillage.key && m.prof !== 'decorator'); i++) run(g, 1);
  const v = S.mobs.find((m) => m.village === gVillage.key && m.prof !== 'decorator');
  check('a villager is about', !!v);
  if (v) {
    S.quests = d.cleanQuests(null);
    P.inv.fill(null);
    const ask = () => d.questRows(v).find((r) => r.text === 'Ask for a task');
    check('a villager offers a task', !!ask());
    ask().change(1);
    check('asking gives you one, shown in the Book', S.quests.list.length === 1 && S.quests.list[0].who === v.name && !!d.questText(S.quests.list[0]));
    check('one a day each', !ask());
    // a bring task, done
    S.quests.list = [d.makeQuest(v, (() => { const r = [0.5, 0.6, 0]; let i = 0; return () => r[i++ % r.length]; })())];
    const t = S.quests.list[0];
    check('a bring task asks for 5 of something', t.kind === 'bring' && t.n >= 3);
    check('not ready until you have them', !d.questReady(t) && d.questRows(v)[0].value === 'Not yet');
    P.inv[0] = { id: t.id, n: t.n + 1 };
    d.questRows(v)[0].change(1);
    check('handing it in takes them and pays Moorcoins and a curio', S.quests.list.length === 0 && S.quests.done === 1 && count(t.id) === 1 && count(I.coin) === t.coins && P.inv.some((s) => s?.id === CURIO));
    // a find task: a place near the villager; done once discovered
    const f = d.makeQuest(v, () => 0.1);
    check('a find task names an undiscovered place nearby', f.kind === 'find' && !S.found[f.key] && Math.hypot(f.x - v.x, f.z - v.z) < 200, f.name);
    S.quests.list.push(f);
    check('not done until you find it', !d.questReady(f));
    S.found[f.key] = { n: f.name, k: 'x', x: f.x, z: f.z };
    check('found, you can tell them', d.questReady(f));
    // a catch task
    const c = d.makeQuest(v, () => 0.9);
    S.quests.list.push(c);
    P.inv[5] = { id: SPECIMEN, n: 1, dmg: c.bug };
    check('a catch task wants a bug of its kind', c.kind === 'catch' && d.questReady(c));
    const saved = reload();
    check('tasks are saved', saved.quests.list.length === 2 && S.quests.list.length === 2 && S.quests.done === 1);
    d.finishQuest(0); d.finishQuest(0);
    check('three done', S.quests.done === 3 && !P.inv[5]);
    for (let i = 0; i < 2; i++) { S.quests.list.push(d.makeQuest(v, () => 0.6)); P.inv[6] = { id: S.quests.list[0].id, n: 9 }; d.finishQuest(0); }
    check('five tasks done earns Helping Hand', S.quests.done === 5 && got.has('helper'));
    check('an old save without tasks loads with none', d.cleanQuests(undefined).list.length === 0);
  }
}

// ---- finding a buried city, a sky island
const gCity = findBig(SEED, kind('city'));
if (gCity) {
  goTo(gCity.x + 0.5, gCity.floor + 2, gCity.z + 4.5);
  run(g, 2);
  check('reaching a buried city discovers it and earns Lost and Found', !!S.found?.[gCity.key] && got.has('deep_city'));
}
const gSky = findSmall(SEED, kind('skyisle'));
if (gSky) {
  goTo(gSky.x + 0.5, gSky.ground + 4, gSky.z + 0.5);
  run(g, 1.5);
  check('a sky island is not found from the ground below', !S.found?.[gSky.key]);
  goTo(gSky.x + 0.5, gSky.y + 2, gSky.z + 0.5);
  run(g, 1.5);
  check('standing on it earns Sky High', !!S.found?.[gSky.key] && got.has('sky_high'));
}
done();
