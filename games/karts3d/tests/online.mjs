// Kart Rally online: three phones in this process on rooms in memory (lib/fakecloud.mjs), a minute's race in a moment.
// One hosts from the menus, two join; everyone drives like a computer kart. Mid-race the host's phone drops: another
// phone carries the race on, the computer drives the lost kart home, and the two left agree on the results.
// (How the kit shares: kit/tests/shared.mjs. Real pages and server: slow/online.cjs.)
//
//   node games/karts3d/tests/online.mjs

import '../../../tools/tests/lib/clock.mjs';
import { loadGame, check, done } from '../../../tools/tests/lib/kit-stub.mjs';
import { fakeHub } from '../../../tools/tests/lib/fakecloud.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hub = fakeHub();
let phones = [];
async function phone(name) {
  const g = await loadGame('karts3d');
  g.k.online = hub.online('karts3d', name); g.name = name; g.t = g.k.together;
  g.game.init(g.k);
  phones.push(g);
  return g;
}
const S = (g) => g.debug.state;
const mine = (g) => S(g).karts[S(g).me];
// Each player drives like a computer kart (its own kart, lane 0, full speed).
function drive(g) {
  const s = S(g), on = s.state === 'race' || s.state === 'countdown';
  const c = on ? g.debug.aiControl({ ...mine(g), lane: 0, top: 1, baseTop: 1 }) : { steer: 0 };
  g.ctl.held = new Set(c.gas ? ['a'] : c.brake ? ['b'] : []);
  g.ctl.x = c.steer;
}
const run = async (secs, each) => { for (let i = 0; i < secs * 60; i++) { for (const g of phones) { drive(g); g.game.update(1 / 60, g.k); } each?.(); await wait(1000 / 60); } };
const until = async (fn, secs = 10) => { for (let i = 0; i < secs * 10 && !fn(); i++) await run(0.1); return !!fn(); };

const A = await phone('Ann'), B = await phone('Bob'), C = await phone('Cat');
A.k.menu.choose('Race friends'); A.k.menu.choose('Invite a friend');
check('hosting a race makes a room with a code, shown in the lobby', await until(() => S(A).state === 'olobby' && A.k.menu.page().code?.code === hub.code), S(A).state);
B.t.join(hub.world()); C.t.join(hub.world());
check('two friends join, and all are in the lobby', await until(() => phones.every((g) => S(g).state === 'olobby' && g.t.players().length === 3)));
A.k.menu.focus = A.k.menu.items().findIndex((it) => it.label === 'Track'); A.tap('right');
check('the host picks the track, and the others see it', await until(() => phones.every((g) => S(g).trackIndex === 1)), phones.map((g) => S(g).trackIndex).join());
A.k.menu.choose('Start race');
check('the host starts the race for everyone', await until(() => phones.every((g) => S(g).state === 'race')), phones.map((g) => S(g).state).join());
check('each player drives their own kart; the computer the fourth', phones.map((g) => S(g).me).join() === '0,1,2' && phones.every((g) => S(g).karts.map((kt) => kt.ai).join() === 'false,false,false,true' && S(g).karts.map((kt) => kt.name).join() === S(A).karts.map((kt) => kt.name).join()), S(B).karts.map((kt) => kt.name).join());

let worst = 0, jump = 0; const was = {};
await run(12, () => {
  const seen = S(A).karts[1], real = mine(B);
  worst = Math.max(worst, Math.hypot(seen.x - real.x, seen.y - real.y));
  for (const i of [1, 2]) { const kt = S(A).karts[i]; if (was[i]) jump = Math.max(jump, Math.hypot(kt.x - was[i][0], kt.y - was[i][1])); was[i] = [kt.x, kt.y]; }
});
check('your kart answers your own buttons', mine(B).prog > 40, mine(B).prog);
check('the others see your kart a moment behind where it is', worst < 45, `${worst.toFixed(1)} apart at most`);
check('…and it moves without jumps', jump < 8, `${jump.toFixed(1)} in a frame at most`);
check('the guests see the host’s computer kart', Math.hypot(S(B).karts[3].x - S(A).karts[3].x, S(B).karts[3].y - S(A).karts[3].y) < 45 && S(B).karts[3].prog > 40);
check('the race clock is the same everywhere', phones.every((g) => Math.abs(S(g).time - S(A).time) < 0.4), phones.map((g) => S(g).time.toFixed(2)).join());

// the host's phone drops mid-race
const before = { time: S(B).time, cpu: S(B).karts[3].prog, b: mine(B).prog };
A.k.online.drop(); phones = [B, C];
let back = 0, clock = S(B).time;
check('the host drops: one of the others takes the race over', await until(() => { back = Math.max(back, clock - S(B).time); clock = S(B).time; return phones.filter((g) => g.t.host).length === 1; }, 40));
await run(6);
check('…it goes on: the clock never went back, no kart did', back < 0.4 && phones.every((g) => S(g).state === 'race' && S(g).time > before.time + 4 && S(g).karts[3].prog > before.cpu + 30) && mine(B).prog > before.b, `${back}`);
check('…the lost player’s kart is driven home by the computer', await until(() => phones.every((g) => S(g).karts[0].ai && !!S(g).karts[0].remote !== g.t.host), 30));
check('the two left finish, and both see the results', await until(() => phones.every((g) => S(g).state === 'results'), 200), phones.map((g) => `${S(g).state} ${mine(g).laps.length}`).join());
check('…in the same order, with their own times', S(B).final.length === 4 && S(B).final.join() === S(C).final.join() && phones.every((g) => mine(g).done), `${S(B).final} / ${S(C).final}`);
const host = phones.find((g) => g.t.host);
for (const g of phones) g.k.menu.choose('Race again');
check('Race again goes back to the lobby', phones.every((g) => S(g).state === 'olobby' && g.t.at === 'lobby'));
await until(() => host.t.players().length === 2);
host.k.menu.choose('Start race');
check('…and the next race starts from the line', await until(() => phones.every((g) => S(g).state === 'race' && mine(g).laps.length === 0 && S(g).karts.filter((kt) => kt.ai).length === 2)), phones.map((g) => S(g).karts.map((kt) => kt.ai)).join(' / '));
done();
