// Cragmoor: dropping things, and giving them to someone else (farm.js toss, screens.js, together.js). Dragged out of
// the bag's window, with its Drop button, with Q: a stack goes whole, a half as a half, a tool with its wear; it lands
// ahead and doesn't come straight back. With two phones, both ways, also when a connection drops in the middle:
// what one had, the two of them and the ground still have, no more and no less.
//
//   node games/cragmoor/tests/drop.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { startGame, run, flatSpot, twoPhones } from './lib/cragmoor.mjs';
import { I } from '../defs.js';
import { countItem } from '../inventory.js';

const onGround = (S, id) => S.loose.filter((l) => l.item === id).reduce((n, l) => n + l.n, 0);
const held = (S, id) => (S.ui?.held?.id === id ? S.ui.held.n : 0);

// ---------------------------------------------------------------- alone: the bag
{
  const g = await startGame(), d = g.debug, S = () => d.S, P = () => S().player;
  flatSpot(d);
  S().mobs = []; S().peaceful = true;
  const cell = (kind, i) => d.cellsFor(S()).find((c) => c.kind === kind && (kind === 'drop' || c.i === i));
  // a finger on the game screen, from one place to another (in the menu's own 320 x 225)
  const finger = { x: 0, y: 0, down: false, pressed: false, released: false };
  g.k.input.pointer = () => ({ ...finger });
  const step = (o) => { Object.assign(finger, { pressed: false, released: false }, o); g.game.update(1 / 60, g.k); };
  const drag = (a, b) => { step({ x: a.x, y: a.y, down: true, pressed: true }); for (let i = 1; i <= 5; i++) step({ x: a.x + (b.x - a.x) * i / 5, y: a.y + (b.y - a.y) * i / 5 }); step({ down: false, released: true }); step({}); };
  const mid = (c) => ({ x: c.x + (c.w || c.s) / 2, y: c.y + c.s / 2 });
  const OUT = { x: 25, y: 140 };

  P().inv[12] = { id: I.iron, n: 9, dmg: 0 };
  d.openScreen(S(), 'bag');
  drag(mid(cell('bag', 12)), OUT);
  check('a stack dragged out of the window is dropped, whole', !P().inv[12] && onGround(S(), I.iron) === 9 && S().ui?.screen === 'bag', `${onGround(S(), I.iron)} of 9, ${S().ui?.screen}`);
  S().ui = null;
  const l = S().loose.find((q) => q.item === I.iron);
  run(g, 1);
  const ahead = (l.x - P().x) * -Math.sin(P().yaw) + (l.z - P().z) * -Math.cos(P().yaw);
  check('it lands ahead of you', ahead > 1.3 && ahead < 5, `${ahead.toFixed(2)} blocks`);
  run(g, 20);
  check('and stays there while you stand still', onGround(S(), I.iron) === 9 && countItem(P().inv, I.iron) === 0);
  Object.assign(P(), { x: l.x, z: l.z });
  run(g, 1);
  check('you can pick it up again by walking over it', countItem(P().inv, I.iron) === 9 && onGround(S(), I.iron) === 0, `${countItem(P().inv, I.iron)}`);

  // against a wall: at your feet, but not straight back
  d.dropLoose(I.gel, P().x, P().y, P().z, 3);
  const w = S().loose.find((q) => q.item === I.gel);
  Object.assign(w, { by: 'me', age: 0 });
  run(g, 2);
  check('one that landed at your feet isn’t back in the bag at once', onGround(S(), I.gel) === 3);
  run(g, 4);
  check('…but can be had after a moment', countItem(P().inv, I.gel) === 3);

  // half a stack, taken with X, dragged out; a tool keeps its wear
  P().inv.fill(null); S().loose = [];
  P().inv[12] = { id: I.coal, n: 9, dmg: 0 };
  d.openScreen(S(), 'bag');
  S().ui.cursor = d.cellsFor(S()).findIndex((c) => c.kind === 'bag' && c.i === 12);
  g.tap('x');
  check('(X takes half)', held(S(), I.coal) === 5);
  drag(mid(cell('bag', 20)), OUT);
  check('a half dragged out goes as a half', onGround(S(), I.coal) === 5 && P().inv[12]?.n === 4 && !S().ui.held, `${onGround(S(), I.coal)} on the ground, ${P().inv[12]?.n} left`);
  P().inv[13] = { id: I.hoe, n: 1, dmg: 7 };
  drag(mid(cell('bag', 13)), mid(cell('drop')));
  check('dragged onto Drop works too, wear and all', S().loose.find((q) => q.item === I.hoe)?.dmg === 7 && !P().inv[13]);
  // a drag that ends inside the window but on no slot moves nothing; a plain tap outside closes
  drag(mid(cell('bag', 12)), { x: 60, y: 192 });
  check('let go inside the window, nothing moves', P().inv[12]?.n === 4 && onGround(S(), I.coal) === 5);
  step({ ...OUT, down: true, pressed: true }); step({ down: false, released: true });
  check('a plain tap outside still closes the bag, dropping nothing', !S().ui && P().inv[12]?.n === 4 && onGround(S(), I.coal) === 5);

  // the Drop button with a controller: the slot picked last, or what you hold
  S().loose = [];
  d.openScreen(S(), 'bag');
  S().ui.cursor = d.cellsFor(S()).findIndex((c) => c.kind === 'bag' && c.i === 12);
  g.game.update(1 / 60, g.k);
  S().ui.cursor = d.cellsFor(S()).findIndex((c) => c.kind === 'drop');
  g.tap('a');
  check('the Drop button drops the slot you picked', onGround(S(), I.coal) === 4 && !P().inv[12]);
  g.tap('a');
  check('…and pressed again, with nothing there, nothing', onGround(S(), I.coal) === 4 && S().ui?.screen === 'bag');
  // out of a chest
  const slots = Array(27).fill(null); slots[2] = { id: I.copper, n: 6, dmg: 0 };
  d.openScreen(S(), 'chest', { chest: { slots } });
  drag(mid(cell('chest', 2)), OUT);
  check('dragged out of a chest: dropped, and gone from the chest', onGround(S(), I.copper) === 6 && !slots[2]);
}

