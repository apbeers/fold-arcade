// Cragmoor: "I'm here" (together.js signal, signals.js): one tap and the others know for a minute; tapped again, over
// for everyone; over once you've found them; a friend who comes in later hears of it;
// where the beam stands over a cave; nothing at all when alone.
//
//   node games/cragmoor/tests/here.mjs

import '../../../tools/tests/lib/clock.mjs';
import { check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { twoPhones } from './lib/cragmoor.mjs';

const { startGame, both, until, joinUp } = twoPhones();
const a = await startGame(777), b = await startGame(778);
const A = () => a.debug.S, Bs = () => b.debug.S, TA = a.debug.T, TB = b.debug.T;
TA.signal();
check('alone: nothing to turn on', !TA.hereOn);
await joinUp(a, b);
await until(a, b, () => !Bs().player.frozen && A().others.some((o) => o.y > -50), 15);
if (Bs().ui) b.tap('a');
for (const g of [a, b]) Object.assign(g.debug.S, { ui: null, joining: null, peaceful: true, mobs: [] });
const X = A().player.x, Z = A().player.z;
const away = (g, dx, dz = 0) => Object.assign(g.debug.S.player, { x: X + dx, z: Z + dz, vx: 0, vz: 0, yaw: 0 });
away(a, 0); away(b, 20); await both(a, b, 1);
const idA = TA.s.me, idB = TB.s.me;

for (const [from, to, id, how] of [[TA, TB, idA, 'the host'], [TB, TA, idB, 'a guest']]) {
  await both(a, b, 1.2);
  from.signal(); await both(a, b, 0.4);
  check(`${how} taps “I’m here”: the other has it, by name`, from.hereOn && to.hereFrom(id) && !to.hereOn && to.nameOf(id).startsWith('Player'), to.nameOf(id));
  from.signal(); await both(a, b, 0.4);
  check(`${how} taps again: it’s off for everyone`, !from.hereOn && !to.hereFrom(id));
}
await both(a, b, 1.2);
TA.signal(); await both(a, b, 50);
check('it lasts…', TA.hereOn && TB.hereFrom(idA));
await both(a, b, 12);
check('…about a minute', !TA.hereOn && !TB.hereFrom(idA));
TA.signal(); await both(a, b, 0.5);
away(b, 2); await both(a, b, 1);
check('found them: the arrow goes', TA.hereOn && !TB.hereFrom(idA));
TA.signal(); away(b, 20); await both(a, b, 1.2);

// one who comes in while it's on
TA.signal(); await both(a, b, 0.3);
TB.end(); await until(a, b, () => !TA.players.size, 10);
check('nobody else left: it’s off', !TA.hereOn);
await joinUp(a, b);
await until(a, b, () => !Bs().player.frozen, 15);
Object.assign(Bs(), { ui: null, joining: null });
away(b, 20); await both(a, b, 1);
TA.signal(); TA.hereLeft = 30; await both(a, b, 0.3);
TB.here.clear();
TA.got({ type: 'join', from: idB, data: { name: 'Bob' }, rejoin: true }); await both(a, b, 0.4);
check('someone who comes back while it’s on hears of it', TB.hereFrom(TA.s.me));
TB.here.clear();
// a message this version doesn't know is let be, as versions before this one let this one be
const was = JSON.stringify([Bs().time > 0, TB.role, TA.role]);
TA.s.send('newthing', { on: 1 }); TB.s.send('newthing', { on: 1 }); await both(a, b, 0.4);
check('a message neither knows changes nothing', JSON.stringify([Bs().time > 0, TB.role, TA.role]) === was);

// what is drawn, on B's phone (the arrow itself: here.cjs, on a real page)
{
  // the beam: at their feet, or on the ground over a cave
  TB.here.set(TA.s.me, 30);
  const P = A().player, y0 = P.y;
  const tag = () => { return b.debug.tagsView(); };
  const seen = tag()?.find((t) => t.id === TA.s.me);
  check('tags: who, where, a beam', seen?.beam === 1 && Math.abs(seen.base - y0) < 0.5 && !tag().some((t) => t.id === 'me'), JSON.stringify(seen));
  const o = Bs().others.find((q) => q.id === TA.s.me), top = b.debug.world.surface(Math.floor(o.x), Math.floor(o.z));
  o.y = 20;
  check('in a cave, the beam starts on the ground above them', tag().find((t) => t.id === o.id).base === top + 1, `${tag().find((t) => t.id === o.id).base}, ground ${top}`);
  o.y = y0;
  TB.here.clear();
  check('no beam once it’s off, the name stays', tag().find((t) => t.id === o.id).beam === undefined && !!tag().find((t) => t.id === o.id).name);
  TB.signal();
  check('your own: a faint beam and no name over yourself', tag().find((t) => t.id === 'me')?.beam === 'mine' && !tag().find((t) => t.id === 'me').name);
  TB.signal();
  Bs().hideHud = true;
  check('F1 hides names', !tag()?.length);
  Bs().hideHud = false;
}
TB.end();
check('playing alone: nothing at all', b.debug.tagsView() === null);
done();
process.exit(process.exitCode);
