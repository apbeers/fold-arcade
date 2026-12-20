// Cragmoor played together, in plain Node: two copies of the game joined by a fake link
// (the kit's Session on top, as on the phones, with the QR pairing skipped) and each with a
// fake k.db. The host's world and edits reach the guest; the guest's digging, hits and chest
// moves reach the host; creatures chase and hurt the guest. Then the shared world as copies:
// the guest keeps one, both play apart, and meeting again merges them (the host's copy wins
// where both changed a block); either phone can host it; the guest's own world stays too.
//
//   node tools/tests/bots/together.mjs

import { loadGame, check, done } from '../lib/kit-stub.mjs';
import { LAND, flatSpot, levelGround } from '../lib/cragmoor.mjs';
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
// k.db in memory, as IndexedDB would keep it
function fakeDb() {
  const m = new Map();
  return {
    m, get: async (k) => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); },
    del: async (k) => { m.delete(k); }, keys: async (p = '') => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
async function startGame(seed) {
  const g = await loadGame('cragmoor');
  g.k.net = fakeNet();
  g.k.db = fakeDb();
  g.debug.reset(g.k, seed, LAND);
  for (let i = 0; i < 10; i++) { g.game.update(1 / 60, g.k); await sleep(); }
  g.tap('a'); g.tap('a'); g.tap('a');   // Singleplayer → New world: Plain (picked first) → Create
  for (let i = 0; i < 60; i++) { g.game.update(1 / 60, g.k); if (i % 5 === 0) await sleep(); }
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
// a block at a high id (defs.js: 256 up), the same on both phones, to see it travel
const HB = 4000;                  // a free one (256 up holds the game's own now)
for (const p of [host, guest]) p.debug.addBlock(HB, 'testhigh', 'Test Block', { tex: 'stonebrick' });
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
host.debug.world.set(hx, hy + 1, hz, HB, 0);

// pair, with both games running while the codes go back and forth (as on the phones)
const inviting = host.debug.T.invite();
await both(host, guest, 0.5);
const joining = guest.debug.T.join();
await both(host, guest, 0.5);
await Promise.all([inviting, joining]);
check('the guest joins the host’s session', host.debug.T.host && guest.debug.T.guest && guest.debug.T.s.me === 1);
const welcomed = await until(host, guest, () => guest.debug.T.welcomed && !GP().frozen, 15);
check('the guest is welcomed into the host’s world', welcomed && Gs().seed === H().seed && Gs().worldId === H().worldId, `guest seed ${Gs().seed}, host ${H().seed}`);
const ownId = guest.debug.worldList().find((w) => w.seed === ownSeed)?.id;
check('the guest’s own world is kept on their phone', !!ownId && !!(await guest.k.db.get(`save:${ownId}`)));
check('the guest arrives next to the host', Math.hypot(GP().x - HP().x, GP().z - HP().z) < 4, `${Math.hypot(GP().x - HP().x, GP().z - HP().z).toFixed(1)} apart`);
await until(host, guest, () => guest.debug.world.get(hx, hy, hz) >= 0, 5);
check('the guest sees what the host built before they came', guest.debug.world.get(hx, hy, hz) === B.ashplanks);
check('…a block with a high id too', guest.debug.world.get(hx, hy + 1, hz) === HB, `got ${guest.debug.world.get(hx, hy + 1, hz)}`);
check('the shared world is what the guest’s phone saves now', guest.game.save(guest.k)?.worldId === H().worldId && guest.debug.worldList()[0].shared);
// the menus: a copy of someone else's world is Multiplayer's, not Singleplayer's; the host's stays theirs
const mrow = guest.debug.multiRows().find((r) => r.copy?.id === H().worldId);
check('the guest’s copy is listed in Multiplayer, as a nearby phone’s world', mrow?.kind === 'nearby' && mrow.host === 'Host' && guest.game.save(guest.k).from?.kind === 'nearby', JSON.stringify(mrow && { kind: mrow.kind, host: mrow.host }));
check('…and not in Singleplayer, where the guest’s own world still is', !guest.debug.savedWorlds().some((w) => w.id === H().worldId) && guest.debug.savedWorlds().some((w) => w.id === ownId));
check('the host’s world is still the host’s own (Singleplayer), not a copy', host.debug.worldList().find((w) => w.id === H().worldId)?.shared && !host.game.save(host.k).from && !host.debug.multiRows().length);

// edits both ways
const gx = Math.floor(GP().x) - 2, gz = Math.floor(GP().z) + 1;
const gy = guest.debug.world.surface(gx, gz) + 1;
guest.debug.world.set(gx, gy, gz, B.rubble, 0);
const sawGuest = await until(host, guest, () => host.debug.world.get(gx, gy, gz) === B.rubble, 3);
check('a block the guest places appears for the host', sawGuest);
guest.debug.world.set(gx, gy + 1, gz, HB, 0);
check('…a block with a high id too', await until(host, guest, () => host.debug.world.get(gx, gy + 1, gz) === HB, 3));
host.debug.world.set(hx, hy + 2, hz, HB, 0);
check('…and one the host places appears for the guest', await until(host, guest, () => guest.debug.world.get(hx, hy + 2, hz) === HB, 3));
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

// ---------------------------------------------------------------- what each guest hears (sim/relevance.js)
// The host goes 300 blocks off: what it builds and the creatures round it there don't reach the guest (only
// the changed chunk's key, so the guest fetches it fresh when it comes); the guest walking over sees both.
{
  const gid = guest.debug.T.s.me;
  await both(host, guest, 0.3);
  const f = host.debug.T.players.get(gid);
  check('the guest tells the host how far it loads', f && f.r === guest.debug.world.radius, `${f?.r} vs ${guest.debug.world.radius}`);
  const back = { h: [HP().x, HP().y, HP().z], g: [GP().x, GP().y, GP().z] };
  Object.assign(HP(), { x: HP().x + 300, flying: true, vx: 0, vy: 0, vz: 0 });
  await until(host, guest, () => host.debug.world.get(HP().x, 60, HP().z) >= 0, 10);
  await both(host, guest, 1);
  const fx = Math.floor(HP().x) + 2, fz = Math.floor(HP().z), fy = host.debug.world.surface(fx, fz) + 1;
  // what the guest hears
  const heard = [], gs = guest.debug.T.s, poll = gs.poll;
  gs.poll = function () { const q = poll.call(this); for (const m of q) heard.push(m); return q; };
  host.debug.world.set(fx, fy, fz, HB, 0);
  const cow = host.debug.spawnMob('cow', HP().x - 2, fy, HP().z);
  H().mobs.push(cow);
  await both(host, guest, 0.5);
  const key = `${Math.floor(fx / 16)},${Math.floor(fz / 16)}`;
  gs.poll = poll;
  const asSet = heard.some((m) => m.type === 'b' && m.data.some((v, i) => i % 5 === 0 && v === fx && m.data[i + 2] === fz && m.data[i + 1] === fy));
  check('far from the guest, the host\'s building reaches it only as its chunk\'s key', !asSet && heard.some((m) => m.type === 'st' && m.data.includes(key)) && guest.debug.world.get(fx, fy, fz) === -1,
    heard.map((m) => m.type).join(' ').slice(0, 120));
  check('…and creatures round the host there aren\'t sent to it', !Gs().mobs.some((m) => m.id === cow.id) && H().mobs.includes(cow));
  Object.assign(GP(), { x: HP().x - 4, y: fy + 1, z: HP().z + 1, vx: 0, vy: 0, vz: 0 });
  const saw = await until(host, guest, () => guest.debug.world.get(fx, fy, fz) === HB, 10);
  check('the guest walking over sees what was built', saw, `${guest.debug.world.get(fx, fy, fz)}`);
  check('…and the creatures there', await until(host, guest, () => Gs().mobs.some((m) => m.id === cow.id), 3));
  H().mobs = H().mobs.filter((m) => m !== cow);
  [HP().x, HP().y, HP().z] = back.h; [GP().x, GP().y, GP().z] = back.g;
  HP().flying = false;
  await until(host, guest, () => host.debug.world.get(HP().x, HP().y - 1, HP().z) >= 0 && guest.debug.world.get(GP().x, GP().y - 1, GP().z) >= 0, 10);
  await both(host, guest, 0.5);
}

// ---------------------------------------------------------------- each player's own mode
// Survival or Peaceful is each player's: the host's monsters leave a Peaceful player alone (and don't
// spawn round them); other creatures they provoke hurt them gently. Creative only if the host allows it.
check('the guest keeps their own mode in the host’s world (Survival, as they last played)', !Gs().creative && !Gs().peaceful && guest.debug.playerMode() === 'survival');
host.debug.S.setMode('creative');
await both(host, guest, 0.3);
check('the host’s mode is the host’s own: the guest keeps theirs', H().creative && !Gs().creative && !Gs().peaceful);
host.debug.S.setMode('survival');
check('a guest can’t play Creative the host hasn’t allowed', Gs().setMode('creative') === false && !Gs().creative && !guest.debug.creativeAllowed());
H().guestCreative = true;
await both(host, guest, 0.3);
check('…and can once the host allows it (Options → Creative for guests)', guest.debug.creativeAllowed() && Gs().setMode('creative') === true && Gs().creative);
H().guestCreative = false;
await both(host, guest, 0.3);
check('…and plays Peaceful when the host turns it off again', !Gs().creative && Gs().peaceful, `creative ${Gs().creative}, peaceful ${Gs().peaceful}`);
const gfig = () => H().others.find((f) => f.id === guest.debug.T.s.me);
check('the host knows the guest is Peaceful', await until(host, guest, () => host.debug.playerMode(gfig()) === 'peaceful', 2) && host.debug.playerMode(HP()) === 'survival');
check('the Players tab shows each player’s mode', host.debug.T.rows().some((r) => /^Peaceful · \d+ m$/.test(r.value)) && host.debug.T.rows().some((r) => /^You/.test(r.label) && r.value === 'Survival')
  && guest.debug.T.rows().some((r) => /^You/.test(r.label) && r.value === 'Peaceful'), JSON.stringify(host.debug.T.rows().map((r) => r.value)));
// a monster next to the Peaceful guest goes for the Survival host instead
{
  const wasT = H().time;
  // on level open ground, so the monster can walk to either of them (the land round a spawn can be steep)
  const gx0 = Math.floor(GP().x), gz0 = Math.floor(GP().z);
  const spot = flatSpot(host.debug) ?? [gx0, host.debug.world.surface(gx0, gz0), gz0], [fx, fy, fz] = spot;
  levelGround(host.debug, spot);
  await both(host, guest, 0.5);
  Object.assign(GP(), { x: fx + 0.5, y: fy + 1, z: fz + 0.5, vx: 0, vy: 0, vz: 0, fallPeak: null });
  await both(host, guest, 0.3);
  const moveHost = (dx) => { HP().x = GP().x + dx; HP().z = GP().z; HP().y = host.debug.world.surface(Math.floor(HP().x), Math.floor(HP().z)) + 1; HP().vx = HP().vz = 0; };
  host.debug.setTime(0.75);
  moveHost(5); HP().hp = 20; HP().hurtT = 0;
  GP().hp = 20;
  const ghurt = [], orig = host.debug.T.hurtGuest;
  host.debug.T.hurtGuest = (...a) => { ghurt.push(a); return orig(...a); };
  const m = host.debug.spawnMob('shambler', GP().x + 1, GP().y, GP().z);
  H().mobs.push(m);
  const hostHurt = await until(host, guest, () => HP().hp < 20, 6);
  check('a monster beside a Peaceful guest leaves them be and goes for the Survival host', hostHurt && !ghurt.length && GP().hp === 20, `host hp ${HP().hp}, guest hp ${GP().hp}, hits on the guest ${ghurt.length}`);
  // spit doesn't hurt them either
  check('a monster’s spit passes a Peaceful player by', host.debug.harmPlayer(gfig(), 3, { x: GP().x, z: GP().z, monster: true }) === false && !ghurt.length);
  H().mobs = H().mobs.filter((x) => x !== m);
  // monsters spawn only near Survival players: around the Peaceful guest none come, around the host they do
  let byGuest = 0, byHost = 0;
  for (let i = 0; i < 60; i++) {
    const n0 = H().mobs.length;
    const t = host.debug.trySpawn(gfig());
    if (['shambler', 'skitter', 'spitter'].includes(t)) byGuest++;
    H().mobs.length = n0;
  }
  for (let i = 0; i < 60 && !byHost; i++) {
    const n0 = H().mobs.length;
    const t = host.debug.trySpawn(HP());
    if (['shambler', 'skitter', 'spitter'].includes(t)) byHost++;
    H().mobs.length = n0;
  }
  check('at night monsters spawn near the Survival host, never round the Peaceful guest', byGuest === 0 && byHost > 0, `guest ${byGuest}, host ${byHost}`);
  // everyone Peaceful: no monsters at all
  H().mobs.push(host.debug.spawnMob('skitter', HP().x + 3, HP().y, HP().z));
  host.debug.S.setMode('peaceful');
  await both(host, guest, 0.2);
  check('with every player Peaceful there are no monsters at all', host.debug.everyonePeaceful() && !H().mobs.some((x) => x.type === 'skitter'));
  host.debug.S.setMode('survival');
  // a provoked wild dog bites the Peaceful guest, a quarter as hard
  ghurt.length = 0;
  moveHost(30);
  const dog = host.debug.spawnMob('dog', GP().x + 1, GP().y, GP().z);
  H().mobs.push(dog);
  await both(host, guest, 0.3);
  GP().hp = 10; GP().regenT = -1e9;                       // (no health creeping back while we look)
  guest.debug.T.s.send('hit', { id: dog.id, dmg: 1, x: GP().x, z: GP().z }, 0);
  const bitten = await until(host, guest, () => GP().hp < 10, 5);
  const bite = 10 - GP().hp;
  check('a creature the Peaceful guest provoked bites back, gently (a quarter, at least half a point)', bitten && Math.abs(bite - 0.75) < 0.01 && ghurt[0]?.[3]?.gentle, `lost ${bite}, ${ghurt.length} hits on them`);
  H().mobs = H().mobs.filter((x) => x !== dog);
  // one hit never takes a Peaceful player's last heart
  await both(host, guest, 0.6);
  GP().hp = 3; GP().hurtT = 0;
  host.debug.harmPlayer(gfig(), 40, dog);
  await both(host, guest, 0.3);
  check('one hit never takes a Peaceful player’s last heart', GP().hp === 2 && Gs().phase === 'play', `hp ${GP().hp}`);
  HP().hp = 3; HP().hurtT = 0;
  host.debug.S.setMode('peaceful');
  host.debug.harmPlayer(HP(), 40, dog);
  check('…the host’s own either (one helper for every player: harmPlayer)', HP().hp === 2 && H().phase === 'play', `hp ${HP().hp}`);
  host.debug.S.setMode('survival');
  HP().hp = 20; GP().hp = 20; GP().regenT = 0;
  host.debug.T.hurtGuest = orig;
  moveHost(1.5);
  host.debug.setTime(wasT);
}
// the guest's mode is saved with them: in their copy, and what the host keeps for them
guest.debug.T.s.send('me', guest.debug.playerState(), 0);
await both(host, guest, 0.2);
check('the guest’s mode is saved with them (their copy, and the host’s note of them)', guest.game.save(guest.k).pmode === 'peaceful' && guest.game.save(guest.k).peaceful === true
  && Object.values(H().guests || {}).some((v) => v.pmode === 'peaceful'));

// the guest's copy catches up with everything the host had changed
await until(host, guest, () => !host.debug.T.streams.size, 10);
await both(host, guest, 0.3);
const hostKeys = host.debug.world.editedKeys().sort().join(' ');
check('the guest’s phone holds every chunk the host changed', hostKeys.split(' ').every((k) => guest.debug.world.editedKeys().includes(k)), `${hostKeys.split(' ').length} chunks`);

// leaving: the guest stays in the shared world, on their own copy, and the host keeps their things
guest.debug.give(I.torch, 5);
guest.debug.T.end('bye');
await both(host, guest, 0.5);
check('a guest who leaves plays on in the shared world, alone', !guest.debug.T.s && Gs().worldId === H().worldId && Gs().phase === 'play' && guest.debug.world.track);
check('the host sees them go: with everyone gone, just the host again', !host.debug.T.s && !host.debug.T.active && !H().others.length && H().phase === 'play');
const kept = Object.values(H().guests || {})[0];
check('the host keeps the guest’s bag too', kept && countItem(kept.inv, I.torch) === 5);
host.debug.T.end('done');                 // (already over: nothing happens)
await both(host, guest, 0.2);
check('when everyone has been together, the change count starts afresh', host.debug.world.changes.size === 0 && guest.debug.world.changes.size === 0);

// apart: both change things. Same spot (X): the host's will win; Y only the host; Z only the guest
const spot = (dx) => { const x = Math.floor(HP().x) + dx, z = Math.floor(HP().z) - 3; return [x, host.debug.world.surface(x, z) + 1, z]; };
const X = spot(-4), Y = spot(-6), Z = spot(-8);
host.debug.world.set(...X, B.ashplanks, 0);
host.debug.world.set(...Y, B.ashplanks, 0);
guest.debug.world.set(...X, B.rubble, 0);
guest.debug.world.set(...Z, B.rubble, 0);
// the guest also puts something in the chest from before
guest.debug.interact({ x: cx, y: cy, z: cz, id: B.chest }, guest.k);
Gs().ui.chest.slots[5] = { id: I.torch, n: 3 };
await both(host, guest, 0.1);
Gs().ui = null;
await both(host, guest, 0.5);
check('apart, each copy notes its own changes', host.debug.world.changes.size >= 2 && guest.debug.world.changes.size >= 2 && Gs().chestChanged[`${cx},${cy},${cz}`] === 1,
  `host ${host.debug.world.changes.size}, guest ${guest.debug.world.changes.size}`);

// the guest goes back to their own world for a bit
const sharedId = H().worldId;
await guest.debug.switchWorld(ownId);
await both(host, guest, 0.5);
check('the guest can switch back to their own world', Gs().worldId === ownId && Gs().seed === ownSeed && countItem(GP().inv, I.apple) === ownApples, `seed ${Gs().seed}, apples ${countItem(GP().inv, I.apple)}`);

// together again, the host hosting: merged, the host's copy winning on X
const inv2 = host.debug.T.invite();
await both(host, guest, 0.3);
const join2 = guest.debug.T.join();
await both(host, guest, 0.3);
await Promise.all([inv2, join2]);
await until(host, guest, () => guest.debug.T.welcomed && !GP().frozen, 15);
await until(host, guest, () => !host.debug.T.streams.size, 10);
await both(host, guest, 0.5);
const hw = host.debug.world, gw = guest.debug.world;
check('back together: the guest is in the shared world again', Gs().worldId === sharedId && countItem(GP().inv, I.torch) >= 5);
check('…still Peaceful, as they played there last (their own world, in between, is Survival)', Gs().peaceful && !Gs().creative);
check('what only the guest changed is in the host’s world now', hw.get(...Z) === B.rubble);
check('where both changed the same block, the host’s copy wins', hw.get(...X) === B.ashplanks && gw.get(...X) === B.ashplanks, `host ${hw.get(...X)}, guest ${gw.get(...X)}`);
check('what only the host changed reaches the guest', gw.get(...Y) === B.ashplanks && gw.get(...Z) === B.rubble);
check('the guest’s chest change is merged too', H().chests[`${cx},${cy},${cz}`]?.[5]?.id === I.torch);

// the other way round: the guest hosts the shared world, and their copy wins
host.debug.T.end('done');
await both(host, guest, 0.3);
host.debug.S.setMode('creative');                       // the joining phone was in Creative here; the other doesn't allow it
const W = spot(-10);
host.debug.world.set(...W, B.ashplanks, 0);
guest.debug.world.set(...W, B.rubble, 0);
await both(host, guest, 0.3);
const inv3 = guest.debug.T.invite();
await both(host, guest, 0.3);
const join3 = host.debug.T.join();
await both(host, guest, 0.3);
await Promise.all([inv3, join3]);
await until(host, guest, () => host.debug.T.welcomed && !HP().frozen, 15);
await both(host, guest, 0.5);
check('either phone can host the shared world: then its copy wins', host.debug.T.guest && guest.debug.T.host && H().worldId === sharedId && host.debug.world.get(...W) === B.rubble, `${host.debug.world.get(...W)}`);
check('joining in Creative where it isn’t allowed: Peaceful instead, and told so', !H().creative && H().peaceful && await until(host, guest, () => /allowed Creative/.test(H().toast?.text || ''), 3), H().toast?.text);

// the guest ending it: the other phone plays on in the world
guest.debug.T.end('done');
await both(host, guest, 0.5);
check('when the host stops, the guest plays on in the shared world', !host.debug.T.s && H().worldId === sharedId && H().phase === 'play');
check('and the host carries on', !guest.debug.T.s && Gs().phase === 'play' && !guest.debug.world.onSet);

// ---------------------------------------------------------------- rejoining from the main menu
// The other phone hosts the shared world again, this phone joins and leaves: the host's session ends,
// and from the main menu the host opens another world (it used to do nothing: a session with nobody
// left in it still counted as playing together).
{
  const inv4 = guest.debug.T.invite();
  await both(host, guest, 0.3);
  const join4 = host.debug.T.join();
  await both(host, guest, 0.3);
  await Promise.all([inv4, join4]);
  await until(host, guest, () => host.debug.T.welcomed && !HP().frozen, 15);
  host.debug.T.end('bye');
  await both(host, guest, 0.5);
  check('when its guest leaves, the hosting phone’s session ends', !guest.debug.T.s && !guest.debug.T.active && /Everyone left/.test(Gs().toast?.text || ''), Gs().toast?.text);
  Gs().toTitle();
  await both(host, guest, 0.2);
  const H2 = guest.debug.home;
  check('Main menu: Select World lists the phone’s own worlds', Gs().phase === 'title' && H2.page === 'single' && guest.debug.savedWorlds()[0]?.id === ownId, `${H2.page} ${guest.debug.savedWorlds().map((w) => w.id)}`);
  guest.tap('a');
  await until(host, guest, () => Gs().worldId === ownId && Gs().phase === 'play', 5);
  check('…and A opens one', Gs().worldId === ownId && Gs().phase === 'play' && countItem(GP().inv, I.apple) === ownApples, `${Gs().worldId} ${Gs().phase}`);
  // a join that never finished (no host answered) doesn't stop the menu either
  Gs().toTitle();
  await both(host, guest, 0.2);
  guest.debug.T.join();                              // nobody is hosting: it waits
  await both(host, guest, 0.3);
  const hanging = !!guest.debug.T.s;
  guest.debug.homePage('multi');
  const mp = guest.debug.multiRows().find((r) => r.copy?.id === sharedId);
  check('Multiplayer lists the shared world with who hosts it', mp?.kind === 'nearby' && mp.host === 'Host', JSON.stringify(mp && { kind: mp.kind, host: mp.host }));
  guest.debug.homePage('single');
  guest.tap('a');
  await until(host, guest, () => Gs().phase === 'play', 5);
  check('a hanging join is ended when you pick a world on the main menu, which opens', hanging && !guest.debug.T.s && Gs().worldId === ownId && Gs().phase === 'play');
  waiting.guest.length = 0;                            // (the fake pairing forgets the hanging join)
  // reopening the app: the main menu, nothing left over, and the newest world opens
  const data = guest.game.save(guest.k);
  const again = await loadGame('cragmoor');
  Object.assign(again.store, guest.store);
  again.k.db = guest.k.db; again.k.net = fakeNet();
  again.game.init(again.k);
  again.game.load(JSON.parse(JSON.stringify(data)), again.k, { opening: true });
  for (let i = 0; i < 10; i++) { again.game.update(1 / 60, again.k); await sleep(); }
  const ah = again.debug.home;
  check('reopened, the app shows the main menu, not playing together', again.debug.S.phase === 'title' && ah.page === 'main' && !again.debug.T.s);
  again.tap('a'); again.tap('a');                      // Singleplayer → the newest world
  for (let i = 0; i < 60 && again.debug.S.phase !== 'play'; i++) { again.game.update(1 / 60, again.k); await sleep(); }
  check('…and Singleplayer → A opens the world played last', again.debug.S.worldId === ownId && again.debug.S.phase === 'play');
}

// a world can be deleted from a phone
await guest.debug.switchWorld(sharedId);
await guest.debug.deleteWorld(ownId);
check('a world can be deleted from the phone', !guest.debug.worldList().some((w) => w.id === ownId) && !(await guest.k.db.get(`save:${ownId}`)));

done();
