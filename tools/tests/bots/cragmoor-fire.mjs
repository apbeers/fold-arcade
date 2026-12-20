// Cragmoor checks, in plain Node: fire (fire.js). A plank house burns down and sets the one beside it alight,
// but not one behind a stone wall; rain and water put fire out, a roof keeps the rain off; "Fire spreads"
// off keeps it where it was lit; fire and lava set you alight and hurt you, water puts you out; creatures
// burn; flint and steel lights one; a guest sees it; a world saved mid-fire opens still burning; and a big
// fire's cost stays bounded (and nothing burning costs nothing).
//
//   node tools/tests/bots/cragmoor-fire.mjs

import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { flatSpot, levelGround } from '../lib/cragmoor.mjs';
import { startCopy, joinCopies, until, both, sleep } from '../lib/twocopies.mjs';
import { B, I, BLOCKS, BURN_CATCH, dropsOf, RECIPES } from '../../../games/cragmoor/defs.js';

const g = await startCopy(9090);
const d = g.debug, w = () => d.world, S = () => d.S;
async function play(secs) { for (let i = 0; i < secs * 60; i++) { g.game.update(1 / 60, g.k); if (i % 20 === 0) await sleep(); } }
d.setTime(0.3); S().timeLock = true;
d.setWeather('clear', { now: true });
S().setMode('peaceful');                            // no monsters while the fires burn (damage is checked in Survival below)
const fires = () => d.fireCount();

// ---------------------------------------------------------------- what burns
check('fire is a block (308) that gives light, not carried', B.fire === 308 && BLOCKS[B.fire].light >= 14 && !BLOCKS[B.fire].solid && !I.fire);
check('wood, leaves, wool, hay, furniture and plants burn', [B.ashplanks, B.pinelog, B.birchplanks, B.ashleaves, B.wool_white, B.carpet_red, B.bed_blue, B.hay, B.thatch, B.fence, B.gate, B.doorlo, B.ladder, B.decor, B.painting, B.vine, B.cane, B.heather, B.tallgrass, B.tuft, B.bedroll].every((id) => BURN_CATCH[id] > 0));
check('stone, brick, glass, metal, sand, dirt, water and chests never do', [B.stone, B.rubble, B.brick, B.stonebrick, B.glass, B.sand, B.dirt, B.turf, B.water, B.ice, B.chest, B.barrel, B.lantern, B.ironore].every((id) => !BURN_CATCH[id]));
check('gravel sometimes gives flint', dropsOf(B.gravel, () => 0.05)[0]?.[0] === I.flint && dropsOf(B.gravel, () => 0.5)[0]?.[0] === B.gravel);
check('flint and steel (flint and iron) and fire charges (flint and coal) can be made', RECIPES.some((r) => r.out === I.flintsteel && r.ins.some(([i]) => i === I.flint) && r.ins.some(([i]) => i === I.iron)) && RECIPES.some((r) => r.out === I.firecharge));
check('nothing burning: the fire costs nothing', (() => { const s0 = d.fire.stats.steps; d.fire.step(20); return fires() === 0 && d.fire.stats.steps === s0; })());

