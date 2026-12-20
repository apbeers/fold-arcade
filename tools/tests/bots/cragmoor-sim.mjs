// Cragmoor's simulation worker (games/cragmoor/sim/), in plain Node: its jobs run in-process here (the
// same code the worker runs on a phone), so this checks what they answer and what the game does with it.
// The worker's view of the world in copy mode (no shared memory) is the world, change for change; the
// leaves job finds what the old per-leaf scan found; packing gives the bytes the database had; a villager
// walled off from home finds the way round; and the main thread's reads got cheaper (the chunk a read
// found is kept). The real worker, shared memory and its numbers are checked in the browser
// (browser/cragmoor-sim.cjs).
import { check, done, cpuMs } from '../lib/kit-stub.mjs';
import { startGame, run, flatSpot, levelGround } from '../lib/cragmoor.mjs';
import { B, BLOCKS, isLog, isLeaves } from '../../../games/cragmoor/defs.js';
import { ChunkView } from '../../../games/cragmoor/sim/view.js';
import { wither, route, pack } from '../../../games/cragmoor/sim/jobs.js';
import { rle } from '../../../games/cragmoor/sim/rle.js';

const g = await startGame(), d = g.debug, S = () => d.S, w = () => d.world;
run(g, 2);
const spot = flatSpot(d, { clear: 8 });
levelGround(d, spot, 14);
const [X, Y, Z] = spot;
check('in Node the simulation runs in-process (deterministic for the bots)', w().sim.mode === 'inline', w().sim.mode);

// ---------------------------------------------------------------- the worker's view, kept by changes
{
  const view = new ChunkView();
  for (const c of w().chunks.values()) if (c.blocks) view.put(c.key, c.blocks.slice(), c.meta.slice());
  const sim = w().sim, list = [];
  const was = { copies: sim.copies, set: sim.set };
  sim.copies = true; sim.set = (...a) => list.push(...a);
  try {
    // building, digging, sand that falls, a door (two blocks), fences that join, water that flows
    for (let i = 0; i < 6; i++) w().set(X + 3, Y + 4 + i, Z + 3, B.sand, 0);
    w().set(X + 3, Y + 1, Z + 3, B.planks ?? B.ashplanks, 0);
    for (let i = 0; i < 5; i++) w().set(X - 4 + i, Y + 1, Z - 4, B.fence, 0);
    w().set(X + 5, Y + 1, Z, B.doorlo, 0); w().set(X + 5, Y + 2, Z, B.doorhi, 0);
    w().set(X - 6, Y + 1, Z + 6, B.water, 0);
    run(g, 2);
    for (let i = 0; i < 200; i++) { const x = X - 10 + ((i * 7) % 21), z = Z - 10 + ((i * 13) % 21); w().set(x, Y + 2 + (i % 3), z, i % 4 ? B.stone : 0, 0); }
  } finally { sim.copies = was.copies; sim.set = was.set; }
  view.apply(list);
  let diff = 0, n = 0;
  for (let y = Y - 2; y < Y + 12; y++) for (let z = Z - 16; z <= Z + 16; z++) for (let x = X - 16; x <= X + 16; x++) {
    n++; if (view.get(x, y, z) !== w().get(x, y, z) || view.getMeta(x, y, z) !== w().getMeta(x, y, z)) diff++;
  }
  check('copy mode: the worker\'s view matches the world after building, falling sand, doors, fences and water', diff === 0 && list.length > 0, `${diff} of ${n} cells differ, ${list.length / 5} changes sent`);
  check('…and reads -1 where nothing is loaded, as the world does', view.get(X + 100000, 60, Z) === -1 && w().get(X + 100000, 60, Z) === -1);
  // packing: the worker's bytes are the database's
  const key = w().chunkAt(X, Z).key;
  const p = pack(view, { keys: [key] })[key], c = w().chunks.get(key);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  check('a chunk packed by the worker is byte for byte what the world would write', p && same(p.b, rle(c.blocks)) && same(p.m, rle(c.meta)));
}

