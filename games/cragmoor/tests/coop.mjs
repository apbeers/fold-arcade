// Cragmoor: nothing a player has is lost. A full bag leaves what doesn't fit on the ground (alone and as a
// guest), chests nobody opened keep their loot, dying on a horse, and playing together when the host dies,
// drops off or comes back: stacks, goals, kills and the world itself carry on. (Playing together: lib/fakecloud.mjs.)
//
//   node games/cragmoor/tests/coop.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { startGame, run, flatSpot, twoPhones } from './lib/cragmoor.mjs';
import { B, I, ITEMS } from '../defs.js';
import { countItem } from '../inventory.js';

const fill = (P, id = I.saddle) => { for (let i = 0; i < P.inv.length; i++) P.inv[i] ||= { id, n: 1 }; };
const onGround = (S, id) => S.loose.filter((l) => l.item === id).reduce((n, l) => n + l.n, 0);
const target = (x, y, z, id) => ({ x, y, z, id, face: [0, 1, 0], hitY: 0.5, t: 1 });

// ---------------------------------------------------------------- alone
{
  const g = await startGame(), d = g.debug, S = () => d.S, P = () => S().player;
  const [x, y, z] = flatSpot(d);
  S().mobs = []; S().peaceful = true;
  const total = (id) => countItem(P().inv, id) + onGround(S(), id);

  // closing the bag with something in hand, and no room for it
  fill(P());
  d.openScreen(S(), 'bag');
  S().ui.held = { id: I.iron, n: 9, dmg: 0 };
  g.tap('b');
  check('closing a full bag with something in your hand puts it on the ground', !S().ui && total(I.iron) === 9, `${total(I.iron)} of 9`);
  d.openScreen(S(), 'bag');
  S().ui.held = { id: I.copper, n: 4, dmg: 0 };
  g.tap('r');
  check('…and so does going to another tab', S().ui?.screen !== 'bag' && total(I.copper) === 4, `${total(I.copper)} of 4`);
  S().ui = null;
  // the app closed while something is in your hand
  P().inv[20] = null;
  d.openScreen(S(), 'bag');
  S().ui.held = { id: I.coal, n: 5, dmg: 0 };
  check('a save made with something in your hand has it', countItem(g.game.save(g.k).player.inv, I.coal) === 5);
  S().ui = null;

  // harvests with a full bag
  fill(P());
  S().loose = [];
  const crop = ITEMS.findIndex((it) => it?.id === I.grain) >= 0 ? B.grain4 ?? null : null;
  const ripe = crop ?? (await import('../defs.js')).BLOCKS.findIndex((b) => b?.crop && b.crop.next == null);
  d.world.set(x + 1, y, z, B.farmland, 1);
  d.world.set(x + 1, y + 1, z, ripe, 0);
  d.interact(target(x + 1, y + 1, z, ripe), g.k);
  check('a crop picked with a full bag lies on the ground', S().loose.length > 0 && d.world.get(x + 1, y + 1, z) === 0, `${S().loose.length} things`);
  S().loose = [];
  d.world.set(x - 1, y + 1, z, B.berrybush, 0);
  d.interact(target(x - 1, y + 1, z, B.berrybush), g.k);
  check('so do berries', onGround(S(), I.berries) > 0);
  run(g, 3);
  check('what doesn’t fit waits on the ground beside you', onGround(S(), I.berries) > 0);
  P().inv[30] = null;
  run(g, 4);
  check('…and comes into the bag once there’s room', countItem(P().inv, I.berries) > 0 && onGround(S(), I.berries) === 0);

  // a chest from the world, broken before anyone opened it
  S().loose = []; P().inv.fill(null);
  d.world.set(x, y + 1, z + 2, B.chest, 0);
  delete S().chests[`${x},${y + 1},${z + 2}`];              // (as world generation leaves it: nobody has looked inside)
  d.breakBlock(target(x, y + 1, z + 2, B.chest), g.k);
  check('breaking a chest nobody opened drops what was in it', S().loose.some((l) => l.item !== B.chest), S().loose.map((l) => ITEMS[l.item].name).join());

  // dying on a horse
  S().peaceful = false; S().loose = [];
  const horse = d.spawnMob('horse', P().x + 1, P().y, P().z, { kept: true });
  Object.assign(horse, { tame: true, saddled: true });
  S().mobs.push(horse);
  d.mount(horse);
  run(g, 0.2);
  P().hurtT = 0;
  d.hurtPlayer(50, null, g.k, { armor: false });
  check('dying on a horse gets you off it', S().phase === 'dead' && !P().riding && !horse.rider);
  horse.x += 6;
  d.respawn();
  run(g, 0.5);
  check('…and you wake at your spawn, not back on it', Math.hypot(P().x - S().spawn[0], P().z - S().spawn[2]) < 1.5 && !P().riding);
}

