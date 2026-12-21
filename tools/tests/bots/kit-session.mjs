// Contract of kit/session.js (k.net.session, k.net.Smooth), in plain Node over fake links
// (lib/fakenet.mjs): a host invites, guests join and get numbers 1, 2, …, each learns who else is there;
// messages to everyone and to one player (guest to guest goes through the host); a guest that leaves is
// announced to the rest; the host going ends it for the guests; `connected` and `max`; Smooth blends
// positions between updates, turning angles the short way round.
//
//   node tools/tests/bots/kit-session.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { fakeNet } from '../lib/fakenet.mjs';
import { Smooth } from '../../../kit/session.js';

const types = (msgs) => msgs.map((m) => `${m.type}:${m.from}`).join(' ');
const host = fakeNet().session({ max: 3, info: { name: 'Host' } });
const g1 = fakeNet().session({ info: { name: 'Ash' } }), g2 = fakeNet().session({ info: { name: 'Bo' } });

{
  const [id1, me1] = await Promise.all([host.invite(), g1.join()]);
  check('the first guest is player 1, on both sides', id1 === 1 && me1 === 1 && host.isHost && !g1.isHost && host.me === 0);
  const [id2, me2] = await Promise.all([host.invite(), g2.join()]);
  check('the second is player 2', id2 === 2 && me2 === 2);
  const hj = host.poll(), j1 = g1.poll(), j2 = g2.poll();
  check('the host hears both join, with their info', types(hj) === 'join:1 join:2' && hj[0].data.name === 'Ash', types(hj));
  check('the first guest hears the second join', types(j1) === 'join:2', types(j1));
  check('a guest who joins later knows who is already there', g2.peers.get(0)?.name === 'Host' && g2.peers.get(1)?.name === 'Ash' && g2.count === 3, JSON.stringify([...g2.peers]));
  check('connected on every side', host.connected && g1.connected && g2.connected);
  let full = null; try { await host.invite(); } catch (e) { full = e.message; }
  check('a session holds no more than max players', /3/.test(full || ''), full);
  let notHost = null; try { await g1.invite(); } catch (e) { notHost = e.message; }
  check('only the host can invite', /host/.test(notHost || ''), notHost);
}
{
  g1.send('chat', { text: 'hi all' });
  const h = host.poll(), b = g2.poll();
  check('a guest’s message to everyone reaches the host and the other guest, from them', h[0]?.type === 'chat' && h[0].from === 1 && b[0]?.data.text === 'hi all' && b[0].from === 1, JSON.stringify([h, b]));
  g1.send('psst', 7, 2);
  const h2 = host.poll(), b2 = g2.poll();
  check('a message to one guest goes only to them (through the host)', !h2.length && b2.length === 1 && b2[0].data === 7 && b2[0].from === 1, JSON.stringify([h2, b2]));
  host.send('tick', 1, 1);
  check('the host can talk to one guest', g1.poll()[0]?.type === 'tick' && !g2.poll().length);
}
{
  g2.close();
  const h = host.poll(), a = g1.poll();
  check('a guest leaving is announced to the host and the others', types(h) === 'leave:2' && types(a) === 'leave:2' && !g1.peers.has(2), `${types(h)} / ${types(a)}`);
  host.close();
  const end = g1.poll();
  check('the host leaving ends it for the guests', types(end) === 'end:0' && !g1.open && !g1.connected, types(end));
  check('a closed session sends nothing and is not connected', (host.send('x', 1), !host.connected && !host.open));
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
