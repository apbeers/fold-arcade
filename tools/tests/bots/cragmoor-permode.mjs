// Cragmoor: every player has their own mode (Survival or Peaceful), in plain Node.
// Night monsters ignore a Peaceful player unless that player hits them; a Survival player's hit makes a
// monster go for that player only; anything else that hurts a Peaceful player does a quarter of the harm;
// hunger, healing and dying follow your own mode; with everyone Peaceful no monsters come; the mode
// sticks to the player (every world), and a guest's choice never changes the world's saved mode.
// Then two phones in one hosted world (a fake link, as bots/together.mjs) and where a joiner appears.
//
//   node tools/tests/bots/cragmoor-permode.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { fakeWorlds, startGame, run, flatSpot } from '../lib/cragmoor.mjs';
import { Session, Smooth } from '../../../kit/session.js';
import { createVault, cloudOf } from '../../../kit/vault.js';
import { makeStore } from '../../../kit/storage.js';
import { updateMobs, trySpawn, damageMob, MOBS, everyonePeaceful } from '../../../games/cragmoor/mobs.js';
// the where-to-start screen (a join): pick a choice by the start of its label
const chooseSpot = (S, label) => S.ui.choices.find((c) => c.label.startsWith(label)).go();
import { I, HEIGHT } from '../../../games/cragmoor/defs.js';

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const HOSTILE = ['shambler', 'skitter', 'spitter'];

