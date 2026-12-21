// Joining an online game when the phones can't talk directly, with the kit's real timings (kit-online.mjs
// shortens them), against the real platform server: no direct path at all (the relay has to take over), a
// direct link slow to open, and a big world sent over the relay (full of quotes and non-ASCII names, as chests
// and saves are). The joiner must be in, welcomed, well inside the 25 s a game waits for its welcome.
//
//   node tools/tests/bots/kit-online-join.mjs

import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { createOnline } from '../../../kit/online.js';
import { fakeRtc } from '../lib/fakertc.mjs';
import { startServer } from '../lib/platform-server.mjs';
import { check, done } from '../lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv;
try { srv = await startServer({ env: { RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }

const rtc = fakeRtc();
const phones = [];
// What a world's welcome is like: chests of slots (many quotes), a name with non-ASCII letters.
const WORLD = { name: 'Ann’s Misty Heath', chests: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${i},20,${i}`, Array.from({ length: 27 }, (__, j) => ({ id: 128 + (j % 9), n: 64, dmg: 0 }))])) };
const CHUNK = { k: '1,2', d: { b: '"\\é'.repeat(9000), m: '{"a":1}'.repeat(2000) } };

function phone(name) {
  const v = createVault({ local: null, idb: null, report: false });
  const cloud = createCloud(v, { url: srv.url, sockMaxWait: 1000 });
  cloud.setName(name);
  const online = createOnline({ cloud, game: 'karts', rtc: rtc.make });      // the kit's own relayAfter
  const p = { name, cloud, online, room: null, got: {}, ends: [] };
  p.enter = (id) => { p.room = online.enter(id, { info: {} }); return p.room.ready; };
  // the host welcomes whoever joins; a guest asks (and asks again after a new host), as Cragmoor does
  p.step = () => {
    const r = p.room;
    if (!r) return;
    for (const m of r.poll()) {
      if (m.type === 'host' && !m.data.me) r.send('again', 1, 0, { resend: true });    // said before the link is up
      else if (m.type === 'again') { p.asked = true; r.send('welcome', WORLD, m.from); r.send('sync', CHUNK, m.from); }
      else if (m.type === 'end') p.ends.push(m.data);
      else p.got[m.type] = m.data;
    }
  };
  phones.push(p);
  return p;
}
async function until(cond, ms) { const end = Date.now() + ms; while (!cond() && Date.now() < end) { for (const p of phones) p.step(); await wait(16); } return cond(); }

async function join(label, hostName, guestName) {
  const A = phone(hostName), B = phone(guestName);
  const w = await A.online.create({ name: label, max: 4 });
  await A.enter(w.id);
  await until(() => A.room.isHost, 5000);
  await B.online.join((await A.online.invite(w.id)).code);
  const t0 = Date.now(), made = rtc.made;
  await B.enter(w.id);
  const welcomed = await until(() => B.got.welcome, 24000);
  const took = ((Date.now() - t0) / 1000).toFixed(1);
  check(`${label}: the joiner is in and welcomed (${took} s, via ${B.room.via(0)})`, !!welcomed, `links made ${rtc.made - made}`);
  check(`${label}: the whole world arrives, quotes and all`, await until(() => B.got.sync && B.got.welcome, 8000)
    && JSON.stringify(B.got.welcome) === JSON.stringify(WORLD) && JSON.stringify(B.got.sync) === JSON.stringify(CHUNK), Object.keys(B.got).join(','));
  check(`${label}: what the joiner said before the link was up reaches the host`, !!A.asked);
  await B.room.leave(); await A.room.leave();
}

try {
  rtc.block = true;
  await join('no direct path between the phones', 'Ann', 'Bea');
  rtc.block = false; rtc.delay = 6000;
  await join('a direct link that takes 6 s to open', 'Cal', 'Dee');
} catch (e) {
  check('no errors', false, e.stack);
} finally {
  for (const p of phones) { try { p.room?.end('test over', false); p.cloud.stop(); } catch { /* gone */ } }
  await srv.stop();
}
done();
process.exit();