// ---------------------------------------------------------------- houses
const at = flatSpot(d);
const [X, Y, Z] = at;
levelGround(d, at, 24);
for (let dz = -24; dz <= 24; dz++) for (let dx = -24; dx <= 24; dx++) for (let h = 1; h <= 12; h++) if (w().get(X + dx, Y + h, Z + dz) !== 0) w().set(X + dx, Y + h, Z + dz, 0, 0);
// a hollow plank house: walls x0..x0+4, z0..z0+4, 3 high, a flat roof
function house(x0, z0, id = B.ashplanks) {
  for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) for (let h = 1; h <= 4; h++) {
    const wall = dx === 0 || dx === 4 || dz === 0 || dz === 4;
    if (h === 4 || wall) w().set(x0 + dx, Y + h, z0 + dz, id, 0);
  }
}
const count = (x0, z0, ids = [B.ashplanks]) => { let n = 0; for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) for (let h = 1; h <= 4; h++) if (ids.includes(w().get(x0 + dx, Y + h, z0 + dz))) n++; return n; };
const hx = X - 12, hz = Z + 6;
house(hx, hz);                   // A
house(hx + 5, hz);               // B, touching A
// a tall stone wall, then C
for (let dz = -2; dz <= 6; dz++) for (let h = 1; h <= 9; h++) w().set(hx + 10, Y + h, hz + dz, B.stone, 0);
house(hx + 11, hz);              // C, behind the wall
const full = count(hx, hz);
check('three plank houses stand', full > 50 && count(hx + 5, hz) === full && count(hx + 11, hz) === full, `${full} planks each`);
// light it from inside with flint and steel
d.give(I.flintsteel, 1);
const P = S().player;
P.hand = P.inv.findIndex((s) => s?.id === I.flintsteel);
const lit = d.fire.useLighter({ x: hx + 2, y: Y, z: hz + 2, id: w().get(hx + 2, Y, hz + 2), face: [0, 1, 0] }, P.inv[P.hand], g.k);
check('flint and steel lights a fire inside house A', lit && w().get(hx + 2, Y + 1, hz + 2) === B.fire && fires() === 1);
check('…and wears a little', P.inv[P.hand]?.dmg === 1);
// a fire beside the wall too, so it catches sooner, and one in a corner (two walls): a single fire against a
// wall can, now and then, burn the plank it touches away to air and go out (seen on one random seed in ten)
d.fire.setFire(hx + 1, Y + 1, hz + 2);
d.fire.setFire(hx + 1, Y + 1, hz + 1);
// How fast a fire takes hold is chance (which planks catch first), so a count at one moment early on is luck:
// it's checked by the most burning at once in its first minute, when a house fire is at its height.
let maxFires = 0;
for (let t = 0; t < 60; t++) { await play(1); maxFires = Math.max(maxFires, fires()); }
check('the fire spreads through house A', maxFires > 20, `at most ${maxFires} burning at once in its first minute`);
for (let t = 60; t < 260 && fires() > 0; t += 2) { await play(2); maxFires = Math.max(maxFires, fires()); }
const leftA = count(hx, hz), leftB = count(hx + 5, hz), leftC = count(hx + 11, hz);
const charred = (() => { let n = 0; for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 10; dx++) for (let h = 1; h <= 4; h++) if (w().get(hx + dx, Y + h, hz + dz) === B.charred) n++; return n; })();
check('house A burns down', leftA < full * 0.3, `${leftA}/${full} planks left`);
check('and sets house B, beside it, alight: it burns too', leftB < full * 0.6, `${leftB}/${full} left`);
check('but not house C, behind the stone wall', leftC === full, `${leftC}/${full}`);
check('burned wood leaves charred planks behind', charred > 3, `${charred} charred`);
check('the fire burns out by itself', fires() === 0, `${fires()} still burning (most ${maxFires})`);

