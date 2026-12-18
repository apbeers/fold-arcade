// Cragmoor played together, in plain Node: two copies of the game joined by a fake link
// (the kit's Session on top, as on the phones, with the QR pairing skipped). The host's
// world and edits reach the guest; the guest's digging, hits and chest moves reach the
// host; creatures chase and hurt the guest; the guest's own world waits and comes back.
//
//   node tools/tests/bots/together.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { Session, Smooth } from '../../../kit/session.js';
import { B, I } from '../../../games/cragmoor/defs.js';
import { countItem } from '../../../games/cragmoor/inventory.js';

// ---------------------------------------------------------------- a fake pairing
class FakeLink {
  constructor() { this.queue = []; this.open = true; this.closed = false; this.ready = Promise.resolve(this); this.sent = 0; }
  send(m) { if (!this.open) return false; const s = JSON.stringify(m); this.sent += s.length; this.peer.queue.push(JSON.parse(s)); return true; }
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
      const a = new FakeLink(), b = new FakeLink();
      a.peer = b; b.peer = a;
      resolve(a); other(b);
    }),
  };
  net.session = (opts) => new Session(net, opts);
  net.Smooth = Smooth;
  return net;
}

const sleep = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function startGame(seed) {
  const g = await loadGame('cragmoor');
  g.k.net = fakeNet();
  g.debug.reset(g.k, seed);
  for (let i = 0; i < 10; i++) g.game.update(1 / 60, g.k);
  g.tap('a');
  for (let i = 0; i < 40; i++) g.game.update(1 / 60, g.k);
  return g;
}
// Run both phones side by side (and let promises settle).
async function both(h, g, secs) {
  for (let i = 0; i < secs * 60; i++) {
    h.game.update(1 / 60, h.k);
    g.game.update(1 / 60, g.k);
    if (i % 6 === 0) await sleep();
  }
}
async function until(h, g, cond, secs = 10) {
  for (let t = 0; t < secs && !cond(); t += 0.1) await both(h, g, 0.1);
  return cond();
}

const host = await startGame(4242);
const guest = await startGame(777);
const H = () => host.debug.S, Gs = () => guest.debug.S;
const HP = () => H().player, GP = () => Gs().player;
check('two games running, in different worlds', H().phase === 'play' && Gs().phase === 'play' && H().seed !== Gs().seed);

// the guest's own world, to see it again later
guest.debug.give(I.apple, 7);
const ownSeed = Gs().seed, ownApples = countItem(GP().inv, I.apple);
await both(host, guest, 0.2);

// the host changes a block before anyone joins: the guest must still see it
const [hx, hz] = [Math.floor(HP().x) + 3, Math.floor(HP().z)];
const hy = host.debug.world.surface(hx, hz) + 1;
host.debug.world.set(hx, hy, hz, B.ashplanks, 0);

// pair, with both games running while the codes go back and forth (as on the phones)
const inviting = host.debug.T.invite();
await both(host, guest, 0.5);
const joining = guest.debug.T.join();
await both(host, guest, 0.5);
await Promise.all([inviting, joining]);
check('the guest joins the host’s session', host.debug.T.host && guest.debug.T.guest && guest.debug.T.s.me === 1);
const welcomed = await until(host, guest, () => guest.debug.T.welcomed && !GP().frozen, 15);
check('the guest is welcomed into the host’s world', welcomed && Gs().seed === H().seed, `guest seed ${Gs().seed}, host ${H().seed}`);
check('the guest arrives next to the host', Math.hypot(GP().x - HP().x, GP().z - HP().z) < 4, `${Math.hypot(GP().x - HP().x, GP().z - HP().z).toFixed(1)} apart`);
await until(host, guest, () => guest.debug.world.get(hx, hy, hz) >= 0, 5);
check('the guest sees what the host built before they came', guest.debug.world.get(hx, hy, hz) === B.ashplanks);
check('the guest’s own world is what gets saved meanwhile', guest.game.save(guest.k)?.seed === ownSeed);

// edits both ways
const gx = Math.floor(GP().x) - 2, gz = Math.floor(GP().z) + 1;
const gy = guest.debug.world.surface(gx, gz) + 1;
guest.debug.world.set(gx, gy, gz, B.rubble, 0);
const sawGuest = await until(host, guest, () => host.debug.world.get(gx, gy, gz) === B.rubble, 3);
check('a block the guest places appears for the host', sawGuest);
host.debug.world.set(hx, hy, hz, 0, 0);
const sawHost = await until(host, guest, () => guest.debug.world.get(hx, hy, hz) === 0, 3);
check('a block the host breaks goes for the guest', sawHost);