// ---------------------------------------------------------------- leaves withering
{
  // a little tree of ash logs and leaves on the floor, its trunk felled
  const tx = X - 8, tz = Z + 8;
  for (let h = 1; h <= 5; h++) w().set(tx, Y + h, tz, B.ashlog, 0);
  for (let dy = 3; dy <= 6; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if ((dx || dz) || dy > 5) w().set(tx + dx, Y + dy, tz + dz, B.ashleaves ?? B.leaves, 0);
  for (let h = 1; h <= 5; h++) w().set(tx, Y + h, tz, 0, 0);
  // the old way: every leaf within 4 of the log's top, each with its own 9-cube scan
  const old = [], [x, y, z] = [tx, Y + 5, tz];
  const nearLog = (a, b, c) => { for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const id = w().get(a + dx, b + dy, c + dz); if (isLog(id) || id < 0) return true; } return false; };
  for (let r = 0; r < 5; r++) wither(w(), { x, y, z });     // (warmed up, like the old scan below)
  let t0 = cpuMs();
  for (let r = 0; r < 20; r++) { old.length = 0; for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (isLeaves(w().get(x + dx, y + dy, z + dz)) && !nearLog(x + dx, y + dy, z + dz)) old.push(x + dx, y + dy, z + dz); }
  const oldMs = (cpuMs() - t0) / 20;
  let got; t0 = cpuMs();
  for (let r = 0; r < 20; r++) got = wither(w(), { x, y, z });
  const newMs = (cpuMs() - t0) / 20;
  check('the leaves job finds the leaves the old scan did, in the same order', got.length > 30 && got.join() === old.join(), `${got.length / 3} vs ${old.length / 3}`);
  console.log(`  felling a tree: the leaves check takes ${newMs.toFixed(2)} ms (the old scan ${oldMs.toFixed(2)} ms), and on a phone it runs in the worker`);
  check('…and costs well under the old scan (a third)', newMs < oldMs / 3, `${newMs.toFixed(2)} vs ${oldMs.toFixed(2)} ms`);
  // through the game: break the log, the leaves get their time
  w().set(tx, Y + 1, tz, B.ashlog, 0);
  const before = Object.keys(S().growers).length;
  w().set(tx, Y + 1, tz, 0, 0); d.logGone?.(tx, Y + 1, tz);
  check('felling a log sets the leaves round it withering (through the simulation)', Object.keys(S().growers).length > before, `${before} -> ${Object.keys(S().growers).length}`);
  const due = wither(w(), { x: tx, y: Y + 1, z: tz });
  run(g, 15);
  let left = 0;
  for (let i = 0; i < due.length; i += 3) if (isLeaves(w().get(due[i], due[i + 1], due[i + 2]))) left++;
  check('…and they wither away', due.length > 0 && left === 0, `${left} of ${due.length / 3} left`);
}

// ---------------------------------------------------------------- a villager's way home
{
  // home behind a wall: the straight line runs into it, the way round is 6 blocks to the side
  const hx = X + 6, hz = Z, wallX = X + 3;
  for (let dz = -5; dz <= 5; dz++) for (let h = 1; h <= 3; h++) w().set(wallX, Y + h, Z + dz, B.stone, 0);
  const pts = route(w(), { from: [X + 0.5, Y + 1, Z + 0.5], to: [hx + 0.5, Y + 1, hz + 0.5], near: 0.6 });
  check('a route goes round the wall', !!pts && pts.length >= 2 && pts.some(([px, , pz]) => Math.abs(pz - Z) > 5), JSON.stringify(pts));
  check('…and never through it', !!pts && pts.every(([px, , pz]) => !(Math.floor(px) === wallX && Math.abs(Math.floor(pz) - Z) <= 5)));
  check('no route through solid rock: null, not a wrong one', route(w(), { from: [X + 0.5, Y + 1, Z + 0.5], to: [X + 0.5, Y - 6, Z + 0.5], near: 0.6, max: 400 }) === null);
  // the villager: night, home behind the wall, the square on this side
  S().mobs.length = 0;
  const spawning = d.sched.systems('host').find((s) => s.name === 'spawning'), when = spawning.when;
  spawning.when = () => false;
  const v = d.spawnMob('villager', X + 0.5, Y + 1, Z + 0.5);
  Object.assign(v, { village: 'test', house: 0, prof: 'farmer', home: [hx, Y + 1, hz], square: [X + 0.5, Z + 0.5], name: 'Test' });
  S().mobs.push(v);
  S().time = 0.9; S().timeLock = true;
  run(g, 25);
  spawning.when = when; S().timeLock = false;
  const dist = Math.hypot(v.x - (hx + 0.5), v.z - (hz + 0.5));
  check('a villager walled off from home asks for a route and gets home', dist < 1.5 && v.routes >= 1, `${dist.toFixed(1)} blocks off, ${v.routes || 0} routes`);
  check('…through the simulation\'s count of jobs', w().sim.stats.kinds.route >= 1);
  S().mobs.length = 0;
}