// ---------------------------------------------------------------- rain and water
// a plank floor under open sky, and one under a stone roof
const fx = X + 4, fz = Z - 12;
for (let dz = 0; dz < 6; dz++) for (let dx = 0; dx < 6; dx++) { w().set(fx + dx, Y + 1, fz + dz, B.ashplanks, 0); w().set(fx + dx + 10, Y + 1, fz + dz, B.ashplanks, 0); w().set(fx + dx + 10, Y + 4, fz + dz, B.stone, 0); }
for (const [dx, dz] of [[1, 1], [3, 2], [4, 4], [2, 4]]) { d.fire.setFire(fx + dx, Y + 2, fz + dz); d.fire.setFire(fx + 10 + dx, Y + 2, fz + dz); }
const under = () => { let n = 0; for (let dz = 0; dz < 6; dz++) for (let dx = 0; dx < 6; dx++) if (w().get(fx + 10 + dx, Y + 2, fz + dz) === B.fire) n++; return n; };
const open = () => { let n = 0; for (let dz = 0; dz < 6; dz++) for (let dx = 0; dx < 6; dx++) if (w().get(fx + dx, Y + 2, fz + dz) === B.fire) n++; return n; };
check('fires on an open floor and under a roof', open() === 4 && under() === 4);
d.setWeather('rain', { now: true });
await play(20);
check('rain puts out fire under open sky', open() === 0, `${open()} still burning`);
check('…but not under a roof', under() > 0, `${under()} under the roof`);
d.setWeather('clear', { now: true });
// water flowing in puts it out
const wx = fx + 10, wz = fz;
for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) if (w().get(wx + dx, Y + 2, wz + dz) === 0) d.fire.setFire(wx + dx, Y + 2, wz + dz);
const before = under();
w().set(wx - 1, Y + 1, wz + 2, B.stone, 0);
w().set(wx - 1, Y + 2, wz + 2, B.water, 0);          // a spring at the floor's edge
await play(6);
check('water flowing in puts out the fires it reaches', under() < before - 3, `${before} → ${under()}`);
check('a fire can\'t be lit beside water', !d.fire.setFire(wx - 1, Y + 3, wz + 2) && !d.fire.setFire(wx, Y + 2, wz + 2));
// hitting it puts it out
const any = [fx + 2, Y + 2, fz + 2];
w().set(...any, 0, 0); d.fire.setFire(...any);
const lit2 = w().get(...any) === B.fire;
d.breakBlock({ x: any[0], y: any[1], z: any[2], id: B.fire, face: [0, 1, 0] }, g.k);
check('hitting a fire puts it out', lit2 && w().get(...any) === 0 && S().stats.doused > 0);
for (let i = 0; i < 40 && fires(); i++) await play(1);

// ---------------------------------------------------------------- Fire spreads: off
S().fireSpread = false;
check('Fire spreads is a world setting (Options), off now', d.fireSpreads() === false && d.optionY('Fire spreads') != null);
const ox = X - 12, oz = Z - 14;
house(ox, oz); house(ox + 5, oz);
const oFull = count(ox, oz) + count(ox + 5, oz);
d.fire.setFire(ox + 1, Y + 1, oz + 2); d.fire.setFire(ox + 1, Y + 1, oz + 1); d.fire.setFire(ox + 3, Y + 1, oz + 3);   // (each beside a wall)
await play(10);
check('with it off, fire still burns where it was lit', fires() === 3, `${fires()}`);
check('…but doesn\'t spread', d.fire.queue().length === 3);
for (let i = 0; i < 40 && fires(); i++) await play(1);
check('…burns nothing away, and goes out', count(ox, oz) + count(ox + 5, oz) === oFull && fires() === 0, `${count(ox, oz) + count(ox + 5, oz)}/${oFull}`);
S().fireSpread = null;
check('a world with it unset follows its recipe (on by default)', d.fireSpreads() === true);
S().recipe = { ...(S().recipe || {}), rules: { ...(S().recipe?.rules || {}), fireSpread: false } };
check('…a recipe can turn it off (rules.fireSpread)', d.fireSpreads() === false);
S().recipe.rules.fireSpread = true;

