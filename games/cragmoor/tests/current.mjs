// Cragmoor: running water carries what's in it: things on the ground, creatures, boats and players, round corners and
// down a drop; still water carries nothing; you can swim against it; and a guest is carried too.
//
//   node games/cragmoor/tests/current.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { startGame, run, flatSpot, twoPhones } from './lib/cragmoor.mjs';
import { B, I } from '../defs.js';

const f = (n) => n.toFixed(1);
{
  const g = await startGame(), d = g.debug, w = d.world, S = d.S, P = S.player;
  S.setMode('peaceful');
  const [x, y, z] = flatSpot(d), X = Math.floor(x), Z = Math.floor(z);
  const empty = () => { S.loose = []; S.mobs = []; };
  const away = () => Object.assign(P, { x: X + 0.5, y: y + 1, z: Z + 12.5, vx: 0, vy: 0, vz: 0 });
  // A ditch one deep along +x at Z: a source, 7 blocks of running water, then a hole 3 deep. Walls 2 above the ground,
  // so nothing climbs out.
  for (let i = -1; i <= 9; i++) for (const s of [-1, 1]) for (let u = 1; u <= 2; u++) w.set(X + i, y + u, Z + s, B.stone, 0);
  for (let u = 1; u <= 2; u++) { w.set(X - 1, y + u, Z, B.stone, 0); w.set(X + 9, y + u, Z, B.stone, 0); }
  for (let i = 0; i <= 8; i++) w.set(X + i, y, Z, 0, 0);
  for (let u = 1; u <= 3; u++) w.set(X + 8, y - u, Z, 0, 0);
  away();
  w.set(X, y, Z, B.water, 0);
  run(g, 5);
  check('the ditch runs to its end', w.get(X + 7, y, Z) === B.water && (w.getMeta(X + 7, y, Z) & 15) === 7);

  // the drop is shut first: everything comes to the end and stays
  w.set(X + 8, y, Z, B.stone, 0);
  run(g, 1); empty();
  const item = d.dropLoose(I.iron, X + 0.6, y + 0.2, Z + 0.5, 3), cow = d.spawnMob('cow', X + 1.5, y + 0.1, Z + 0.5, { kept: true });
  S.mobs = [cow];
  run(g, 8);
  check('a dropped thing is carried to the end', S.loose.includes(item) && item.n === 3 && item.x > X + 7 && item.x < X + 8, `${f(item.x - X)}`);
  check('…and a cow', cow.x > X + 6, f(cow.x - X));
  empty();
  Object.assign(P, { x: X + 0.5, y: y + 0.1, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
  const food = P.exhaust;
  run(g, 8);
  check('…and you, without it making you hungry', P.x > X + 6.5 && P.exhaust - food < 0.02, `${f(P.x - X)}, ${P.exhaust - food}`);
  Object.assign(P, { x: X + 4.5, vx: 0, yaw: Math.PI / 2 });                // (facing -x, back up it)
  g.ctl.y = -1; run(g, 1.5); g.ctl.y = 0;
  check('you can swim against it', P.x < X + 4, f(P.x - X));
  away();

  // the drop open: things and creatures go down it, and stay down
  w.set(X + 8, y, Z, 0, 0);
  run(g, 3); empty();
  const it2 = d.dropLoose(I.iron, X + 4.5, y + 0.2, Z + 0.5, 1), hen = d.spawnMob('pig', X + 4.5, y + 0.1, Z + 0.5, { kept: true });
  S.mobs = [hen];
  run(g, 10);
  check('over a drop it falls to the bottom', it2.x > X + 8 && it2.y < y - 2, `${f(it2.x - X)}, ${f(it2.y - y)}`);
  check('…and so does a creature, not swimming back up', hen.x > X + 7.9 && hen.y < y - 1, `${f(hen.x - X)}, ${f(hen.y - y)}`);
  empty();

  // round a corner
  for (let i = 0; i <= 8; i++) for (let u = 0; u <= 3; u++) w.set(X + i, y - u, Z, B.stone, 0);
  const Zc = Z - 6;
  for (let i = 0; i <= 3; i++) w.set(X + i, y, Zc, 0, 0);
  for (let j = 1; j <= 3; j++) w.set(X + 3, y, Zc - j, 0, 0);
  w.set(X, y, Zc, B.water, 0);
  run(g, 4);
  const turn = d.dropLoose(I.iron, X + 0.5, y + 0.2, Zc + 0.5, 1);
  run(g, 8);
  check('it goes round a corner', turn.x > X + 3 && turn.z < Zc - 2, `${f(turn.x - X)}, ${f(turn.z - Zc)}`);
  empty();

  // a boat, in a ditch 2 wide
  for (let i = 0; i <= 7; i++) for (const j of [8, 9]) w.set(X + i, y, Z + j, 0, 0);
  for (const j of [8, 9]) w.set(X, y, Z + j, B.water, 0);
  run(g, 4);
  const boat = d.spawnMob('boat', X + 1, y + 0.3, Z + 9, { kept: true });
  S.mobs = [boat];
  run(g, 8);
  check('an empty boat drifts down a wider ditch', boat.x > X + 5, f(boat.x - X));
  empty();

  // a lake is still
  for (let i = -3; i <= 3; i++) for (let j = 0; j < 7; j++) w.set(X + i, y, Zc - 6 - j, B.water, 0, { quiet: true });
  const lies = d.dropLoose(I.iron, X + 0.5, y + 0.2, Zc - 8.5, 1);
  run(g, 5);
  check('still water carries nothing', Math.abs(lies.x - X - 0.5) < 0.01 && Math.abs(lies.z - (Zc - 8.5)) < 0.01);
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
  const X = Math.floor(P.x), y = Math.floor(P.y) - 1, Z = Math.floor(P.z) - 3;
  HP.z += 7; HP.frozen = true; host.debug.S.mobs = [];
  for (let i = 0; i <= 6; i++) hw.set(X + i, y, Z, 0, 0);
  hw.set(X, y, Z, B.water, 0);
  await until(host, guest, () => gw.get(X + 6, y, Z) === B.water, 8);
  Object.assign(P, { x: X + 0.5, y: y + 0.1, z: Z + 0.5, vx: 0, vy: 0, vz: 0 });
  const it = host.debug.dropLoose(I.iron, X + 3.5, y + 0.2, Z + 0.5, 1);
  it.wait = 99;                                          // (nobody picks it up meanwhile)
  await both(host, guest, 3);
  check('a guest is carried', P.x > X + 3, f(P.x - X));
  const seen = guest.debug.S.loose.find((l) => l.id === it.id);
  check('…and sees things carried', seen && it.x > X + 5.5 && Math.abs(seen.x - it.x) < 1, `${f(it.x - X)}, seen ${seen && f(seen.x - X)}`);
}
done();
