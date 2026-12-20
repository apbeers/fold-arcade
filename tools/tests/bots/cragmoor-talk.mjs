// Cragmoor checks, in plain Node: villagers' talk (games/cragmoor/talk/). The world's event log (watched
// from the game's own state, capped, saved), gossip (witnesses at once, the rest of the town over a day or
// two, other towns later, "who told whom"), each player's bond with each villager, personalities from the
// seed (and the recipe's), barks as you pass and when you hit a town's hen, the recipe's talk section, the
// cost of it all a frame, and what a guest's messages may do.
//
//   node tools/tests/bots/cragmoor-talk.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { bigSite } from '../../../games/cragmoor/sites.js';
import { repairRecipe, DEFAULT_RECIPE } from '../../../games/cragmoor/recipe.js';
import { DEFAULTS } from '../../../games/cragmoor/talk/store.js';
import { startGame, run, SEED } from '../lib/cragmoor.mjs';

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, tk = d.talk;
d.setTime(0.3); S.timeLock = true;
run(g, 1);

// ---------------------------------------------------------------- the recipe's talk section
{
  check('the recipe has a talk section with the game\'s defaults', JSON.stringify(DEFAULT_RECIPE.talk) === JSON.stringify(DEFAULTS), JSON.stringify(DEFAULT_RECIPE.talk));
  const r = repairRecipe({ talk: { chattiness: 'lots', gossip: 9, hints: 2, voices: 'yes', people: { Bram: { quirk: 'collects spoons', likes: ['Honey Cake', 'apple'], colour: 'red' }, Bad: 3 }, nonsense: 1 } });
  const t = r.recipe.talk;
  check('repair reads loose values and clamps numbers', t.chattiness === 2 && t.gossip === 3 && t.hints === 2 && t.voices === true, JSON.stringify(t));
  check('…keeps a written personality and leaves out what isn\'t one, with notes', t.people.Bram?.quirk === 'collects spoons' && t.people.Bram.likes[0] === 'honey_cake' && !t.people.Bad && r.notes.some((n) => /talk\.nonsense/.test(n)) && r.notes.some((n) => /colour/.test(n)), JSON.stringify(t.people));
  check('talk: off turns barks off', repairRecipe({ talk: 'off' }).recipe.talk.chattiness === 0);
}