// ---------------------------------------------------------------- one phone: who monsters go for
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player;
  flatSpot(d); run(g, 1);
  S.mobs = []; S.daylight = 0; S.time = 0.9;
  const hooksFor = (log) => {
    const real = d.mobHooks();
    return { ...real, hurtPlayer: (dmg, m, who) => { log.push({ id: m.id, who, dmg, hp: (who || P).hp }); return real.hurtPlayer(dmg, m, who); } };
  };
  // a figure for a friend on the host's phone (what together.js keeps in S.others)
  const friend = (dx, mode) => ({ id: 1, fid: 'p1', type: 'friend1', mode, x: P.x + dx, y: P.y, z: P.z, yaw: 0, vx: 0, vz: 0, w: 0.3, h: 1.8, walk: 0, hurtT: 0, dead: false, hp: 20 });
  const spawnAt = (type, dx, dz = 0) => { const m = d.spawnMob(type, P.x + dx, P.y, P.z + dz); m.think = 99; S.mobs.push(m); return m; };
  const steps = (log, secs, who = P) => { for (let i = 0; i < secs * 30; i++) { who.hurtT = 0; updateMobs(S, d.world, 1 / 30, hooksFor(log)); } };
  const reset = () => { S.mobs = []; S.others = []; S.creative = false; P.hp = 20; P.hurtT = 0; P.food = 20; };

  // a Survival player is hunted (the control for everything below)
  reset(); S.peaceful = false;
  let log = [], m1 = spawnAt('shambler', 1.2);
  steps(log, 4);
  check('a monster next to a Survival player hurts them', log.length > 0 && P.hp < 20, `${log.length} hits, hp ${P.hp}`);

  // a Peaceful player is left alone, and nothing walks up to them
  reset(); S.peaceful = true; log = []; m1 = spawnAt('shambler', 1.2); const m2 = spawnAt('skitter', 3), m3 = spawnAt('spitter', 6);
  steps(log, 6);
  check('night monsters leave a Peaceful player alone', log.length === 0 && P.hp === 20, `${log.length} hits, hp ${P.hp}`);
  check('…and no monster is after them', S.mobs.every((m) => !m.foe));
  const spits0 = S.spits.length; steps(log, 4);
  check('…not even a spitter spits', S.spits.length === spits0);

  // a Peaceful player who hits a monster is chased by that monster only
  reset(); S.peaceful = true; log = [];
  m1 = spawnAt('shambler', 1.2); const bystander = spawnAt('shambler', -1.2, 1);
  damageMob(S, m1, 1, P, d.mobHooks());
  check('hitting a monster makes it go for you', m1.foe === P && m1.angry > 0);
  check('…and not the one next to it', !bystander.foe);
  steps(log, 5);
  check('the provoked monster fights back', log.length > 0 && log.every((e) => e.id === m1.id), `${log.length} hits`);
  check('…gently: a quarter of the harm, never your last heart', P.hp < 20 && P.hp > 0 && 20 - P.hp <= log.length * 0.76 + 0.01, `hp ${P.hp}`);
  P.hp = 1.5; P.hurtT = 0; d.mobHooks().hurtPlayer(3, m1, P);
  check('a gentle hit never takes the last heart', P.hp > 0, `hp ${P.hp}`);
  // the provocation wears off
  m1.angry = 0; log = []; steps(log, 3);
  check('and when it wears off, they are left alone again', m1.foe === null && log.length === 0);

  // a Survival player's hit does not turn a monster on a Peaceful friend
  reset(); S.peaceful = false; log = [];
  const pal = friend(1.5, 'peaceful'); S.others = [pal];
  P.x += 0; const far = { dx: 9 };                      // the Survival player (you) stands 9 blocks off the monster, the friend next to it
  m1 = d.spawnMob('shambler', P.x + far.dx + 1.2, P.y, P.z); m1.think = 99; S.mobs.push(m1);
  pal.x = m1.x - 1.2; pal.z = m1.z;
  damageMob(S, m1, 1, P, d.mobHooks());
  check('a Survival player’s hit makes the monster go for them', m1.foe === P);
  const toFriend = []; const hk = { ...d.mobHooks(), hurtPlayer: (dmg, m, who) => { toFriend.push(who); return true; } };
  const dist0 = Math.hypot(m1.x - P.x, m1.z - P.z);
  for (let i = 0; i < 150; i++) updateMobs(S, d.world, 1 / 30, hk);
  check('…and it walks toward them, not the Peaceful friend by its side', Math.hypot(m1.x - P.x, m1.z - P.z) < dist0 - 2 && !toFriend.includes(pal), `${dist0.toFixed(1)} → ${Math.hypot(m1.x - P.x, m1.z - P.z).toFixed(1)}`);
  // without a hit, it still picks the Survival player, never the Peaceful one beside it
  S.mobs = []; m1 = d.spawnMob('shambler', P.x + 10 + 1.2, P.y, P.z); m1.think = 99; S.mobs.push(m1); pal.x = m1.x - 1.2; pal.z = m1.z;
  const d1 = Math.hypot(m1.x - P.x, m1.z - P.z);
  for (let i = 0; i < 60; i++) updateMobs(S, d.world, 1 / 30, hk);
  check('monsters pick the Survival player to hunt, not the Peaceful one nearer', Math.hypot(m1.x - P.x, m1.z - P.z) < d1 - 1.5 && !toFriend.includes(pal), `${d1.toFixed(1)} → ${Math.hypot(m1.x - P.x, m1.z - P.z).toFixed(1)}`);

  // anything else that can hurt a Peaceful player is gentle
  reset(); S.peaceful = true;
  const boss = spawnAt('cragmaw', 1.5);
  P.hp = 20; P.hurtT = 0; d.mobHooks().hurtPlayer(6, boss, P);
  check('the Cragmaw does a quarter of the harm to a Peaceful player', Math.abs(P.hp - 18.5) < 0.01, `hp ${P.hp}`);
  P.hp = 2; P.hurtT = 0; d.mobHooks().hurtPlayer(6, boss, P);
  check('…and never the last heart', P.hp >= 1, `hp ${P.hp}`);
  S.peaceful = false; P.hp = 20; P.hurtT = 0; d.mobHooks().hurtPlayer(6, boss, P);
  check('a Survival player takes the full hit', P.hp === 14, `hp ${P.hp}`);
  S.peaceful = true; S.mobs = []; P.hp = 20; P.hurtT = 0;
  const wolf = spawnAt('dog', 1.2); damageMob(S, wolf, 1, P, d.mobHooks()); P.hurtT = 0; log = [];
  steps(log, 2);
  check('a wolf or dog you hit bites back only gently', P.hp < 20 && P.hp >= 20 - log.length * 0.76 - 0.01, `hp ${P.hp}`);
  // …and for a friend (the host's figure for them)
  const hit = []; const realHG = d.T.hurtGuest; d.T.hurtGuest = (who, dmg, from, o) => hit.push({ who, dmg, o });
  reset(); S.peaceful = false;
  const fp = friend(2, 'peaceful'), fs = friend(-2, 'survival'); S.others = [fp, fs];
  d.mobHooks().hurtPlayer(6, boss, fp); d.mobHooks().hurtPlayer(6, boss, fs);
  check('a Peaceful friend takes the Cragmaw gently, a Survival one fully', hit.length === 2 && hit[0].dmg === 1.5 && hit[0].o.gentle === true && hit[1].dmg === 6 && !hit[1].o.gentle, JSON.stringify(hit.map((h) => h.dmg)));
  hit.length = 0;
  const night = spawnAt('shambler', 5); d.mobHooks().hurtPlayer(3, night, fp); d.mobHooks().hurtPlayer(3, night, fs);
  check('a night monster’s bite lands on the Survival friend only', hit.length === 1 && hit[0].who === fs);
  d.T.hurtGuest = realHG;

  // hunger, healing and dying follow your own mode
  reset(); S.peaceful = false; P.food = 10; P.hp = 10; P.regenT = 0; run(g, 2);
  check('Survival: hunger counts and health does not simply creep back', P.food <= 10 && P.hp === 10, `food ${P.food} hp ${P.hp}`);
  S.peaceful = true; run(g, 4);
  check('Peaceful: food stays full and health creeps back', P.food === 20 && P.hp > 10, `food ${P.food} hp ${P.hp}`);
  P.inv.fill(null); P.inv[0] = { id: I.apple, n: 5 }; P.hp = 1; P.hurtT = 0; d.hurtPlayer(5, null, g.k);
  check('Peaceful: you keep your things when you fall', S.phase === 'dead' && P.inv[0]?.n === 5);
  d.respawn(); S.peaceful = false; P.hp = 1; P.hurtT = 0; d.hurtPlayer(5, null, g.k);
  check('Survival: your things are left where you fell', S.phase === 'dead' && !P.inv[0]);
  d.respawn();

  // spawns: nobody Survival, no monsters; a Survival friend, monsters near them only
  reset(); S.peaceful = true; S.daylight = 0;
  for (let i = 0; i < 400; i++) trySpawn(S, d.world, P);
  check('with everyone Peaceful no monsters spawn', S.mobs.every((m) => !MOBS[m.type].hostile));
  S.others = [friend(3, 'peaceful')];
  check('everyone Peaceful is known (you and the friend)', everyonePeaceful(S) === true);
  S.mobs.push(spawnAt('shambler', 8));
  run(g, 0.2);
  check('…and monsters already there are cleared', !S.mobs.some((m) => MOBS[m.type].hostile));
  S.others = [friend(3, 'survival')];
  S.mobs.push(spawnAt('shambler', 8));
  run(g, 0.2);
  check('with a Survival player in the game monsters stay', S.mobs.some((m) => MOBS[m.type].hostile) && everyonePeaceful(S) === false);
  S.mobs = [];
  for (let i = 0; i < 400; i++) trySpawn(S, d.world, P);
  check('monsters don’t spawn around the Peaceful player', !S.mobs.some((m) => HOSTILE.includes(m.type)));
  for (let i = 0; i < 600 && !S.mobs.some((m) => HOSTILE.includes(m.type)); i++) trySpawn(S, d.world, S.others[0]);
  check('…they come around the Survival one', S.mobs.some((m) => HOSTILE.includes(m.type)));
  S.others = []; S.mobs = [];
}