// ---------------------------------------------------------------- two phones
const { hub, startGame: startPhone, both, until, joinUp } = twoPhones();
const a = await startPhone(777), b = await startPhone(778);
await joinUp(a, b);
const A = () => a.debug.S, B = () => b.debug.S;
await until(a, b, () => !B().player.frozen, 15);
if (B().ui) b.tap('a');
B().ui = null; B().joining = null;
for (const g of [a, b]) g.debug.S.peaceful = true;
const host = () => (a.debug.T.host ? a : b);
const quiet = () => { host().debug.S.mobs = []; };
// everything of a kind there is: in both bags and on the ground of whoever hosts
const all = (id) => countItem(A().player.inv, id) + countItem(B().player.inv, id) + onGround(host().debug.S, id);
const spot = (g, dx) => Object.assign(g.debug.S.player, { x: X + dx, z: Z, yaw: 0, vx: 0, vz: 0 });      // (yaw 0 looks along -z)
const X = Math.floor(A().player.x) + 0.5, Z = Math.floor(A().player.z) + 0.5;
const place = async (dxA, dxB) => { spot(a, dxA); spot(b, dxB); await both(a, b, 0.5); };
const throwAll = (g, id, n, dmg = 0) => { const P = g.debug.S.player; P.inv[0] = { id, n, dmg }; P.hand = 0; g.debug.dropHeld(true); };
const fetch = async (g, id) => { const l = host().debug.S.loose.find((q) => q.item === id); if (l) Object.assign(g.debug.S.player, { x: l.x, z: l.z }); await both(a, b, 1.5); };

