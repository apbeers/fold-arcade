// Online play when connections drop (kit/online.js, kit/peer.js, kit/duo.js) against the real platform server
// (lib/platform-server.mjs; needs uv): a short drop loses nothing either way and nobody is seen leaving; a
// longer one is a leave, and coming back says what was missed; a host whose place was taken hands on what the new
// host never got; a socket that looks open but is dead is noticed; the server crashing and starting again
// ends nothing; a lockstep pair waits out a drop.
//
//   node kit/tests/online-drops.mjs

import { createVault } from '../vault.js';
import { createCloud } from '../vault-cloud.js';
import { createOnline } from '../online.js';
import { duoLink } from '../duo.js';
import { Lockstep } from '../lockstep.js';
import { startServer } from '../../tools/tests/lib/platform-server.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// (HOST_GONE_SECS: a host away longer than this loses its place, 2 s when live; a busy test machine can stall that long)
const ENV = { RATE_CODES: '500', LEASE_SECS: '4', HOST_GONE_SECS: '4', ROOM_IDLE_SECS: '30' };
let srv;
try { srv = await startServer({ env: ENV }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }

const phones = [];
function phone(name, at = srv) {
  const p = { name, sock: null, offline: false, room: null, got: [], events: [] };
  // its socket: can go dead (open, but nothing passes: a phone that changed networks), or not connect (no signal)
  class Socket extends WebSocket {
    constructor(url) { super(p.offline ? 'ws://127.0.0.1:59999' : url); p.sock = this; this.addEventListener('error', () => this.onclose?.({ code: 1006 })); }     // (Node leaves that out)
    send(d) { if (!this.dead) super.send(d); }
    set onmessage(fn) { super.onmessage = fn && ((e) => { if (!this.dead) fn(e); }); }
  }
  p.cloud = createCloud(createVault({ local: null, idb: null, report: false }), { url: at.url, sockMaxWait: 500, socket: Socket });
  p.cloud.setName(name);
  p.online = createOnline({ cloud: p.cloud, game: 'meet' });
  p.enter = async (id) => { p.room = p.online.enter(id, { info: { tag: name } }); p.room.pongMs = 3000; await p.room.ready; };
  p.cut = (secs) => { p.offline = true; p.sock.close(); return wait(secs * 1000).then(() => { p.offline = false; }); };
  p.step = () => { if (p.room) for (const m of p.room.poll()) (['join', 'leave', 'host', 'end'].includes(m.type) ? p.events : p.got).push(m); };
  p.numbers = () => p.got.filter((m) => m.type === 'n').map((m) => m.data).join();
  phones.push(p);
  return p;
}
const spin = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) { for (const p of phones) p.step(); await wait(16); } return cond(); };
const run = (ms) => spin(() => false, ms);
// (three times what it takes at rest: it goes on as soon as it is so, and a busy machine needs longer)
const until = (cond, ms = 8000) => spin(cond, ms * 3);
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1).join();
async function pair(a, b, grace = 10, at = srv) {
  const A = phone(a, at), B = phone(b, at);
  const w = await A.online.create({ name: `${a} and ${b}`, max: 4 });
  await A.enter(w.id);
  await until(() => A.room.isHost);
  await B.online.join((await A.online.invite(w.id)).code);
  await B.enter(w.id);
  const met = (p) => p.events.some((e) => e.type === 'join');
  await until(() => B.room.welcomed && A.room.peers.size === 1 && met(A) && met(B));
  A.room.grace = B.room.grace = grace;
  A.events = []; B.events = []; A.got = []; B.got = [];
  return [A, B, w];
}
const bye = async (...ps) => { for (const p of ps) { await p.room?.leave(); p.room = null; p.cloud.stop(); } };
const kinds = (p) => p.events.map((e) => e.type).join();