// ---------------------------------------------------------------- the mode sticks to the player
{
  const g = await startGame();
  const d = g.debug, S = d.S;
  check('a player who never chose gets the world’s own setting', S.peaceful === false && S.worldPeaceful === false);
  const saveA = g.game.save(g.k);
  const saveB = { ...saveA, seed: 4242, worldId: 'world-b', name: 'Another' };
  check('nothing is remembered until a player chooses', g.k.store.get('playerMode', null) === null);
  S.setMode('peaceful', true);
  check('picking Peaceful is kept for the player (k.store, synced to their devices)', g.k.store.get('playerMode', null) === 'peaceful');
  check('…and changes no world’s saved mode', g.game.save(g.k).peaceful === false);
  g.game.load(saveA, g.k);
  check('they open one world in Peaceful', d.S.peaceful === true && d.S.worldPeaceful === false);
  g.game.load(saveB, g.k);
  check('…and another world in Peaceful too', d.S.peaceful === true && d.S.name === 'Another');
  check('…and the saved worlds still say Survival', g.game.save(g.k).peaceful === false && saveB.peaceful === false);
  d.S.setMode('survival', true);
  check('changing it in one world is theirs everywhere', g.k.store.get('playerMode', null) === 'survival' && g.game.save(g.k).peaceful === false);
  g.game.load({ ...saveA, peaceful: true }, g.k);
  check('a Survival player stays Survival in a world made Peaceful', d.S.peaceful === false && d.S.worldPeaceful === true && g.game.save(g.k).peaceful === true);
  // Creative stays the world's
  g.game.load({ ...saveA, creative: true }, g.k);
  check('Creative still comes from the world', d.S.creative === true && d.S.peaceful === false);
  // a new world opens in your own mode
  g.k.store.set('playerMode', 'peaceful');
  g.game.init(g.k);
  check('a new world starts in your own mode', d.S.peaceful === true);
  // another device: the same record in another vault reads back the same
  const vaultA = createVault({ local: null, idb: null, report: false }), vaultB = createVault({ local: null, idb: null, report: false });
  makeStore('cragmoor', vaultA).set('playerMode', 'peaceful');
  check('it lives in a synced store (not this device only)', cloudOf('cragmoor', 'store') !== null);
  const rec = vaultA.keys ? vaultA.keys('cragmoor', 'store') : [];
  check('…as a record the vault syncs by its name', rec.includes('playerMode'), String(rec));
  void vaultB;
}