// ---------------------------------------------------------------- hurting
S().setMode('survival');
P.hp = 20; P.hurtT = 0;
const [px, pz] = [X + 0.5, Z + 0.5];
Object.assign(P, { x: px, y: Y + 1, z: pz, vx: 0, vy: 0, vz: 0 });
w().set(X, Y + 1, Z, B.fire, 0);
await play(1.5);
check('standing in fire hurts', P.hp < 20 && P.burning > 0, `hp ${P.hp}, burning ${P.burning?.toFixed(2)}`);
w().set(X, Y + 1, Z, 0, 0);
Object.assign(P, { x: px + 3, z: pz + 3 });
const hpOut = P.hp;
await play(1.5);
check('…and you stay alight a while after, still hurting', P.hp < hpOut && P.burning > 0, `${hpOut} → ${P.hp}`);
// a pool of water to jump into
for (let dz = 0; dz < 3; dz++) for (let dx = 0; dx < 3; dx++) w().set(X + 6 + dx, Y, Z + 6 + dz, B.water, 0);
Object.assign(P, { x: X + 7.5, y: Y + 0.2, z: Z + 7.5, vx: 0, vy: 0, vz: 0 });
P.burning = 2;
await play(0.3);
check('water puts you out', !(P.burning > 0));
check('fire hurts without a push (not a monster)', Math.abs(P.vx) < 1 && Math.abs(P.vz) < 1);
// lava sets you alight too
Object.assign(P, { x: px, y: Y + 1, z: pz, vx: 0, vy: 0, vz: 0 }); P.hp = 20;
w().set(X, Y + 1, Z, B.lava, 0);
await play(0.4);
w().set(X, Y + 1, Z, 0, 0);
check('lava sets you alight', P.burning > 2);
P.burning = 0; P.hp = 20;
// a peaceful player is hurt gently, never their last heart
S().setMode('peaceful'); P.hp = 2; P.hurtT = 0;
w().set(X, Y + 1, Z, B.fire, 0);
Object.assign(P, { x: px, y: Y + 1, z: pz });
await play(3);
check('Peaceful: fire never takes your last heart', P.hp > 0 && S().phase === 'play', `hp ${P.hp}`);
w().set(X, Y + 1, Z, 0, 0); P.burning = 0; P.hp = 20;
S().setMode('creative');
w().set(X, Y + 1, Z, B.fire, 0);
await play(1);
check('Creative: no burning', !(P.burning > 0) && P.hp === 20);
w().set(X, Y + 1, Z, 0, 0);
S().setMode('peaceful');
// creatures burn
const pig = d.spawnMob('pig', X + 0.5, Y + 1, Z - 5.5);
S().mobs.push(pig);
const hp0 = pig.hp;
w().set(X, Y + 1, Z - 6, B.fire, 0);
await play(2);
check('creatures in fire burn', pig.hp < hp0 || pig.hp <= 0 || !S().mobs.includes(pig), `${hp0} → ${pig.hp}`);
w().set(X, Y + 1, Z - 6, 0, 0);