// ---------------------------------------------------------------- a village and its people
const nearest = (kind, rad = 6) => {
  let best = null;
  for (let rz = -rad; rz <= rad; rz++) for (let rx = -rad; rx <= rad; rx++) {
    const s = bigSite(SEED, rx, rz);
    if (s?.kind === kind && s.variant === 'plain' && (!best || Math.hypot(s.x, s.z) < Math.hypot(best.x, best.z))) best = s;
  }
  return best;
};
const village = nearest('village');
Object.assign(P, { x: village.x + 0.5, y: village.y + 6, z: village.z + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
S.creative = true;
for (let i = 0; i < 30 && S.mobs.filter((m) => m.type === 'villager').length < 3; i++) run(g, 1);
const people = S.mobs.filter((m) => m.type === 'villager' && m.village === village.key);
check('villagers come out in the village', people.length >= 3, `${people.length}`);
run(g, 5);
const town = tk.TK.towns[village.key];
check('their town is noted, with who lives there', !!town && Object.keys(town.p).length >= 3 && town.n === village.name, JSON.stringify(town?.p));

// ---------------------------------------------------------------- personalities
{
  const v = people[0], p = tk.personOf(v), again = tk.personOf({ ...v });
  check('a villager has a personality: manner, quirk, likes, a dislike, a secret', p.manner && p.quirk && p.likes.length >= 1 && p.dislikes.length === 1 && p.secret);
  check('…the same every time (from the seed, never saved)', JSON.stringify(p) === JSON.stringify(again));
  const others = new Set(people.map((m) => tk.personOf(m).quirk));
  check('…and neighbours differ', others.size >= 2);
  S.recipe = { ...(S.recipe || {}), talk: { ...DEFAULTS, people: { [v.name]: { quirk: 'collects spoons', likes: ['honey'] } } } };
  check('the recipe\'s written personality replaces the seed\'s', tk.personOf(v).quirk === 'collects spoons' && tk.personOf(v).likes[0] === 'honey');
  S.recipe.talk = { ...DEFAULTS };
}

// ---------------------------------------------------------------- the event log and gossip in a town
const at = (days) => { const t = tk.now(); S.day = Math.floor(t + days); S.time = (t + days) % 1; };
{
  const ev = d.talk.ev.addEvent('fire', { x: village.x + 4, z: village.z, w: '' });
  check('an event goes in the log with its town and place', ev && ev.tn === village.key && ev.p === village.name);
  check('…and its town saw it', !!town.k[ev.i] && town.k[ev.i][1] === '');
  const knowNow = people.filter((m) => tk.knows(m, ev));
  check('some of the townsfolk saw it themselves, not all at once', knowNow.length >= 1 && knowNow.length < people.length || people.length < 3, `${knowNow.length}/${people.length}`);
  check('…and say so', knowNow.every((m) => tk.knows(m, ev).from === ''));
  // the same fire again soon after is the same event
  check('the same thing again moments later isn\'t logged twice', !d.talk.ev.addEvent('fire', { x: village.x + 5, z: village.z, w: '' }));
  at(1.6);
  const later = people.filter((m) => tk.knows(m, ev));
  check('within a day or two the whole town has heard', later.length === people.length, `${later.length}/${people.length}`);
  const told = later.map((m) => tk.knows(m, ev).from).filter((f) => f);
  check('…each from someone who knew before them ("Bram the smith")', told.length === 0 || told.every((f) => people.some((m) => f.startsWith(m.name))), told.join(', '));
  const line = tk.newsLine(tk.newsFor(people[0], 1)[0]);
  check('the news reads as a line ("…: a fire broke out at <town>, …")', /fire broke out at/.test(line), line);
}

// ---------------------------------------------------------------- between towns
{
  // two more towns: one near (150 blocks), one far (1500); news reaches the near one over a few days
  const tks = tk.TK.towns;
  tks.near = { n: 'Nearby', x: village.x + 150, z: village.z, era: '', seen: tk.now(), p: { 0: ['Ada', 'farmer'] }, k: {} };
  tks.far = { n: 'Faraway', x: village.x + 1500, z: village.z, era: '', seen: tk.now(), p: { 0: ['Bo', 'fisher'] }, k: {} };
  const big = d.talk.ev.addEvent('boss', { x: village.x, z: village.z, a: 'Cragmaw', w: 'me', imp: 3 });
  const small = d.talk.ev.addEvent('trade', { x: village.x, z: village.z, a: 'Bram', w: 'me' });
  d.talk.gossip.reset();
  const hour = 720 / 24;
  let nearAt = null;
  for (let h = 0; h < 24 * 5; h++) {
    at(1 / 24);
    tk.tickGossip(hour + 0.01, 50);
    while (d.talk.gossip.queue.length) tk.tickGossip(0, 50);
    if (nearAt == null && tks.near.k[big.i]) nearAt = h;
  }
  check('big news reaches a near town within days, brought by a trader from the first', nearAt != null && nearAt > 4 && /trader from/.test(tks.near.k[big.i][1]), `${nearAt}h ${tks.near.k[big.i]?.[1]}`);
  check('…and a far town hears the biggest news from travellers', tks.far.k[big.i]?.[1] === 'travellers');
  check('…but not a small trade', !tks.far.k[small.i]);
  const ada = { village: 'near', house: 0, name: 'Ada', type: 'villager' };
  at(2);
  check('a villager of the near town knows it and says who told them', /trader from/.test(tk.knows(ada, big)?.from || ''), JSON.stringify(tk.knows(ada, big)));
  // the recipe's gossip 0: news never leaves the town that saw it
  S.recipe.talk = { ...DEFAULTS, gossip: 0 };
  const quiet = d.talk.ev.addEvent('raid', { x: village.x, z: village.z, w: '' });
  for (let h = 0; h < 24 * 3; h++) { at(1 / 24); tk.tickGossip(hour + 0.01, 50); while (d.talk.gossip.queue.length) tk.tickGossip(0, 50); }
  check('gossip 0: news stays with those who saw it', !tks.near.k[quiet.i] && people.filter((m) => tk.knows(m, quiet)).length < people.length);
  S.recipe.talk = { ...DEFAULTS };
}

// ---------------------------------------------------------------- the log is capped and saved
{
  for (let i = 0; i < 80; i++) d.talk.ev.addEvent('found', { x: village.x + i * 50, z: village.z, a: `Place ${i}`, w: 'me' });
  check('the event log keeps at most 60, the biggest news kept longest', tk.TK.ev.length <= 60 && tk.TK.ev.some((e) => e.k === 'boss'), `${tk.TK.ev.length}`);
  const saved = JSON.parse(JSON.stringify(g.game.save(g.k)));
  check('the log, towns and bonds are saved with the world', Array.isArray(saved.talk?.ev) && saved.talk.ev.length === tk.TK.ev.length && !!saved.talk.towns[village.key]);
  check('a damaged talk save is repaired, not refused', d.savedFields().some(([k]) => k === 'talk'));
}

// ---------------------------------------------------------------- watching the game: deaths, finds, trades, harm
{
  const n0 = tk.TK.n;
  d.talk.ev.resetWatch();
  tk.watchLocal(0.1);
  S.found['test#place'] = { n: 'Test Rock', k: 'stones', x: Math.round(P.x), z: Math.round(P.z) };
  tk.watchLocal(0.1);
  check('finding a place is noted', tk.TK.ev.some((e) => e.i >= n0 && e.k === 'found' && e.a === 'Test Rock'));
  // hitting a town's hen: an event, a bark from a villager, and the town likes you less
  const hen = S.mobs.find((m) => m.kept && m.village == null && !d.MOBS?.[m.type]?.hostile && Math.hypot(m.x - village.x, m.z - village.z) < 60) || (() => { const h = d.spawnMob('hen', village.x + 2, village.y + 1, village.z + 2, { kept: true }); S.mobs.push(h); return h; })();
  Object.assign(P, { x: hen.x + 1, z: hen.z, y: hen.y });
  const before = tk.bondOf(people[0]).f;
  tk.watchWorld(2); tk.watchWorld(2);
  d.hitMob(hen, 1);
  tk.watchWorld(2);
  const harm = tk.TK.ev.find((e) => e.k === 'harm');
  check('hitting a town\'s animal is noted, by you', !!harm && harm.w === 'me');
  check('…someone nearby shouts about it', [...tk.bubbles.values()].some((b) => /hen|animals|Stop/i.test(b.text)), [...tk.bubbles.values()].map((b) => b.text).join(' | '));
  check('…and the town trusts you less', tk.bondOf(people[0]).f < before, `${before} -> ${tk.bondOf(people[0]).f}`);
}

// ---------------------------------------------------------------- bonds, per player
{
  const v = people[1];
  const b0 = tk.bondOf({ village: village.key, house: 77 });
  check('a villager you\'ve never met hasn\'t met you', b0.met < 0);
  tk.noteBond(v, 'talk'); tk.noteBond(v, 'gift', 2); tk.noteBond(v, 'help');
  const b = tk.bondOf(v);
  check('talking, a loved gift and help make a friend', b.met >= 0 && b.g === 1 && b.h === 1 && b.f > 2, JSON.stringify(b));
  d.talk.bonds.applyBond('Ash', `${v.village}#${v.house}`, 'trade');
  check('another player is remembered apart, and mentioned', tk.bondOf(v, 'Ash').t === 1 && tk.bondOf(v).t === 0 && tk.othersKnown(v).some((o) => o.who === 'Ash'));
}

// ---------------------------------------------------------------- barks as you pass
{
  d.talk.barks.reset();
  tk.bubbles.clear();
  const v = people[2] || people[0];
  Object.assign(P, { x: v.x + 1.5, y: v.y, z: v.z });
  d.setWeather?.('rain', { now: true });
  S.weather.amt = 1;
  let said = null;
  for (let i = 0; i < 40 && !said; i++) { tk.tickBarks(0.5); said = [...tk.bubbles.values()][0]?.text; }
  check('a villager says something as you pass (rain: about the rain)', !!said, said);
  const n = tk.barkStats.barks;
  for (let i = 0; i < 10; i++) tk.tickBarks(0.5);
  check('…and not again straight away (rate-limited)', tk.barkStats.barks - n <= 1);
  S.recipe.talk = { ...DEFAULTS, chattiness: 0 };
  d.talk.barks.reset(); tk.bubbles.clear();
  for (let i = 0; i < 40; i++) tk.tickBarks(0.5);
  check('chattiness 0: nobody barks', tk.bubbles.size === 0);
  S.recipe.talk = { ...DEFAULTS };
  d.setWeather?.('clear', { now: true });
}

// ---------------------------------------------------------------- a guest's messages
{
  const T = d.T;
  tk.TK; // (the host's own)
  const talkMessages = tk.talkMessages;
  const fake = { extra: {}, host: true, nameOf: (id) => `Guest${id}` };
  talkMessages(fake);
  const n0 = tk.TK.n;
  fake.extra.talkact({ a: 'ev', k: 'choice', o: { a: 'cheat' } }, 2);
  fake.extra.talkact({ a: 'ev', k: 'nonsense' }, 2);
  check('a guest can\'t write story choices or made-up kinds into the log', tk.TK.n === n0);
  fake.extra.talkact({ a: 'ev', k: 'found', o: { x: village.x, z: village.z, a: 'Far Cove' } }, 2);
  check('…but their own finds go in under their name', tk.TK.ev.some((e) => e.k === 'found' && e.w === 'Guest2' && e.a === 'Far Cove'));
  fake.extra.talkact({ a: 'bond', v: `${people[0].village}#${people[0].house}`, w: 'gift', n: 99 }, 2);
  check('…and their gifts count for them, capped', tk.bondOf(people[0], 'Guest2').g === 1 && tk.bondOf(people[0], 'Guest2').f <= 2);
  void T;
}

// ---------------------------------------------------------------- what it costs
{
  // 40 towns of 8 people, 60 events known here and there: the gossip system's time a frame, and the barks'
  const tks = tk.TK.towns;
  for (let i = 0; i < 40; i++) tks[`t${i}`] = { n: `Town ${i}`, x: village.x + (i % 8) * 120, z: village.z + Math.floor(i / 8) * 120, era: '', seen: tk.now(), p: Object.fromEntries([...Array(8)].map((_, j) => [j, [`P${j}`, 'farmer']])), k: {} };
  for (let i = 0; i < 60; i++) { const e = d.talk.ev.addEvent(['fire', 'raid', 'boss', 'build'][i % 4], { x: village.x + (i % 8) * 120, z: village.z + 40 * i, a: `x${i}`, w: '' }); if (e) e.d -= 1; }
  d.talk.gossip.reset();
  const frames = 600, t0 = cpuMs();
  for (let i = 0; i < frames; i++) { S.time = (S.time + 1 / 60 / 720) % 1; tk.tickGossip(1 / 60, 0.25); }
  const gossipMs = (cpuMs() - t0) / frames;
  const t1 = cpuMs();
  for (let i = 0; i < frames; i++) tk.tickBarks(1 / 60);
  const barkMs = (cpuMs() - t1) / frames;
  console.log(`  gossip ${gossipMs.toFixed(3)} ms a frame (40 towns, 60 events), barks ${barkMs.toFixed(3)} ms`);
  check('gossip in a busy world costs under 0.3 ms a frame', gossipMs < 0.3, `${gossipMs.toFixed(3)} ms`);
  check('barks cost under 0.1 ms a frame', barkMs < 0.1, `${barkMs.toFixed(3)} ms`);
  check('the systems are registered with the scheduler', ['gossip', 'talkWatch'].every((n) => d.sched.systems('host').some((s) => s.name === n)) && ['barks', 'talkLocal'].every((n) => d.sched.systems('frame').some((s) => s.name === n)));
}
done();
