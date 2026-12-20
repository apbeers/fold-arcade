// Cragmoor checks, in plain Node: the pastimes (games/cragmoor/pastimes/). The recipe's pastimes section;
// a town's waystone and noticeboard set down on open ground the first time you come (never twice, never in a
// wall); travel between attuned waystones (food, time, not in a fight, recipe on/off/cost; a guest asks the
// host); roads' speed; the noticeboard's rumours from the talk and its bounties (fish, monsters, a lost pet);
// cooking (recipes found, dishes, buffs, the stove); fruit trees (growing into air only, blossom and fruit by the
// season and weather, picking); skills (growing with use, perks, off and pace); saves and old saves; the
// villagers' facts; and what it all costs a frame.
//
//   node tools/tests/bots/cragmoor-pastimes.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { repairRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { B, I, BLOCKS, ITEMS } from '../../../games/cragmoor/defs.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { startGame, run, SEED, flatSpot, levelGround } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, pt = d.pastimes;
let S = d.S;
const P = () => S.player;
d.setTime(0.3); S.timeLock = true;
run(g, 1);
const setPast = (o) => { S.recipe.pastimes = { ...pt.DEFAULT_PASTIMES, ...o }; };

// ---------------------------------------------------------------- the recipe
{
  check('the recipe has a pastimes section with the game\'s defaults', JSON.stringify(DEFAULT_RECIPE.pastimes) === JSON.stringify(pt.DEFAULT_PASTIMES), JSON.stringify(DEFAULT_RECIPE.pastimes));
  const r = repairRecipe({ pastimes: { fastTravel: 'no', travelCost: 9, skillPace: 'lots', fruit: '2', bogus: 1 } });
  const p = r.recipe.pastimes;
  check('repair reads loose values, clamps numbers and notes what isn\'t a setting', p.fastTravel === false && p.travelCost === 3 && p.fruit === 2 && p.skillPace >= 0.25 && p.skillPace <= 3 && r.notes.some((n) => /pastimes\.bogus/.test(n)), JSON.stringify(p));
  const off = repairRecipe({ pastimes: false }).recipe.pastimes;
  check('"pastimes": false turns travel, boards, buffs and skills off', !off.fastTravel && !off.boards && !off.skills && !off.buffs && off.bounties === 0, JSON.stringify(off));
  check('a recipe without the section plays as designed', JSON.stringify(repairRecipe({}).recipe.pastimes) === JSON.stringify(pt.DEFAULT_PASTIMES));
}