// ---------------------------------------------------------------- the main thread's reads
{
  // a creature's physics reads the same chunk again and again: the world keeps the chunk the last read found
  const n = 200000;
  const t0 = cpuMs();
  let s = 0;
  for (let i = 0; i < n; i++) s += w().get(X + (i & 7), Y + (i & 3), Z + ((i >> 3) & 7));
  const ms = cpuMs() - t0;
  console.log(`  ${n} reads in one chunk: ${ms.toFixed(1)} ms`);
  check('reads of the world stay quick (200,000 under 60 ms)', ms < 60 && s > 0, `${ms.toFixed(1)} ms`);
  // and stay right as chunks load and unload (the kept chunk goes with them)
  const c = w().chunkAt(X, Z), key = c.key;
  w().chunks.delete(key);
  const gone = w().get(X, Y, Z);
  w().chunks.set(key, c);
  check('a read after its chunk unloads says "not loaded", and sees it again when it\'s back', gone === -1 && w().get(X, Y, Z) === c.blocks[0] * 0 + w().get(X, Y, Z) && w().get(X, Y, Z) >= 0);
}

// ---------------------------------------------------------------- distance tiers: the same days, less work
// Two days of game time in two fresh worlds, tiers off then on (sim/tiers.js, mobs.js farTiers): a field of
// grain by the player, one 74 blocks off, a tree felled 80 blocks off and fires burning 100 off.
// Far work is summarised with tiers on (bigger, rarer steps), so the far field ripens as fast, the leaves
// wither, the fires burn as long, in fewer turns. (How far fire spreads is chance; the turns cover the time
// since the last, so its odds are kept: bots/cragmoor-fire.mjs plays spreading fires.)
{
  const STEP = 0.1;     // (10 steps a game second: two days in reach of a bot; crops and fire step by time)
  async function days(on, n) {
    const g = await startGame(), d = g.debug, S = d.S, w = d.world;
    run(g, 1); w.radius = 8; run(g, 6);
    const [X, Y, Z] = flatSpot(d, { clear: 2 });
    S.setMode?.('creative'); d.setWeather?.('clear', { now: true }); S.time = 0.3; S.timeLock = true;
    d.sched.systems('host').find((x) => x.name === 'spawning').when = () => false; S.mobs.length = 0;
    const H = Y + 12;
    const field = (x0, z0) => {
      const cells = [];
      for (let dz = 0; dz < 9; dz++) for (let dx = 0; dx < 10; dx++) {
        const x = x0 + dx, z = z0 + dz;
        w.set(x, H - 1, z, B.stone, 0);
        if (dz === 4) { w.set(x, H, z, B.water, 0); continue; }
        w.set(x, H, z, B.farmland, 1); w.set(x, H + 1, z, B.grain0, 0);
        S.growers[`${x},${H + 1},${z}`] = 30 + Math.random() * 40;
        cells.push([x, H + 1, z]);
      }
      return cells;
    };
    const near = field(X + 2, Z + 2), far = field(X + 74, Z - 4);
    // far fires that burn where they're lit (Fire spreads off: no chance in it) for 20 seconds each
    S.fireSpread = false;
    const floor = [], fx = X - 104, fz = Z - 4;
    for (let dz = 0; dz < 8; dz++) for (let dx = 0; dx < 8; dx++) { w.set(fx + dx, H, fz + dz, B.ashplanks, 0); floor.push([fx + dx, H, fz + dz]); }
    for (let i = 0; i < 16; i++) { const x = fx + (i % 8), z = fz + (i >> 3) * 7; d.fire.setFire(x, H + 1, z); }
    run(g, 0.05);
    for (const k of d.fire.queue()) S.fires[k] = 20;
    const lit = d.fire.queue().length;
    const tx = X - 4, tz = Z + 80, leaves = [];
    for (let h = 0; h < 5; h++) w.set(tx, H + h, tz, B.ashlog, 0);
    for (let dy = 3; dy <= 5; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (dx || dz) { w.set(tx + dx, H + dy, tz + dz, B.ashleaves, 0); leaves.push([tx + dx, H + dy, tz + dz]); }
    for (let h = 0; h < 5; h++) w.set(tx, H + h, tz, 0, 0);
    d.logGone(tx, H + 4, tz);
    const loaded = [near[0], far[0], floor[0], leaves[0]].every(([x, y, z]) => w.get(x, y, z) >= 0);
    d.setFarTiers(on); d.setTiers(on);
    const v0 = d.fire.stats.visits;
    const ripe = (cells) => cells.filter(([x, y, z]) => w.get(x, y, z) === B.grain3).length;
    const out = { loaded, lit, nearArea: 0, farArea: 0, planks: 0, fires: 0, leaves: 0, fireOut: null };
    for (let t = 0; t < n * 720; t += 1) {
      for (let i = 0; i < 1 / STEP; i++) g.game.update(STEP, g.k);
      if (t < 300) { out.nearArea += ripe(near); out.farArea += ripe(far); }
      if (out.fireOut == null && !d.fire.queue().length) out.fireOut = t + 1;
    }
    out.near = ripe(near); out.far = ripe(far);
    out.planks = floor.filter(([x, y, z]) => w.get(x, y, z) === B.ashplanks).length;
    out.fires = d.fire.queue().length;
    out.leaves = leaves.filter(([x, y, z]) => w.get(x, y, z) === B.ashleaves).length;
    out.visits = d.fire.stats.visits - v0;
    d.setFarTiers(false); d.setTiers(false);
    return out;
  }
  const off = await days(false, 2), on = await days(true, 2);
  const show = (r) => `far field ${r.farArea} ripe-seconds (near ${r.nearArea}), ${r.leaves} leaves left, ${r.lit} fires out after ${r.fireOut} s in ${r.visits} turns`;
  console.log(`  two days, tiers off: ${show(off)}`);
  console.log(`  two days, tiers on:  ${show(on)}`);
  check('the test\'s far places are loaded (the tiers have something to summarise)', off.loaded && on.loaded);
  check('every crop ripens in both, near and far', off.near === 80 && off.far === 80 && on.near === 80 && on.far === 80, `${off.near}/${off.far} vs ${on.near}/${on.far}`);
  check('the far field ripens as fast with tiers on (its first 5 minutes within 15%)', Math.abs(on.farArea - off.farArea) <= 0.15 * off.farArea, `${on.farArea} vs ${off.farArea}`);
  check('the far tree\'s leaves wither in both', off.leaves === 0 && on.leaves === 0, `${off.leaves} vs ${on.leaves}`);
  check('far fires lit for 20 seconds burn that long in both (within a far turn, 4 s)', off.lit >= 6 && on.lit === off.lit && off.fireOut >= 19 && off.fireOut <= 23 && Math.abs(on.fireOut - off.fireOut) <= 4,
    `${off.lit} fires, out after ${off.fireOut} and ${on.fireOut} s`);
  check('…in fewer fire turns (the host\'s work)', on.visits < off.visits * 0.5, `${on.visits} vs ${off.visits}`);
}

done();
