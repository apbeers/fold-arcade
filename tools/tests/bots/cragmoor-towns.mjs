// Cragmoor checks, in plain Node: living towns (games/cragmoor/towns/). The recipe's towns section; a town's
// summary and its noticeboard; villagers' days (work, bed, festivals, waves); broken buildings mended by
// builders over time (a player's own blocks kept, a far town catching up when you come back); towns growing
// and declining over the days (caught up all at once the same as day by day); commissions and favours
// through the conversation (the game's own replies and a stand-in model's actions, checked); prices that
// follow a town's stock and your standing; saving and old saves; a guest's messages; the cost of it all.
//
//   node tools/tests/bots/cragmoor-towns.mjs

import { check, done, cpuMs, timeInTurns } from '../lib/kit-stub.mjs';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { I, B, BLOCKS } from '../../../games/cragmoor/defs.js';
import { repairRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { isNatural } from '../../../games/cragmoor/sim/jobs.js';
import { MOBS } from '../../../games/cragmoor/mobs.js';
import { roadsNear } from '../../../games/cragmoor/sites.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, tw = d.towns, tk = d.talk, world = d.world;
const tick = () => new Promise((r) => setTimeout(r, 0));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// a friendship (talk/bonds.js) set outright, for the checks
const befriend = (m, f) => { tk.noteBond(m, 'talk', 0); tk.bondOf(m).f = f; };

// ---------------------------------------------------------------- the recipe's towns section
{
  check('the recipe has a towns section with the game\'s defaults', JSON.stringify(DEFAULT_RECIPE.towns) === JSON.stringify(tw.DEFAULTS), JSON.stringify(DEFAULT_RECIPE.towns));
  const r = repairRecipe({ towns: { growth: 'lots', repair: 9, bandits: 'some', commissions: 'no', nonsense: 1 } });
  const t = r.recipe.towns;
  check('repair reads loose values and clamps numbers', t.growth === 2.2 && t.repair === 3 && t.bandits === 0.8 && t.commissions === false, JSON.stringify(t));
  check('…and leaves out what isn\'t a towns setting, with a note', !('nonsense' in t) && r.notes.some((n) => /towns\.nonsense/.test(n)));
  check('towns: off stills them (no growth, no repairs, villagers as before)', (({ life, repair, growth }) => life === 0 && repair === 0 && growth === 0)(repairRecipe({ towns: 'off' }).recipe.towns));
  check('a setting found at the top goes in its section', repairRecipe({ bandits: 2 }).recipe.towns.bandits === 2);
}

// ---------------------------------------------------------------- a village comes alive
let village = null;
for (let rz = -6; rz <= 6; rz++) for (let rx = -6; rx <= 6; rx++) {
  const s = bigSite(SEED, rx, rz);
  if (s?.kind === 'village' && s.variant === 'plain' && (!village || Math.hypot(s.x, s.z) < Math.hypot(village.x, village.z))) village = s;
}
const goTo = (x, z, y = null) => Object.assign(P, { x: x + 0.5, y: y ?? world.surfaceY?.(x, z) ?? village.y + 6, z: z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
goTo(village.x, village.z, village.y + 6);
S.creative = true;
d.setTime(0.3); S.timeLock = true;
for (let i = 0; i < 30 && S.mobs.filter((m) => m.type === 'villager' && m.village === village.key).length < 3; i++) run(g, 1);
run(g, 6);
const T0 = () => tw.TW.t[village.key];
const town = T0();
const people = () => S.mobs.filter((m) => m.type === 'villager' && m.village === village.key && m.hp > 0);
check('a village near you is lively, with its summary: name, people, history', !!town && town.n === village.name && town.pop >= 3 && town.hist.length >= 1, JSON.stringify(town && { n: town.n, pop: town.pop, hist: town.hist }));
check('…and a noticeboard by its square', Array.isArray(town.board) && world.get(...town.board) === B.sign, JSON.stringify(town.board));
{
  const pages = tw.boardPages(village.key);
  check('the noticeboard reads the town now and its history', pages && /people live here/.test(pages.lines[0]) && /Day 1/.test(pages.lines[1]), JSON.stringify(pages?.lines));
  const used = tw.useBoard({ id: B.sign, x: town.board[0], y: town.board[1], z: town.board[2] });
  check('…using it opens it to read', used && S.reader?.mode === 'talk' && /noticeboard/.test(S.reader.title));
  S.reader = null;
}

// ---------------------------------------------------------------- villagers' days
{
  run(g, 6);
  const busy = people().filter((m) => m.doing);
  check('by day villagers are about their work (fields, forge, shop, house, pens)', busy.length >= Math.min(3, people().length - 1), people().map((m) => `${m.prof}:${m.doing || '-'}`).join(' '));
  const lifeStats0 = tw.lifeStats.plans;
  check('…their plans are made a few at a time, every couple of seconds', lifeStats0 > 0 && lifeStats0 < people().length * 12 * 2);
  // a festival day (the first of the season): the whole town in the square, cheering
  S.day = 0; d.setTime(0.4); run(g, 5);
  check('on a festival day the town gathers in the square', people().filter((m) => /Blossom Fair/.test(m.doing || '')).length >= 2, people().map((m) => m.doing).join(','));
  // the evening of an ordinary day: the tavern or the square
  S.day = 3; d.setTime(0.45); run(g, 5);
  check('of an evening they gather to talk', people().some((m) => /tavern|square/.test(m.doing || '')), people().map((m) => m.doing).join(','));
  // night: to their own beds
  d.setTime(0.7); run(g, 5);
  check('at night they go home to bed', people().filter((m) => !['guard'].includes(m.prof)).every((m) => !m.doing || m.doing === 'asleep'), people().map((m) => m.doing).join(','));
  d.setTime(0.3); run(g, 3);
  // festivals: the first day of each season (and every 7th day with seasons off)
  const fest = [0, 7, 14, 21].map((day) => tw.festivalToday(day));
  check('each season opens with a festival', fest.every(Boolean) && new Set(fest).size === 4 && !tw.festivalToday(3), fest.join(', '));
  // a friend waves
  const m = people()[0];
  befriend(m, 6);
  m.waveT = 0;
  goTo(m.x + 3, m.z, m.y);
  const w0 = tw.lifeStats.waves;
  run(g, 1);
  check('a villager who likes you waves as you pass', tw.lifeStats.waves > w0);
  // the recipe can turn their days off: villagers as before
  S.recipe = { ...(S.recipe || {}), towns: { ...tw.DEFAULTS, life: 0 } };
  run(g, 1);
  check('towns.life 0: villagers wander as they always did', people().every((x) => !x.life));
  S.recipe.towns = { ...tw.DEFAULTS };
  goTo(village.x, village.z, village.y + 6);
}

// ---------------------------------------------------------------- broken buildings, mended
const wallOf = (h) => {
  const out = [];
  for (let y = h.y + 1; y <= h.y + 3; y++) for (let x = h.x0; x <= h.x1; x++) for (const z of [h.z0, h.z1]) { const id = world.get(x, y, z); if (id > 0 && id !== B.glass && !BLOCKS[id]?.crop && !isNatural(id) && !(id >= B.doorlo && id <= B.doorhi)) out.push([x, y, z, id]); }
  return out;
};
{
  const h = village.houses[1];
  const blocks = wallOf(h).slice(0, 12);
  check('a house to break', blocks.length === 12, `${blocks.length}`);
  for (const [x, y, z] of blocks) world.set(x, y, z, 0);
  check('the town remembers what was broken, as it was', blocks.every(([x, y, z, id]) => T0().dmg[`${x},${y},${z}`]?.[0] === id), JSON.stringify(blocks.filter(([x, y, z, id]) => T0().dmg[`${x},${y},${z}`]?.[0] !== id).map((b) => [...b, T0().dmg[b.slice(0, 3).join(',')], h.y])));
  // a player's own block in one hole, and one added where there was air
  const [px, py, pz] = blocks[0];
  world.set(px, py, pz, B.glass);
  const add = [h.x0 + 2, h.y + 5, h.z0 + 2];
  const was = world.get(...add);
  world.set(...add, B.cobbles);
  check('a block added where there was air isn\'t damage (it\'s theirs)', was === 0 ? T0().dmg[add.join(',')]?.[0] === 0 : true);
  S.timeLock = false; d.setTime(0.05);
  const placed0 = tw.workStats.placed;
  let crew = 0, swings = 0;
  for (let i = 0; i < 60; i++) { run(g, 1); const c = people().filter((m) => m.work); crew = Math.max(crew, c.length); swings += c.filter((m) => m.swingT > 0).length; }
  check('builders come out to mend it (and swing their hammers)', crew >= 1 && tw.workStats.placed > placed0, `${crew} builders, ${tw.workStats.placed - placed0} blocks`);
  const back = blocks.slice(1).filter(([x, y, z, id]) => world.get(x, y, z) === id).length;
  check('over a minute or so the broken wall is built again, block by block', back === 11, `${back}/11`);
  check('…not all at once (a builder\'s pace)', tw.workStats.placed - placed0 <= 40);
  check('a player\'s block put in a hole stays theirs', world.get(px, py, pz) === B.glass);
  check('…and a block a player added is never taken away', world.get(...add) === B.cobbles);
  check('nothing left to mend', Object.values(T0().dmg).every((b) => b[0] === 0), JSON.stringify(T0().dmg));
  // the player takes their own blocks away again: they stay gone
  world.set(...add, 0); world.set(px, py, pz, 0);
  run(g, 10);
  check('a player\'s own block they break again isn\'t built back', world.get(...add) === 0 && world.get(px, py, pz) === 0, `${world.get(...add)} ${world.get(px, py, pz)}`);
  world.set(px, py, pz, blocks[0][3]);
}
// a far town catches up: broken, left, and back a day later
{
  const h = village.houses[2] || village.houses[0];
  const blocks = wallOf(h).slice(0, 10);
  for (const [x, y, z] of blocks) world.set(x, y, z, 0);
  S.timeLock = true; d.setTime(0.3);
  goTo(village.x + 900, village.z, 100);
  run(g, 4);
  check('away from the town, it isn\'t lively (costs nothing)', !tw.lively(0, true).some((e) => e.key === village.key));
  S.day += 1;
  goTo(village.x, village.z, village.y + 6);
  run(g, 8);
  const back = blocks.filter(([x, y, z, id]) => world.get(x, y, z) === id).length;
  check('back a day later, what its builders did meanwhile is done', back === blocks.length, `${back}/${blocks.length}`);
}

// ---------------------------------------------------------------- the days: growing, declining, catching up
const clone = (t) => JSON.parse(JSON.stringify(t));
{
  // the same town stepped day by day, and caught up in one go 30 days later: the same town
  const a = clone(T0()), b = clone(T0());
  a.food = b.food = 1.6; a.safe = b.safe = 1.5; a.rich = b.rich = 1.4;
  const day0 = S.day;
  for (let i = 1; i <= 30; i++) { S.day = day0 + i; tw.catchUp({ key: village.key, t: a }); }
  tw.catchUp({ key: village.key, t: b });
  S.day = day0;
  check('a far town caught up 30 days at once is the town it would have been day by day', JSON.stringify(a) === JSON.stringify(b), `${a.pop}/${b.pop} ${a.kids}/${b.kids}`);
  check('…and a thriving town grew in that month (babies, plans to build)', a.kids.length + a.want.length + a.pop - T0().pop > 0 || a.hist.some((h) => /baby|child/.test(h[1])), JSON.stringify({ kids: a.kids, want: a.want, pop: a.pop }));
  // a starving, raided town declines
  const c = clone(T0());
  c.d = day0;
  const pop0 = c.pop;
  for (let i = 1; i <= 20; i++) { c.food = 0.1; c.safe = 0.3; c.rich = 0.3; S.day = day0 + i; tw.catchUp({ key: village.key, t: c }); }
  S.day = day0;
  check('a hungry town declines: families leave, houses stand empty, fields go fallow', c.pop < pop0 && c.gone.length > 0 && c.fallow === 1, JSON.stringify({ pop: c.pop, gone: c.gone, fallow: c.fallow }));
  check('…and its history says why', c.hist.some((h) => /left|moved away/.test(h[1])) && c.hist.some((h) => /fallow/.test(h[1])));
  // the recipe's decline 0: never
  S.recipe.towns = { ...tw.DEFAULTS, decline: 0 };
  const e2 = clone(T0()); e2.d = day0;
  for (let i = 1; i <= 20; i++) { e2.food = 0.1; e2.safe = 0.3; e2.rich = 0.3; S.day = day0 + i; tw.catchUp({ key: village.key, t: e2 }); }
  S.day = day0;
  check('towns.decline 0: nobody leaves', e2.gone.length === 0 && e2.pop >= T0().pop);
  S.recipe.towns = { ...tw.DEFAULTS };
}
// growing for real: a thriving town builds something new, its builders put it up, a family moves in
{
  S.recipe.towns = { ...tw.DEFAULTS, growth: 3 };
  const t = T0();
  Object.assign(t, { food: 2, safe: 2, rich: 1.2 });
  const pop0 = t.pop, adds0 = t.adds.filter((a) => a.done).length;
  for (let i = 0; i < 30 && t.adds.filter((a) => a.done).length === adds0; i++) { S.day += 1; t.food = 2; t.safe = 2; run(g, 3); }
  const built = t.adds.filter((a) => a.done);
  check('a thriving town builds something new on free ground', built.length > adds0, JSON.stringify({ want: t.want, adds: t.adds, jobs: tw.TW.jobs.map((j) => [j.k, j.ops?.length]), noSite: tw.growStats.noSite }));
  const a = built.at(-1);
  if (a) {
    let solid = 0;
    for (let x = a.x0; x <= a.x1; x++) for (let z = a.z0; z <= a.z1; z++) for (let y = a.y; y <= a.y + 4; y++) if (world.get(x, y, z) > 0 && !d.towns.KINDS[a.k] === false) solid++;
    check(`…its ${a.k} stands there, built by its builders`, solid > 5, `${solid}`);
    check('…it\'s in the town\'s history and the world\'s news', t.hist.some((h) => /built/.test(h[1])) && tk.events().some((e) => e.k === 'grew' && e.tn === village.key));
    if (a.k === 'house') check('…a new family moved into the new house', t.pop > pop0, `${pop0} → ${t.pop}`);
  }
  // villagers mention it: the fact sheet's town history
  const sh = tk.sheetOf(people()[0]);
  check('villagers know their town\'s history (the fact sheet)', sh.extra.some((l) => /TOWN HISTORY/.test(l)), sh.extra.join(' | '));
  S.recipe.towns = { ...tw.DEFAULTS };
}

// ---------------------------------------------------------------- commissions and favours
{
  g.k.helper = undefined; tk.model?.reset?.(); d.talk.model?.reset?.();
  S.timeLock = true; d.setTime(0.3);
  goTo(village.x, village.z, village.y + 6); run(g, 2);
  const vs = people().filter((m) => !['story', 'guard'].includes(m.prof) && !m.child);
  const stranger = vs[0], friend = vs[1] || vs[0];
  for (const m of people()) befriend(m, 0);
  const near = (m) => Object.assign(P, { x: m.x + 1.2, y: m.y, z: m.z, vx: 0, vz: 0 });
  // a stranger won't
  near(stranger); S.reader = null;
  tk.openChat(stranger, g.k);
  let r = S.reader;
  tk.convo.say(r, { label: 'Could you build me something?', intent: 'commission' });
  check('a villager who hardly knows you won\'t build for you yet', /hardly know you/.test(r.say), r.say);
  check('…and their fact sheet says so', /would not build/.test(tk.sheetOf(stranger).extra.join(' ')));
  tk.convo.close(r);
  // a friend will
  befriend(friend, 5);
  P.inv.fill(null);
  P.inv[0] = { id: I.coin, n: 40 };
  near(friend); S.reader = null;
  tk.openChat(friend, g.k);
  r = S.reader;
  check('a friend offers to build something (a suggestion)', r.sug.some((s) => s.intent === 'commission') || tk.convo.rowsOf(r).some((x) => x.intent === 'commission'), JSON.stringify(r.sug));
  tk.convo.say(r, { label: 'Could you build me something?', intent: 'commission' });
  check('…they say what they could build, and the menu shows', /well/.test(r.say) && r.sug.some((s) => /^build:/.test(s.intent)), JSON.stringify(r.sug));
  let menu = 0;
  while (!r.sug.some((s) => s.intent === 'build:well') && menu++ < 4) tk.convo.say(r, r.sug.find((s) => /^cmenu:/.test(s.intent)));
  check('…"Something else…" pages through everything they build', r.sug.some((s) => s.intent === 'build:well'));
  tk.convo.say(r, { label: 'A well', intent: 'build:well' });
  check('…the price, from your bag (wood or stone, or coins for it)', /Moorcoin/.test(r.say), r.say);
  const coins0 = P.inv.reduce((n, s) => n + (s?.id === I.coin ? s.n : 0), 0);
  tk.convo.say(r, { label: 'Deal!', intent: 'buildok:well' });
  check('a deal: the "build" action runs and asks you to show the spot', !!S.townMark && S.townMark.kind === 'well' && !S.reader, JSON.stringify(S.townMark));
  // show them the spot: a bit of bare ground near the town
  let spot = null;
  for (let r0 = 10; r0 < 40 && !spot; r0 += 2) for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const x = village.x + dx * r0, z = village.z + dz * r0;
    let y = 100; while (y > 0 && world.get(x, y, z) === 0) y--;
    if (!spot && isNatural(world.get(x, y, z)) && tw.inTown(x, y + 1, z) === null && tw.inTown(x + 2, y + 1, z + 2) === null && tw.inTown(x - 2, y + 1, z - 2) === null) spot = [x, y, z];
  }
  check('a spot to build on', !!spot);
  goTo(spot[0] + 4, spot[2], spot[1] + 2);
  const used = tw.useMark({ x: spot[0], y: spot[1], z: spot[2], id: world.get(...spot) });
  const coins1 = P.inv.reduce((n, s) => n + (s?.id === I.coin ? s.n : 0), 0);
  check('marking the spot pays and starts the work', used && !S.townMark && tw.TW.jobs.some((j) => j.k === 'well' && j.w), JSON.stringify(tw.TW.jobs.map((j) => [j.k, j.w])));
  check('…it cost coins', coins1 < coins0, `${coins0} → ${coins1}`);
  check('…and the town\'s news says who\'s building what for whom', T0().hist.some((h) => /started building a well/.test(h[1])));
  const job = tw.TW.jobs.find((j) => j.k === 'well' && j.w);
  const n0 = job.ops.length / 5, planned = [];
  for (let i = 0; i < job.ops.length; i += 5) planned.push([job.o[0] + job.ops[i], job.o[1] + job.ops[i + 1], job.o[2] + job.ops[i + 2], job.ops[i + 3]]);
  S.timeLock = false; d.setTime(0.05);
  let seen = 0;
  for (let i = 0; i < 160 && tw.TW.jobs.includes(job); i++) { run(g, 1); seen = Math.max(seen, people().filter((m) => m.work).length); }
  check('builders put it up over time, visibly', seen >= 1 && !tw.TW.jobs.includes(job), `${seen} builders, ${job.ops.length / 5}/${n0} left`);
  const there = planned.filter(([x, y, z, id]) => world.get(x, y, z) === id).length;
  check('…it\'s there: a well, block for block', there >= planned.length * 0.9, `${there}/${planned.length}`);
  check('…"built a well for you" goes in the history and news, and you\'re better friends', T0().hist.some((h) => /built a well for/.test(h[1])) && tk.bondOf(friend).f > 5);
  check('…and the Master Builder achievement', g.k.achieved?.has?.('commission') || (S.stats.commissions || 0) >= 1);
  // everything on the menu has a plan: blocks that exist, nothing over a player's building
  {
    const sizes = {};
    for (const k of tw.BUILDS) {
      const L = { x0: spot[0] - 2, z0: spot[2] - 2, x1: spot[0] + 2, z1: spot[2] + 2, y: spot[1], door: 1 };
      const ops = tw.planFor(k, L, { site: null, seed: S.seed, get: (x, y, z) => world.get(x, y, z), to: [village.x, village.z] });
      let ok = ops.length > 0 && ops.length % 5 === 0;
      for (let i = 3; i < ops.length; i += 5) if (!Number.isInteger(ops[i]) || ops[i] < 0) ok = false;
      sizes[k] = ok ? ops.length / 5 : 'bad';
    }
    check('every kind on the menu has a plan of real blocks (house, farm, pen, well, tower, wall, bridge, road)', Object.values(sizes).every((v) => typeof v === 'number'), JSON.stringify(sizes));
  }
  // a made-up or unaffordable thing from the model is refused (the checked actions)
  S.timeLock = true; d.setTime(0.3);
  const sh = tk.sheetOf(friend);
  check('the fact sheet lists what they can build and do', /CAN BUILD/.test(sh.extra.join(' ')) && /CAN DO/.test(sh.extra.join(' ')));
  check('a "build" of a castle is refused', !tk.checkAction(friend, { type: 'build', what: 'castle' }, sh).ok);
  P.inv.fill(null);
  check('…and one you can\'t pay for', !tk.checkAction(friend, { type: 'build', what: 'house' }, sh).ok);
  P.inv[0] = { id: I.coin, n: 40 };
  // a stand-in model agrees to build a pen: its action is checked and runs
  const calls = [];
  g.k.helper = { status: () => ({ state: 'ready' }), async generate(o) { calls.push(o); await tick(); return { say: 'A pen? Gladly.', suggestions: ['Thanks'], actions: [{ type: 'build', what: 'pen' }] }; } };
  d.talk.model?.reset?.();
  near(friend); S.reader = null;
  tk.openChat(friend, g.k);
  for (let i = 0; i < 200 && S.reader?.busy; i++) await tick();
  check('with a model: its "build" action runs (show the spot)', calls.length >= 1 && S.townMark?.kind === 'pen', JSON.stringify(S.townMark));
  check('…the model was told what they can build', /CAN BUILD/.test(calls[0]?.messages?.[0]?.content || ''));
  S.townMark = null; tk.convo.close(S.reader); g.k.helper = undefined; d.talk.model?.reset?.();
  // a favour: walk with me
  near(friend); S.reader = null;
  tk.openChat(friend, g.k);
  r = S.reader;
  tk.convo.say(r, { label: 'Could you do me a favour?', intent: 'chores' });
  check('favours: a menu of what they\'d do', r.sug.some((s) => /^chore:/.test(s.intent)), JSON.stringify(r.sug));
  tk.convo.say(r, { label: 'Walk with me', intent: 'chore:escort' });
  tk.convo.say(r, { label: 'Deal!', intent: 'choreok:escort' });
  const ch = tw.TW.jobs.find((j) => j.k === 'escort');
  check('…"walk with me": they come along', !!ch);
  tk.convo.close(S.reader);
  S.mobs = S.mobs.filter((m) => !MOBS[m.type]?.hostile);
  goTo(friend.x + 6, friend.z, friend.y);
  run(g, 3);
  check('…and follow you', friend.chore === ch && Math.hypot(friend.life?.x - P.x, friend.life?.z - P.z) < 1, JSON.stringify({ life: friend.life, foe: friend.foe?.type, chore: !!friend.chore, work: friend.work, hp: friend.hp, inMobs: S.mobs.includes(friend) }));
  ch.t = 0; run(g, 1);
  check('…until the time is up', !friend.chore && !tw.TW.jobs.includes(ch));
  // commissions off in the recipe
  S.recipe.towns = { ...tw.DEFAULTS, commissions: false };
  check('towns.commissions false: nobody builds for you', !tk.checkAction(friend, { type: 'build', what: 'well' }, tk.sheetOf(friend)).ok && !tk.sheetOf(friend).deals);
  S.recipe.towns = { ...tw.DEFAULTS };
}

// ---------------------------------------------------------------- markets and standing
{
  const m = people().find((x) => x.prof === 'cook' || x.prof === 'farmer') || people()[0];
  const t = T0();
  const bread = I.bread, list = [[I.coin, 4, bread, 1], [bread, 2, I.coin, 1]];
  for (const x of people()) befriend(x, 0);
  t.stock.food = 1; t.sold = {};
  const base = tw.adjustOffers(m, list);
  t.stock.food = 0.1;
  const short = tw.adjustOffers(m, list);
  check('short of food: bread costs more', short[0][1] > base[0][1], `${base[0][1]} → ${short[0][1]}`);
  t.stock.food = 2;
  const plenty = tw.adjustOffers(m, list);
  check('…plenty: they want more bread before they pay', plenty[1][1] > base[1][1], `${base[1][1]} → ${plenty[1][1]}`);
  t.stock.food = 1;
  for (let i = 0; i < 20; i++) tw.noteTrade(m, [bread, 2, I.coin, 1]);
  check('selling a town lots of something fills its stock', t.stock.food > 1 && t.sold.food >= 40);
  t.stock.food = 1; t.sold = {};
  for (const x of people()) befriend(x, 8);
  const rep = tw.reputation(village.key);
  check('your standing in a town is your friendships there added up', rep >= 8 * Math.min(3, people().length), `${rep}`);
  const friendly = tw.adjustOffers(m, [[I.coin, 20, bread, 1]]);
  check('…and it takes coins off what you buy', friendly[0][1] < 20, `${friendly[0][1]}`);
  check('…a commission costs less too', tw.priceOf('house', village.key).coins < tw.KINDS.house.coins);
  S.recipe.towns = { ...tw.DEFAULTS, economy: 0 };
  for (const x of people()) befriend(x, 0);
  t.stock.food = 0.1;
  check('towns.economy 0: prices as they always were', tw.adjustOffers(m, list) === list || JSON.stringify(tw.adjustOffers(m, list)) === JSON.stringify(list));
  t.stock.food = 1;
  S.recipe.towns = { ...tw.DEFAULTS };
}

// ---------------------------------------------------------------- roads: traders and bandits
{
  S.recipe.towns = { ...tw.DEFAULTS, bandits: 3, traders: 3 };
  const before = { ...tw.roadStats };
  // the middle of a road from the village
  let road = null;
  for (let rz = -6; rz <= 6 && !road; rz++) for (let rx = -6; rx <= 6 && !road; rx++) { const s = bigSite(SEED, rx, rz); if (s?.kind === 'village') road = roadsNear(SEED, Math.floor(s.x / 16), Math.floor(s.z / 16)).find(([p, q]) => p.variant !== 'ruined' && q.variant !== 'ruined'); }
  check('a road between two villages', !!road);
  const [a, b] = road;
  const mx = Math.round((a.x + b.x) / 2), mz = Math.round((a.z + b.z) / 2);
  goTo(mx, mz, 110); run(g, 4);
  let y = 110; while (y > 1 && !world.isSolid(mx, y - 1, mz)) y--;
  goTo(mx, mz, y);
  P.dead = false; P.hp = 20; S.creative = false;
  for (let i = 0; i < 60; i++) { S.time = (S.time + 0.01) % 1; tw.tickRoads(10.1); }
  const trader = S.mobs.find((m) => m.prof === 'traveller' && m.caravan);
  check('a travelling trader walks the road between towns', tw.roadStats.traders > before.traders && (!trader || !!trader.caravan.to), JSON.stringify(tw.roadStats));
  check('…bandits wait on it, and the town\'s guards (or smith) go for them', tw.roadStats.bandits > before.bandits, JSON.stringify(tw.roadStats));
  S.creative = true;
  S.mobs = S.mobs.filter((m) => m.type !== 'bandit' && m.prof !== 'traveller');
  S.recipe.towns = { ...tw.DEFAULTS };
}

// ---------------------------------------------------------------- the cost
{
  check('the towns\' systems are registered with the scheduler', ['townLife', 'towns', 'townWork', 'townRoads'].every((n) => d.sched.systems('host').some((s) => s.name === n)) && d.sched.systems('frame').some((s) => s.name === 'townDeals'));
  S.timeLock = true; d.setTime(0.3);
  goTo(village.x, village.z, village.y + 6);
  run(g, 3);
  // a big, busy town: every villager the phone allows, 400 broken blocks, a full book of jobs
  const t = T0();
  const ps = people();
  for (let i = ps.length; i < 24; i++) { const src = ps[i % ps.length]; S.mobs.push({ ...src, id: 900000 + i, house: src.house, life: null, work: null, chore: null, lifeT: 0 }); }
  let n = 0;
  for (let x = village.x - 30; x < village.x + 30 && n < 400; x += 3) for (let z = village.z - 30; z < village.z + 30 && n < 400; z += 3) { t.dmg[`${x},${t.y + 40},${z}`] = [B.stonebrick || 5, 0]; n++; }
  const e = tw.lively(0, true).find((x) => x.key === village.key);
  const dt = 1 / 60;
  const [life, work, grow, deals] = timeInTurns([
    () => tw.tickLife(dt), () => tw.tickWork(dt), () => { tw.lively(dt); tw.tickGrow(dt); tw.tickBoards(dt); tw.tickPeople(dt); }, () => tw.tickDeals(dt),
  ], 600, 2).map((a) => mean(a.slice(60)));
  console.log(`  towns a frame with 24 villagers, 400 broken blocks: life ${life.toFixed(3)} ms, work ${work.toFixed(3)} ms, days ${grow.toFixed(3)} ms, deals ${deals.toFixed(3)} ms`);
  check('villagers\' days cost under 0.15 ms a frame', life < 0.15, `${life.toFixed(3)} ms`);
  check('builders and repairs cost under 0.2 ms a frame', work < 0.2, `${work.toFixed(3)} ms`);
  check('the towns\' days, boards and families cost under 0.05 ms a frame', grow < 0.05, `${grow.toFixed(3)} ms`);
  check('deals and chores cost under 0.02 ms a frame', deals < 0.02, `${deals.toFixed(3)} ms`);
  // the work that comes round every couple of seconds, each timed on its own (the best of 3 tries, so a
  // pause of the machine's own isn't counted): a town's repair list rebuilt (400 broken blocks), the scan
  // for lively towns, a day of the town stepped, and a plan for every one of its 24 villagers
  const vs = people();
  const [rep, scan, day, plans] = timeInTurns([
    () => tw.repairsOf(t, (x, y, z) => world.get(x, y, z)), () => tw.lively(0, true), () => tw.stepDay(village.key, clone(t), S.day + 1),
    () => { for (const m of vs) tw.life.plan(m, e); },
  ], 40, 3).map((a) => mean(a.slice(5)));
  console.log(`  the slow moments: repair list ${rep.toFixed(3)} ms, lively scan ${scan.toFixed(3)} ms, a day ${day.toFixed(3)} ms, 24 villagers' plans ${plans.toFixed(3)} ms`);
  check('no slow moment of theirs costs over 1 ms (repair list, scan, a day, all the plans at once)', Math.max(rep, scan, day, plans) < 1, `${rep.toFixed(3)} ${scan.toFixed(3)} ${day.toFixed(3)} ${plans.toFixed(3)}`);
  check('every villager the phone allows was in the town', e && people().length >= 20, `${people().length}`);
  // far towns: summaries only (60 towns caught up 30 days each)
  const tws = tw.TW.t;
  for (let i = 0; i < 60; i++) tws[`far${i}`] = tw.cleanTowns({ t: { a: { ...clone(t), dmg: {} } } }).t.a;
  const t0 = cpuMs();
  for (let i = 0; i < 60; i++) { const x = tws[`far${i}`]; x.d = S.day - 30; tw.catchUp({ key: `far${i}`, t: x }); }
  const catchMs = cpuMs() - t0;
  console.log(`  catching up 60 far towns by 30 days: ${catchMs.toFixed(1)} ms`);
  check('catching a far town up a month costs under 1 ms', catchMs / 60 < 1, `${(catchMs / 60).toFixed(3)} ms a town`);
  for (let i = 0; i < 60; i++) delete tws[`far${i}`];
  S.mobs = S.mobs.filter((m) => !(m.id >= 900000 && m.id < 900100));
}

// ---------------------------------------------------------------- saving
{
  T0().dmg['1,2,3'] = [B.stonebrick || 5, 0];
  const s1 = JSON.parse(JSON.stringify(g.game.save(g.k)));
  check('towns are saved with the world', !!s1.towns?.t?.[village.key] && Array.isArray(s1.towns.jobs));
  const keep = JSON.stringify(tw.TW);
  g.game.load(JSON.parse(JSON.stringify(s1)), g.k);
  const back = tw.TW, was = JSON.parse(keep);
  check('…and come back the same (its towns, history, broken blocks and work in hand)', JSON.stringify(back) === JSON.stringify(tw.cleanTowns(was)) && JSON.stringify(back.t) === JSON.stringify(tw.cleanTowns(was).t) && back.jobs.length === was.jobs.length && back.jobs.every((j, i) => JSON.stringify(j.ops) === JSON.stringify(was.jobs[i].ops)) && !!back.t[village.key].dmg['1,2,3']);
  const old = JSON.parse(JSON.stringify(s1)); delete old.towns;
  g.game.load(old, g.k);
  check('an older save (no towns) opens, its towns starting fresh', !!tw.TW && Object.keys(tw.TW.t).length === 0 && Array.isArray(tw.TW.jobs));
  const bad = tw.cleanTowns({ d: 'x', t: { a: { x: 1, z: 2, pop: 'lots', dmg: { 'no': 1, '1,2,3': [5, 999] }, adds: [{ k: 'house' }], hist: [[1, 2]] }, b: 'junk' }, jobs: [{ k: 'well', tn: 'a', i: 3, o: [1, 2], ops: [1, 2, 3] }, null] });
    check('damaged town data is cleaned, never thrown out whole', bad.t.a && bad.t.a.pop === 0 && Object.keys(bad.t.a.dmg).length === 1 && bad.t.a.dmg['1,2,3'][1] === (999 & 255) && !bad.t.b && bad.jobs.length === 1 && !bad.jobs[0].ops);
  g.game.load(JSON.parse(JSON.stringify(s1)), g.k);
  delete T0().dmg['1,2,3'];
}

// ---------------------------------------------------------------- playing together: a guest's messages
{
  const ex = {}, sent = [];
  const fakeT = { extra: ex, host: true, nameOf: () => 'Pip', s: { send: (...a) => sent.push(a) } };
  tw.townMessages(fakeT);
  const n0 = tw.TW.jobs.length;
  ex.townact({ job: { k: 'nonsense', tn: village.key } }, 1);
  ex.townact({ job: { k: 'house', tn: 'nowhere', L: { x0: 0, z0: 0, x1: 6, z1: 6, y: 60 } } }, 1);
  ex.townact({ job: { k: 'house', tn: village.key, L: { x0: 0, z0: 0, x1: 900, z1: 6, y: 60 } } }, 1);
  ex.townact('junk', 1);
  check('a guest\'s made-up or oversized deals are ignored by the host', tw.TW.jobs.length === n0);
  ex.townact({ job: { k: 'feed', tn: village.key, by: `${village.key}#1`, nm: 'Ada', t: 99999, x: village.x, y: village.y, z: village.z } }, 1);
  const fj = tw.TW.jobs.find((j) => j.k === 'feed');
  check('…a guest\'s favour starts on the host, under their name, its time capped', fj && fj.w === 'Pip' && fj.t <= 3000);
  tw.TW.jobs = tw.TW.jobs.filter((j) => j !== fj);
}

done();
