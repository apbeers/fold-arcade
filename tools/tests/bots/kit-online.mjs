// Online play (kit/online.js, kit/peer.js) against the real platform server (server/, run here on a free port:
// lib/platform-server.mjs; needs uv), with several pretend phones in one process (each its own vault, cloud
// and room; WebRTC faked by lib/fakertc.mjs, its signalling really through the server). A tiny game on top:
// the host keeps the blocks, guests send theirs, everyone sees everyone. Checks: entering and who hosts, live
// state, the host dropping (one new host, no block changes lost but the last moment's), a graceful hand-over
// (with the game's snapshot) and one when the app goes to the background, the relay when direct links can't
// open or fail, chat (delivered, limited, muted, never stored) and "Friends can play without me" off.
//
//   node tools/tests/bots/kit-online.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { createOnline } from '../../../kit/online.js';
import { fakeRtc } from '../lib/fakertc.mjs';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
try { srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1', RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }

const rtc = fakeRtc();
const phones = [];
// A pretend phone running a tiny game: blocks (key -> value) the host owns, positions, chat.
function phone(name, same = null) {
  const v = same?.v || createVault({ local: null, idb: null, report: false });
  const cloud = same?.cloud || createCloud(v, { url: srv.url, sockMaxWait: 1000 });
  if (!same) cloud.setName(name);
  const online = createOnline({ cloud, game: 'karts', rtc: rtc.make, relayAfter: 1500 });
  const p = { name, v, cloud, online, room: null, blocks: new Map(), pos: new Map(), events: [], hosts: [], ends: [], alive: true, snap: null };
  p.enter = (id, o = {}) => { p.room = online.enter(id, { info: { tag: name }, handOver: () => ({ from: name, blocks: [...p.blocks] }), ...o }); return p.room.ready; };
  p.step = () => {
    const r = p.room;
    if (!p.alive || !r) return;
    for (const m of r.poll()) {
      p.events.push(m);
      if (m.type === 'host') { p.hosts.push({ ...m.data, at: Date.now() }); if (m.data.me && m.data.snapshot) p.snap = m.data.snapshot; }
      else if (m.type === 'end') p.ends.push(m.data);
      else if (m.type === 'set') { for (const [k, val] of m.data) p.blocks.set(k, val); r.send('b', m.data, undefined, { resend: true }); }
      else if (m.type === 'b') for (const [k, val] of m.data) p.blocks.set(k, val);
      else if (m.type === 'p') p.pos.set(m.from, m.data);
      else if (m.type === 'big') p.big = m.data;
    }
  };
  // own actions apply at once; a guest's go to the host (and again to a new host, if it changes)
  p.place = (k, val) => {
    p.blocks.set(k, val);
    if (p.room.isHost) p.room.send('b', [[k, val]], undefined, { resend: true }); else p.room.send('set', [[k, val]], 0, { resend: true });
  };
  phones.push(p);
  return p;
}
async function run(ms) { const end = Date.now() + ms; while (Date.now() < end) { for (const p of phones) p.step(); await wait(16); } }
async function until(cond, ms = 8000) { const end = Date.now() + ms; while (!cond() && Date.now() < end) await run(32); return cond(); }
const hosting = (ps) => ps.filter((p) => p.alive && p.room?.isHost);

try {
  // ---------------------------------------------------------------- a room, three phones
  const A = phone('Ann'), B = phone('Bob'), C = phone('Cat');
  const room = await A.online.create({ name: 'Ann’s race', persistent: false, max: 4 });
  check('a room is made on the server', !!room.id && room.persistent === false && room.max_members === 4);
  const inv = await A.online.invite(room.id);
  check('the room has a 4-word invite code, with a link for QR codes', inv.code.split('-').length === 4 && inv.link.endsWith(`#w=${inv.code}`));
  await A.enter(room.id);
  await until(() => A.room.isHost && A.hosts.length);
  check('the first one in hosts it', A.room.isHost && A.room.epoch === 1 && A.hosts[0]?.me === true, JSON.stringify([A.room.epoch, A.hosts]));
  const peek = await B.online.peek(inv.link.toUpperCase().replace(/-/g, ' '));
  check('a code typed loosely (or a scanned link) is understood', peek.world.id === room.id && peek.world.owner.name === 'Ann');
  await B.online.join(inv.code); await C.online.join(inv.code);
  await Promise.all([B.enter(room.id), C.enter(room.id)]);
  const linked = await until(() => A.room.peers.size === 2 && B.room.peers.size === 2 && C.room.peers.size === 2, 8000);
  check('both guests link to the host and know each other', linked && !B.room.isHost && B.room.hostId === A.room.me, `${A.room.peers.size}/${B.room.peers.size}/${C.room.peers.size}`);
  check('the links are direct (WebRTC) when they can be', A.room.via(B.room.me) === 'direct' && C.room.via(0) === 'direct');
  const heardJoin = () => { const j = A.events.filter((e) => e.type === 'join'); return j.some((e) => e.data.name === 'Bob' && e.data.tag === 'Bob') && j.some((e) => e.data.name === 'Cat'); };
  await until(heardJoin, 10000);                       // (the event can land a moment after the links are up)
  const joins = A.events.filter((e) => e.type === 'join');
  check('the host hears who joined, with their name from the server and the game’s info', joins.some((e) => e.data.name === 'Bob' && e.data.tag === 'Bob') && joins.some((e) => e.data.name === 'Cat'));

  // ---------------------------------------------------------------- live state
  A.room.send('p', { x: 1, y: 2 });
  B.room.send('p', { x: 5, y: 6 });
  B.place('1,1', 'stone');
  A.place('2,2', 'wood');
  const live = await until(() => C.pos.get(A.room.me)?.x === 1 && C.pos.get(B.room.me)?.x === 5 && A.pos.get(B.room.me)?.y === 6 && C.blocks.get('1,1') === 'stone' && B.blocks.get('2,2') === 'wood', 3000);
  check('positions and changes reach everyone (guest → host → others)', live);

  // ---------------------------------------------------------------- the host drops
  // Ann's phone dies mid-game: no goodbye, her socket and links just go. Bob and Cat keep building.
  let n = 0;
  const builder = setInterval(() => { n++; for (const p of [B, C]) if (p.alive) p.place(`${p.name}${n}`, n); }, 100);
  await run(600);
  A.place('ann-last', 1);
  await run(300);
  const dropAt = Date.now();
  A.alive = false; A.cloud.live.close(); A.cloud.live._drop(); A.room.end('gone', false);
  const swapped = await until(() => hosting([B, C]).length === 1 && [B, C].every((p) => p.room.hostId === hosting([B, C])[0]?.room.me && p.room.connected), 10000);
  const tookMs = Date.now() - dropAt;
  await run(1000);
  clearInterval(builder);
  await run(1500);
  const newHost = hosting([B, C])[0], other = newHost === B ? C : B;
  check('the host dropped: exactly one other player hosts now', swapped && hosting([B, C]).length === 1 && newHost.hosts.filter((h) => h.me).length === 1 && other.hosts.every((h, i) => i === 0 || !h.me), `${tookMs} ms`);
  check(`…soon (${(tookMs / 1000).toFixed(1)} s after the drop)`, tookMs < 6000);
  check('…with a newer epoch everyone agrees on', B.room.epoch === 2 && C.room.epoch === 2);
  let lost = [];
  for (let i = 1; i <= n; i++) for (const p of [B, C]) for (const q of [B, C]) if (q.blocks.get(`${p.name}${i}`) !== i) lost.push(`${q.name} lacks ${p.name}${i}`);
  check('no block change was lost across the swap', !lost.length, lost.slice(0, 6).join(', ') + ` host ${newHost.name} n=${n} hosts B ${JSON.stringify(B.hosts)} C ${JSON.stringify(C.hosts)}`);
  check('…and what the old host built until its last second is there too', B.blocks.get('ann-last') === 1 && C.blocks.get('ann-last') === 1 && B.blocks.get('2,2') === 'wood');
  check('the guest saw the old host leave', other.events.some((e) => e.type === 'leave' && e.from === A.room.me));
  const rejoins = newHost.events.filter((e) => e.type === 'join' && e.rejoin);
  check('the new host hears the other player rejoin (not as someone new)', rejoins.some((e) => e.from === other.room.me));

  // ---------------------------------------------------------------- graceful hand-over
  const A2 = phone('Ann', A);       // the same phone as before, back again
  await A2.enter(room.id);
  await until(() => newHost.room.peers.size === 2 && A2.room.connected, 6000);
  check('a player who dropped can come back in, as a guest of the new host', !A2.room.isHost && A2.room.hostId === newHost.room.me && A2.room.connected);
  const handT = Date.now();
  await newHost.room.leave();
  newHost.alive = false;
  const handed = await until(() => hosting([other, A2]).length === 1 && [other, A2].every((p) => p.room.connected && p.room.hostId === hosting([other, A2])[0].room.me), 6000);
  await run(200);
  const tookHand = Date.now() - handT - 200;
  const next = hosting([other, A2])[0];
  check('a host that leaves hands over to another player', handed && next && next.snap?.from === newHost.name, `${tookHand} ms; snapshot ${JSON.stringify(next?.snap)?.slice(0, 60)}`);
  check(`…at once (${tookHand} ms), with the game’s snapshot handed over`, tookHand < 1500 && next.snap?.blocks?.length > 10);
  // the app going to the background: the host hands over and stays in as a guest
  const staying = next, taker = next === other ? A2 : other;
  await staying.room.background();
  const bg = await until(() => taker.room.isHost && staying.room.hostId === taker.room.me && staying.room.connected, 5000);
  check('the host’s app going to the background hands the host over (it stays in as a guest)', bg && !staying.room.isHost);
  staying.place('after-bg', 7);
  check('…and play goes on', await until(() => taker.blocks.get('after-bg') === 7, 3000));
  // the host's phone freezes (an iPhone app put to sleep): its socket stays open, nothing more comes from it
  const fz = taker.room, frozeAt = Date.now();
  clearInterval(fz.timer); clearInterval(fz.renewT); fz.frame = () => {}; taker.alive = false;
  const thawed = await until(() => staying.room.isHost && staying.hosts.at(-1)?.me, 12000);
  check(`a host that freezes (still connected, silent) is taken over once its lease runs out (${((Date.now() - frozeAt) / 1000).toFixed(1)} s)`, thawed);
  fz.end('frozen', false);
  for (const p of [staying]) { await p.room.leave(); p.alive = false; }

  // ---------------------------------------------------------------- the relay
  rtc.block = true;
  const D = phone('Dan'), E = phone('Eve');
  const r2 = await D.online.create({ name: 'Relay race', max: 4 });
  await D.enter(r2.id);
  await E.online.join((await D.online.invite(r2.id)).code);
  const t0 = Date.now();
  await E.enter(r2.id);
  const relayed = await until(() => D.room.peers.size === 1 && E.room.via(0) === 'relay' && E.room.connected && E.room.welcomed, 8000);
  check('no direct link possible: the relay takes over after a few seconds', relayed && D.room.via(E.room.me) === 'relay', `${Date.now() - t0} ms`);
  E.place('r', 1);
  const big = 'x'.repeat(40000);
  D.room.send('big', { big });
  check('…and carries play, big messages too (in pieces)', await until(() => D.blocks.get('r') === 1 && E.big?.big === big, 5000));
  // many small messages at once stay under the server's relay limit (nothing refused)
  for (let i = 0; i < 300; i++) E.room.send('p', { i });
  check('…paced under the server’s limit: a burst of 300 all arrive', await until(() => D.pos.get(E.room.me)?.i === 299, 8000));
  rtc.block = false;
  await D.room.leave(); await E.room.leave(); D.alive = E.alive = false;
  // a direct link that fails mid-game falls back to the relay
  const F = phone('Fay'), G = phone('Gus');
  const r3 = await F.online.create({ name: 'Wobbly Wi-Fi' });
  await F.enter(r3.id);
  await G.online.join((await F.online.invite(r3.id)).code);
  await G.enter(r3.id);
  await until(() => G.room.via(0) === 'direct' && F.room.peers.size === 1, 5000);
  rtc.dropAll();
  G.place('after-drop', 2);
  const fell = await until(() => F.blocks.get('after-drop') === 2, 5000);
  check('a direct link that fails mid-game carries on over the relay', fell && G.room.via(0) === 'relay', G.room.via(0));

  // ---------------------------------------------------------------- chat
  const H = phone('Hal');
  await H.online.join((await F.online.invite(r3.id)).code);
  await H.enter(r3.id);
  await until(() => F.room.peers.size === 2, 5000);
  const heard = (p, text) => p.room.chat.some((l) => l.kind === 'chat' && l.text === text);
  check('chat: a line reaches everyone in the room', G.room.say('  hello   there ') && await until(() => heard(F, 'hello there') && heard(H, 'hello there') && heard(G, 'hello there'), 3000));
  check('chat: a second line straight after is held back (a short delay)', G.room.say('again') === false);
  await wait(1100);
  G.room.say('y'.repeat(400));
  check('chat: lines are cut to 120 characters', await until(() => F.room.chat.some((l) => l.text === 'y'.repeat(120)), 3000));
  check('chat: join and leave lines', F.room.chat.some((l) => l.kind === 'join' && l.name === 'Hal'));
  H.room.mute(G.room.peers.get(G.room.me)?.player || F.room.peers.get(G.room.me).player);
  await wait(1100);
  G.room.say('muted words');
  await until(() => heard(F, 'muted words'), 3000);
  await run(300);
  check('chat: a muted player’s lines don’t show (for whoever muted them)', heard(F, 'muted words') && !heard(H, 'muted words'));
  const stores = await G.cloud.request('GET', '/api/me/stores');
  const unsaved = [...phones].flatMap((p) => p.v.unsaved());
  check('chat is never stored (nothing saved on the phones or online)', !stores.stores.length && !unsaved.some((n) => /chat/.test(n)), JSON.stringify(stores.stores));
  for (const p of [F, G, H]) { await p.room.leave(); p.alive = false; }

  // ---------------------------------------------------------------- "Friends can play without me" off
  const O = phone('Ola'), P = phone('Pip');
  const w = await O.online.create({ name: 'Ola’s world', persistent: true });
  await P.online.join((await O.online.invite(w.id)).code);
  await O.online.setOpen(w.id, false);
  let err = null;
  await P.enter(w.id).catch((e) => { err = e; });
  check('owner away and "Friends can play without me" off: friends can’t go in', err?.code === 'owner_away' && P.room.state === 'closed', err?.code);
  await O.enter(w.id);
  await P.enter(w.id);
  check('…but can with the owner there', await until(() => P.room.connected && O.room.peers.size === 1, 5000));
  await O.room.leave(); O.alive = false;
  check('…and the world closes for them when the owner leaves', await until(() => P.ends.some((e) => e.reason === 'owner_away'), 5000), JSON.stringify(P.ends));
  await O.online.setOpen(w.id, true);
} catch (e) {
  check('no errors', false, e.stack);
} finally {
  for (const p of phones) { try { p.room?.end('test over', false); p.cloud.stop(); } catch { /* gone */ } }
  await srv.stop();
}
done();
process.exit();