// ---------------------------------------------------------------- a guest's short drop
async function guestDrop() {
  const [A, B] = await pair('Ann', 'Bob');
  let n = 0;
  const talk = setInterval(() => { n++; A.room.send('n', n); B.room.send('n', n); A.room.send('p', n, undefined, { live: true }); }, 50);
  await run(300);
  const cut = B.cut(3.5);
  await run(3500); await cut;
  await until(() => B.room.inside, 5000);
  await run(500);
  clearInterval(talk);
  await until(() => A.numbers() === upTo(n) && B.numbers() === upTo(n), 4000);
  check(`a guest away for 3.5 s: every message (${n}) arrives once, in order, both ways`, A.numbers() === upTo(n) && B.numbers() === upTo(n), `host has ${A.got.filter((m) => m.type === 'n').length}, guest ${B.got.filter((m) => m.type === 'n').length}`);
  check('…nobody is seen leaving, and the host still knows them', !kinds(A) && !kinds(B) && A.room.peers.get(B.room.me)?.tag === 'Bob' && A.room.connected, `${kinds(A)} / ${kinds(B)}`);
  check('…positions from meanwhile aren’t kept for them', B.got.filter((m) => m.type === 'p').length < n - 40, `${B.got.filter((m) => m.type === 'p').length} of ${n}`);

  // the host's blink: the same host after it
  n = 0; A.got = []; B.got = [];
  A.sock.close();
  for (let i = 0; i < 40; i++) { n++; A.room.send('n', n); B.room.send('n', n); await run(50); }
  await until(() => A.numbers() === upTo(n) && B.numbers() === upTo(n), 4000);
  check('the host’s connection blinks: it still hosts, and nothing is lost', A.room.isHost && A.numbers() === upTo(n) && B.numbers() === upTo(n) && !kinds(A) && !kinds(B), `${A.numbers().length} ${B.numbers().length} ${kinds(A)} / ${kinds(B)}`);

  // a socket that looks open but is dead
  n = 0; A.got = []; B.got = [];
  const t0 = Date.now(), sock = A.sock;
  sock.dead = true;
  A.room.send('n', 1); B.room.send('n', 1);
  const alive = await until(() => A.numbers() === '1' && B.numbers() === '1' && A.sock !== sock, 12000);
  check(`a host whose socket is dead gets a new one (${((Date.now() - t0) / 1000).toFixed(1)} s), and play goes on`, alive && [A, B].filter((p) => p.room.isHost).length === 1, `${A.numbers()} / ${B.numbers()}`);
  await bye(B, A);
}

// ---------------------------------------------------------------- the host away long enough to lose its place
async function hostAway() {
  const [A, B] = await pair('Cat', 'Dan');
  const cut = A.cut(6);
  await run(200);
  A.room.send('n', 'built offline', undefined, { resend: true });
  const took = await until(() => B.room.isHost, 6000);
  await cut;
  await until(() => A.room.hostId === B.room.me && A.events.some((e) => e.type === 'host'), 6000);
  const h = A.events.find((e) => e.type === 'host');
  check('a host away for 6 s: the other one hosts', took && B.room.isHost && !A.room.isHost);
  check('…and it is told what the new host never got from it', JSON.stringify(h?.data.unsent) === '[{"type":"n","data":"built offline"}]', JSON.stringify(h?.data));
  check('…the new host sees it leave and come back', await until(() => kinds(B) === 'leave,host,join', 3000), kinds(B));
  await bye(A, B);
}

// ---------------------------------------------------------------- away longer than the grace
async function pastGrace() {
  const [A, B] = await pair('Eve', 'Fay', 1.5);
  const cut = B.cut(5);
  await run(300);
  A.room.send('n', 'missed'); B.room.send('n', 'said while away', 0);
  const left = await until(() => kinds(A) === 'leave', 4000);
  await cut;
  const back = await until(() => kinds(A) === 'leave,join' && B.events.some((e) => e.data?.missed), 6000);
  check('a guest away longer than the grace has left; back later, it joins again and hears that it missed things', left && back && A.room.peers.size === 1, `${kinds(A)} / ${JSON.stringify(B.events)}`);
  A.room.send('n', 'again');
  await until(() => B.numbers() === 'again' && A.numbers() === 'said while away', 3000);
  check('…what it did meanwhile still arrives, and play goes on', A.numbers() === 'said while away' && B.numbers() === 'again', `${A.numbers()} / ${B.numbers()}`);
  A.events = [];
  await B.room.leave();
  check('leaving on purpose is seen at once', await until(() => kinds(A) === 'leave', 800), kinds(A));
  await bye(B, A);
}

