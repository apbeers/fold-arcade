// A host whose connection was down comes back when another phone has taken its place (kit/online.js), on rooms in memory
// (lib/fakecloud.mjs): it is told what the new host never got from it, whichever of its two ways to the server is back
// first: the socket, or the requests (its next renewal is refused). The real server's side: kit-online-drops.mjs.
//
//   node kit/tests/online-back.mjs

import '../../tools/tests/lib/clock.mjs';
import { fakeHub } from '../../tools/tests/lib/fakecloud.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const first of ['socket', 'requests']) {
  const hub = fakeHub(), a = hub.online('toy', 'Ann'), b = hub.online('toy', 'Bob');
  const w = await a.create({ name: 'Ours', max: 4 });
  const A = a.enter(w.id, {});
  await A.ready;
  await b.join((await a.invite(w.id)).code);
  const B = b.enter(w.id, {});
  await B.ready; await wait(500);
  A.poll(); B.poll();
  a.offline(true);
  await wait(200);
  A.send('n', 'built offline', undefined, { resend: true });
  await wait(4000);
  const took = B.isHost;
  if (first === 'requests') { a.phone.offline = false; await A.renew(); await wait(100); }
  a.offline(false);
  await wait(1000);
  const told = A.poll().filter((m) => m.type === 'host' && m.data.unsent);
  check(`the ${first} back first: another phone hosts, and the old host hears once what that one never got`,
    took && !A.isHost && A.hostId === B.me && told.length === 1 && JSON.stringify(told[0].data.unsent) === '[{"type":"n","data":"built offline"}]', JSON.stringify([took, A.isHost, told]));
  A.end('test over', false); B.end('test over', false);
}
done();