// ---------------------------------------------------------------- a town's waystone and noticeboard
const nearest = (kind, rad = 6) => {
  let best = null;
  for (let rz = -rad; rz <= rad; rz++) for (let rx = -rad; rx <= rad; rx++) {
    const s = bigSite(SEED, rx, rz);
    if (s?.kind === kind && s.variant === 'plain' && (!best || Math.hypot(s.x, s.z) < Math.hypot(best.x, best.z))) best = s;
  }
  return best;
};
const village = nearest('village');
Object.assign(P(), { x: village.x + 0.5, y: village.y + 8, z: village.z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
S.creative = true;
for (let i = 0; i < 40 && !(S.townSpots?.[village.key]?.w && S.townSpots?.[village.key]?.b); i++) run(g, 1);
const spot = S.townSpots?.[village.key], town = d.talk.TK.towns[village.key];
check('the town is known to the talk', !!town, village.key);
check('coming to a town sets its waystone and noticeboard down in the square', !!spot?.w && !!spot?.b && d.world.get(...spot.w) === B.waystone && d.world.get(...spot.b) === B.noticeboard, JSON.stringify(spot));
if (spot?.w && spot?.b) {
  const [wx, wy, wz] = spot.w, [bx, , bz] = spot.b;
  const openAround = (x, y, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => d.world.get(x + dx, y, z + dz) === 0 && d.world.get(x + dx, y + 1, z + dz) === 0);
  check('…on open ground (free all round, sky over it), near the middle, a little apart', openAround(wx, wy, wz) && openAround(...spot.b) && Math.hypot(wx - village.x, wz - village.z) <= 12 && Math.hypot(wx - bx, wz - bz) >= 3 && BLOCKS[d.world.get(wx, wy - 1, wz)].solid !== false, JSON.stringify(spot));
  check('…and the world knows the waystone by the town\'s name', S.stones[`${wx},${wy},${wz}`]?.t === 'town' && S.stones[`${wx},${wy},${wz}`].n.includes(town.n), JSON.stringify(S.stones));
  const before = JSON.stringify(spot), placed = pt.towns.stats.placed;
  run(g, 4);
  check('…once: coming again sets nothing more', JSON.stringify(S.townSpots[village.key]) === before && pt.towns.stats.placed === placed);
}

// ---------------------------------------------------------------- travel
const home = flatSpot(d, { clear: 3 });
levelGround(d, home, 4);
{
  const [hx, hy, hz] = home;
  d.world.set(hx + 2, hy + 1, hz, B.waystone);
  pt.travel.addStone(hx + 2, hy + 1, hz, pt.travel.nameFor(hx + 2, hz));
  const own = `${hx + 2},${hy + 1},${hz}`;
  pt.travel.attune(own);
  check('a waystone of your own is named for where it stands', /^Waystone (by|at) /.test(S.stones[own].n), S.stones[own].n);
  const tk = `${spot.w[0]},${spot.w[1]},${spot.w[2]}`;
  check('attuning remembers it once', pt.travel.attune(tk) === true && pt.travel.attune(tk) === false && S.attuned.length === 2);
  const dest = pt.travel.destinations().find((x) => x.k === tk);
  check('the travel list has the town\'s stone with how far', dest && dest.d > 8 && dest.n === S.stones[tk].n, JSON.stringify(dest));
  // the travel screen
  pt.openTravel();
  const lay = pt.panelLayout(S);
  check('the travel screen lists the other waystone with a close button', S.ui?.screen === 'travel' && lay.rows.length === 1 && lay.close && lay.buttons.some((b) => b.label === 'Travel'), JSON.stringify(lay));
  S.ui = null;
  // the cost
  S.creative = false; P().flying = false;
  setPast({});
  const c = pt.travel.costOf(dest.d);
  check('a trip costs food and time passes', c.food >= 1 && c.time > 0, JSON.stringify(c));
  P().food = 1;
  check('too hungry: you can\'t go', /hungry/.test(pt.travel.whyNot(dest)), pt.travel.whyNot(dest));
  P().food = 20;
  // a monster close by
  const mob = { type: 'gloomling', x: P().x + 3, y: P().y, z: P().z, hp: 10 };
  const hostileType = Object.keys(MOBS).find((t) => MOBS[t].hostile && !MOBS[t].boss);
  mob.type = hostileType;
  S.mobs.push(mob);
  check('not while creatures are on you', /creatures/.test(pt.travel.whyNot(dest)), `${hostileType}: ${pt.travel.whyNot(dest)}`);
  S.mobs.splice(S.mobs.indexOf(mob), 1);
  setPast({ fastTravel: false });
  check('fast travel off: waystones only mark the way', /quiet/.test(pt.travel.whyNot(dest)));
  setPast({});
  const t0 = S.time, day0 = S.day, f0 = P().food;
  S.timeLock = false;
  check('travelling takes you there', pt.travel.travelTo(tk) === true && Math.hypot(P().x - spot.w[0], P().z - spot.w[2]) < 3 && P().frozen === true);
  check('…for food, and time passes', P().food === f0 - c.food && (S.day > day0 || S.time > t0), `${f0}->${P().food} ${t0}->${S.time}`);
  run(g, 3);
  check('…and you land standing beside the stone', !P().frozen && Math.abs(P().y - spot.w[1]) < 4, JSON.stringify([P().x, P().y, P().z]));
  setPast({ travelCost: 0 });
  check('travelCost 0: free and no time passes', pt.travel.costOf(500).food === 0 && pt.travel.costOf(500).time === 0);
  setPast({});
  S.creative = true;
  check('in Creative, no food', pt.travel.costOf(500).food === 0);
  S.creative = false;
  // a guest: asks the host, who checks it
  const sent = [];
  const fake = { extra: {}, host: true, nameOf: (id) => `Guest${id}`, s: { send: (type, data, to) => sent.push({ type, data, to }) } };
  pt.sync.pastMessages(fake);
  fake.extra.pastact({ a: 'travel', k: own, x: P().x, z: P().z }, 2);
  check('the host lets a guest travel to a stone that stands', sent.at(-1)?.type === 'pastres' && sent.at(-1).data.ok === true && sent.at(-1).to === 2, JSON.stringify(sent.at(-1)));
  fake.extra.pastact({ a: 'travel', k: '1,2,3', x: 0, z: 0 }, 2);
  check('…but not to one that isn\'t there', sent.at(-1)?.data.ok === false, JSON.stringify(sent.at(-1)));
  fake.extra.pastact({ a: 'nonsense' }, 2);
  fake.extra.pastact(null, 2);
  check('…and ignores what it doesn\'t know', sent.length === 2);
  // broken stones are forgotten
  d.world.set(hx + 2, hy + 1, hz, 0);
  for (let i = 0; i < 20; i++) pt.travel.checkStones(3);
  check('a broken waystone is forgotten by the world', !S.stones[own]);
  check('…and shows gone in your list', pt.travel.destinations().find((x) => x.k === own)?.gone === true);
  // roads
  const [rx, ry, rz] = home;
  d.world.set(rx, ry, rz, B.path);
  const walker = { x: rx + 0.5, y: ry + 1, z: rz + 0.5 };
  const onRoad = pt.PERK.walk(walker);
  d.world.set(rx, ry, rz, B.turf);
  const off = pt.PERK.walk(walker);
  check('paths make you walk faster', onRoad > off * 1.1, `${onRoad} vs ${off}`);
  setPast({ roads: false });
  d.world.set(rx, ry, rz, B.path);
  check('…unless the recipe says no', pt.PERK.walk(walker) === off);
  d.world.set(rx, ry, rz, B.turf);
  setPast({});
}

// ---------------------------------------------------------------- the noticeboard and bounties
{
  const tw = { key: village.key, ...town };
  pt.openBoard(tw);
  const lay = pt.panelLayout(S);
  const living = !!d.S.towns?.t?.[village.key];
  check('the noticeboard opens with its pages and a close (the living town\'s own page first)', S.ui?.screen === 'board' && lay.tabs.map((t) => t.label).join() === `${living ? 'Town,' : ''}Rumours,Requests,Leads,Bounties` && lay.close, JSON.stringify(lay?.tabs));
  if (living) check('…the Town page is the town as it is now, and its history', lay.rows.length === 2 && lay.rows[0].label === 'The town now');
  d.talk.ev.addEvent('fire', { x: town.x + 5, z: town.z, a: 'the mill', w: '' });
  const read = pt.boards.readBoard({ town: village.key });
  check('its rumours are what the town\'s people know (the talk\'s news)', Array.isArray(read.news) && Array.isArray(read.requests) && Array.isArray(read.leads), JSON.stringify(read).slice(0, 200));
  S.ui = null;
  const list = pt.boards.bountiesFor(village.key, town);
  check('a town has bounties today, the same on every phone', list.length >= 1 && JSON.stringify(list) === JSON.stringify(pt.boards.bountiesFor(village.key, town)), list.map((b) => b.title).join('; '));
  const kinds = new Set();
  for (let day = 0; day < 6; day++) for (const b of pt.boards.bountiesFor(village.key, town, day)) kinds.add(b.kind);
  check('…of three kinds over the days: fish, monsters, a lost pet', ['fish', 'camp', 'pet'].every((k) => kinds.has(k)), [...kinds].join());
  // find a day with each kind
  const dayWith = (kind) => { for (let day = 0; day < 30; day++) { const b = pt.boards.bountiesFor(village.key, town, day).find((x) => x.kind === kind); if (b) return [day, b]; } return [0, null]; };
  S.creative = false;
  // fish
  {
    const [day, b] = dayWith('fish');
    S.day = day;
    P().inv.fill(null);
    check('not enough fish: no reward', pt.boards.claim(b) === false && !pt.boards.claimedBy(b));
    d.give(I.silverfin, 6); d.give(I.mudcat, 4);
    const coins0 = P().inv.reduce((n, s) => n + (s?.id === I.coin ? s.n : 0), 0);
    const food0 = S.towns?.t?.[village.key]?.food, rep0 = d.talk.bondOf({ village: village.key, house: b.house, name: b.who, prof: b.prof }, d.talk.meKey()).h;
    check('ten fish: the bounty is done and paid', pt.boards.claim(b) === true && pt.boards.claimedBy(b) && P().inv.reduce((n, s) => n + (s?.id === I.coin ? s.n : 0), 0) === coins0 + b.coins && !P().inv.some((s) => s?.id === I.silverfin || s?.id === I.mudcat));
    check('…it counts as help with the one who asked (your standing in the town)', d.talk.bondOf({ village: village.key, house: b.house, name: b.who, prof: b.prof }, d.talk.meKey()).h === rep0 + 1);
    if (food0 != null) check('…and feeds a living town', S.towns.t[village.key].food > food0 || food0 >= 2);
    d.give(I.silverfin, 10);
    check('…once', pt.boards.claim(b) === false);
  }
  // monsters near the town
  {
    const [day, b] = dayWith('camp');
    S.day = day;
    Object.assign(P(), { x: town.x + 4, z: town.z + 4 });
    pt.boards.resetKills(); pt.boards.tickBoards(0.1);
    S.stats.kills += b.need;
    pt.boards.tickBoards(0.1);
    check('monsters defeated near the town count for its bounty', pt.boards.progress(b) === b.need, `${pt.boards.progress(b)}/${b.need}`);
    check('…and pay', pt.boards.claim(b) === true);
  }
  // a lost pet
  {
    const [day, b] = dayWith('pet');
    S.day = day;
    Object.assign(P(), { x: b.x + 10, y: P().y, z: b.z, flying: true });
    S.creative = true;
    for (let i = 0; i < 15 && !S.mobs.some((m) => m.lostPet === b.id); i++) { run(g, 1); pt.boards.tickBoards(1); }
    const pet = S.mobs.find((m) => m.lostPet === b.id);
    check('a lost pet waits where it was lost, when you come near', !!pet && pet.type === b.pet, `${b.pet} at ${b.x},${b.z}`);
    if (pet) {
      Object.assign(P(), { x: pet.x + 1, z: pet.z, y: pet.y });
      pt.boards.tickBoards(1);
      check('…found when you reach it', pt.boards.progress(b) === 1);
      check('…and the bounty pays, the pet going home', pt.boards.claim(b) === true && pet.hp === 0);
    }
  }
  // a guest's claim: the host checks nobody claimed it first
  {
    const sent = [];
    const fake = { extra: {}, host: true, nameOf: (id) => `Guest${id}`, s: { send: (type, data, to) => sent.push({ type, data, to }) } };
    pt.sync.pastMessages(fake);
    const b = pt.boards.bountiesFor(village.key, town, 40)[0];
    fake.extra.pastact({ a: 'bounty', id: b.id }, 3);
    fake.extra.pastact({ a: 'bounty', id: b.id }, 2);
    check('a guest\'s claim: the first is paid, the second told it\'s taken', sent[0]?.data.ok === true && sent[1]?.data.ok === false && S.bountyDone[b.id] === 'Guest3', JSON.stringify(sent));
  }
  setPast({ bounties: 0 });
  check('bounties 0: none', pt.boards.bountiesFor(village.key, town).length === 0);
  setPast({ bounties: 3 });
  check('bounties 3: more, and better paid', pt.boards.bountiesFor(village.key, town).length === 3 && pt.boards.bountiesFor(village.key, town)[0].coins > list[0].coins * 1.5);
  setPast({});
}

// ---------------------------------------------------------------- cooking
{
  const k = pt.kitchen;
  S.recipesKnown = [];
  P().inv.fill(null);
  d.give(I.tomato, 2); d.give(I.herbs, 1);
  k.discover();
  check('carrying what a dish takes, you think of it', k.knows('tomatosoup') && !k.knows('applepie'), JSON.stringify(S.recipesKnown));
  k.openKitchen(B.stove);
  let lay = pt.panelLayout(S);
  check('the kitchen opens with Cook and the Recipe book, and a close', S.ui?.screen === 'kitchen' && lay.tabs.length === 2 && lay.rows.length === 1 && lay.close);
  S.ui.tab = 1;
  lay = pt.panelLayout(S);
  check('the recipe book lists every dish, hints for those not found', lay.rows.length === k.DISHES.length && lay.rows.filter((r) => r.label === '? ? ?').length === k.DISHES.length - 1);
  S.ui = null;
  const cooked = k.cook(k.DISHES.find((x) => x.key === 'tomatosoup'));
  check('cooking takes the ingredients and makes the dish', cooked && P().inv.some((s) => s?.id === I.tomatosoup) && !P().inv.some((s) => s?.id === I.tomato) && S.stats.cooked >= 1);
  check('…a dish fills more than what went in', ITEMS[I.tomatosoup].food > 2 * ITEMS[I.tomato].food + ITEMS[I.herbs].food);
  check('cooking without the ingredients doesn\'t', k.cook(k.DISHES.find((x) => x.key === 'tomatosoup')) === false);
  check('unknown dishes can\'t be cooked', k.cook(k.DISHES.find((x) => x.key === 'applepie')) === false);
  P().fx = {};
  k.ate(I.tomatosoup);
  check('eating a dish gives its buff', P().fx.warm > 60, JSON.stringify(P().fx));
  setPast({ buffs: false });
  P().fx = {};
  k.ate(I.tomatosoup);
  check('…unless the recipe turns buffs off', !P().fx.warm);
  setPast({});
  P().fx = { well: 60 }; P().hp = 10;
  for (let i = 0; i < 400; i++) k.tickKitchen(1 / 60);
  check('well fed: health comes back', P().hp > 10, `${P().hp}`);
  check('a bounty\'s recipe teaches one you didn\'t know', k.learn(null, 'bounty') && S.recipesKnown.length === 2);
}

// ---------------------------------------------------------------- fruit trees
{
  const o = pt.orchard;
  S.creative = true;
  const at = flatSpot(d, { clear: 4 });
  levelGround(d, at, 5);
  const [x, y, z] = at;
  d.world.set(x, y + 1, z, B.fruitsapling, 2);           // a cherry
  o.plant(x, y + 1, z, 2);
  const key = `${x},${y + 1},${z}`;
  o.resetSlow(); o.tickOrchard(1);
  check('a sapling doesn\'t grow at once', !S.orchard[key].g);
  S.day += 3;
  o.resetSlow(); o.tickOrchard(1);
  check('after a couple of days it grows into a fruit tree', S.orchard[key].g === 1 && d.world.get(x, y + 1, z) === B.ashlog, JSON.stringify(S.orchard[key]));
  const count = (id) => { let n = 0; for (let dy = 2; dy <= 6; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (d.world.get(x + dx, y + 1 + dy, z + dz) === id) n++; return n; };
  check('…with a crown of fruit tree leaves', count(B.orchardleaves) + count(B.blossom) + count(B.fruitleaves) >= 20);
  // a tree beside a wall grows into air only
  const wx = x + 8;
  d.world.set(wx, y + 1, z, B.fruitsapling, 0);
  for (let h = 1; h <= 6; h++) d.world.set(wx + 1, y + h, z, B.cobbles);
  check('a tree grows into open air only, never into what\'s built', o.growTree(wx, y + 1, z, 0) && [3, 4, 5].every((h) => d.world.get(wx + 1, y + h, z) === B.cobbles));
  // the seasons: spring blossom, summer cherries
  const sea = (idx, t) => { S.recipe.seasons = { ...(S.recipe.seasons || {}), on: true, length: 7, start: 'spring', fixed: null }; S.day = idx * 7 + Math.floor(t * 7); S.time = 0.3; };
  sea(0, 0.1);
  check('in spring the tree is in blossom', o.lookOf(2) === 1);
  o.dress(x, y + 1, z, S.orchard[key]);
  check('…its leaves turn to blossom (pink, a cherry)', count(B.blossom) >= 15);
  sea(1, 0.5);
  d.setWeather('rain', { now: true });
  o.dress(x, y + 1, z, S.orchard[key]);
  const fruit = count(B.fruitleaves);
  check('in summer cherries come, more with rain', fruit >= 3, `${fruit}`);
  check('apples wait for autumn', o.lookOf(0) === 0);
  d.setWeather('hail', { now: true });
  check('hail spoils the fruit', o.fruitShare() < o.fruitShare('rain'));
  setPast({ fruit: 0 });
  check('fruit 0: no fruit', o.fruitShare() === 0);
  setPast({});
  // picking
  let fx = null;
  for (let dy = 2; dy <= 6 && !fx; dy++) for (let dx = -2; dx <= 2 && !fx; dx++) for (let dz = -2; dz <= 2 && !fx; dz++) if (d.world.get(x + dx, y + 1 + dy, z + dz) === B.fruitleaves) fx = [x + dx, y + 1 + dy, z + dz];
  P().inv.fill(null);
  const got = o.pick(...fx);
  if (got) d.give(got.id, got.n);
  check('picking fruiting leaves gives cherries and leaves plain leaves', P().inv.some((s) => s?.id === I.cherries) && d.world.get(...fx) === B.orchardleaves);
  // a guest planting and picking
  const sent = [];
  const fake = { extra: {}, host: true, nameOf: (id) => `Guest${id}`, s: { send: (type, data, to) => sent.push({ type, data, to }) } };
  pt.sync.pastMessages(fake);
  d.world.set(x - 6, y + 1, z, B.fruitsapling, 3);
  fake.extra.pastact({ a: 'plant', x: x - 6, y: y + 1, z, k: 3 }, 2);
  check('a guest\'s sapling is kept by the host', S.orchard[`${x - 6},${y + 1},${z}`]?.k === 3);
  fake.extra.pastact({ a: 'plant', x: x - 9, y: y + 1, z, k: 3 }, 2);
  check('…but not one that isn\'t there', !S.orchard[`${x - 9},${y + 1},${z}`]);
  S.recipe.seasons = { ...S.recipe.seasons, on: false };
  d.setWeather('clear', { now: true });
}

// ---------------------------------------------------------------- skills
{
  const sk = pt.skills;
  S.skills = Object.fromEntries(sk.SKILLS.map((s) => [s.key, 0]));
  sk.reset();
  sk.tickSkills(1);
  S.stats.mined = (S.stats.mined || 0) + 60;
  sk.tickSkills(1);
  check('mining blocks grows the mining skill', sk.level('mining') >= 1, JSON.stringify(S.skills));
  const m0 = pt.PERK.mine();
  check('…and mining gets a little quicker', m0 < 1, `${m0}`);
  S.stats.fish = (S.stats.fish || 0) + 30;
  sk.tickSkills(1);
  check('catching fish grows fishing, and fish bite sooner', sk.level('fishing') >= 1 && pt.PERK.bite() < 1);
  setPast({ skills: false });
  check('skills off: no levels, no perks', sk.level('mining') === 0 && pt.PERK.mine() === 1);
  setPast({ skillPace: 3 });
  const before = S.skills.building;
  sk.addXp('building', 10);
  check('pace 3: three times the progress', Math.abs(S.skills.building - before - 30) < 1e-6);
  setPast({});
  sk.addXp('combat', sk.xpFor(4));
  check('levels follow the table', sk.levelOf(sk.xpFor(4)) === 4 && sk.levelOf(sk.xpFor(4) - 1) === 3 && sk.levelOf(1e9) === 10);
  pt.openSkills();
  const lay = pt.panelLayout(S);
  check('the Skills page lists all eight', S.ui?.screen === 'skills' && lay.rows.length === 8 && lay.close);
  S.ui = null;
}

// ---------------------------------------------------------------- the villagers know
{
  const v = { village: village.key, house: +Object.keys(town.p)[0], name: Object.values(town.p)[0][0], prof: Object.values(town.p)[0][1], x: town.x, z: town.z };
  const p = d.talk.personOf(v);
  check('every villager loves a cooked dish too', p.likes.some((k) => pt.kitchen.DISHES.some((x) => x.key === k)), JSON.stringify(p.likes));
  const text = d.talk.sheetText(d.talk.sheetOf(v));
  check('their facts tell of the waystone, the noticeboard and their favourite dish', /WAYSTONE/.test(text) && /NOTICEBOARD/.test(text) && /FAVOURITE DISH/.test(text) && /THE PLAYER IS KNOWN AS|SKILL/i.test(text), text.split('\n').slice(-6).join(' | '));
}

// ---------------------------------------------------------------- saves
{
  S.skills.mining = 777; S.recipesKnown = ['plumjam']; S.wayTo = Object.keys(S.stones)[0];
  const save = JSON.parse(JSON.stringify(g.game.save(g.k)));
  g.game.load(save, g.k); S = d.S;
  check('a save keeps waystones, attunements, the way, skills, recipes, orchards, bounties and town spots', S.skills.mining === 777 && S.recipesKnown[0] === 'plumjam' && S.attuned.length === 2 && Object.keys(S.stones).length >= 1 && S.wayTo === save.wayTo && Object.keys(S.orchard).length >= 2 && Object.keys(S.bountyDone).length >= 3 && S.townSpots[village.key]?.w, JSON.stringify({ a: S.attuned, k: S.recipesKnown }));
  const old = JSON.parse(JSON.stringify(save));
  for (const f of ['stones', 'attuned', 'wayTo', 'townSpots', 'bountyDone', 'bountyKills', 'recipesKnown', 'cookedKinds', 'orchard', 'skills']) delete old[f];
  if (old.player) for (const f of ['attuned', 'wayTo', 'skills', 'recipesKnown', 'cookedKinds', 'bountyKills']) delete old.player[f];
  delete old.recipe?.pastimes;
  g.game.load(old, g.k); S = d.S;
  check('a save from before the pastimes loads with them all fresh', Array.isArray(S.attuned) && !S.attuned.length && typeof S.stones === 'object' && S.skills.mining === 0 && Array.isArray(S.recipesKnown) && pt.pastimesOf(S.recipe).fastTravel === true);
  g.game.load(save, g.k); S = d.S;
}

// ---------------------------------------------------------------- what it costs
{
  for (let i = 0; i < 300; i++) S.stones[`${i * 7},70,${i * 3}`] = { n: `Stone ${i}`, t: 'own' };
  for (let i = 0; i < 200; i++) S.orchard[`${P().x + i},70,${P().z}`] = { k: i & 3, d: 0, g: 1, s: 0 };
  const frames = 600, sys = ['travel', 'boards', 'kitchen', 'recipeIdeas', 'skills', 'pastimesSync'];
  const all = [...d.sched.systems('frame'), ...d.sched.systems('host')];
  const mine = all.filter((s) => [...sys, 'pastimeTowns', 'orchard'].includes(s.name));
  check('the pastimes\' systems are registered with the scheduler', mine.length === 8, mine.map((s) => s.name).join());
  const t0 = cpuMs();
  for (let i = 0; i < frames; i++) for (const s of mine) s.tick(1 / 60, g.k);
  const ms = (cpuMs() - t0) / frames;
  console.log(`  pastimes ${ms.toFixed(3)} ms a frame (300 waystones, 200 fruit trees, a town)`);
  check('all the pastimes together cost under 0.3 ms a frame', ms < 0.3, `${ms.toFixed(3)} ms`);
}
done();
