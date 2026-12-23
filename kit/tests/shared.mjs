// What a game shares (kit/shared.js), on rooms in memory (lib/fakecloud.mjs), with a tiny game of dots: everyone sees
// the same, players and foes glide, an ask is done once, someone who comes in late gets it all, the host leaves or
// drops, someone drops and comes back, rounds, an old arcade, and playing alone with the same lines.
//
//   node kit/tests/shared.mjs

import '../../tools/tests/lib/clock.mjs';
import { createTogether } from '../together.js';
import { createGoing } from '../going.js';
import { createMenu } from '../menu.js';
import { fakeHub } from '../../tools/tests/lib/fakecloud.mjs';
import { check, done } from '../../tools/tests/lib/kit-stub.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let phones = [];
const run = async (ms) => { for (const end = Date.now() + ms; Date.now() < end;) { for (const p of phones) { p.t.step(); if (p.t.at === 'playing' && p.t.runs) p.s.foe.f1.x += 1; } await wait(16); } };
const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; !fn() && Date.now() < end;) await run(16); return !!fn(); };

function phone(hub, name, cfg = {}) {
  const p = { name, log: [], news: [], takes: [] };
  const fresh = () => ({ x: 0, a: 0, score: 0, dots: [1, 2, 3], foe: { f1: { x: 0, kind: 'bat' } } });
  p.s = fresh();
  p.k = { online: hub?.online('toy', name), sound: { play() {} }, scan() {}, notice: (text) => { p.log.push(text); return { close() {} }; } };
  p.k.menu = createMenu({});
  p.k.going = createGoing({ menu: p.k.menu });
  p.t = p.k.together = createTogether({ k: p.k, restart: () => { p.s = fresh(); }, cfg: {
    what: 'game', max: 3, startLabel: 'Go', angles: ['a'], moving: ['foe'],
    lobby: () => p.log.push('lobby'),
    start: () => { p.s = fresh(); p.log.push('start'); },
    me: () => ({ x: p.s.x, a: p.s.a, hat: name }),
    shared: () => ({ score: p.s.score, dots: p.s.dots, foe: p.s.foe }),
    take: (k, d) => { p.takes.push(d); Object.assign(p.s, d); },
    asks: { got: (k, i, from) => { p.s.score += i; p.s.dots = p.s.dots.filter((n) => n !== i); p.by = from; } },
    news: { boom: (k, d, from) => p.news.push([d, from]) },
    ...cfg } });
  phones.push(p);
  return p;
}
const go = async (A, ...others) => {
  A.t.invite(); await until(() => A.t.at === 'lobby');
  for (const p of others) { p.t.join(A.hub.world()); await until(() => p.t.players().length > 1); }
};
const all = (fn) => phones.every(fn);