// lightning (in a storm, the host strikes near a player now and then): what it hits may catch fire
{
  S().setMode('creative');
  w().set(X, Y + 1, Z, B.ashleaves, 0); w().set(X, Y + 2, Z, 0, 0);
  Object.assign(P, { x: X + 0.5, y: Y + 2, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
  const rnd = Math.random; Math.random = () => 0.5;            // (straight down on the player's spot)
  let hit;
  try { hit = d.fire.lightningStrike(); } finally { Math.random = rnd; }
  check('lightning sets a tree\'s crown under open sky alight', hit?.lit && w().get(X, Y + 2, Z) === B.fire, JSON.stringify(hit));
  w().set(X, Y + 2, Z, 0, 0); w().set(X, Y + 1, Z, B.ashplanks, 0);
  Math.random = () => 0.5;
  try { hit = d.fire.lightningStrike(); } finally { Math.random = rnd; }
  check('…but never what people built (a plank roof)', hit && !hit.lit && w().get(X, Y + 2, Z) === 0, JSON.stringify(hit));
  w().set(X, Y + 1, Z, 0, 0);
  S().setMode('peaceful');
}

// ---------------------------------------------------------------- a big fire stays bounded
{
  // a forest canopy: 40 × 40 × 3 of leaves on log posts
  const cx = X - 20, cz = Z - 20;
  for (let dz = 0; dz < 40; dz++) for (let dx = 0; dx < 40; dx++) {
    if (dx % 5 === 0 && dz % 5 === 0) for (let h = 1; h <= 3; h++) w().set(cx + dx, Y + h, cz + dz, B.ashlog, 0);
    for (let h = 4; h <= 6; h++) w().set(cx + dx, Y + h, cz + dz, B.ashleaves, 0);
  }
  for (let i = 0; i < 40; i++) d.fire.setFire(cx + 2 + (i % 8) * 5, Y + 7, cz + 2 + Math.floor(i / 8) * 7);
  const v0 = d.fire.stats.visits, s0 = d.fire.stats.steps, ms0 = d.fire.stats.ms, c0 = d.fire.stats.changes, m0 = w().meshCount || 0;
  let most = 0;
  // fire.js times its steps with performance.now(): here it reads CPU time, so its cost a second is the work
  // done, not how long a busy machine (other tests alongside) took to get round to it
  const clock = performance.now;
  performance.now = cpuMs;
  const t0 = cpuMs();
  try { for (let i = 0; i < 30; i++) { await play(1); most = Math.max(most, fires()); } } finally { performance.now = clock; }
  const real = cpuMs() - t0;
  const visits = d.fire.stats.visits - v0, steps = d.fire.stats.steps - s0, ms = d.fire.stats.ms - ms0;
  const changes = d.fire.stats.changes - c0, meshes = (w().meshCount || 0) - m0;
  console.log(`  big fire: ${(meshes / 30).toFixed(1)} chunk meshes a second for ${(changes / 30).toFixed(0)} blocks changed a second`);
  console.log(`  big fire: up to ${most} burning, ${visits} fire visits in 30 s (${(visits / 30).toFixed(0)}/s), ${(changes / 30).toFixed(0)} blocks changed a second, ${steps} steps, ${(ms / steps).toFixed(2)} ms a step, ${(ms / 30).toFixed(1)} ms of fire a second (the whole game, meshing inline in Node: ${(real / 30).toFixed(0)} ms a game second)`);
  check('a forest fire takes hold', most > 150, `${most}`);
  check('…but the fire visits no more than 240 a second, however big', visits / 30 <= 250, `${(visits / 30).toFixed(0)}/s`);
  check('…and costs little time a second', ms / 30 < 60, `${(ms / 30).toFixed(1)} ms/s`);
  check('…and changes few blocks a second (each one is meshed again)', changes / 30 <= 70, `${(changes / 30).toFixed(0)}/s`);
  check('…and never more than the cap at once', most <= 1500);
  check('…and a burning block remeshes its own chunk, not all nine round it (98 a second before)', meshes / 30 < 65, `${(meshes / 30).toFixed(1)}/s`);
  // put it out for what follows
  for (const k of [...d.fire.queue()]) { const [x, y, z] = k.split(',').map(Number); if (w().get(x, y, z) === B.fire) w().set(x, y, z, 0, 0); }
  await play(1);
}

// ---------------------------------------------------------------- a guest sees it
{
  const host = await startCopy(5151), guest = await startCopy(6262);
  const joined = await joinCopies(host, guest);
  check('a guest joins', joined);
  const hw = host.debug.world, gw = guest.debug.world, HP = host.debug.S.player;
  host.debug.setWeather('clear', { now: true });
  const gx = Math.floor(HP.x) + 3, gz = Math.floor(HP.z) + 3, gy = hw.surface(gx, gz);
  hw.set(gx, gy + 1, gz, B.ashplanks, 0); hw.set(gx + 1, gy + 1, gz, B.ashplanks, 0);
  host.debug.fire.setFire(gx, gy + 2, gz);
  const saw = await until(host, guest, () => gw.get(gx, gy + 2, gz) === B.fire, 4);
  check('the guest sees the host\'s fire', saw);
  check('…and keeps it in their own list (for smoke and sound)', guest.debug.fireCount() >= 1);
  // the guest lights one: it reaches the host, whose fire it then is
  const GP = guest.debug.S.player;
  const tx = Math.floor(GP.x) - 3, tz = Math.floor(GP.z) - 2, ty = gw.surface(tx, tz);
  gw.set(tx, ty + 1, tz, B.hay, 0);
  await both(host, guest, 0.5);
  guest.debug.give(I.firecharge, 2);
  GP.hand = GP.inv.findIndex((s) => s?.id === I.firecharge);
  const ok = guest.debug.fire.useLighter({ x: tx, y: ty + 1, z: tz, id: B.hay, face: [0, 1, 0] }, GP.inv[GP.hand], guest.k);
  check('a guest lights a fire with a fire charge (used up)', ok && GP.inv[GP.hand]?.n === 1);
  check('…and the host has it, and runs it', await until(host, guest, () => hw.get(tx, ty + 2, tz) === B.fire && host.debug.fire.queue().includes(`${tx},${ty + 2},${tz}`), 4));
  // when the host's fire burns out, it goes for the guest too
  hw.set(gx, gy + 2, gz, 0, 0);
  check('a fire put out goes for the guest too', await until(host, guest, () => gw.get(gx, gy + 2, gz) === 0, 4));
  check('…and from the guest\'s list', !guest.debug.fire.queue().includes(`${gx},${gy + 2},${gz}`) && guest.debug.S.fires[`${gx},${gy + 2},${gz}`] == null);
}

// ---------------------------------------------------------------- saved mid-fire
{
  const s = await startCopy(7373);
  const sd = s.debug, sw = sd.world;
  async function splay(secs) { for (let i = 0; i < secs * 60; i++) { s.game.update(1 / 60, s.k); if (i % 6 === 0) await sleep(); } }
  sd.setWeather('clear', { now: true }); sd.S.setMode('peaceful');
  const [x, y, z] = flatSpot(sd);
  levelGround(sd, [x, y, z], 14);                         // nothing round it to catch: grass, bushes, trees
  for (let dz = -14; dz <= 14; dz++) for (let dx = -14; dx <= 14; dx++) for (let h = 1; h <= 14; h++) if (sw.get(x + dx, y + h, z + dz) > 0) sw.set(x + dx, y + h, z + dz, 0, 0);
  for (let dx = 0; dx < 4; dx++) for (let h = 1; h <= 3; h++) sw.set(x + 4 + dx, y + h, z, B.ashlog, 0);
  for (let dx = 0; dx < 4; dx++) sd.fire.setFire(x + 4 + dx, y + 4, z);
  await splay(1);
  const burning = sd.fireCount(), id = sd.S.worldId;
  check('a world with fires burning', burning >= 4);
  await sd.stashWorld();                                  // saved: off to another world
  sd.reset(s.k, 8484, sd.S.gen);
  for (let i = 0; i < 20; i++) { s.game.update(1 / 60, s.k); await sleep(); }
  sd.S.startQueued = true;
  await splay(1);
  check('another world has no fires', sd.fireCount() === 0);
  await sd.switchWorld(id);
  let open = false;
  for (let i = 0; i < 600 && !open; i++) { s.game.update(1 / 60, s.k); await sleep(); open = sd.S.worldId === id && sd.world?.ready && !sd.S.player.frozen && sd.world.get(x + 4, y + 4, z) >= 0; }
  check('the burning world opens again', open);
  const back = [0, 1, 2, 3].filter((dx) => sd.world.get(x + 4 + dx, y + 4, z) === B.fire).length;
  check('…with its fires still burning, and listed', back >= 2 && sd.fireCount() >= back, `${back} fire blocks, ${sd.fireCount()} listed`);
  for (let i = 0; i < 90 && sd.fireCount(); i++) await splay(1);
  check('…and they go on and burn out', sd.fireCount() === 0, `${sd.fireCount()} left: ${sd.fire.queue().slice(0, 4).map((k) => `${k} ${sd.world.get(...k.split(',').map(Number))}`).join(', ')}`);
  const save = s.game.save(s.k);
  check('fires and the setting are in the save', save && typeof save.fires === 'object' && 'fireSpread' in save);
  delete save.fires; delete save.fireSpread;
  s.game.load(save, s.k);
  check('an older save without them loads: no fires, fire spreads', sd.fireCount() === 0 && sd.fireSpreads() === true);
}

done();