// ---------------------------------------------------------------- together
const { hub, startGame: startPhone, both, until, joinUp } = twoPhones();
const host = await startPhone(4242), guest = await startPhone(777);
const H = () => host.debug.S, Gs = () => guest.debug.S, HP = () => H().player, GP = () => Gs().player;
host.debug.S.setMode('survival'); H().mobs = [];
await joinUp(host, guest);
await until(host, guest, () => !GP().frozen, 15);
if (Gs().ui) guest.tap('a');
Gs().ui = null; Gs().joining = null;
const quiet = () => { H().mobs = []; };
await both(host, guest, 0.5);
HP().x += 6; HP().frozen = true;                       // the host stands a little way off
await both(host, guest, 0.5);
const all = (id) => countItem(GP().inv, id) + countItem(HP().inv, id) + onGround(H(), id);

// loose things picked up by a guest
quiet();
const kills = Gs().stats.kills;
host.debug.dropLoose(I.iron, GP().x, GP().y, GP().z, 12);
await until(host, guest, () => countItem(GP().inv, I.iron) === 12, 4);
check('a guest walks over a stack and gets all of it', countItem(GP().inv, I.iron) === 12);
check('…and it doesn’t count as a kill', Gs().stats.kills === kills, `${kills} → ${Gs().stats.kills}`);
const hen = host.debug.spawnMob('hen', GP().x + 1.2, GP().y, GP().z);
H().mobs = [hen];
await both(host, guest, 0.3);
for (let i = 0; i < 10 && hen.hp > 0; i++) { guest.debug.T.s.send('hit', { id: hen.id, dmg: 5, x: GP().x, z: GP().z }, 0); await both(host, guest, 0.1); }
await both(host, guest, 0.4);
check('a creature the guest beats does, once', Gs().stats.kills === kills + 1, `${kills} → ${Gs().stats.kills}`);
quiet();

// a guest's full bag
fill(GP());
host.debug.dropLoose(I.copper, GP().x, GP().y, GP().z, 7);
await both(host, guest, 3);
check('a guest with a full bag leaves it on the ground', countItem(GP().inv, I.copper) === 0 && all(I.copper) === 7, `${all(I.copper)} of 7`);
const [bx, bz] = [Math.floor(GP().x) + 1, Math.floor(GP().z)], by = guest.debug.world.surface(bx, bz) + 1;
guest.debug.world.set(bx, by, bz, B.ashplanks, 0);
await both(host, guest, 0.3);
guest.debug.breakBlock(target(bx, by, bz, B.ashplanks), guest.k);
await both(host, guest, 0.5);
check('what a guest mines with a full bag falls on the ground', all(B.ashplanks) === 1, `${all(B.ashplanks)}`);
guest.debug.openScreen(Gs(), 'bag');
Gs().ui.held = { id: I.hoe, n: 1, dmg: 7 };
guest.tap('b');
await both(host, guest, 0.5);
check('and what’s in their hand as they close it, wear and all', H().loose.find((l) => l.item === I.hoe)?.dmg === 7);