// ---------------------------------------------------------------- the server crashes
async function crash() {
  const own = await startServer({ env: ENV });
  try {
    const [A, B, w] = await pair('Gus', 'Hal', 10, own);
    await wait(3200);                                  // (the room was last entered longer ago than an empty one stays open)
    await own.restart();
    const open = (await A.cloud.request('GET', '/api/worlds')).worlds.some((x) => x.id === w.id);
    check('the server crashes and starts again: a room being played isn’t closed', open);
    const back = await until(() => A.room.inside && B.room.inside && A.room.state === 'in', 10000);
    A.room.send('n', 1); B.room.send('n', 1);
    check('…and the game goes on', back && await until(() => A.numbers() === '1' && B.numbers() === '1', 5000) && [A, B].filter((p) => p.room.isHost).length === 1, `${A.room.state} ${B.room.state} ${A.numbers()} ${B.numbers()}`);
    await bye(B, A);
  } finally { await own.stop(); }
}

// ---------------------------------------------------------------- lockstep
async function lockstep(who) {
  const A = phone('Ida'), B = phone('Jon');
  const w = await A.online.create({ name: 'Duo', max: 2 });
  await B.online.join((await A.online.invite(w.id)).code);
  const link = (p, role) => duoLink(p.online.enter(w.id, { max: 2, role }));
  const [a, b] = await Promise.all([link(A, 'host'), link(B, 'guest')]);
  const sides = [a, b].map((link) => ({ link, ls: new Lockstep(link), log: [] }));
  const play = async (ms, stop = () => false) => {
    const end = Date.now() + ms;
    for (let t = 0; Date.now() < end && !stop(); t++) {
      sides.forEach((x, i) => { if (x.link.closed) return; x.ls.poll(); x.ls.local((t * (i + 3)) % 5); if (x.ls.ready()) { x.log.push(x.ls.inputs().join()); x.ls.advance(x.ls.frame); } });
      await wait(16);
    }
  };
  await play(500);
  const P = who === 'guest' ? B : A;

  A.online.room.grace = B.online.room.grace = 40;      // (a drop shorter than the grace, however slowly a busy machine connects again)
  const cut = P.cut(5);
  await play(5000); await cut;
  const at = sides[0].ls.frame;
  await play(8000, () => sides.every((x) => x.ls.frame > at + 60));
  const n = Math.min(...sides.map((x) => x.log.length));
  check(`lockstep: the ${who}’s phone away for 5 s, and the match goes on in step`, !a.closed && !b.closed && sides.every((x) => x.ls.frame > at + 60 && x.ls.desync == null) && sides[0].log.slice(0, n).join() === sides[1].log.slice(0, n).join(), `frames ${sides.map((x) => x.ls.frame)} from ${at}, closed ${a.closed}/${b.closed}`);
  const stay = who === 'guest' ? a : b;
  A.online.room.grace = B.online.room.grace = 1;
  const long = P.cut(3);
  const ended = await until(() => stay.closed, 2800);
  check('…longer than the grace ends it', ended);
  await long;
  a.close(); b.close(); await wait(100); A.cloud.stop(); B.cloud.stop();
}
try {
  // (each waits in real time and has phones of its own: all at once; the crash has a server to itself)
  await Promise.all([guestDrop(), hostAway(), pastGrace(), crash(), lockstep('guest'), lockstep('host')]);
} catch (e) {
  check('no errors', false, e.stack);
} finally {
  for (const p of phones) { try { p.room?.end('test over', false); p.cloud.stop(); } catch { /* gone */ } }
  await srv.stop();
}
done();
process.exit();
