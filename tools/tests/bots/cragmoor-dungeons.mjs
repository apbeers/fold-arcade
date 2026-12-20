// Cragmoor's dungeons (land 7: gen/dungeons.js builds them, games/cragmoor/dungeons/ makes them work): every era's
// kind is made and walkable (each room reached from the gate, the boss's chamber too, chests in place, nothing
// floating: the sweep's checks), the recipe's settings (how many, how big, traps, kinds, none on older lands),
// then in play: a trapped room's plates loose darts or bring the ceiling down (once), each kind of puzzle opens
// the vault's door and unseals its chests (a wrong lever resets them), the boss's hoard stays sealed until it
// falls, villagers and noticeboards tell of the nearest, and what's done is kept in the save.
//
//   node tools/tests/bots/cragmoor-dungeons.mjs

import { check, done, loadGame } from '../lib/kit-stub.mjs';
import { B } from '../../../games/cragmoor/defs.js';
import { setGen, cleanGen, DEFAULT_GEN } from '../../../games/cragmoor/worldgen.js';
import { recipeGen, repairRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { dungeonAt, dungeonsNear } from '../../../games/cragmoor/gen/dungeons.js';
import { STYLES, STYLE_KEYS } from '../../../games/cragmoor/dungeons/styles.js';
import { Area, worldGen, sweepDungeon } from '../sweep/lib.mjs';

const SEED = 5150;
const inRegions = (seed, G, r = 5) => { setGen(seed, G); const out = []; for (let rz = -r; rz < r; rz++) for (let rx = -r; rx < r; rx++) { const s = dungeonAt(seed, rx, rz, G); if (s) out.push(s); } return out; };

// ---------------------------------------------------------------- every era's kind, made and walkable
{
  const bad = [], kinds = new Set();
  for (const era of STYLE_KEYS) {
    const G = cleanGen({ ...worldGen({ era, land: 7 }), dungeons: 3 });
    const area = new Area(SEED, G);
    setGen(SEED, G);
    const list = inRegions(SEED, G, 3);
    const s = list.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    if (!s) { bad.push(`${era}: none`); continue; }
    kinds.add(s.variant);
    const issues = [];
    sweepDungeon(area, s, issues);
    if (issues.length) bad.push(`${era} ${s.name}: ${issues.slice(0, 3).map((i) => `${i.kind} ${i.what || ''} ${i.at || ''}`).join('; ')}`);
    if (s.variant !== era || s.boss !== STYLES[era].boss || !s.rooms.some((r) => r.kind === 'boss') || !s.chests.length) bad.push(`${era}: ${s.variant} ${s.boss} ${s.rooms.map((r) => r.kind)}`);
  }
  check(`each era's dungeon is its own kind, its rooms all reached from the gate, the boss's chamber too, chests in place, nothing floating (${kinds.size} kinds)`, !bad.length && kinds.size === STYLE_KEYS.length, bad.join(' | '));
}

// ---------------------------------------------------------------- the recipe's settings
{
  const G = (d = {}) => recipeGen(repairRecipe({ dungeons: d }).recipe);
  const D = recipeGen(DEFAULT_RECIPE);
  check('new worlds have dungeons (land 7, the recipe\'s defaults)', D.v === 7 && D.dungeons === 1 && inRegions(SEED, D).length > 0);
  check('none with count 0, and none on land 6', !inRegions(SEED, G({ count: 0 })).length && !inRegions(SEED, cleanGen({ ...D, v: 6 })).length && cleanGen({ ...D, v: 6 }).dungeons === undefined);
  const few = inRegions(SEED, G({ count: 0.5 })).length, lots = inRegions(SEED, G({ count: 3 })).length;
  check(`more with a higher count (0.5: ${few}, 3: ${lots})`, lots > few);
  const rooms = (d) => { const l = inRegions(SEED, G(d)); return l.reduce((n, s) => n + s.rooms.length, 0) / Math.max(1, l.length); };
  const small = rooms({ count: 3, size: 0.5 }), big = rooms({ count: 3, size: 2 });
  check(`bigger with a bigger size (${small.toFixed(1)} rooms each, ${big.toFixed(1)})`, big > small + 2);
  const traps = (d) => inRegions(SEED, G(d)).reduce((n, s) => n + s.traps.length, 0);
  check('no trapped rooms with traps 0, more with 2', traps({ count: 3, traps: 0 }) === 0 && traps({ count: 3, traps: 2 }) > traps({ count: 3, traps: 1 }));
  const only = inRegions(SEED, G({ count: 3, kinds: { egyptian: 1 } }));
  check('kinds: only the eras asked for (a tomb world)', only.length > 0 && only.every((s) => s.variant === 'egyptian'), only.map((s) => s.variant).join(','));
  const words = repairRecipe({ dungeons: { count: 'lots', kinds: 'barrows and catacombs', difficulty: 'brutal', bosses: 'no' } });
  check('a recipe in loose words is read', words.recipe.dungeons.count === 2.2 && words.recipe.dungeons.kinds.norse && words.recipe.dungeons.kinds.roman && words.recipe.dungeons.difficulty === 'hard' && words.recipe.dungeons.bosses === false, JSON.stringify(words.recipe.dungeons) + words.notes.join(';'));
  check('a recipe without the section is the default land, byte for byte', JSON.stringify(recipeGen(repairRecipe({}).recipe)) === JSON.stringify(D) && JSON.stringify(cleanGen({ ...DEFAULT_GEN })) === JSON.stringify(cleanGen(D)));
}

// ---------------------------------------------------------------- in play
const g = await loadGame('cragmoor');
const d = g.debug, Dg = d.dungeons, got = [];
const ach = g.k.achieve; g.k.achieve = (id) => { got.push(id); return ach?.(id); };
d.reset(g.k, SEED, null);
for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
g.tap('a'); g.tap('a');
for (let i = 0; i < 30; i++) g.game.update(1 / 60, g.k);
const run = (n) => { for (let i = 0; i < n; i++) g.game.update(1 / 60, g.k); };
const S = () => d.S, W = () => d.world;
check('a new world is land 7 and has a dungeon within reach', S().gen.v === 7 && !!Dg.nearest(2000));
S().mode = 'survival';

// all the dungeons near enough to try things in
const list = Dg.near(S().player.x, S().player.z, 2500);
const withP = (k) => list.find((s) => s.puzzle?.kind === k);
const withT = (k) => list.find((s) => s.traps.some((t) => t.kind === k));
const visit = (s, i = 0, dx = 0, dz = 0) => { Dg.goTo(s, i, dx, dz); run(90); Dg.goTo(s, i, dx, dz); run(2); };

// found: walking in at the gate
{
  const s = list[0];
  visit(s, -1, 2, 2);
  run(70);
  check(`found at its gate: ${s.name} (${s.kindName}), and the achievement`, !!S().found?.[s.key] && S().found[s.key].k === 'dungeon' && got.includes('dungeon_found'));
}

// a trap of darts and one of falling stone
{
  const s = withT('arrows');
  if (s) {
    const t = s.traps.find((q) => q.kind === 'arrows'), r = s.rooms[t.room];
    visit(s, t.room, t.plates[0][0] - r.x, t.plates[0][2] - r.z);
    S().player.hp = 20;
    let darts = 0;
    for (let i = 0; i < 120; i++) { run(1); darts = Math.max(darts, S().spits.filter((q) => q.dart).length); }
    check(`stepping on a plate looses darts from the walls, and they sting (${s.name}: ${darts} darts)`, darts >= 2 && S().player.hp < 20, `${S().player.hp}`);
    S().player.hp = 20;
  } else check('a dart trap near', false);
  const f = withT('fall');
  if (f) {
    const t = f.traps.find((q) => q.kind === 'fall'), r = f.rooms[t.room], [, y] = t.drops[0];
    visit(f, t.room, -3, -3);
    const hp0 = S().player.hp;
    S().player.hp = 20;
    visit(f, t.room, t.plates[1][0] - r.x, t.plates[1][2] - r.z);
    run(20);
    const fell = t.drops.filter(([dx, , dz]) => [...Array(8)].some((_, k) => W().get(dx, y - k, dz) === t.id)).length;
    check(`a cracked ceiling comes down (${f.name}: ${fell} of ${t.drops.length}) on whoever's under it, once`, fell >= t.drops.length - 2 && S().player.hp < 20 && !!Dg.S.t[`${f.key}#${f.traps.indexOf(t)}`], `${S().player.hp} ${hp0}`);
    S().player.hp = 20;
  } else check('a falling-ceiling trap near', false);
}

// the puzzles: the vault stays sealed until done
const chestOpen = (c) => { const [x, y, z] = c; d.interact?.({ id: B.chest, x, y, z }, g.k); return !!S().chests[`${x},${y},${z}`]; };
for (const kind of ['levers', 'braziers', 'weights']) {
  const s = withP(kind);
  if (!s) { check(`a ${kind} puzzle near`, false); continue; }
  const P = s.puzzle, vc = s.chests.find((c) => c[3] === 'dgn_vault');
  visit(s, P.room);
  S().chests = S().chests || {};
  const sealed = !chestOpen(vc) && !Dg.solved(s);
  const [dx, dy, dz] = s.door;
  const doorShut = W().get(dx, dy, dz) === B.doorlo && !(W().getMeta(dx, dy, dz) & 4);
  if (kind === 'levers') {
    const order = P.order.map((n, i) => [n, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
    const pull = (i) => { const [x, y, z] = P.levers[i]; W().set(x, y, z, B.lever, W().getMeta(x, y, z) | 8); run(6); };
    pull(order[1]);
    run(6);
    const reset = P.levers.every(([x, y, z]) => !(W().getMeta(x, y, z) & 8));
    for (const i of order) pull(i);
    run(10);
    check(`levers (${s.name}): a wrong first lever snaps them all back; fewest marks first opens the vault`, reset && Dg.solved(s));
  } else if (kind === 'braziers') {
    for (const [x, y, z] of P.bowls.slice(0, 3)) W().set(x, y, z, B.torch);
    run(20);
    const three = Dg.solved(s);
    const [x, y, z] = P.bowls[3]; W().set(x, y, z, B.torch);
    run(20);
    check(`braziers (${s.name}): three lit isn't enough, the fourth opens the vault`, !three && Dg.solved(s));
  } else {
    for (const [x, y, z] of P.tiles.slice(0, 2)) W().set(x, y + 1, z, B.cobbles ?? B.stone);
    run(20);
    const two = Dg.solved(s);
    const [x, y, z] = P.tiles[2]; S().player.x = x + 0.5; S().player.z = z + 0.5; S().player.y = y + 1;
    run(20);
    check(`weights (${s.name}): two tiles borne down isn't enough, standing on the third opens the vault`, !two && Dg.solved(s));
  }
  const open = !!(W().getMeta(dx, dy, dz) & 4);
  check(`…the ${kind} vault was sealed and its door shut, and now its door stands open and its chest opens`, sealed && doorShut && open && chestOpen(vc));
}
check('the achievement for a vault opened', got.includes('dungeon_puzzle'));

// the boss's hoard: sealed until it falls (bosses: cragmoor-bosses.mjs)
{
  const s = list.find((q) => q.chests.some((c) => c[3] === 'dgn_boss') && !Dg.beaten(q));
  const bc = s.chests.find((c) => c[3] === 'dgn_boss');
  const bi = s.rooms.findIndex((r) => r.kind === 'boss');
  S().player.hp = 20;
  visit(s, bi, 3, 3);
  run(60);
  const sealed = !chestOpen(bc);
  const m = S().mobs.find((q) => q.dg === s.key);
  check(`${s.name}'s boss rises when you come into its chamber (${m?.type})`, !!m && m.type === s.boss);
  if (m) d.hitMob(m, 9999);
  run(30);
  check('…its hoard was sealed, and opens once it falls; the world remembers', sealed && Dg.beaten(s) && chestOpen(bc));
  check('…its trophy lies where it fell', S().loose.some((l) => l.item === 251 && l.dmg >= 17));
  S().player.hp = 20;
}

// villagers and noticeboards tell of the nearest
{
  const s = Dg.rumour(S().player.x, S().player.z);
  const sh = d.talk.sheetOf({ x: S().player.x, z: S().player.z, name: 'Test', village: '', house: 0, prof: 'farmer' });
  check('villagers tell of the nearest dungeon they know (and mark it on your map)', !!s && sh.extra.some((l) => l.includes(s.name)) && ((S().marks || []).some((q) => q.n === s.name) || !!S().found?.[s.key]), sh?.extra?.join(' / '));
}

// what's done is kept with the world
{
  const before = JSON.stringify(Dg.S);
  const data = g.game.save(g.k);
  g.game.load(JSON.parse(JSON.stringify(data)), g.k);
  run(10);
  check('solved puzzles, sprung ceilings and beaten bosses are kept in the save', JSON.stringify(Dg.S) === before && Object.keys(Dg.S.p).length >= 3 && Object.keys(Dg.S.b).length >= 1, JSON.stringify(Dg.S));
  const old = JSON.parse(JSON.stringify(data)); delete old.dungeons; if (old.world) delete old.world.dungeons;
  let ok = true; try { g.game.load(old, g.k); run(5); } catch { ok = false; }
  check('a save from before dungeons opens with none done', ok && Object.keys(Dg.S.b).length === 0);
}

done();