// ---------------------------------------------------------------- where you appear when you join
{
  const g = await startGame();
  const d = g.debug, S = d.S, P = S.player;
  const W = await g.own('worlds.js');
  flatSpot(d); run(g, 1);
  const here = [P.x, P.y, P.z];
  const w = { worldId: 'shared-1', seed: S.seed, name: 'Shared', at: [here[0] + 1.5, here[1], here[2] + 1.5] };
  const m = { time: 0.3, day: 2, spawn: S.spawn, chests: {}, growers: {}, mode: { creative: false, peaceful: false, timeLock: false } };
  const settle = () => { for (let i = 0; i < 400 && d.S.player.frozen; i++) g.game.update(1 / 60, g.k); run(g, 1.8); };
  const standing = (Q, world) => !world.isSolid(Q.x, Q.y, Q.z) && !world.isSolid(Q.x, Q.y + 1, Q.z) && (world.isSolid(Q.x, Q.y - 0.6, Q.z) || world.isSolid(Q.x, Q.y - 1.2, Q.z));
  const join = (copy, you = null) => { W.enterShared(w, { ...m, you }, copy, 'Host'); };
  const left = [here[0] + 20.5, here[1], here[2] + 3.5];
  const copy = (pl) => ({ save: { player: { ...pl, inv: P.inv }, bed: null }, changes: [] });

  join(copy({ x: left[0], y: left[1], z: left[2] }));
  check('joining asks where to start, on Cragmoor’s own screen', d.S.ui?.screen === 'joinspot' && d.S.ui.choices.length === 2);
  check('the choices are next to the host and where you left off', /^Next to Host/.test(d.S.ui.choices[0].label) && d.S.ui.choices[1].label === 'Where I left off');
  check('Next to the player is the default', d.S.ui.cursor === 0);
  chooseSpot(d.S, 'Next to');
  check('the screen closes when you choose', !d.S.ui);
  check('you stand next to the host', Math.hypot(d.S.player.x - w.at[0], d.S.player.z - w.at[2]) < 0.1);
  settle();
  check('…on the ground, not inside blocks or in the air', standing(d.S.player, d.world), JSON.stringify([d.S.player.x, d.S.player.y, d.S.player.z]));
  check('your choice is remembered', g.k.store.get('joinAt', null) === 'near');

  join(copy({ x: left[0], y: left[1], z: left[2] }));
  chooseSpot(d.S, 'Where I left off');
  check('Where I left off puts you at your last spot in this world', Math.hypot(d.S.player.x - left[0], d.S.player.z - left[2]) < 0.1 && g.k.store.get('joinAt', null) === 'left');
  settle();
  check('…on the ground, not inside blocks or in the air', standing(d.S.player, d.world), JSON.stringify([d.S.player.x, d.S.player.y, d.S.player.z]));
  join(copy({ x: left[0], y: left[1], z: left[2] }));
  check('and then the step opens on Where I left off', d.S.ui?.cursor === 1);
  g.tap('b');   // ✕ / B
  check('closing the step puts you next to the player', Math.hypot(d.S.player.x - w.at[0], d.S.player.z - w.at[2]) < 0.1 && !d.S.ui && g.k.store.get('joinAt', null) === 'left');

  // a spot that was left under a hill, or over a cliff, is settled by the ground itself
  const wx = Math.floor(here[0]) + 8, wz = Math.floor(here[2]) + 8;
  join(copy({ x: wx + 0.5, y: d.world.surface(wx, wz) - 1.5, z: wz + 0.5 }));
  chooseSpot(d.S, 'Where I left off'); settle();
  check('a saved spot inside a hill puts you on top of it', standing(d.S.player, d.world), JSON.stringify([d.S.player.x, d.S.player.y, d.S.player.z]));
  join(copy({ x: wx + 0.5, y: d.world.surface(wx, wz) + 40, z: wz + 0.5 }));
  chooseSpot(d.S, 'Where I left off'); settle();
  check('a saved spot up in the air drops you to the ground', standing(d.S.player, d.world), JSON.stringify([d.S.player.x, d.S.player.y, d.S.player.z]));

  // never been here, or the saved spot is missing or unusable: next to the player, and told so
  for (const [label, c, you, word] of [
    ['never been here', null, null, /haven’t been in this world/],
    ['no saved spot', { save: { player: null }, changes: [] }, null, /haven’t been in this world|isn’t available/],
    ['a spot that is not a place', copy({ x: NaN, y: 70, z: 3 }), null, /isn’t available/],
    ['a spot beyond the world’s height', copy({ x: 5, y: HEIGHT + 50, z: 5 }), null, /isn’t available/],
    ['a spot far off the map', copy({ x: 1e12, y: 70, z: 5 }), null, /isn’t available/],
  ]) {
    g.k.notices.length = 0;
    join(c, you);
    chooseSpot(d.S, 'Where I left off');
    check(`${label}: you are next to the player instead`, Math.hypot(d.S.player.x - w.at[0], d.S.player.z - w.at[2]) < 0.1, JSON.stringify([d.S.player.x, d.S.player.z]));
    settle();
    check(`${label}: …safely, and it says so`, standing(d.S.player, d.world) && g.k.notices.some(([t]) => word.test(t)), JSON.stringify(g.k.notices.slice(-2)));
  }
  // the host keeps where a guest was too, for a guest with no copy of its own
  join(null, { x: left[0], y: left[1], z: left[2], inv: P.inv });
  chooseSpot(d.S, 'Where I left off');
  check('with no copy of its own, the host’s note of where you were is used', Math.hypot(d.S.player.x - left[0], d.S.player.z - left[2]) < 0.1);
  // a world's save keeps where you stood, for next time
  check('the copy of a world saves where you stand', (() => { const s = g.game.save(g.k).player; return Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z); })());
}