// a chest: placed by the host, never opened; and one a guest breaks
const cx = bx, cz = bz + 2, cy = host.debug.world.surface(cx, cz) + 1;
HP().inv[0] = { id: B.chest, n: 2 }; HP().hand = 0;
const under = target(cx, cy - 1, cz, host.debug.world.get(cx, cy - 1, cz));
check('(the host puts a chest down)', host.debug.place(under, host.k) && host.debug.world.get(cx, cy, cz) === B.chest);
await until(host, guest, () => guest.debug.world.get(cx, cy, cz) === B.chest, 3);
guest.debug.interact(target(cx, cy, cz, B.chest), guest.k);
check('a chest the host just built is empty for the guest too', Gs().ui?.chest && Gs().ui.chest.slots.every((s) => !s));
Gs().ui.chest.slots[3] = { id: I.sunstone, n: 2 };
await both(host, guest, 0.5);
Gs().ui = null;
await both(host, guest, 0.2);
guest.debug.breakBlock(target(cx, cy, cz, B.chest), guest.k);
await both(host, guest, 0.5);
check('a chest the guest breaks is gone for the host, contents and all', !H().chests[`${cx},${cy},${cz}`] && all(I.sunstone) === 2, `${all(I.sunstone)} sunstone`);

// the host dies: the world goes on
Object.assign(HP(), { frozen: false, hurtT: 0 });
const bag = JSON.stringify(HP().inv);
host.debug.hurtPlayer(50, null, host.k, { armor: false });
host.debug.dropLoose(I.hide, HP().x, HP().y, HP().z);        // (at their feet)
const t0 = H().time, hide = host.debug.dropLoose(I.hide, GP().x + 9, GP().y + 3, GP().z);
await both(host, guest, 1);
check('while the host is dead the world goes on for everyone', H().phase === 'dead' && H().time > t0 && hide.age > 0.8, `${H().phase}, time ${t0.toFixed(4)} → ${H().time.toFixed(4)}`);
check('…and the one who fell keeps their things, and picks nothing up', HP().inv.some(Boolean) && JSON.stringify(HP().inv) === bag, JSON.stringify(HP().inv.filter(Boolean)));
// next to a friend, for either of them; someone who is down isn't offered
const friendOf = (g) => g.debug.wakeChoices().filter((c) => c.id != null);
check('the friend is a place to wake, by name', friendOf(host).length === 1 && /^Next to ./.test(friendOf(host)[0].label), host.debug.wakeChoices().map((c) => c.label).join(' | '));
Object.assign(GP(), { hurtT: 0 }); Gs().safeT = 0;
guest.debug.hurtPlayer(50, null, guest.k, { armor: false });
await until(host, guest, () => !friendOf(host).length, 5);        // (they hear of it a moment later)
check('…not while they are down too', Gs().phase === 'dead' && !friendOf(host).length && !friendOf(guest).length, `${Gs().phase} hp ${GP().hp} creative ${Gs().creative} · host sees ${friendOf(host).length}, guest sees ${friendOf(guest).length}`);
host.debug.respawn();
await both(host, guest, 1);
Object.assign(HP(), { x: HP().x + 6, y: HP().y + 1 });
await until(host, guest, () => friendOf(guest).length === 1 && Math.abs(friendOf(guest)[0].at()[0] - HP().x) < 0.5, 5);
guest.tap('down'); guest.tap('down'); guest.tap('a');
await both(host, guest, 0.5);
check('a guest wakes next to the host', Gs().phase === 'play' && GP().hp === 20 && Math.hypot(GP().x - HP().x, GP().z - HP().z) < 2, `${GP().x.toFixed(1)},${GP().z.toFixed(1)} by ${HP().x.toFixed(1)},${HP().z.toFixed(1)}`);
quiet();

