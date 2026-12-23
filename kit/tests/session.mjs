// Contract of a room's messages (kit/online.js) and of kit/smooth.js, in plain Node with the kit's rooms over an
// in-memory server (lib/fakecloud.mjs): the host is the hub, everyone learns who is there,
// messages to everyone and to one player (guest to guest goes through the host), a guest that leaves is
// announced to the rest, `connected`; Smooth blends positions between updates, turning angles the short way
// round. Hosts changing hands, refusals and the real server: kit/tests/online.mjs.
//
//   node kit/tests/session.mjs

import '../../tools/tests/lib/clock.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';
import { fakeHub } from '../../tools/tests/lib/fakecloud.mjs';
import { Smooth } from '../smooth.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const types = (msgs) => msgs.map((m) => `${m.type}:${m.from}`).join(' ');
const hub = fakeHub();
const A = hub.online('t', 'Host'), B = hub.online('t', 'Ash'), C = hub.online('t', 'Bo');
const world = await A.create({ name: 'Room' });
const host = A.enter(world.id, { info: { name: 'Host' } });
await host.ready;
const g1 = B.enter(world.id, { info: { name: 'Ash' } });
await g1.ready; await sleep(150);
const g2 = C.enter(world.id, { info: { name: 'Bo' } });
await g2.ready; await sleep(150);
const id = (r) => r.me;
{
  const hj = host.poll().filter((m) => m.type === 'join'), j1 = g1.poll().filter((m) => m.type === 'join'), j2 = g2.poll().filter((m) => m.type === 'join');
  check('the host hears both join, with their info', types(hj) === `join:${id(g1)} join:${id(g2)}` && hj[0].data.name === 'Ash', types(hj));
  check('the first guest hears the host and then the second join', types(j1) === `join:${id(host)} join:${id(g2)}`, types(j1));
  check('a guest who joins later knows who is already there', g2.peers.get(id(host))?.name === 'Host' && g2.peers.get(id(g1))?.name === 'Ash' && g2.count === 3, JSON.stringify([j2, [...g2.peers]]));
  check('connected on every side', host.isHost && !g1.isHost && host.connected && g1.connected && g2.connected);
}
{
  g1.send('chat', { text: 'hi all' }); await sleep(150);
  const h = host.poll(), b = g2.poll();
  check('a guest’s message to everyone reaches the host and the other guest, from them', h[0]?.type === 'chat' && h[0].from === id(g1) && b[0]?.data.text === 'hi all' && b[0].from === id(g1), JSON.stringify([h, b]));
  g1.send('psst', 7, id(g2)); await sleep(150);
  const h2 = host.poll(), b2 = g2.poll();
  check('a message to one guest goes only to them (through the host)', !h2.length && b2.length === 1 && b2[0].data === 7 && b2[0].from === id(g1), JSON.stringify([h2, b2]));
  host.send('tick', 1, id(g1)); await sleep(150);
  check('the host can talk to one guest', g1.poll()[0]?.type === 'tick' && !g2.poll().length);
}
{
  g2.close(); await sleep(200);
  const h = host.poll(), a = g1.poll();
  check('a guest leaving is announced to the host and the others', types(h) === `leave:${C.phone.device}` && types(a) === `leave:${C.phone.device}` && !g1.peers.has(C.phone.device), `${types(h)} / ${types(a)}`);
  g1.close(); await sleep(200);
  check('a closed session sends nothing and is not connected', (g1.send('x', 1), !g1.connected && !g1.open));
  host.close(); await sleep(100);
}
{
  const sm = new Smooth({ delay: 100, angles: ['yaw'] });
  sm.push(1, { x: 0, yaw: 3.0 }, 1000);
  sm.push(1, { x: 10, yaw: -3.0 }, 1100);
  const mid = sm.sample(1, 1150);
  check('Smooth blends halfway between two updates, a delay behind', Math.abs(mid.x - 5) < 1e-9, JSON.stringify(mid));
  check('…and turns the short way round', Math.abs(Math.abs(mid.yaw) - Math.PI) < 0.01, `yaw ${mid.yaw.toFixed(3)}`);
  check('nothing pushed: null', sm.sample(2, 1150) === null);
}

done();
process.exit(process.exitCode);