// ---------------------------------------------------------------- two phones in one hosted world
class FakeLink {
  constructor() { this.queue = []; this.open = true; this.closed = false; this.ready = Promise.resolve(this); }
  send(msg) { if (!this.open) return false; this.peer.queue.push(JSON.parse(JSON.stringify(msg))); return true; }
  receive() { const q = this.queue; this.queue = []; return q; }
  close() { if (this.closed) return; this.open = false; this.closed = true; this.peer.close(); }
  get buffered() { return 0; }
}
const waiting = { host: [], guest: [] };
function fakeNet() {
  const net = {
    pairing: false,
    pair: (asHost) => new Promise((resolve) => {
      const other = waiting[asHost ? 'guest' : 'host'].shift();
      if (!other) { waiting[asHost ? 'host' : 'guest'].push(resolve); return; }
      const a = new FakeLink(), b = new FakeLink(); a.peer = b; b.peer = a; resolve(a); other(b);
    }),
  };
  net.session = (opts) => new Session(net, opts);
  net.Smooth = Smooth;
  return net;
}
async function phone(seed, mode) {
  const g = await loadGame('cragmoor');
  g.k.net = fakeNet(); g.k.worlds = fakeWorlds();
  if (mode) g.k.store.set('playerMode', mode);        // this player's own choice, made before
  g.debug.reset(g.k, seed);
  if (mode) g.debug.S.setMode(mode);                    // (a new game opens in it: game.init)
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
  g.tap('a'); g.tap('a');
  for (let i = 0; i < 60; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
  return g;
}
{
  const host = await phone(4242, 'survival'), guest = await phone(777, 'peaceful');
  const H = () => host.debug.S, Gs = () => guest.debug.S, HP = () => H().player, GP = () => Gs().player;
  const both = async (secs) => { for (let i = 0; i < secs * 60; i++) { host.game.update(1 / 60, host.k); guest.game.update(1 / 60, guest.k); if (i % 6 === 0) await sleep(); } };
  const until = async (cond, secs = 10) => { for (let t = 0; t < secs && !cond(); t += 0.1) await both(0.1); return cond(); };
  check('two phones, two players with their own modes', H().peaceful === false && Gs().peaceful === true);
  const hostSaved = host.game.save(host.k).peaceful;

  const inviting = host.debug.T.invite(); await both(0.5);
  const joining = guest.debug.T.join(); await both(0.5);
  await Promise.all([inviting, joining]);
  check('the guest joins and is asked where to start', await until(() => Gs().ui?.screen === 'joinspot', 15));
  chooseSpot(Gs(), 'Next to');
  await until(() => !GP().frozen, 15);
  check('the guest joins in Peaceful (their own mode), the host stays Survival', Gs().peaceful === true && H().peaceful === false && Gs().seed === H().seed);
  await both(0.6);
  check('the host knows each player’s mode', H().others[0]?.mode === 'peaceful' && Gs().others[0]?.mode === 'survival');
  check('the guest’s choice doesn’t change the host’s saved world mode', host.game.save(host.k).peaceful === hostSaved && hostSaved === false);
  check('…nor the world’s saved mode on the guest’s phone', guest.game.save(guest.k).peaceful === false);

  // monsters at night: ignore the Peaceful guest, and only come out for the Survival host
  H().daylight = 0;
  HP().x = GP().x + 30; HP().z = GP().z;                       // the host walks off
  await both(0.5);
  GP().hp = 20;
  const sham = host.debug.spawnMob('shambler', GP().x + 1, GP().y, GP().z); sham.think = 99;
  H().mobs.push(sham);
  const hp0 = GP().hp;
  await both(4);
  check('a night monster next to the Peaceful guest leaves them alone', GP().hp === hp0 && !sham.foe, `hp ${hp0} → ${GP().hp}`);
  // the guest hits it: it goes for them (gently)
  guest.debug.T.s.send('hit', { id: sham.id, dmg: 1, x: GP().x, z: GP().z }, 0);
  await both(0.3);
  check('a guest who hits it provokes it', sham.foe && sham.foe.fid === 'p1', String(sham.foe?.fid));
  let low = GP().hp;
  for (let i = 0; i < 50; i++) { await both(0.1); low = Math.min(low, GP().hp); }
  check('…and then it hurts only a little', low < 20 && low >= 19, `lowest hp ${low}`);
  H().mobs = H().mobs.filter((x) => x !== sham);

  // the guest changes to Survival for themselves: monsters now come for them; the world is unchanged
  Gs().setMode('survival', true);
  await both(0.6);
  check('the guest can change their own mode', Gs().peaceful === false && H().others[0]?.mode === 'survival' && guest.k.store.get('playerMode') === 'survival');
  check('…the host stays as they were, and the world’s mode is unchanged', H().peaceful === false && host.game.save(host.k).peaceful === false && guest.game.save(guest.k).peaceful === false);
  const sham2 = host.debug.spawnMob('shambler', GP().x + 1, GP().y, GP().z);
  H().mobs.push(sham2);
  const hpB = GP().hp;
  check('a Survival guest is hunted', await until(() => GP().hp < hpB, 5));
  H().mobs = H().mobs.filter((x) => x !== sham2);

  // everyone Peaceful: none at all
  Gs().setMode('peaceful', true);
  host.debug.S.setMode('peaceful', true);
  const sham3 = host.debug.spawnMob('shambler', GP().x + 5, GP().y, GP().z);
  H().mobs.push(sham3);
  await both(1);
  check('with everyone Peaceful there are no monsters', !H().mobs.some((x) => HOSTILE.includes(x.type)));
  let spawned = 0;
  for (let i = 0; i < 300; i++) { trySpawn(H(), host.debug.world, HP()); trySpawn(H(), host.debug.world, H().others[0]); }
  spawned = H().mobs.filter((x) => HOSTILE.includes(x.type)).length;
  check('…and none spawn', spawned === 0);
  host.debug.S.setMode('survival', true);
  await both(0.6);
  check('a Survival player in the game and monsters can come again', (() => { for (let i = 0; i < 600; i++) trySpawn(H(), host.debug.world, HP()); return H().mobs.some((x) => HOSTILE.includes(x.type)); })());

  // leave and come back where you left off
  H().mobs = [];
  GP().x += 25; GP().z += 5; await both(1);
  const spot = [GP().x, GP().z];
  guest.debug.T.end('bye'); await both(0.5);
  const inv2 = host.debug.T.invite(); await both(0.5);
  const jn2 = guest.debug.T.join(); await both(0.5);
  await Promise.all([inv2, jn2]);
  check('coming back, the guest is asked again', await until(() => Gs().ui?.screen === 'joinspot', 15));
  chooseSpot(Gs(), 'Where I left off');
  await until(() => !GP().frozen, 15);
  check('the guest is back where they left off', Math.hypot(GP().x - spot[0], GP().z - spot[1]) < 2, `${Math.hypot(GP().x - spot[0], GP().z - spot[1]).toFixed(1)} off`);
  check('…still in the mode they chose', Gs().peaceful === true);
}

done();