// each sees the other
await both(host, guest, 0.6);
const fig = H().others?.[0];
check('the host sees the guest where they are', fig && Math.hypot(fig.x - GP().x, fig.z - GP().z) < 0.6, fig ? `${Math.hypot(fig.x - GP().x, fig.z - GP().z).toFixed(2)} off` : 'no one');
check('the guest sees the host', Gs().others?.length === 1 && Math.hypot(Gs().others[0].x - HP().x, Gs().others[0].z - HP().z) < 0.6);
check('other players are drawn as figures', guest.debug.T.figures()[0]?.type === 'friend0' && host.debug.T.figures()[0]?.type === 'friend1');

// the host's time of day and mode
host.debug.setTime(0.3);
await both(host, guest, 0.3);
check('the guest has the host’s time of day', Math.abs(Gs().time - H().time) < 0.003, `${Gs().time.toFixed(4)} vs ${H().time.toFixed(4)}`);

// creatures: the host's tusker near the guest shows up for the guest, who hits it
const tusk = host.debug.spawnMob('tusker', GP().x + 1.5, GP().y, GP().z);
H().mobs.push(tusk);
await both(host, guest, 0.5);
const seen = Gs().mobs.find((m) => m.id === tusk.id);
check('the guest sees the host’s creatures', !!seen && Math.hypot(seen.x - tusk.x, seen.z - tusk.z) < 1, seen ? `${Math.hypot(seen.x - tusk.x, seen.z - tusk.z).toFixed(2)} off` : 'not there');
const meat0 = countItem(GP().inv, 133);
for (let i = 0; i < 12 && tusk.hp > 0; i++) {
  guest.debug.T.s.send('hit', { id: tusk.id, dmg: 2, x: GP().x, z: GP().z }, 0);
  await both(host, guest, 0.1);
}
check('the guest’s hits hurt it on the host', tusk.hp <= 0);
await both(host, guest, 0.4);
check('what it drops goes to the guest', countItem(GP().inv, 133) > meat0 && !Gs().mobs.some((m) => m.id === tusk.id), `meat ${meat0} → ${countItem(GP().inv, 133)}`);

// a monster goes for the guest, not the host who stands further off
HP().x += 12;
await both(host, guest, 0.3);
const hp0 = GP().hp;
const sham = host.debug.spawnMob('shambler', GP().x + 1, GP().y, GP().z);
H().mobs.push(sham);
const hurt = await until(host, guest, () => GP().hp < hp0, 4);
check('the host’s monsters hurt the guest', hurt, `hp ${hp0} → ${GP().hp}`);
H().mobs = H().mobs.filter((m) => m !== sham);

// a chest: the guest puts something in, the host has it
const cx = gx, cz = gz + 2, cy = guest.debug.world.surface(cx, cz) + 1;
host.debug.world.set(cx, cy, cz, B.chest, 0);
H().chests[`${cx},${cy},${cz}`] = new Array(27).fill(null);
await both(host, guest, 0.3);
guest.debug.interact({ x: cx, y: cy, z: cz, id: B.chest }, guest.k);
check('the guest opens the host’s chest', Gs().ui?.screen === 'chest' && Gs().ui.chest.key === `${cx},${cy},${cz}`);
Gs().ui.chest.slots[0] = { id: I.apple, n: 2 };
await both(host, guest, 0.6);
check('what the guest puts in a chest is in it for the host', H().chests[`${cx},${cy},${cz}`]?.[0]?.id === I.apple);
Gs().ui = null;

// the host's mode
host.debug.S.setMode('creative');
await both(host, guest, 0.3);
check('the host’s game mode reaches the guest', Gs().creative === true);
Gs().setMode('survival');
check('only the host changes the mode', Gs().creative === true);
host.debug.S.setMode('survival');
await both(host, guest, 0.3);

// leaving: the guest's own world comes back, and the host keeps their things
guest.debug.give(I.torch, 5);
guest.debug.T.end('bye');
await both(host, guest, 0.5);
check('a guest who leaves is back in their own world', !guest.debug.T.s && Gs().seed === ownSeed && countItem(GP().inv, I.apple) === ownApples, `seed ${Gs().seed}, apples ${countItem(GP().inv, I.apple)}`);
check('the host sees them go', host.debug.T.s.count === 1 && !H().others.length);
const kept = Object.values(H().guests || {})[0];
check('the host keeps the guest’s bag for next time', kept && countItem(kept.inv, I.torch) === 5);
check('and saves it with the world', Object.keys(host.game.save(host.k).guests).length === 1);

// back again: their bag is waiting
await Promise.all([host.debug.T.invite(), guest.debug.T.join()]);
await until(host, guest, () => guest.debug.T.welcomed && !GP().frozen, 15);
check('a returning guest gets their bag back', Gs().seed === H().seed && countItem(GP().inv, I.torch) === 5);

// the host ends it: the guest goes home
host.debug.T.end('done');
await both(host, guest, 0.5);
check('when the host ends the game, the guest goes home', !guest.debug.T.s && Gs().seed === ownSeed && Gs().phase === 'play');
check('and the host carries on', !host.debug.T.s && H().phase === 'play' && !host.debug.world.onSet);

done();
