// Kart Rally online in Node: three copies of the game ("phones"), each with the kit's online play (kit/online.js)
// against the real platform server (lib/platform-server.mjs; needs uv).
// One hosts a race from the menus (Race friends → Invite a friend), two join with its code, everyone races with the
// computer drivers' steering. Mid-race the host's phone drops: another phone takes the race over where it
// was (the clock and the karts carry on, the computer karts keep driving), and the two left finish it and
// agree on the results.
//
//   node games/karts3d/tests/online.mjs

import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { createVault } from '../../../kit/vault.js';
import { createCloud } from '../../../kit/vault-cloud.js';
import { createOnline } from '../../../kit/online.js';
import { startServer } from '../../../tools/tests/lib/platform-server.mjs';

let srv;
try { srv = await startServer({ env: { LEASE_SECS: '3', HOST_GONE_SECS: '1', RATE_CODES: '500' } }); } catch (e) { check('the platform server starts here (uv)', false, String(e.message).slice(0, 300)); done(); process.exit(1); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = new Proxy({}, { get: (o, p) => (p in o ? o[p] : () => ({ addColorStop() {} })), set: (o, p, v) => { o[p] = v; return true; } });

const phones = [];
async function phone(name) {
  const g = await loadGame('karts3d');
  const v = createVault({ local: null, idb: null, report: false });
  g.cloud = createCloud(v, { url: srv.url, sockMaxWait: 1000 });
  g.cloud.setName(name);
  g.k.online = createOnline({ cloud: g.cloud, game: 'karts3d' });
  g.k.ui = { ...g.k.ui, text() {}, hud() {}, panel() {}, blink: () => true };
  g.k.achieve = () => {};
  g.k.together.available || check('playing together is on', false);
  g.game.init(g.k);
  g.name = name; g.alive = true;
  phones.push(g);
  return g;
}
const S = (g) => g.debug.state;
const tick = (g) => { g.game.update(1 / 60, g.k); g.game.draw(ctx, g.k); };
const tap = (g, b) => { g.ctl.pressed = new Set([b]); tick(g); g.ctl.pressed = new Set(); };
// Each player drives like a computer kart (its own kart, lane 0, full speed).
function drive(g) {
  const s = S(g), you = s.karts[s.me];
  if (!you || (s.state !== 'race' && s.state !== 'countdown')) { g.ctl.held = new Set(); g.ctl.x = 0; return; }
  const c = g.debug.aiControl({ ...you, lane: 0, top: 1, baseTop: 1 });
  g.ctl.held = new Set(c.gas ? ['a'] : c.brake ? ['b'] : []);
  g.ctl.x = c.steer;
}
// Game time runs a little faster than the clock (3 steps every 16 ms), like a busy but working phone.
async function run(secs, f, per = 3) { const n = Math.round(secs * 60 / per); for (let i = 0; i < n; i++) { for (let j = 0; j < per; j++) for (const g of phones) if (g.alive) { drive(g); tick(g); } f?.(); await wait(16); } }
async function until(cond, secs = 10, per = 3) { for (let t = 0; t < secs * 4 && !cond(); t++) await run(0.25 * 3.75, null, per); return cond(); }

try {
  const A = await phone('Ann'), B = await phone('Bob'), C = await phone('Cat');
  // Ann: Race friends → Invite a friend, from the menus
  tap(A, 'down');
  tap(A, 'a');
  check('the title has Race friends: Invite or Join', A.k.menu.items().map((i) => i.label).slice(0, 2).join() === 'Invite a friend,Join a friend');
  tap(A, 'a');
  const hosting = await until(() => S(A).state === 'olobby' && A.k.together.room?.code && A.k.together.host, 10);
  check('hosting a race makes a room with a code to share, shown in the lobby', hosting && A.k.menu.page().code.code === A.k.together.room.code.code, S(A).state);
  const code = A.k.together.room.code.code;
  // Bob types the code; Cat scans the QR (a link): the scanner hands the world over
  B.k.together.join(await B.k.online.join(code.toUpperCase().replace(/-/g, ' ')));
  C.k.together.join(await C.k.online.join(`https://andrewbeers.me/fold-arcade/#w=${code}`));
  const inLobby = await until(() => [B, C].every((g) => S(g).state === 'olobby') && Object.keys(S(A).on?.slots || {}).length === 3 && [B, C].every((g) => Object.keys(S(g).on?.slots || {}).length === 3), 10);
  check('two friends join with the code (typed, or scanned as a link) and see the lobby', inLobby, `${S(B).state} ${S(C).state} ${Object.keys(S(A).on.slots).length}`);
  // the host picks the track; the others follow
  tick(A); A.k.menu.focus = A.k.menu.items().findIndex((it) => it.label === 'Track'); tap(A, 'right');   // (◀▶ on the Track button)
  check('the host picks the track, and the others see it', await until(() => S(B).trackIndex === S(A).trackIndex && S(C).trackIndex === S(A).trackIndex && S(A).trackIndex === 1, 5));
  check('everyone sees who’s here, and the code to pass on', phones.every((g) => g.k.menu.page().people.length === 3 && g.k.menu.page().code?.code === code));
  A.k.menu.choose('Start race');
  const racing = await until(() => phones.every((g) => S(g).state === 'race'), 8);
  check('the host starts the race for everyone', racing, phones.map((g) => S(g).state).join());
  check('each player drives their own kart; the computer the fourth', new Set(phones.map((g) => S(g).me)).size === 3 && S(A).karts.filter((kt) => kt.ai).length === 1);

  // racing: everyone sees everyone
  await run(11);
  await run(1, null, 1);           // (a second at the phones' own pace: smoothing is in real time)
  const a = S(A), b = S(B);
  const bKart = b.karts[b.me], seenOnA = a.karts[b.me];
  check('your kart answers your own buttons (it’s moving, on your phone)', bKart.prog > 40);
  check('the others see your kart where it is, smoothed', Math.hypot(seenOnA.x - bKart.x, seenOnA.y - bKart.y) < 30, `${Math.hypot(seenOnA.x - bKart.x, seenOnA.y - bKart.y).toFixed(1)} apart`);
  const ai = a.karts.findIndex((kt) => kt.ai);
  check('the guests see the host’s computer kart', Math.hypot(b.karts[ai].x - a.karts[ai].x, b.karts[ai].y - a.karts[ai].y) < 30 && b.karts[ai].prog > 40);
  check('the race clock is the same everywhere', Math.abs(a.time - b.time) < 0.5 && Math.abs(a.time - S(C).time) < 0.5, `${a.time.toFixed(2)} ${b.time.toFixed(2)} ${S(C).time.toFixed(2)}`);

  // ---------------------------------------------------------------- the host's phone drops mid-race
  const before = { time: S(B).time, ai: S(B).karts[ai].prog, mine: S(B).karts[S(B).me].prog };
  A.alive = false; A.cloud.live.close(); A.cloud.live._drop(); A.k.together.room.end('gone', false);
  const t0 = Date.now();
  const took = await until(() => [B, C].filter((g) => S(g).on?.host).length === 1 && [B, C].every((g) => S(g).on.room.connected), 10);
  const newHost = [B, C].find((g) => S(g).on?.host), other = newHost === B ? C : B;
  check(`the host dropped mid-race: one of the others takes the race over (${((Date.now() - t0) / 1000).toFixed(1)} s)`, took && S(newHost).state === 'race');
  await run(6);
  check('…the race goes on: the clock never went back', S(B).time > before.time + 4 && S(C).time > before.time + 4);
  check('…the computer kart keeps driving (on the new host)', S(other).karts[ai].prog > before.ai + 30 && S(newHost).karts[ai].prog > before.ai + 30, `${before.ai} → ${S(other).karts[ai].prog}`);
  check('…your kart wasn’t moved back', S(B).karts[S(B).me].prog > before.mine);
  // (whoever hosts now: on a busy machine the 3 s lease can lapse and the other phone take over again)
  const hosts = () => [B, C].find((g) => S(g).on?.host), left = () => { const kt = hosts() && S(hosts()).karts[S(A).me]; return !!kt && kt.ai && !kt.remote; };
  check('…the dropped player’s kart is driven home by the computer', await until(left, 25), [B, C].map((g) => { const kt = S(g).karts[S(A).me]; return `${S(g).on?.host ? 'host' : 'guest'} ai ${kt.ai} remote ${kt.remote}`; }).join(', '));   // (once they've been away too long: online.js)

  // to the finish
  // (nothing here is about how things look on the way: 12 steps every 16 ms, not 3)
  const finished = await until(() => [B, C].every((g) => S(g).state === 'results'), 120, 12);
  check('the two left finish the race and both see the results', finished, [B, C].map((g) => `${S(g).state} lap ${Math.floor(S(g).karts[S(g).me].prog / g.debug.track.N)}`).join(', '));
  check('…in the same order', JSON.stringify(S(B).final) === JSON.stringify(S(C).final), `${S(B).final} / ${S(C).final}`);
  check('…with their own finishing times', S(B).karts[S(B).me].done && S(C).karts[S(C).me].done);
  // back to the lobby and leave
  tap(other, 'a');                    // RACE AGAIN
  check('race again goes back to the lobby', await until(() => S(other).state === 'olobby', 3));
} catch (e) {
  check('no errors', false, e.stack);
} finally {
  for (const g of phones) { try { g.k.together.room?.end('test over', false); g.cloud.stop(); } catch { /* gone */ } }
  await srv.stop();
}
done();
process.exit();