{
  const hub = fakeHub(), A = phone(hub, 'Ann'), B = phone(hub, 'Bob');
  A.hub = hub;
  await go(A, B);
  check('in the lobby: told so, places in the order they came', all((p) => p.log.includes('lobby')) && B.t.players().map((p) => `${p.name}${p.place}${p.you ? '*' : ''}`).join() === 'Ann0,Bob1*', JSON.stringify(B.t.players()));
  A.k.menu.choose('Go');
  check('Start begins it on every phone', await until(() => all((p) => p.t.at === 'playing' && p.log.at(-1) === 'start')));
  check('…one phone keeps the shared', A.t.runs && !B.t.runs);

  A.s.x = 10; B.s.x = 50;
  check('each sees the other: name, place, and what they say about themselves', await until(() => A.t.others()[0]?.state?.x === 50 && B.t.others()[0]?.state?.x === 10) && A.t.others()[0].name === 'Bob' && A.t.others()[0].place === 1 && A.t.others()[0].state.hat === 'Bob', JSON.stringify(A.t.others()));
  // gliding: many small steps on the way, no jump; angles go the short way round
  await run(400); B.s.x = 150; B.s.a = 0;
  const xs = [];
  for (let i = 0; i < 25; i++) { await run(16); xs.push(A.t.others()[0].state.x); }
  check('a move is a glide, not a jump', new Set(xs).size > 4 && xs.every((x, i) => !i || (x >= xs[i - 1] && x - xs[i - 1] < 40)) && xs.at(-1) === 150, xs.map(Math.round).join(' '));
  B.s.a = 3.1; await run(500); B.s.a = -3.1; const as = [];
  for (let i = 0; i < 25; i++) { await run(16); as.push(Math.abs(Math.cos(A.t.others()[0].state.a) + 1)); }
  check('…an angle goes the short way round', Math.max(...as) < 0.01, Math.max(...as));
  await run(300);
  const f0 = B.t.moving('foe').f1; await run(200); const f1 = B.t.moving('foe').f1;
  check('the foes the host moves glide on the others’, with what else they are', f1.x > f0.x && f1.x <= A.s.foe.f1.x && A.s.foe.f1.x - f1.x < 25 && f1.kind === 'bat', `${f0.x} ${f1.x} ${A.s.foe.f1.x}`);

  // asks
  B.t.ask('got', 2); A.t.ask('got', 1);
  check('an ask, from the host or not, is done on the host’s and everyone sees it', await until(() => all((p) => p.s.score === 3 && p.s.dots.join() === '3')), JSON.stringify(phones.map((p) => p.s.score)));
  check('…only on the host’s', !B.by && !!A.by);
  let odd = ''; try { B.t.ask('gto', 2); } catch (e) { odd = e.message; }
  check('…a name the game hasn’t got is said at once', /gto/.test(odd), odd);
  B.takes.length = 0; await run(900);
  check('only what changed is sent (all of it once a second)', B.takes.filter((d) => 'dots' in d).length <= 1 && B.takes.length > 4, `${B.takes.length} ${B.takes.filter((d) => 'dots' in d).length}`);
  A.t.tell(B.t.players().find((p) => p.you).id, 'boom', 7); A.t.tell(null, 'boom', 8); await run(100);
  check('news for one player, and for everyone', B.news.map((n) => n[0]).join() === '7,8' && A.news.map((n) => n[0]).join() === '8', JSON.stringify([A.news, B.news]));

  // late
  const C = phone(hub, 'Cat');
  C.t.join(hub.world());
  check('someone who comes in late plays at once, with all of it', await until(() => C.t.at === 'playing' && C.s.score === 3 && C.s.dots.join() === '3') && C.t.players().find((p) => p.you).place === 2 && !C.k.menu.open);
  check('…and sees where everyone is', await until(() => C.t.others().every((p) => p.state) && A.t.others().length === 2));

  // the host's connection drops as someone asks
  A.t.ask('got', 3); await until(() => B.s.score === 6);
  const foe = B.s.foe.f1.x;
  A.k.online.offline(true); await run(100); B.t.ask('got', 10);
  check('the host drops: another phone keeps it, from where it was', await until(() => (B.t.runs || C.t.runs) && !(B.t.runs && C.t.runs), 60000) && B.s.score >= 6 && B.s.foe.f1.x >= foe, `${B.s.score} ${B.s.foe.f1.x} ${foe}`);
  check('…what was asked just then is done, once', await until(() => B.s.score === 16 && C.s.score === 16) && (await run(2500), B.s.score === 16 && C.s.score === 16), `${B.s.score} ${C.s.score}`);
  A.k.online.offline(false);
  check('…the first one comes back as a guest, with the score and place it had', await until(() => !A.t.runs && A.s.score === 16 && A.t.at === 'playing', 30000) && A.t.players().find((p) => p.you)?.place === 0, `${A.t.runs} ${A.s.score} ${A.t.at}`);
  check('…exactly one phone keeps the shared', phones.filter((p) => p.t.runs).length === 1);

  // the host leaves on purpose (its handover)
  let H = phones.find((p) => p.t.runs); H.s.score = 40; H.t.leave(); phones = phones.filter((p) => p !== H);
  check('the host leaves: nothing is lost, not even the last moment', await until(() => phones.filter((p) => p.t.runs).length === 1 && all((p) => p.s.score === 40)), phones.map((p) => p.s.score).join());
  check('…they’re gone from the players', await until(() => all((p) => p.t.players().length === 2)));
  H.t.join(hub.world()); phones.push(H);
  await until(() => H.t.at === 'playing' && H.s.score === 40); H.t.ask('got', 1);
  check('back in the same game, their asks count', await until(() => all((p) => p.s.score === 41)), phones.map((p) => p.s.score).join());

  // rounds
  H = phones.find((p) => p.t.runs); H.s.score = 99; H.t.lobby(); await run(200);
  const G = phones.filter((p) => p !== H);
  check('the host goes back to the lobby: the others see how it ended, till they go too', G.every((p) => p.t.at === 'playing' && p.s.score === 99), G.map((p) => p.s.score).join());
  G[0].t.lobby(); H.k.menu.choose('Go');
  check('the next round begins for all, still at the last one or not', await until(() => all((p) => p.t.at === 'playing' && p.s.score === 0 && p.log.at(-1) === 'start')), phones.map((p) => `${p.t.at} ${p.s.score}`).join());
  for (const p of phones) p.t.leave();
  check('after leaving, this phone keeps its own again', all((p) => p.t.runs && p.t.players().length === 1 && !p.t.others().length));
  phones = [];
}

{ // ---------------------------------------------------------------- no coming in mid-round; an old arcade; alone
  const hub = fakeHub(), A = phone(hub, 'Ann', { late: false }), B = phone(hub, 'Bob', { late: false });
  A.hub = hub;
  await go(A, B); A.k.menu.choose('Go'); await until(() => B.t.at === 'playing');
  const C = phone(hub, 'Cat', { late: false }); C.t.join(hub.world()); await until(() => C.t.at === 'lobby'); await run(1500);
  check('late: false: who comes in later waits in the lobby', C.t.at === 'lobby' && A.t.players().length === 2);
  A.t.lobby(); await until(() => A.t.players().length === 3); A.k.menu.choose('Go');
  check('…and is in the next round', await until(() => all((p) => p.t.at === 'playing' && p.t.players().length === 3)));
  for (const p of phones) p.t.leave();
  phones = [A, B];
  await go(A, B);
  A.t.room.peers.get(B.t.room.me).speaks = undefined; A.k.menu.refresh?.(); await run(50);
  const labels = A.k.menu.items().map((i) => i.label).join(' | ');
  check('a phone with an older arcade: said in the lobby, and Start waits', /Bob has an older arcade/.test(labels) && !/\bGo\b/.test(labels), labels);
  phones = [];

  const S = phone(null, 'Sol');
  S.t.ask('got', 2);
  check('alone, the same lines work: an ask is done here, the foes are its own', S.s.score === 2 && S.t.runs && S.t.moving('foe') === S.s.foe && S.t.players()[0].you && !S.t.others().length);
}
done();