for (const [from, to, how] of [[a, b, 'host to guest'], [b, a, 'guest to host']]) {
  await place(0, 8); quiet();
  throwAll(from, I.hoe, 1, 11);
  await both(a, b, 1.5);
  check(`${how}: thrown down, it’s on the ground, and not back with who threw it`, all(I.hoe) === 1 && onGround(host().debug.S, I.hoe) === 1, `${all(I.hoe)}`);
  await fetch(to, I.hoe);
  const got = to.debug.S.player.inv.find((s) => s?.id === I.hoe);
  check(`${how}: whoever walks over it has it, wear and all, once`, got?.dmg === 11 && all(I.hoe) === 1, `${JSON.stringify(got)}, ${all(I.hoe)} in all`);
  to.debug.S.player.inv.forEach((s, i, inv) => { if (s?.id === I.hoe) inv[i] = null; });
}

// a guest throws something while its connection is gone for a moment: it arrives once it's back
await place(0, 8); quiet();
b.k.online.offline(true);
await both(a, b, 0.3);
throwAll(b, I.iron, 12);
await both(a, b, 2);
b.k.online.offline(false);
await until(a, b, () => onGround(host().debug.S, I.iron) === 12, 10);
await both(a, b, 2);
check('a guest whose connection was gone a moment: what it threw lands, once', all(I.iron) === 12, `${all(I.iron)} of 12`);

// the guest walks over something as its connection goes, and never comes back: it lies there still
A().loose = [];
await place(0, 8); quiet();
b.k.online.offline(true);                       // (gone, but the host waits for it a few seconds)
a.debug.T.giveTo(b.k.online.phone.device, [[I.sunstone, 2, 0, 0]]);
await until(a, b, () => !a.debug.T.players.size, 60);
check('what was given to someone whose connection never came back lies where they stood', onGround(A(), I.sunstone) === 2, `${onGround(A(), I.sunstone)} of 2`);
// …and the guest, who threw something nobody heard of, plays on alone with it on its own ground
throwAll(b, I.copper, 5);
b.debug.T.end();
await both(a, b, 0.3);
check('thrown down offline, then on alone: it’s on the ground of your own copy', onGround(B(), I.copper) === 5 && countItem(B().player.inv, I.copper) === 0, `${onGround(B(), I.copper)} of 5`);
b.k.online.offline(false);

// the host's connection goes as it throws: another hosts, and hears of it when the first is back
b.k.online = hub.online('cragmoor', 'Bob again');
await joinUp(a, b);
await until(a, b, () => !B().player.frozen, 15);
B().ui = null; B().joining = null;
await place(0, 8); quiet();
A().loose = [];
await both(a, b, 0.5);
throwAll(a, I.silk, 7);                                // (this one the guest has seen lying there)
await both(a, b, 0.5);
a.k.online.offline(true);
throwAll(a, I.hide, 3);                                 // (this one nobody has)
await until(a, b, () => b.debug.T.host, 15);
a.k.online.offline(false);
await until(a, b, () => a.debug.T.guest && a.debug.T.welcomed && !A().player.frozen, 15);
await both(a, b, 2);
check('a host that loses its connection as it throws: the new host has both things, once each', b.debug.T.host && all(I.silk) === 7 && all(I.hide) === 3, `${all(I.silk)} of 7, ${all(I.hide)} of 3`);
// told of the same thing twice, also after someone took it
const lying = B().loose.find((l) => l.item === I.silk);
await fetch(b, I.silk);
const before = all(I.silk);
a.debug.T.s.send('drops', { x: X, y: A().player.y, z: Z, items: [[I.silk, 7, 0, lying.id]], back: 1 }, 0);
await both(a, b, 1);
check('told twice of something already picked up, it isn’t there again', countItem(B().player.inv, I.silk) === 7 && before === 7 && all(I.silk) === 7, `${all(I.silk)}`);

done();
process.exit(process.exitCode);