// goals, on coming back to the world
Gs().goals = { wood: 1, planks: 1 }; Gs().seen = { [B.ashlog]: 1 }; Gs().placedKinds = { [B.workbench]: 1 };
guest.debug.T.end();
await both(host, guest, 0.5);
await joinUp(host, guest);
await until(host, guest, () => !GP().frozen, 15);
Gs().ui = null; Gs().joining = null;
check('a guest who comes back keeps their goals', Gs().goals?.wood === 1 && Gs().goals?.planks === 1 && Gs().placedKinds?.[B.workbench] === 1, JSON.stringify(Gs().goals));

// the host drops off: the guest hosts, and the stacks on the ground stay stacks
quiet(); H().loose = [];
host.debug.dropLoose(I.gel, GP().x + 6, GP().y, GP().z, 23);
host.debug.dropLoose(I.hoe, GP().x + 6, GP().y, GP().z + 1, 1, { dmg: 9 });
await both(host, guest, 0.6);
host.k.online.drop();
await until(host, guest, () => guest.debug.T.host, 12);
check('a new host has the stacks that lay on the ground', guest.debug.T.host && onGround(Gs(), I.gel) === 23 && Gs().loose.find((l) => l.item === I.hoe)?.dmg === 9, `${onGround(Gs(), I.gel)} of 23`);

// and handed over in good order
host.debug.T.end(); await both(host, guest, 0.5);
host.k.online = hub.online('cragmoor', 'Back again');
await joinUp(guest, host);
await until(host, guest, () => !HP().frozen, 15);
H().ui = null; H().joining = null;
await both(host, guest, 0.5);
guest.debug.dropLoose(I.silk, GP().x + 6, GP().y, GP().z, 17);
const lay = guest.debug.S.loose.length;
guest.debug.T.end();
await until(host, guest, () => host.debug.T.host, 8);
check('so does one it was handed to', lay > 0 && host.debug.T.host && onGround(H(), I.silk) === 17, `${onGround(H(), I.silk)} of 17`);

// a host whose connection is gone a while: the other takes over, and when it's back both have what each did
const mark = (g, dx) => { const x = Math.floor(GP().x) + dx, z = Math.floor(GP().z) - 4, y = g.debug.world.surface(x, z) + 1; g.debug.world.set(x, y, z, B.ashplanks, 0); return [x, y, z]; };
H().mobs = []; Gs().mobs = [];
await joinUp(host, guest);
await until(host, guest, () => !GP().frozen, 15);
Gs().ui = null; Gs().joining = null;
await until(host, guest, () => !host.debug.T.streams.size, 10);
HP().inv[5] = { id: I.gel, n: 3 };
const at = { x: HP().x, z: HP().z };
host.k.online.offline(true);
const mine = mark(host, 2);
await until(host, guest, () => guest.debug.T.host, 12);
const theirs = mark(guest, 5);
await both(host, guest, 0.5);
host.k.online.offline(false);
await until(host, guest, () => host.debug.T.guest && host.debug.T.welcomed && !HP().frozen, 15);
await until(host, guest, () => !guest.debug.T.streams.size, 10);
await both(host, guest, 1);
check('a host that lost its connection is back as a guest', host.debug.T.guest && guest.debug.T.host, `${host.debug.T.role} ${guest.debug.T.role}`);
check('…where it was, with its things, and no question asked', Math.hypot(HP().x - at.x, HP().z - at.z) < 1 && HP().inv[5]?.id === I.gel && !H().ui, `${H().ui?.screen}`);
check('…what it built while cut off is in the world for both', host.debug.world.get(...mine) === B.ashplanks && guest.debug.world.get(...mine) === B.ashplanks);
check('…and so is what the other built meanwhile', host.debug.world.get(...theirs) === B.ashplanks && guest.debug.world.get(...theirs) === B.ashplanks);

done();
process.exit(process.exitCode);
