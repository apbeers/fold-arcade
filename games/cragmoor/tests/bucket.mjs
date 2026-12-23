// Cragmoor: buckets. Made of copper, filled from still water, poured beside a farm, alone and as a guest; and a lake
// closes over where one was filled.
//
//   node games/cragmoor/tests/bucket.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { startGame, run, flatSpot, twoPhones } from './lib/cragmoor.mjs';
import { B, I, RECIPES, SOLID } from '../defs.js';
import { countItem } from '../inventory.js';

const made = RECIPES.find((r) => r.out === I.bucket);
check('a bucket is made of copper ingots at a forge', made?.at === 'forge' && made.ins.length === 1 && made.ins[0][0] === I.copper);

// Look at the middle of the top of the block at x, y, z
const lookAt = (P, x, y, z) => { const v = [x + 0.5 - P.x, y + 1 - (P.y + 1.62), z + 0.5 - P.z]; P.yaw = Math.atan2(-v[0], -v[2]); P.pitch = Math.atan2(v[1], Math.hypot(v[0], v[2])); };
// A flat stone floor round the player at height y, air above
function floor(w, cx, y, cz) {
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
    for (let up = 5; up > 0; up--) w.set(cx + dx, y + up, cz + dz, 0, 0, { quiet: true });
    w.set(cx + dx, y, cz + dz, B.stone, 0, { quiet: true }); w.set(cx + dx, y - 1, cz + dz, B.stone, 0, { quiet: true });
  }
}
const hand = (P, id, n = 1) => { P.inv[P.hand] = id == null ? null : { id, n, dmg: 0 }; };
const level = (w, x, y, z) => (w.get(x, y, z) === B.water ? w.getMeta(x, y, z) & 15 : -1);

// ---------------------------------------------------------------- alone
{
  const g = await startGame(), d = g.debug, w = d.world, S = d.S, P = S.player;
  S.setMode('peaceful');
  const [x, y, z] = flatSpot(d), X = Math.floor(x), Z = Math.floor(z);
  floor(w, X, y, Z);
  Object.assign(P, { x: X + 0.5, y: y + 1, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
  P.inv.fill(null);
  const use = (tx, ty, tz) => { S.mobs = []; lookAt(P, tx, ty, tz); run(g, 0.05); g.tap('x'); run(g, 0.05); };

  // a pool of 3 by 3
  for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) w.set(X + i, y, Z - 2 - j, B.water, 0, { quiet: true });
  hand(P, I.bucket, 3);
  use(X, y, Z - 3);
  check('X with an empty bucket on water fills one of the stack', countItem(P.inv, I.bucket) === 2 && countItem(P.inv, I.waterbucket) === 1);
  run(g, 3);
  let still = 0;
  for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) still += level(w, X + i, y, Z - 2 - j) === 0;
  check('…and the pool closes over where it was', still === 9, `${still}/9`);

  // a farm with a hole beside it
  w.set(X + 2, y, Z, B.farmland, 0); w.set(X + 2, y + 1, Z, B.grain0, 0);
  w.set(X + 2, y, Z + 1, 0, 0);
  P.inv.fill(null); hand(P, I.waterbucket);
  use(X + 2, y, Z);
  check('poured on a crop it stays in the bucket, and the crop stays', w.get(X + 2, y + 1, Z) === B.grain0 && P.inv[P.hand]?.id === I.waterbucket);
  use(X + 2, y, Z + 1);
  check('X with a full bucket pours it into the hole, and leaves the empty bucket in your hand', level(w, X + 2, y, Z + 1) === 0 && P.inv[P.hand]?.id === I.bucket && !countItem(P.inv, I.waterbucket));
  run(g, 1);
  check('…the soil beside it is wet, and the water stays in its hole', (w.getMeta(X + 2, y, Z) & 1) === 1 && w.get(X + 1, y + 1, Z + 1) === 0);

  // poured on open ground it runs; only where it starts can it be taken back, and then all of it goes
  w.set(X + 2, y + 1, Z, 0, 0); w.set(X + 2, y, Z, B.stone, 0); w.set(X + 2, y, Z + 1, B.stone, 0);
  for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) w.set(X + i, y, Z - 2 - j, B.stone, 0, { quiet: true });
  P.inv.fill(null); hand(P, I.waterbucket);
  use(X, y, Z + 3);
  run(g, 0.6);
  P.y = y + 3; P.frozen = true;
  check('on open ground it runs', level(w, X, y + 1, Z + 3) === 0 && level(w, X + 1, y + 1, Z + 3) === 1);
  run(g, 3);
  P.frozen = false; Object.assign(P, { x: X + 0.5, y: y + 1, z: Z + 0.5, vy: 0 });
  use(X, y, Z + 3);
  run(g, 6);
  let wet = 0;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) wet += w.get(X + i, y + 1, Z + j) === B.water;
  check('taken back where it starts, all that ran goes too', countItem(P.inv, I.waterbucket) === 1 && wet === 0, `${wet} wet, hand ${P.inv[P.hand]?.id}`);

  // in Creative pouring never empties it
  S.setMode('creative');
  use(X, y, Z + 3);
  check('in Creative the bucket stays full', level(w, X, y + 1, Z + 3) === 0 && P.inv[P.hand]?.id === I.waterbucket);
}

// ---------------------------------------------------------------- a guest
{
  const { startGame: startPhone, both, until, joinUp } = twoPhones();
  const host = await startPhone(4242), guest = await startPhone(777);
  host.debug.S.setMode('peaceful');
  await joinUp(host, guest);
  await until(host, guest, () => !guest.debug.S.player.frozen, 15);
  if (guest.debug.S.ui) guest.tap('a');
  guest.debug.S.ui = null; guest.debug.S.joining = null;
  await both(host, guest, 0.5);
  const hw = host.debug.world, gw = guest.debug.world, P = guest.debug.S.player, HP = host.debug.S.player;
  const X = Math.floor(P.x), y = Math.floor(P.y) - 1, Z = Math.floor(P.z);
  HP.x += 7; HP.frozen = true;
  floor(hw, X, y, Z);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) hw.set(X + i, y, Z - 2 - j, B.water, 0, { quiet: true });
  hw.set(X + 2, y, Z + 1, 0, 0);
  hw.set(X + 2, y, Z, B.farmland, 0);
  Object.assign(P, { x: X + 0.5, y: y + 1, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
  await until(host, guest, () => gw.get(X, y, Z - 2) === B.water && gw.get(X + 2, y, Z + 1) === 0, 8);
  P.inv.fill(null); hand(P, I.bucket);
  const use = async (tx, ty, tz) => { host.debug.S.mobs = []; guest.debug.S.mobs = []; lookAt(P, tx, ty, tz); await both(host, guest, 0.1); guest.tap('x'); await both(host, guest, 0.2); };
  await use(X, y, Z - 2);
  check('a guest fills a bucket', P.inv[P.hand]?.id === I.waterbucket, `hand ${P.inv[P.hand]?.id}`);
  check('…and the pool closes over for both', await until(host, guest, () => level(hw, X, y, Z - 2) === 0 && level(gw, X, y, Z - 2) === 0, 5));
  await use(X + 2, y, Z + 1);
  check('a guest pours it, the host’s world has it and the soil gets wet', await until(host, guest, () => level(hw, X + 2, y, Z + 1) === 0 && (hw.getMeta(X + 2, y, Z) & 1) === 1 && (gw.getMeta(X + 2, y, Z) & 1) === 1, 5) && P.inv[P.hand]?.id === I.bucket);
}
done();
