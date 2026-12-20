// Cragmoor's world tuning (recipe sections survival, nature, collecting, loot, rides, goals; read as the game
// runs through games/cragmoor/tune.js), in plain Node: each setting changes what happens in play (monsters'
// damage and health, the difficulty, hunger, healing, starving, what you drop and how you come back, crops'
// speed and water, grass, catches, chests, taming, goals of the world's own), the base game's values play
// exactly as before (the same numbers as with no recipe at all), Change this world sets them live, they're
// kept through saving, and the world maker's router brings them in for words like "a hard survival world with
// scarce food", "a cozy world where fish always bite" and "rich treasure everywhere", with a stand-in model.
//
//   node tools/tests/bots/cragmoor-tuning.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run } from '../lib/cragmoor.mjs';
import { B, I } from '../../../games/cragmoor/defs.js';
import { repairRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { LOOT } from '../../../games/cragmoor/structures.js';
import { worldPrompt, makeWorld } from '../../../games/cragmoor/maker.js';
import { BUILTIN as GOAL_IDS } from '../../../games/cragmoor/recipe/sections/goals.js';
import BASE from '../../../games/cragmoor/recipes/base.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const g = await startGame();
const d = g.debug, S = () => d.S, P = () => d.S.player;
// the game's own copies (this game's modules: kit-stub gives each game its own)
const { tune, surv, updateSurvival, die, respawn, spawnMob, feed, plantGrower, tickSoil, cropKind, catchTable, chestLoot, lootGroup, goalList, nextGoal, GOALS } = d.tuning;
const harmPlayer = (p, dmg, src) => d.harmPlayer(p, dmg, src);
S().setMode('survival');
run(g, 0.5);
// the world's recipe with these changes (repaired as Change this world would)
const withRecipe = (parts) => { const r = copy(S().recipe || DEFAULT_RECIPE); for (const [k, v] of Object.entries(parts)) r[k] = { ...r[k], ...v }; S().recipe = repairRecipe(r).recipe; };
const plain = () => { S().recipe = repairRecipe({}).recipe; };
plain();

// ---------------------------------------------------------------- the base game: as before
{
  const keys = ['survival', 'nature', 'collecting', 'loot', 'rides', 'goals'];
  check('the base game has every new section, and a world without them reads the base game\'s values', keys.every((k) => same(DEFAULT_RECIPE[k], BASE[k])) && (() => { S().recipe = null; const ok = tune('survival', 'hunger') === 1 && tune('nature', 'water') === true && surv('monsterDamage') === 1; plain(); return ok; })());
  check('…and the goals are the built-in ones, in order', same(goalList().map((x) => x[0]), GOALS.map((x) => x[0])) && same(GOALS.map((x) => x[0]), GOAL_IDS));
  // chests: the base game's settings fill a chest exactly as no settings at all
  const kinds = Object.keys(LOOT);
  const asBefore = kinds.every((k, i) => same(chestLoot(777, i * 13, 40, i * 7, k), chestLoot(777, i * 13, 40, i * 7, k, { richness: 1, places: {}, maps: 1, rare: 1 })));
  check('a chest with the base game\'s loot holds exactly what it always did', asBefore);
  const t0 = catchTable({ biome: 0, deep: true, boat: false, night: true, kind: 0 });
  check('…and so does a fishing spot\'s catch table', t0.length >= 5 && t0.some(([w]) => w === 'junk') && t0.find(([w]) => w === I.silverfin)[1] === 40);
}

// ---------------------------------------------------------------- survival
const shambler = () => ({ type: 'shambler', x: P().x + 1, y: P().y, z: P().z, hp: 10 });
const hit = (dmg) => { P().hurtT = 0; P().hp = 20; P().armor = [null, null, null, null]; harmPlayer(P(), dmg, shambler(), g.k); return 20 - P().hp; };
{
  const base = hit(4);
  withRecipe({ survival: { monsterDamage: 2 } });
  const dbl = hit(4);
  withRecipe({ survival: { monsterDamage: 1, difficulty: 'hard' } });
  const hard = hit(4);
  withRecipe({ survival: { difficulty: 'easy' } });
  const easy = hit(4);
  check('survival.monsterDamage: monsters hit twice as hard at 2', base === 4 && dbl === 8, `${base} → ${dbl}`);
  check('…and the difficulty scales it: hard 1.5×, easy half', hard === 6 && easy === 2, `hard ${hard}, easy ${easy}`);
  withRecipe({ survival: { difficulty: 'normal', monsterHealth: 2 } });
  const m2 = spawnMob('shambler', 0, 80, 0);
  plain();
  const m1 = spawnMob('shambler', 0, 80, 0), cow = spawnMob('cow', 0, 80, 0);
  check('survival.monsterHealth: monsters come with twice the health (animals as they were)', m2.hp === m1.hp * 2 && m1.hp === MOBS.shambler.hp && cow.hp === MOBS.cow.hp, `${m1.hp} → ${m2.hp}`);
  // hunger: the same work costs twice the food at 2, none at 0
  const foodAfter = (h) => { withRecipe({ survival: { hunger: h } }); P().food = 20; P().exhaust = 16; P().hp = 20; updateSurvival(0, g.k); return 20 - P().food; };
  const f1 = foodAfter(1), f2 = foodAfter(2), f0 = foodAfter(0);
  check('survival.hunger: the same work costs twice the food at 2, none at 0', f1 === 4 && f2 === 8 && f0 === 0, `${f1} / ${f2} / ${f0}`);
  // healing: how long a fed player takes to get a heart back
  const healTime = (r) => { withRecipe({ survival: { hunger: 1, regen: r } }); P().hp = 10; P().food = 20; P().regenT = 0; P().exhaust = 0; let t = 0; while (P().hp === 10 && t < 20) { updateSurvival(0.05, g.k); t += 0.05; } return t; };
  const h1 = healTime(1), h2 = healTime(2), h0 = healTime(0);
  check('survival.regen: health comes back twice as fast at 2, never at 0', h2 < h1 * 0.6 && h0 >= 20, `${h1.toFixed(2)} s / ${h2.toFixed(2)} s / ${h0.toFixed(2)} s`);
  // starving: hurts down to half a heart, or kills
  const starve = (how) => { withRecipe({ survival: { regen: 1, starvation: how } }); S().phase = 'play'; P().dead = false; P().hp = 1; P().food = 0; P().starveT = 0; P().hurtT = 0; for (let i = 0; i < 120; i++) updateSurvival(0.05, g.k); const r = P().hp; if (S().phase === 'dead') { respawn(); } return r; };
  const s1 = starve('hurts'), s2 = starve('kills');
  check('survival.starvation: an empty belly leaves you half a heart as designed, kills when set to', s1 === 1 && s2 === 0, `${s1} / ${s2}`);
  // dying: what you drop, and how you come back
  const dieWith = (drops, hpBack) => {
    withRecipe({ survival: { starvation: 'hurts', deathDrops: drops, respawnHealth: hpBack, respawnFood: hpBack } });
    P().inv.fill(null); P().inv[0] = { id: I.apple, n: 10 }; P().inv[1] = { id: B.torch, n: 4 };
    const loose0 = S().loose.length;
    die(g.k); respawn();
    return { kept: P().inv.filter(Boolean).reduce((n, s) => n + s.n, 0), dropped: S().loose.length - loose0, hp: P().hp, food: P().food };
  };
  const all = dieWith('all', 20), half = dieWith('half', 20), keep = dieWith('keep', 8);
  check('survival.deathDrops: all falls as designed; half keeps half of each stack; keep keeps everything', all.kept === 0 && all.dropped === 2 && half.kept === 7 && keep.kept === 14 && keep.dropped === 0, JSON.stringify({ all, half, keep }));
  check('survival.respawnHealth and respawnFood: you come back with what the world says', all.hp === 20 && all.food === 20 && keep.hp === 8 && keep.food === 8, JSON.stringify({ all, keep }));
  withRecipe({ survival: { respawnAt: 'spawn' } });
  S().bed = [S().spawn[0] + 30, S().spawn[1], S().spawn[2]];
  respawn();
  const atSpawn = P().x === S().spawn[0];
  withRecipe({ survival: { respawnAt: 'bed' } });
  respawn();
  check('survival.respawnAt: the world\'s start instead of your bed when set to spawn', atSpawn && P().x === S().bed[0]);
  S().bed = null;
  plain();
}

// ---------------------------------------------------------------- nature
{
  // a crop planted on soil: its first stage's wait, by the world's speed
  const [x, z] = [Math.floor(P().x) + 3, Math.floor(P().z) + 3];
  const y = d.world.surface(x, z);
  const waitWith = (parts) => {
    withRecipe({ nature: parts });
    d.world.set(x, y, z, B.farmland, 1); d.world.set(x, y + 1, z, B.grain0, 0);
    let sum = 0;
    for (let i = 0; i < 40; i++) { plantGrower(x, y + 1, z); sum += S().growers[`${x},${y + 1},${z}`]; }
    return sum / 40;
  };
  const w1 = waitWith({ crops: 1 }), w2 = waitWith({ crops: 2 }), wg0 = waitWith({ crops: 1, cropKinds: { grain: 0 } });
  check('nature.crops: crops grow twice as fast at 2', w2 > 0 && w2 < w1 * 0.65 && w1 > 30 && w1 < 70, `${w1.toFixed(1)} s → ${w2.toFixed(1)} s`);
  check('…and cropKinds sets one crop\'s own speed (grain at 0: it never grows)', wg0 > 1e8 && cropKind(B.grain0) === 'grain');
  // water: a crop on dry soil grows only when the world says crops don't need water
  const grows = (water) => {
    withRecipe({ nature: { crops: 4, cropKinds: {}, water } });
    d.world.set(x, y, z, B.farmland, 0); d.world.set(x, y + 1, z, B.grain0, 0);
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (d.world.get(x + dx, y, z + dz) === B.water) d.world.set(x + dx, y, z + dz, B.dirt, 0);
    plantGrower(x, y + 1, z);
    run(g, 40);
    return d.world.get(x, y + 1, z) !== B.grain0;
  };
  const dry = grows(true), wet = grows(false);
  check('nature.water: on dry soil a crop waits as designed, and grows anyway when water isn\'t needed', !dry && wet);
  d.world.set(x, y + 1, z, 0, 0); d.world.set(x, y, z, B.turf, 0);
  delete S().growers[`${x},${y + 1},${z}`]; delete S().growers[`${x},${y},${z}`];
  // grass: off means bare dirt next to turf stays bare
  withRecipe({ nature: { crops: 1, water: true, grass: 0 } });
  S().sprout = { [`${x},${y},${z}`]: 1 };
  d.world.set(x, y, z, B.dirt, 0);
  S().sprout = { [`${x},${y},${z}`]: 1 };
  const r0 = Math.random;
  for (let i = 0; i < 50; i++) tickSoil(20);
  const stayed = d.world.get(x, y, z) === B.dirt;
  withRecipe({ nature: { grass: 4 } });
  for (let i = 0; i < 50 && d.world.get(x, y, z) === B.dirt; i++) tickSoil(20);
  check('nature.grass: at 0 grass never spreads back; at 4 it does', stayed && d.world.get(x, y, z) === B.turf && Math.random === r0);
  plain();
}

// ---------------------------------------------------------------- collecting
{
  const spot = { biome: 0, deep: true, boat: false, night: true, kind: 0 };
  const share = (t, what) => (t.find(([w]) => w === what)?.[1] || 0) / t.reduce((a, [, w]) => a + w, 0);
  const t1 = catchTable(spot);
  withRecipe({ collecting: { junk: 0, treasure: 3, fish: { glowgill: 0, silverfin: 2 } } });
  const t2 = catchTable(spot);
  check('collecting: no junk at 0, three times the treasure at 3, one fish never and another twice as often', !t2.some(([w]) => w === 'junk') && t2.find(([w]) => w === 'treasure')[1] === t1.find(([w]) => w === 'treasure')[1] * 3 && !t2.some(([w]) => w === I.glowgill) && t2.find(([w]) => w === I.silverfin)[1] === 80 && share(t2, 'treasure') > share(t1, 'treasure'));
  // the bite: cast from the shore into water and time it
  withRecipe({ collecting: { bite: 4 } });
  const fast = surv && tune('collecting', 'bite');
  check('collecting.bite is read as the game runs', fast === 4);
  plain();
}

// ---------------------------------------------------------------- loot
{
  const count = (slots) => slots.filter(Boolean).length;
  const sample = (tn, kind = 'castle', n = 60) => { let items = 0, maps = 0, rare = 0; for (let i = 0; i < n; i++) { const s = chestLoot(4242, i * 17, 30, i * 5, kind, tn); items += count(s); maps += s.filter((x) => x?.id === I.tmap).length; rare += s.filter((x) => x && [I.sunstone, I.shard].includes(x.id)).length; } return { items, maps, rare }; };
  const T = (o) => ({ richness: 1, places: {}, maps: 1, rare: 1, ...o });
  const one = sample(T({})), two = sample(T({ richness: 2 })), none = sample(T({ richness: 0 })), castles = sample(T({ places: { castles: 3 } })), ruins = sample(T({ places: { castles: 0 } }), 'ruin');
  check('loot.richness: chests hold about twice as much at 2, nothing at 0 (but a story\'s own books)', two.items > one.items * 1.5 && none.items < one.items / 5, `${one.items} → ${two.items} / ${none.items}`);
  check('…and by kind of place: castles three times as full, ruins untouched by castles\' setting', castles.items > one.items * 2.2 && ruins.items === sample(T({}), 'ruin').items && lootGroup('castle_vault') === 'castles');
  const noMaps = sample(T({ maps: 0 }), 'camp'), maps = sample(T({}), 'camp'), lotsMaps = sample(T({ maps: 3 }), 'camp');
  check('loot.maps: no treasure maps at 0, more at 3', maps.maps > 0 && noMaps.maps === 0 && lotsMaps.maps > maps.maps, `${maps.maps} → ${noMaps.maps} / ${lotsMaps.maps}`);
  const noRare = sample(T({ rare: 0 }), 'treasure'), lotsRare = sample(T({ rare: 3 }), 'treasure'), rare = sample(T({}), 'treasure');
  check('loot.rare: no rare things at 0, more at 3', noRare.rare === 0 && rare.rare > 0 && lotsRare.rare > rare.rare, `${rare.rare} → ${noRare.rare} / ${lotsRare.rare}`);
  // the game reads the world's loot when a chest is first opened
  withRecipe({ loot: { richness: 0 } });
  const [cx, cy, cz] = [Math.floor(P().x) + 1, 100, Math.floor(P().z)];
  d.world.set(cx, cy, cz, B.chest, 0);
  delete S().chests[`${cx},${cy},${cz}`];
  P().x = cx + 0.5; P().y = cy + 1; P().z = cz - 1.2; P().pitch = -1.2; P().yaw = Math.PI;
  d.interact({ x: cx, y: cy, z: cz, id: B.chest, face: [0, 1, 0] }, g.k);
  const opened = S().chests[`${cx},${cy},${cz}`];
  check('…and a chest opened in a world with richness 0 is empty', !opened || opened.every((s) => !s), opened ? count(opened) : 'not opened');
  plain();
}

// ---------------------------------------------------------------- rides
{
  const tameIn = (hard) => { withRecipe({ rides: { taming: hard } }); let n = 0; const h = spawnMob('horse', 0, 80, 0); while (!h.tame && n < 200) { feed(h, MOBS.horse.tames[0]); n++; } return n; };
  let easy = 0, hard = 0;
  for (let i = 0; i < 20; i++) { easy += tameIn(0.25); hard += tameIn(4); }
  check('rides.taming: an easy world tames a horse at the first apple, a hard one takes many more', easy === 20 && hard > easy * 4, `${easy / 20} → ${hard / 20} feeds`);
  withRecipe({ rides: { horseSpeed: 2, cartSpeed: 0.5 } });
  check('rides: horse, boat and cart speeds are read as the game runs', tune('rides', 'horseSpeed') === 2 && tune('rides', 'cartSpeed') === 0.5 && tune('rides', 'boatSpeed') === 1);
  plain();
}

// ---------------------------------------------------------------- goals
{
  S().goals = {};
  withRecipe({ goals: { hide: ['wood'], first: ['fish'] } });
  check('goals: hidden goals are left out and first ones come first', goalList()[0][0] === 'fish' && !goalList().some(([id]) => id === 'wood') && nextGoal()?.[0] === 'fish');
  withRecipe({ goals: { on: false } });
  check('…and a world with goals off has none', !goalList().length && !nextGoal());
  withRecipe({ goals: { on: true, hide: [], first: [], custom: [{ id: 'apples', name: 'Gather apples', how: 'Shake a tree', check: 'has', what: 'apple' }, { name: 'Live a week', check: 'day', n: 7 }] } });
  const own = goalList().filter((x) => x[5]);
  P().inv[5] = { id: I.apple, n: 1 };
  run(g, 1);
  check('a world\'s own goals: listed after the built-in ones, checked by their condition', own.length === 2 && own[0][0] === 'c:apples' && S().goals['c:apples'] === 1 && !S().goals['c:live_a_week'], JSON.stringify(own.map((x) => x[0])));
  plain();
}

// ---------------------------------------------------------------- repair, Change this world, saving
{
  const r = repairRecipe({ survival: 'hard', nature: { crops: 'lots', grass: 9 }, loot: 2, goals: false, rides: { taming: 'x' }, collecting: { fish: { silverfin: 2, sharkfin: 3 } } });
  check('repair: loose values become settings with notes', r.recipe.survival.difficulty === 'hard' && r.recipe.nature.grass === 4 && r.recipe.loot.richness === 2 && r.recipe.goals.on === false && r.recipe.rides.taming === 1 && r.recipe.collecting.fish.silverfin === 2 && !('sharkfin' in r.recipe.collecting.fish) && r.notes.length >= 3, r.notes.join(' | '));
  check('…and repairing again changes nothing', same(repairRecipe(r.recipe).recipe, r.recipe) && !repairRecipe(r.recipe).notes.length);
  const { change: C, target: TG } = d.edits.parts;
  const wanted = copy(C.recipeOf(S()));
  wanted.survival = { ...wanted.survival, hunger: 2 };
  wanted.nature = { ...wanted.nature, grass: 0 };
  wanted.loot = { ...wanted.loot, richness: 3 };
  const p = C.proposeChange(S(), wanted);
  check('Change this world: the new settings change live (now, not new land, nothing refused)', ['survival', 'nature', 'loot'].every((k) => p.now.some((e) => e.sec === k && e.cls === 'live')) && !p.newLand.length && !p.refused.length, JSON.stringify(p.now.map((e) => e.path)));
  await TG.applyTo(TG.liveTarget(), p, 'screen');
  check('…and take effect at once', tune('survival', 'hunger') === 2 && tune('nature', 'grass') === 0 && tune('loot', 'richness') === 3);
  const saved = g.game.save(g.k);
  const back = JSON.parse(JSON.stringify(saved));
  check('…kept through saving', back.recipe?.survival?.hunger === 2 && back.recipe?.loot?.richness === 3, JSON.stringify(back.recipe?.survival));
}

// ---------------------------------------------------------------- the world maker
{
  const asks = { 'a hard survival world with scarce food': ['survival', 'nature'], 'a cozy world where fish always bite': ['collecting'], 'rich treasure everywhere': ['loot'], 'horses that are hard to tame and fast boats': ['rides'], 'a world with no goals': ['goals'] };
  const missed = Object.entries(asks).filter(([w, ks]) => !ks.every((k) => worldPrompt(w).keys.includes(k)));
  check('the world maker brings the new sections in when a wish speaks of them', !missed.length, missed.map(([w]) => `${w}: ${worldPrompt(w).keys.join(' ')}`).join(' | '));
  check('…and not for a plain wish', !['survival', 'nature', 'collecting', 'loot', 'rides', 'goals'].some((k) => worldPrompt('a quiet meadow world').keys.includes(k)));
  // a stand-in model answers with each section's settings: they come out in the recipe, valid
  const answers = {
    'a hard survival world with scarce food': { survival: { difficulty: 'hard', hunger: 2 }, nature: { crops: 0.5 } },
    'a cozy world where fish always bite': { collecting: { bite: 4, junk: 0 } },
    'rich treasure everywhere': { loot: { richness: 3, rare: 2 } },
  };
  for (const [wish, part] of Object.entries(answers)) {
    const helper = { async generate(o) { return { name: 'Test', about: 'A test world.', world: { intro: 'Hello.' }, ...Object.fromEntries(Object.entries(part).filter(([k]) => k in o.schema.properties)) }; } };
    const m = await makeWorld(helper, { text: wish, story: false });
    const got = Object.entries(part).every(([k, v]) => Object.entries(v).every(([f, x]) => m.recipe[k][f] === x));
    check(`stand-in model: "${wish}" makes a world with those settings`, got && same(repairRecipe(m.recipe).recipe, m.recipe), JSON.stringify(Object.keys(part).map((k) => m.recipe[k])));
  }
}

done();
